// A controlled fixed-kit audit. Uses actual battle resolution, not organic
// acquisition or a calibrated difficulty simulation. Targets have synthetic
// high HP and explicit DEF, RES and affinity to isolate calculation stages.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeFixedEquipmentGear,FIXED_EQUIPMENT_SCHEMA} from '../../js/fixed-equipment.js';
import {computeStats,baseStat,maxHp,maxMp,canEquip,dexWeaponReference,spellPower,equipmentAttackPreview} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {fixedLoadout,fixedHpMpBonus} from '../../js/fixed-equipment-combat.js';
import {allyElementResistances} from '../../js/element-resistance.js';
import {BATTLE_FORMULAS,createBattle,makeEnemy,battleStats,statModifier,collectBattleHits,nextTurn,setPending,resolvePending,attackProfile,allyElementMultiplier} from '../../js/battle.js';
import {defenseFactor,splitDamage,splitAffinityLabel} from '../../js/combat-formula.js';
import {weaponStarFactor,armorStarFactor} from '../../js/early-encounter-balance.js';
import {evaluate} from '../../js/expr.js';
import {magicStoneCatalog} from '../../js/magic-stone-catalog.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot,magicStoneProgressStar} from '../../js/magic-stone-state.js';

const d=await loadLiveData({fixedEquipmentPublicRelease:true});
d.balance=structuredClone(d.balance);
const f=d.balance.battle_formulas={...BATTLE_FORMULAS,...d.balance.battle_formulas};
f.crit_cap=0;f.ally_rand=[1,1];f.enemy_rand=[1,1];
const c=d.fixedEquipmentCatalog;
const out={conditions:{sourceMain:'0dd5835dd67ca409977f7208fdbe636a65068643',phaseA:'fb79a86330992cd1e9ff7eb74cd3d82a9de81814',mode:'controlled fixed-kit, seeded live battle, correct answer, no random/crit, not natural progression',seed:110,
  formulas:{enemy_damage:f.enemy_damage,damage_cut_cap:f.damage_cut_cap,element_resist_cap:f.element_resist_cap,minimum_damage_share:f.minimum_damage_share},
  caps:{statBuff:d.basicJobRules?.caps?.stat_buff,statDebuff:d.basicJobRules?.caps?.stat_debuff}},matrix:[],boundaries:[]};
let checks=0,attackRuns=0,incomingRuns=0;
const eq=(a,b,msg)=>{assert.equal(a,b,msg);checks++;};
const near=(a,b,msg,tol=1)=>{assert.ok(Math.abs(a-b)<=tol,`${msg} (${a} vs ${b})`);checks++;};

