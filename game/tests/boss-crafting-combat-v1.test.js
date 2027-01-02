// Effect-on/effect-off pairs use the same real item ID, base stats, party, enemy
// and RNG; only the individual intrinsic effect is removed in the control.
// Full resolvePending/nextTurn execution rather than calling the modifier alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {BOSS_GEAR} from '../js/boss-crafting-v1-data.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js?v=fixed-equipment-v1';
import {fixedLoadout} from '../js/fixed-equipment-combat.js?v=fixed-equipment-combat-v1';
import {maxHp,maxMp} from '../js/character.js';
import {createBattle,makeEnemy,resolvePending,attackProfile,skillAffinityTargets,skillMp,allyElementMultiplier,allyStatusChance,nextTurn,elementMul} from '../js/battle.js';
import {convertMagicStoneParts} from '../js/magic-stone-combat.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {effectiveSkill} from '../js/growth.js';
import {skillEquipmentBlock} from '../js/skill-equipment.js';
const dp=loadLiveData({fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true,craftingNoQualityV1:process.env.EQ_NO_QUALITY==="1"});
const byKind=(k)=>BOSS_GEAR.filter(r=>r.specialEffect.kind===k);
const one=(k)=>byKind(k)[0];
const OFF=(d,row,{staticTraits=false}={})=>{
  const cat=d.fixedEquipmentCatalog,original=cat.get(row.id);
  const fixed={...original.fixed,bossEffect:undefined};
  if(staticTraits){
    fixed.element_resist_pp={};fixed.status_resist_pp={};
    if(row.specialEffect.kind==='mobility'){fixed.spd_pct=row.fixedReference.spd_pct;fixed.eva_pp=row.fixedReference.eva_pp;}
  }
  const control={...original,fixed};
  return {...d,fixedEquipmentCatalog:{...cat,get:id=>id===row.id?control:cat.get(id)}};
};
function equip(d,g,row,i=0){
  const m=g.party[i],slot=row.slot==='shield'?'offhand':row.slot==='accessory'?'accessory1':row.slot;
  if(slot==='weapon')m.equip.offhand=null;
  if(slot==='offhand'&&d.fixedEquipmentCatalog.get(m.equip.weapon?.id)?.fixed.hands!==1){
    const ref=d.fixedEquipmentCatalog.models.find(x=>x.category==='weapon'&&x.star===1&&x.fixed.hands===1);
    m.equip.weapon=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,ref.id);
  }
  m.equip[slot]=makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,row.id);
}
function gameFor(d,row,i=0){
  const g=createNewGame(d,defaultPartySpecs(d));equip(d,g,row,i);
  for(const m of g.party){m.lv=100;m.hp=maxHp(d,m);m.mp=maxMp(d,m);}
  return g;
}
function enemyFor(d){
  const e=makeEnemy(d,[...d.monsters.keys()][0],{lv:1});
  Object.assign(e,{hp:1e7,maxHp:1e7,str:350,mag:350,def:220,res:220,weak:[],strongWeak:[],immune:[],resist:[],eva:0,types:['beast'],statuses:{},buffs:{},debuffs:{},masterDebuffs:{},sureHit:true});
  return e;
}
function action(d,g,b,i,act,correct=true){
  b.result=null;b.turn={side:'ally',i};b.pending={actor:i,action:act,question:{}};
  const res=resolvePending(d,g,b,correct);assert.ok(!res.blocked,res.blocked);return res;
}
function prepare(d,row,{i=0,seed=1234,custom=()=>{},enemies=1,ledger={}}={}){
  const g=gameFor(d,row,i), es=Array.from({length:enemies},()=>enemyFor(d));
  const b=createBattle(d,g,{enemies:es,seed,fixedPhoenixUsed:ledger});
  custom(g,b,i);
  return {g,b,i};
}
function normal(d,row,opts={}){
  const {g,b,i}=prepare(d,row,opts);
  const before=b.enemies[0].hp;
  action(d,g,b,i,{type:'attack',target:0},opts.correct??true);
  return {damage:before-b.enemies[0].hp,statuses:b.enemies[0].statuses,b,g};
}
function pairNormal(d,r,custom=()=>{},opts={}){
  return [normal(d,r,{...opts,custom}),normal(OFF(d,r),r,{...opts,custom})];
}
function skillFor(d,g,i,{kind,base,element,all=false}){
  const m=g.party[i];
  const s=[...d.skills.values()].find(s=>s.job===m.job&&s.kind===kind&&(!base||s.effect?.base===base)
    &&s.skillRefreshVersion===d.skillRefresh.jobs.get(s.job)&&!s.isFinal&&!skillEquipmentBlock(d,m,s)
    &&(!element||(()=>{const v=effectiveSkill(d,m,s), el=v.effect?.element||v.elements?.[0]||'none';return el===element;})())
    &&(!all?s.effect?.tgt!=='all':s.effect?.tgt==='all')&&!s.effect?.rules?.choose_element);
  assert.ok(s,'no suitable current skill in job');m.learned=[s.id];m.loadout.actions=[s.id];m.skillLevels={[s.id]:1};return s;
}
function skillRun(d,r,{i=5,skillOptions,custom=()=>{},target=0,seed=1234}){
  const {g,b}=prepare(d,r,{i,seed,custom});if(skillOptions.job){g.party[i].job=skillOptions.job;g.party[i].hp=maxHp(d,g.party[i]);g.party[i].mp=maxMp(d,g.party[i]);}const s=skillFor(d,g,i,skillOptions);
  const hp=b.enemies[0].hp,ally=g.party[target].hp,mp=g.party[i].mp;
  action(d,g,b,i,{type:'skill',skillId:s.id,target});
  return {damage:hp-b.enemies[0].hp,heal:g.party[target].hp-ally,spent:mp-g.party[i].mp,b,g,s};
}
test('all static traits (12 models): actual loadout and battle resistance/affliction computations',async()=>{
  const d=await dp;
  for(const r of BOSS_GEAR.filter(r=>r.effectIntegrationGroup==='static')){
    const c=OFF(d,r,{staticTraits:true}),g=gameFor(d,r),b=createBattle(d,g,{enemies:[enemyFor(d)],seed:1234}),m=g.party[0];
    const p=fixedLoadout(d,m),q=fixedLoadout(c,m),e=r.specialEffect;
    if(e.kind==='mobility'){assert.equal(p.spd-q.spd,e.spd_pct-r.fixedReference.spd_pct);assert.equal(p.eva-q.eva,e.eva_pp-r.fixedReference.eva_pp);}
    else if(e.kind.includes('element_resistance'))for(const el of e.elements??[e.element]){
      assert.ok(allyElementMultiplier(d,g,b,0,el,true)<allyElementMultiplier(c,g,b,0,el,true));
      assert.ok(p.element[el]>q.element[el]||p.element[el]>0);
    }
    else for(const id of e.statuses){
      assert.ok(allyStatusChance(d,g,b,0,id,1)<allyStatusChance(c,g,b,0,id,1));
      assert.ok(p.status[id]>0);
    }
  }
});
test('all 8 attribute weapons: profile, actual normal immunity, and original defense channel',async()=>{
  const d=await dp;
  for(const r of byKind('normal_attack_element_replace')){
    const el=r.specialEffect.element, c=OFF(d,r);
    const {g,b}=prepare(d,r);
    const a=b.allies[0],m=g.party[0],target=b.enemies[0];
    const orig=attackProfile(c,m,a,target,null,false,()=>1,null,{selectedNormal:true});
    const actual=attackProfile(d,m,a,target,null,false,()=>1,null,{selectedNormal:true});
    assert.deepEqual(actual.elements,[el]);assert.equal(actual.kind,orig.kind);
    assert.deepEqual(attackProfile(d,m,a,target,null).elements,orig.elements,'normal-shaped reactions must not convert');
    // Explicit real battle checks: immune authored attribute and weak authored attribute.
    const immune=(g,b)=>{b.enemies[0].immune=[el];};
    const [hit,control]=pairNormal(d,r,immune);
    assert.equal(hit.damage,0);assert.ok(control.damage>0);
    const highOther=(g,b)=>{b.enemies[0][actual.kind==='phys'?'res':'def']=999999;};
    assert.equal(normal(d,r,{custom:highOther}).damage,normal(d,r).damage,'replacement cannot switch defense channel');
    // Affinity preview must recognize the same immunity on already-discovered targets.
    (g.catalog.defeats??={})[target.monsterId]=99;target.immune=[el];
    const actualPreview=skillAffinityTargets(d,g,b,0,{type:'attack',target:0},[0]);
    assert.ok(actualPreview.has(0),'known immune target should preview non-neutral');
  }
});
test('normal-only conditional damage and penetration, on/off pairs and negative condition cases',async()=>{
  const d=await dp;
  const cases=[
    ['normal_attack_def_ignore_pct',(e)=>{},null],
    ['species_normal_damage_add_pct',(e,r)=>{e.types=[r.specialEffect.species]},(e)=>{e.types=[]}],
    ['target_status_direct_damage_add_pct',(e,r)=>{e.statuses[r.specialEffect.status]={turns:3,n:1}},(e)=>{e.statuses={}}],
    ['buffed_target_normal_damage_add_pct',(e)=>{e.buffs.def=[.15,3]},(e)=>{e.buffs={}}],
    ['target_low_hp_normal_damage_add_pct',(e)=>{e.hp=e.maxHp*.49},(e)=>{e.hp=e.maxHp*.5}],
    ['species_direct_weapon_damage_add_pct',(e,r)=>{e.types=[r.specialEffect.species]},(e)=>{e.types=[]}],
  ];
  for(const [k,on,off] of cases){
    const r=one(k),[a,b]=pairNormal(d,r,(g,b)=>on(b.enemies[0],r));
    assert.ok(a.damage>b.damage,k+' should increase real damage');
    if(off){const [x,y]=pairNormal(d,r,(g,b)=>off(b.enemies[0],r));assert.equal(x.damage,y.damage,k+' must not apply outside condition');}
  }
});
test('critical chance bonuses: actual seeded normal attacks, species condition and single-target armor scope',async()=>{
  const d=await dp;
  for(const r of [...byKind('species_crit_pp'),...byKind('single_target_weapon_attack_crit_pp')]){
    let found=false;
    for(let j=1;j<=80&&!found;j++){
      const seed=(j*2654435761)>>>0,custom=(g,b)=>{b.enemies[0].types=[r.specialEffect.species??'beast'];};
      const [on,off]=pairNormal(d,r,custom,{seed});
      if(on.damage>off.damage){found=true;if(r.specialEffect.species){
        const [a,b]=pairNormal(d,r,(g,b)=>{b.enemies[0].types=[]},{seed});assert.equal(a.damage,b.damage);
      }}
    }
    assert.ok(found,'no seed differed under increased crit chance');
  }
});
test('elemental and debuff magic modifiers: direct skill real action, not normal',async()=>{
  const d=await dp;
  for(const r of [...byKind('debuffed_or_ailment_target_attack_magic_damage_add_pct'),...byKind('element_direct_attack_magic_res_ignore_pct')]){
    const options={i:5,skillOptions:{kind:'attack',base:'mag',...(r.specialEffect.element?{element:r.specialEffect.element,job:'sage'}:{})},custom:(g,b)=>{b.enemies[0].debuffs.def=[.2,2];}};
    const a=skillRun(d,r,options),b=skillRun(OFF(d,r),r,options);
    assert.ok(a.damage>b.damage,r.specialEffect.kind);
    const [x,y]=pairNormal(d,r);assert.equal(x.damage,y.damage);
  }
});
test('matching MP reduction and low-HP direct healing use actual skill transactions',async()=>{
  const d=await dp,mp=one('element_direct_magic_mp_cost_reduction_pct'),heal=one('low_hp_recipient_heal_add_pct');
  const options={i:5,skillOptions:{kind:'attack',base:'mag',element:mp.specialEffect.elements[0],all:true}};
  // A slightly higher base MP skill shows the rounded saving.
  const a=skillRun(d,mp,options),b=skillRun(OFF(d,mp),mp,options);
  assert.ok(a.spent<b.spent,'rounded real transaction must save MP');
  const mem=a.g.party[5];
  assert.ok(skillMp(d,mem,a.s)<skillMp(OFF(d,mp),mem,a.s));
  const low={i:3,skillOptions:{kind:'heal'},custom:(g)=>{g.party[0].hp=Math.floor(maxHp(d,g.party[0])*.10);}};
  const x=skillRun(d,heal,low),y=skillRun(OFF(d,heal),heal,low);assert.ok(x.heal>y.heal);
  const high={...low,custom:(g)=>{g.party[0].hp=Math.ceil(maxHp(d,g.party[0])*.5);}};
  const xx=skillRun(d,heal,high),yy=skillRun(OFF(d,heal),heal,high);assert.equal(xx.heal,yy.heal);
});
test('each intrinsic status rolls only on real positive damage, respects immunity and wrong-answer scaling',async()=>{
  const d=await dp;
  for(const r of byKind('normal_attack_status_add_pp')){
    const id=r.specialEffect.status;
    let success=false;
    for(let j=1;j<=60&&!success;j++){
      const seed=(j*2654435761)>>>0;
      const hit=normal(d,r,{seed,custom:(g,b)=>{b.enemies[0].statusAffinity={};}});
      if(!hit.statuses[id])continue;
      success=true;
      assert.equal(normal(OFF(d,r),r,{seed}).statuses[id],undefined);
      const immune=normal(d,r,{seed,custom:(g,b)=>{b.enemies[0].statusAffinity={[id]:'×'};}});
      assert.equal(immune.statuses[id],undefined);
      const zero=normal(d,r,{seed,custom:(g,b)=>{b.enemies[0].buffs.barrier=[9999999,3];}});
      assert.equal(zero.damage,0);assert.equal(zero.statuses[id],undefined);
    }
    assert.ok(success,'no successful intrinsic status in deterministic seeds');
  }
});
test('guard charge: real command grants it; next normal consumes it; no second normal bonus',async()=>{
  const d=await dp,r=one('after_guard_next_normal_damage_add_pct');
  const go=dd=>{
    const {g,b}=prepare(dd,r);
    action(dd,g,b,0,{type:'redesignGuard'});assert.equal(Boolean(b.allies[0].bossGuardCharge),dd===d);
    let before=b.enemies[0].hp;action(dd,g,b,0,{type:'attack',target:0});const first=before-b.enemies[0].hp;
    assert.equal(b.allies[0].bossGuardCharge,undefined);
    before=b.enemies[0].hp;action(dd,g,b,0,{type:'attack',target:0});return [first,before-b.enemies[0].hp];
  };
  const a=go(d),b=go(OFF(d,r));
  assert.ok(a[0]>b[0]);assert.equal(a[1],b[1]);
});
function enemyAction(d,r,{magic=false,el='slash',targets=1,hpFraction=1,guarding=false,covering=false,lethal=false,ledger={},seed=1234}={}){
  const {g,b}=prepare(d,r,{seed,ledger});const m=g.party[0],e=b.enemies[0];
  m.hp=lethal?1:Math.floor(maxHp(d,m)*hpFraction);
  for(const p of g.party.slice(1))p.hp=0;
  // Use a real current ordinary enemy attack, restrict its authored scope
  // to the case under test. All other AI and damage code execute unchanged.
  const base=e.skillProfile.skills[0];
  e.skillProfile={...e.skillProfile,skills:[{...base,targets,kind:'attack',magic,power:1,element:el,weight:1,priority:0,conditions:[],ailments:[],basic:true,mp:0}]};
  if(covering){g.party[1].hp=maxHp(d,g.party[1]);delete e.skillProfile.skills[0].selector;g.party[1].hp=1;e.statuses.taunt={actor:1,turns:3};
    b.allies[0].masterCover={target:'selected',targetIndex:1,rate:1,cut:0,physical_only:false};}
  if(guarding)b.allies[0].redesignGuard={through:2,cut:.4,statusCut:.2};
  b.round=1;b.turn=null;b.pending=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
  const before=m.hp;nextTurn(d,g,b);return {damage:before-m.hp,hp:m.hp,b,g};
}
test('incoming reductions: actual enemy actions including authored all-target with one survivor',async()=>{
  const d=await dp;
  const rows=[
    ['incoming_single_target_direct_physical_damage_reduction_pct',{targets:1},{targets:'all'}],
    ['incoming_multi_target_direct_damage_reduction_pct',{targets:'all'},{targets:1}],
    ['guarding_direct_damage_reduction_pct',{guarding:true},{guarding:false}],
    ['own_low_hp_direct_damage_reduction_pct',{hpFraction:.49},{hpFraction:.75}],
    ['incoming_element_direct_magic_damage_reduction_pct',{magic:true,el:'none'},{magic:true,el:'fire'}],
    ['covering_direct_damage_reduction_pct',{covering:true},{covering:false}],
  ];
  for(const [k,on,off] of rows){
    const r=one(k),c=OFF(d,r),a=enemyAction(d,r,on),b=enemyAction(c,r,on);
    assert.ok(a.damage<b.damage,k+' expected actual cut, got '+a.damage+' vs '+b.damage);
    const x=enemyAction(d,r,off),y=enemyAction(c,r,off);assert.equal(x.damage,y.damage,k+' wrong scope');
  }
});
test('lethal-survival once per expedition: actual enemy direct damage, next battle ledger, and no effect off',async()=>{
  const d=await dp,r=one('lethal_survival_hp'),o=enemyAction(d,r,{lethal:true});
  assert.equal(o.hp,1);assert.equal(o.b.fixedPhoenixUsed[o.g.party[0].id],true);
  const second=enemyAction(d,r,{lethal:true,ledger:o.b.fixedPhoenixUsed});assert.equal(second.hp,0);
  assert.equal(enemyAction(OFF(d,r),r,{lethal:true}).hp,0);
});
test('element stone conversion: compatible matching bonus only; different elements never replace boss normal',async()=>{
  const d=await dp;
  // Use actual catalog item definitions and the existing NORMAL guard.
  const r=one('normal_attack_element_replace'),el=r.specialEffect.element;
  const candidates=magicStoneCatalog.listItems().filter(x=>x.exclusive==='element');
  const match=candidates.find(x=>x.effectId==='elem_'+el),other=candidates.find(x=>x.effectId!=='elem_'+el);
  assert.ok(match&&other);
  const plan=def=>convertMagicStoneParts({originSkillId:'NORMAL',stones:[def]},{elements:[el],basicShares:new Map([[el,1]]),base:'weapon',kind:'phys',bossIntrinsic:true,legacyElement:true});
  assert.deepEqual(plan(other).elements,[el]);assert.equal(plan(other).converted,false);assert.equal(plan(other).matching,null);
  assert.equal(plan(match).matching.el,el);assert.equal(plan(match).converted,false);
});
test('intrinsic and magic-stone status: one attempt on main target; no second different status',async()=>{
  const d=await dp,r=one('normal_attack_status_add_pp'),id=r.specialEffect.status;
  const group=magicStoneCatalog.weaponGroup(r.subtype);
  const defs=magicStoneCatalog.listItems().filter(x=>x.exclusive==='proc'&&(x.group===group||x.group==='all'));
  const same=defs.find(x=>x.effectId==='proc_'+id),other=defs.find(x=>x.effectId!== 'proc_'+id);
  assert.ok(same&&other);
  function go(dd,stone,seed){
    return normal(dd,r,{seed,custom:(g,b)=>{
      b.enemies[0].statusAffinity={};
      b.enemies[0].magicStoneTargetId='enemy:1';
      b.magicStoneLoadouts=[{memberId:g.party[0].id,mainGroup:group,stones:[{itemId:stone.itemId}]}];
    }});
  }
  let combined=0,solo=0,otherControl=0;
  for(let j=1;j<=70;j++){
    const seed=(j*2654435761)>>>0;
    const a=go(d,same,seed),b=normal(d,r,{seed,custom:(g,b)=>{b.enemies[0].statusAffinity={};}}),
      otherOn=go(d,other,seed),otherOff=go(OFF(d,r),other,seed);
    combined+=Number(Boolean(a.statuses[id]));solo+=Number(Boolean(b.statuses[id]));
    assert.equal(otherOn.statuses[other.effectId.slice(5)],undefined);
    otherControl+=Number(Boolean(otherOff.statuses[other.effectId.slice(5)]));
  }
  assert.ok(combined>=solo&&combined>0);assert.ok(otherControl>0,'control stone must really activate');
});
test('lethal-survival does not apply to ongoing poison damage',async()=>{
  const d=await dp,r=one('lethal_survival_hp'),{g,b}=prepare(d,r);
  g.party[0].hp=1;
  // Keep another ally alive; make the first ally take a genuine turn-start tick.
  b.allies[0].statuses.poison={turns:3,n:1,potency:1};
  b.round=1;b.turn=null;b.queue=[{side:'ally',i:0},{side:'ally',i:1}];
  nextTurn(d,g,b);assert.equal(g.party[0].hp,0);assert.deepEqual(b.fixedPhoenixUsed,{});
});