function setup(star,quality,job,kind,{armor=true,model=null}={}) {
  const g=createNewGame(d,defaultPartySpecs(d)),m=g.party[0];
  m.job=job;m.lv=Math.max(1,(star-1)*10+1);m.equipmentSchema=FIXED_EQUIPMENT_SCHEMA;
  m.equip={};
  const weapon=model??c.get(`weapon_${kind}_${kind==='staff'?'2h':'1h'}_s${star}`);
  const wear=(slot,model)=>{
    const item=makeFixedEquipmentGear(c,g,model.id,quality);
    assert.ok(canEquip(d,m,slot,item).ok,`legal ${model.id}`);m.equip[slot]=item;
  };
  wear('weapon',weapon);
  if(armor) for(const slot of ['body','head','arm']){
    const model=c.models.find(x=>x.star===star&&x.category==='armor'&&x.subtype==='light'&&x.slot===slot);
    if(model)wear(slot,model);
  }
  for(const p of g.party){p.learned=[];p.loadout={actions:[],passives:[]};p.persist=[];p.hp=0;p.mp=0;}
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  assert.ok(equipmentWeight(d,m).ok);
  return {g,m,st:computeStats(d,m),star,quality,job,kind};
}
function attack(context,{def=0,res=0,weak=[],strongWeak=[],immune=[],resist=[],gapStar=null,stoneIds=[],action={type:'attack',target:0}}={}){
  attackRuns++;
  const {g,m}=structuredClone(context);
  if(stoneIds.length){
    // Synthesize the matching *discovery* state to gate stones by actual star
    // (this is not an organic acquisition simulation).
    const node=d.worldRoutes.nodes.find(n=>n.rank===context.star&&d.worldDiscovery.kindByKey[n.key]==='main'&&!n.pending);
    const stone=d.worldRoutes.stones.find(s=>(s.region??1)===(node?.region??1));
    if(node&&stone){g.worldJourney.stones=[stone.id];g.worldJourney.seen=[node.key];}
    else if(context.star!==1)throw Error('Missing main progression fixture for ★'+context.star);
    eq(magicStoneProgressStar(d,g),context.star,'stone unlock by real progress predicate');
  }
  if(stoneIds.length)g.magicStoneV1={...emptyMagicStoneState(),nextUid:stoneIds.length+1,instances:stoneIds.map((itemId,i)=>({uid:'ms:'+(i+1),itemId,ownerMemberId:g.party[0].id,slotIndex:i}))};
  const enemy=Object.assign(makeEnemy(d,'goblin',{lv:1}),{hp:10000000,maxHp:10000000,def,res,evasion:0,weak,strongWeak,immune,resist,gearGapStar:gapStar});
  const b=createBattle(d,g,{enemies:[enemy],seed:110,expeditionStoneSnapshot:stoneIds.length?expeditionMagicStoneSnapshot(g):null});
  if(stoneIds.length)assert.ok(b.magicStoneLoadouts);
  b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};
  setPending(b,action,{});const result=resolvePending(d,g,b,true);assert.ok(!result.blocked,result.blocked);
  return enemy.maxHp-b.enemies[0].hp;
}
function incoming(context,{magic=false,gapStar=null,element,cut=0,bonusRes=0}={}){
  incomingRuns++;
  const {g}=structuredClone(context),m=g.party[0];
  const enemy=Object.assign(makeEnemy(d,'goblin',{lv:1}),{hp:10000000,maxHp:10000000,def:0,res:0,evasion:0,sureHit:true,
    weak:[],strongWeak:[],immune:[],resist:[],skillProfile:null,boss:false,rare:null,tactics:null,statuses:{},magicRate:magic?1:0,
    attackElement:element??(magic?'fire':'slash'),str:100,mag:100,gearGapStar:gapStar,mp:100,maxMp:100});
  const b=createBattle(d,g,{enemies:[enemy],seed:110});
  b.round=1;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  if(cut)b.allies[0].buffs.cut=[cut,2];
  if(bonusRes)b.allies[0].buffs['eres:'+enemy.attackElement]=[bonusRes,2];
  // Field calculation before acting; standard and synthetic cut rows exercise
  // the actual cap. Guard action itself is tested by existing support tests.
  const st=battleStats(d,g,b,0),resist=allyElementMultiplier(d,g,b,0,enemy.attackElement,magic);
  const before=m.hp;
  const hits=collectBattleHits(b,()=>nextTurn(d,g,b));
  const reported=hits.filter(x=>x.target.side==='ally').reduce((sum,x)=>sum+x.damage,0);
  return {hpLoss:before-m.hp,reported,defense:magic?st.res:st.def,resist,
    expected:evaluate(f.enemy_damage,{atk:100*armorStarFactor(gapStar,context.star,context.star,context.star),df:magic?st.res:st.def,r:1})
      *Math.max(f.minimum_damage_share,(1-Math.min(f.damage_cut_cap,cut))*resist)};
}

for(let star=1;star<=12;star++)for(const [job,kind] of [['warrior','sword'],['black_mage','staff']]){
  let previous=-1;
  for(let quality=0;quality<=3;quality++){
    const context=setup(star,quality,job,kind),{g,m,st}=context;
    const load=fixedLoadout(d,m),transfer=fixedHpMpBonus(d.fixedEquipmentHpMp,job,m.lv);
    eq(st.hp,Math.round(baseStat(d,m,'hp')+(load.base.hp??0)+transfer.hp),'base+gear+transfer HP once');
    eq(st.mp,Math.round(baseStat(d,m,'mp')+(load.base.mp??0)+transfer.mp),'base+gear+transfer MP once');
    const ref=dexWeaponReference(d,m,m.equip.weapon,st),p=equipmentAttackPreview(d,m,st);
    near(p.normal,ref.ability+ref.power,'field reference agrees without effects',1e-9);
    const normal=attack(context),highDef=attack(context,{def:200}),highRes=attack(context,{res:200});
    eq(normal,Math.round(ref.ability+ref.power),'native normal');
    eq(highDef,Math.round((ref.ability+ref.power)*(kind==='sword'?defenseFactor(200):1)),'DEF only physical');
    eq(highRes,Math.round((ref.ability+ref.power)*(kind==='sword'?1:defenseFactor(200))),'RES only magic/none');
    assert.ok(normal>=previous,`quality monotone ★${star} ${kind}`);checks++;previous=normal;
    const enemyPhys=incoming(context),enemyMag=incoming(context,{magic:true}),cappedPhys=incoming(context,{cut:2}),cappedMagic=incoming(context,{magic:true,cut:2});
    for(const row of [enemyPhys,enemyMag,cappedPhys,cappedMagic]) near(row.reported,row.expected,'incoming defense/cap order');
    const gap=star+2<=12?star+2:null,gearUnder2=gap?attack(context,{gapStar:gap}):null;
    if(gap)near(gearUnder2,normal*weaponStarFactor(gap,star),'two-star attack coefficient');
    out.matrix.push({star,quality,job,kind,lv:m.lv,hp:st.hp,mp:st.mp,str:st.str,dex:st.dex,mag:st.mag,mnd:st.mnd,def:st.def,res:st.res,spd:st.spd,
      weapon:st.attack,spell:spellPower(d,m),physicalOrMagicReference:ref.ability,nativeDamage:normal,damageDef200:highDef,damageRes200:highRes,
      incomingPhys:enemyPhys.reported,incomingMag:enemyMag.reported,cappedIncomingPhys:cappedPhys.reported,cappedIncomingMag:cappedMagic.reported,gearUnder2});
  }
}

// All fixed weapon model/quality combinations through the actual selected normal path.
out.weaponCoverage={models:0,qualities:0,meanBySubtype:{},sharesMaxError:0};
const allWeaponJob=Object.entries(d.balance.equipment_weight.caps)
  .sort((a,b)=>b[1]-a[1])[0][0];
for(const model of c.models.filter(x=>x.category==='weapon')){
  out.weaponCoverage.models++;
  for(let quality=0;quality<=3;quality++){
    const context=setup(model.star,quality,allWeaponJob,model.subtype,{armor:false,model});
    const {g,m,st}=context;
    const enemy=Object.assign(makeEnemy(d,'goblin',{lv:1}),{def:50,res:100,weak:[],strongWeak:[],immune:[],resist:[]});
    const profile=attackProfile(d,m,{},enemy,null);
    const sum=[...profile.elementShares.values()].reduce((a,b)=>a+b,0);
    out.weaponCoverage.sharesMaxError=Math.max(out.weaponCoverage.sharesMaxError,Math.abs(sum-1));
    near(sum,1,'native shares conserve 100%',1e-9);
    const ref=dexWeaponReference(d,m,m.equip.weapon,st);
    const damage=attack(context,{def:50,res:100});
    const expected=splitDamage(ref.ability+ref.power,profile.elements,(el,physical)=>defenseFactor(physical?50:100),profile.elementShares);
    eq(damage,Math.round(expected),'all weapons actual damage '+model.id+' quality '+quality);
    const row=out.weaponCoverage.meanBySubtype[model.subtype]??={count:0,ratioSum:0};
    row.count++;row.ratioSum+=damage/Math.max(1,ref.ability+ref.power);
    out.weaponCoverage.qualities++;
  }
}
for(const row of Object.values(out.weaponCoverage.meanBySubtype)){row.meanDamageOverReference=row.ratioSum/row.count;delete row.ratioSum;}

// 12 stars: same fixed sword, conversion + normal/penetration when capacity permits.
for(let star=1;star<=12;star++){
  const context=setup(star,0,'warrior','sword',{armor:false});
  const normal=attack(context,{def:200,res:50,strongWeak:['fire']});
  const fire='gem_blade_elem_fire_low',power='gem_all_atk_normal_low';
  const fireResult=attack(context,{def:200,res:50,strongWeak:['fire'],stoneIds:[fire]});
  const both=attack(context,{def:200,res:50,strongWeak:['fire'],stoneIds:[fire,power]});
  const ref=dexWeaponReference(d,context.m,context.m.equip.weapon,context.st);
  const raw=ref.ability+ref.power,v=magicStoneCatalog.item(fire).value/100,q=magicStoneCatalog.item(power).value/100;
  eq(fireResult,Math.round(raw*((1-v)*defenseFactor(200)+v*2*defenseFactor(50))),'conversion portion split');
  eq(both,Math.round(raw*(1+q)*((1-v)*defenseFactor(200)+v*2*defenseFactor(50))),'additive normal stone once');
  out.boundaries.push({star,normal,conversion:fireResult,conversionAndNormal:both,conversionOverBase:fireResult/normal,bothOverBase:both/normal});
}
// Capacity-legal same-tier conversion/penetration stress tests. At ★1–4
// two low stones, ★5–8 mid + low, ★9–12 high + low.
out.penetration=[];
for(let star=3;star<=12;star++)for(const [job,kind,id] of [['warrior','sword','atk_def_pierce'],['black_mage','staff','atk_res_pierce']]){
  const context=setup(star,3,job,kind,{armor:false});
  const rank=star>=9?'high':star>=5?'mid':'low';
  const pierce='gem_all_'+id+'_'+rank,power='gem_all_atk_normal_low';
  const rate=magicStoneCatalog.item(pierce).value/100,q=magicStoneCatalog.item(power).value/100;
  const ref=dexWeaponReference(d,context.m,context.m.equip.weapon,context.st);
  const raw=ref.ability+ref.power;
  const plain=attack(context,{def:200,res:200}),boosted=attack(context,{def:200,res:200,stoneIds:[pierce,power]});
  eq(boosted,Math.round(raw*(1+q)*defenseFactor(200*(1-rate))),'same-side penetration and attack bonus');
  const opposite='gem_all_'+(id==='atk_def_pierce'?'atk_res_pierce':'atk_def_pierce')+'_'+rank;
  eq(attack(context,{def:200,res:200,stoneIds:[opposite]}),plain,'opposite penetration irrelevant');
  out.penetration.push({star,kind,rank,pierce:rate,plain,boosted,ratio:boosted/plain});
}
out.tierConversion=[];
for(let star=1;star<=12;star++){
  const context=setup(star,3,'warrior','sword',{armor:false});
  const rank=star>=9?'high':star>=5?'mid':'low';
  const conversion='gem_blade_elem_fire_'+rank,normal='gem_all_atk_normal_low';
  const v=magicStoneCatalog.item(conversion).value/100;
  const ref=dexWeaponReference(d,context.m,context.m.equip.weapon,context.st);
  const raw=ref.ability+ref.power;
  const plain=attack(context,{def:200,res:50,strongWeak:['fire']});
  const converted=attack(context,{def:200,res:50,strongWeak:['fire'],stoneIds:[conversion,normal]});
  eq(converted,Math.round(raw*1.05*((1-v)*defenseFactor(200)+v*2*defenseFactor(50))),'tier conversion and one normal additive');
  out.tierConversion.push({star,rank,plain,converted,ratio:converted/plain});
}
// Legal resist stacking (real fixed gear, no duplicate series), plus synthetic
// battle state to force resistance + cut beyond both caps. Not a claim that
// this particular buff amount is obtainable by real skill combinations.
{
  const context=setup(12,0,'warrior','sword',{armor:false}),{g,m}=context;
  for(const [slot,id] of [
    ['cloak','cloak_slash_s12'],['accessory1','acc_res_blade_s12'],['accessory2','acc_res_impact_s12']
  ]){
    const gear=makeFixedEquipmentGear(c,g,id,0);
    assert.ok(canEquip(d,m,slot,gear).ok);m.equip[slot]=gear;
  }
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  const load=fixedLoadout(d,m);
  eq(load.element.slash,60,'equipment element cap = 60pt despite 84pt raw');
  const display=allyElementResistances(d,g,0).find(e=>e.id==='slash');
  eq(display.multiplier,.4,'field matches 60% reduction');
  const stacked=incoming(context,{element:'slash'}),limited=incoming(context,{element:'slash',cut:2,bonusRes:2});
  eq(stacked.resist,.4,'combat matches field');
  near(limited.resist,.2,'total resist cap',1e-9);
  near(limited.expected,evaluate(f.enemy_damage,{atk:100,df:limited.defense,r:1})*.08,'combined minimum share');
  near(stacked.reported,stacked.expected,'actual resistance result');
  near(limited.reported,limited.expected,'actual ratio floor');
  const weak=setup(12,0,'warrior','sword',{armor:false});
  const gear=makeFixedEquipmentGear(c,weak.g,'cloak_fire_s12',0);
  assert.ok(canEquip(d,weak.m,'cloak',gear).ok);weak.m.equip.cloak=gear;
  weak.m.hp=maxHp(d,weak.m);weak.m.mp=maxMp(d,weak.m);
  const vulnerability=incoming(weak,{magic:true,element:'ice'});
  near(vulnerability.resist,1.2,'signed weakness remains',1e-9);
  near(vulnerability.reported,vulnerability.expected,'actual signed weakness');
  out.resistance={fixedRawSlash:84,gearClampedSlash:load.element.slash,actualAttack:stacked.reported,actualCombinedFloor:limited.reported,vulnerability:vulnerability.reported,
    equipmentMultiplier:display.multiplier,weakMultiplier:vulnerability.resist,combinedMultiplier:limited.resist};
}
for(const [x,label] of [[0,'immune'],[.5,'resist'],[.50001,'normal'],[1.499,'normal'],[1.5,'weak'],[2,'strongWeak']])eq(splitAffinityLabel(x),label,'affinity threshold');
eq(weaponStarFactor(12,8),.05,'4-star offense');eq(weaponStarFactor(12,1),.05,'11-star offense cap');
eq(armorStarFactor(12,8,8,8),4,'4-star armor');eq(armorStarFactor(12,1,1,1),4,'11-star armor cap');
out.statModifier={buff:statModifier(d,100,0),debuff:statModifier(d,0,100),both:statModifier(d,100,100),bossDebuff:statModifier(d,0,100,true)};
out.assertions=checks;
out.engineRuns={selectedNormal:attackRuns,enemyAction:incomingRuns,total:attackRuns+incomingRuns};
console.log(JSON.stringify(out,null,2));
