// Verification only. Use actual live tables and engine, with isolated fixture data overlays.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {configs,fixture,fight,metrics,seedAt} from '../difficulty-design/fixed.mjs';
import {canEquip,computeStats,gearDef,makeGear,maxHp,maxMp,spellPower} from '../../js/character.js';
import {makeEnemy} from '../../js/battle.js';
import {makeEncounter,makeWorldBountyOffer} from '../../js/encounter.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {equipSkill,memberMods} from '../../js/growth.js';
import {weaponHands} from '../../js/dual-wield.js';
import {rngFor} from '../../../sim/balance.mjs';

const base=await loadLiveData({legacySkillFixtures:true});
const n=Number(process.env.N??12), accuracy=Number(process.env.ACC??.8);
assert(Number.isSafeInteger(n)&&n>0&&accuracy>=0&&accuracy<=1);
const modes=process.env.MODES??'ABCDE';
assert(/^[A-E]+$/.test(modes)&&new Set(modes).size===modes.length);
const stars=(process.env.STARS??'1,2,3,4,5,6,7').split(',').map(Number);
const variants=(process.env.BUILDS??'standard,heavy_black,shield_healer,light_knight,duals_thief,heavy_monk,sword_black,tome_warrior,gun_black,staff_warrior,greatsword_warrior,heavy_chest_black').split(',');
const loadouts={standard:null,heavy_black:['black_mage',null,'heavy','great_shield'],shield_healer:['white_mage',null,'middle','great_shield'],
  light_knight:['knight',null,'light','small_shield'],duals_thief:['thief','dagger','medium','dagger'],heavy_monk:['monk','fist','heavy'],
  sword_black:['black_mage','sword','medium','small_shield'],tome_warrior:['warrior','tome','heavy'],gun_black:['black_mage','gun','light'],
  staff_warrior:['warrior','staff','heavy'],greatsword_warrior:['warrior','greatsword','light'],
  heavy_chest_black:['black_mage',null,['light','heavy','light']],
  armored_staff_black:['black_mage','staff','heavy','great_shield']};
const weaponWeights={dagger:2,fist:2,fan:2,sword:3,katana:3,staff:3,tome:3,whip:3,bow:4,instrument:4,axe:4,hammer:4,spear:5,gun:5,scythe:5,greatsword:6};
const armorWeights={light:[1,2,1],medium:[2,4,2],heavy:[4,7,4]}, shieldWeights={small_shield:2,shield:3,great_shield:5};
const caps={knight:25,warrior:21,monk:18,hunter:18,thief:15,white_mage:15,black_mage:12};
const armorSlots=['head','body','arm'];
const party=['warrior','knight','thief','hunter','black_mage','white_mage'];
const monkParty=['monk',...party.slice(1)];
const weight=(data,m)=>Object.entries(m.equip).reduce((sum,[slot,g])=>{
  if(!g)return sum;
  const def=gearDef(data,g);
  const value=def.slot==='weapon'?weaponWeights[def.kind]:def.slot==='shield'?shieldWeights[def.kind]
    :armorSlots.includes(slot)?armorWeights[def.armorWeight]?.[armorSlots.indexOf(slot)]:0;
  assert(Number.isFinite(value),def.id);
  return sum+value;
},0);
const neutralKeys=(keys)=>Object.fromEntries([...keys].map(k=>[k,'A']));
function model(mode) {
  if(mode==='A')return base;
  const d={...base,jobWeaponApt:new Map(),jobArmorApt:new Map(),jobShieldApt:new Map(),skills:new Map(base.skills)};
  for(const {id} of base.jobs){
    d.jobWeaponApt.set(id,neutralKeys(base.weaponTypes.keys()));
    d.jobArmorApt.set(id,neutralKeys(base.armorWeights.keys()));
    d.jobShieldApt.set(id,neutralKeys(base.shieldTypes.keys()));
  }
  if('DE'.includes(mode)){
    const current=d.combatRulebook.weaponBalance;
    const scale=orig=>new Map([...orig].map(([id,r])=>[id,id==='gun'?{...r,power:r.power*.85}:r]));
    d.combatRulebook={...d.combatRulebook,weaponBalance:{...current,types:scale(current.types),baseTypes:scale(current.baseTypes),
      speed:{...current.speed,armorRates:{...current.speed.armorRates,heavy:-.12}}}};
  }
  if(mode==='E')for(const {id} of base.jobs){
    const preferred=base.jobs.find(j=>j.id===id).sWeapons;
    const skill={id:'probe_'+id,job:id,kind:'passive',category:'passive',level:1,ap:0,cost:1,
      effect:{weapons:preferred,mod:{wdmg:[preferred,.10]}}};
    d.skills.set(skill.id,skill);
  }
  return d;
}
assert.equal(base.aptitude.get('A'),1);
const dataByMode=Object.fromEntries([... 'ABCDE'].map(m=>[m,model(m)]));
function pick(data,g,m,slot,kind,star,{sourceWeapon=null,allowTwoHand=true}={}){
  const category=slot==='weapon'||slot==='offhand'&&kind==='dagger'?'weapon':slot==='offhand'?'shield':slot;
  // Same-star ordinary drop first, lower stars only when the requested subtype is not available.
  for(let s=star;s>=1;s--){
    const defs=dropRefreshPool(data,s).flatMap(r=>r.defs).filter(d=>d.slot===category
      && (armorSlots.includes(slot)?d.armorWeight===kind:d.kind===kind)
      && (d.slot!=='weapon' || allowTwoHand || weaponHands(data,d,m.equipmentRulesGeneration)===1));
    for(const def of defs){
      const source=sourceWeapon ? {...sourceWeapon,rarity:sourceWeapon.rarity}: {rarity:'common',enh:0};
      delete source.id;delete source.uid;delete source.craftWeaponBase;delete source.craftFixedEffects;delete source.dropBaseMultiplier;
      if(sourceWeapon){source.affixes={};source.affixPositions={};source.affixOrigins={};}
      const gear=makeGear(g,def.id,{...source,armorRulesGeneration:def.armorStatus?1:undefined});
      if(def.dropBaseMultiplier!=null)gear.dropBaseMultiplier=def.dropBaseMultiplier;
      if(canEquip(data,m,slot,gear).ok)return gear;
    }
  }
  return null;
}
function build(data,setup,mode,variant,star,enhancement){
  const g=structuredClone(setup.g), requested=loadouts[variant], unavailable=[];
  if(requested){
    const [job,wp,armor,sub]=requested,m=g.party.find(p=>p.job===job);
    assert(m);
    if(wp||sub&&weaponHands(data,gearDef(data,m.equip.weapon),m.equipmentRulesGeneration)!==1){
      const kind=wp??gearDef(data,m.equip.weapon).kind;
      const gear=pick(data,g,m,'weapon',kind,star,{sourceWeapon:m.equip.weapon,allowTwoHand:!sub});
      if(gear)m.equip.weapon=gear;else unavailable.push(job+':weapon:'+kind);
    }
    if(m.equip.offhand&&!canEquip(data,m,'offhand',m.equip.offhand).ok)m.equip.offhand=null;
    if(armor)for(const slot of armorSlots){
      const family=Array.isArray(armor)?armor[armorSlots.indexOf(slot)]:armor==='middle'?'medium':armor;
      const gear=pick(data,g,m,slot,family,star);
      if(gear)m.equip[slot]=gear;else unavailable.push(job+':'+slot+':'+family);
    }
    if(sub){
      if(sub==='dagger'&&!m.learned.includes('thief_P06')&&star>=2&&m.ap>=15){
        m.ap-=15;m.learned.push('thief_P06');m.loadout.passives.push('thief_P06');
      }
      const gear=pick(data,g,m,'offhand',sub,star,{sourceWeapon:sub==='dagger'?m.equip.weapon:null,allowTwoHand:false});
      if(gear)m.equip.offhand=gear;else unavailable.push(job+':offhand:'+sub);
    }
  }
  let trims=[];
  for(const m of g.party){
    if('CDE'.includes(mode)&&weight(data,m)>caps[m.job]){
      // Keep the requested weapon/offhand, downgrade armor before dropping an item.
      for(const stage of ['medium','light',null])for(const slot of ['arm','head','body']){
        if(weight(data,m)<=caps[m.job])break;
        const old=m.equip[slot];if(!old)continue;
        const oldDef=gearDef(data,old);
        if(stage&&armorWeights[stage][armorSlots.indexOf(slot)]>=armorWeights[oldDef.armorWeight][armorSlots.indexOf(slot)])continue;
        const candidate=stage?pick(data,g,m,slot,stage,star):null;
        if(!stage||candidate){m.equip[slot]=candidate;trims.push([m.job,slot,old.id,candidate?.id??null]);}
      }
      assert(weight(data,m)<=caps[m.job],m.job);
    }
    if(mode==='E'&&m.lv>=6){
      const id='probe_'+m.job;
      m.learned.push(id);equipSkill(data,m,id);
      const wp=m.equip.weapon&&gearDef(data,m.equip.weapon).kind;
      if(data.jobsById.get(m.job).sWeapons.includes(wp))assert(memberMods(data,m).wdmg?.some(([ks,rate])=>ks.includes(wp)&&rate===.10));
    }
    for(const gear of Object.values(m.equip))if(gear)gear.enh=enhancement;
    m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  return {unavailable,trims,g,counter:setup.counter,snapshot:g.party.map(m=>({
    stats:computeStats(data,m),job:m.job,level:m.lv,cap:caps[m.job],weight:weight(data,m),spell:spellPower(data,m),
    skills:structuredClone(m.loadout),gear:Object.fromEntries(Object.entries(m.equip).filter(([,g])=>g).map(([slot,g])=>[slot,{id:g.id,enh:g.enh,rarity:g.rarity}]))
  }))};
}
function scope(enemies,site,floor){
  const {forest_gate_approach:forest,thundercrest_basic_scope:ridge,orion_basic_scope:orion,late_boss_basic_scopes:late}=base.balance;
  for(const rule of [forest?.enabled?{...forest,targets:1}:null,ridge?.enabled?ridge:null,orion?.enabled?orion:null,...(late?.enabled?late.encounters:[])])
    if(rule?.site===site&&(!rule.floor||floor===rule.floor)){
      const e=enemies.find(e=>e.monsterId===rule.enemy&&e.boss&&!e.bounty);
      if(e?.skillProfile)e.skillProfile.skills=e.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:rule.targets}:s);
    }
  return enemies;
}
const rows=[];
for(const star of stars){
  const [site]=configs[star-1],node=base.worldRoutes.nodes.find(r=>r.id===site);
  const floors=base.dungeonFloors.filter(r=>r.dungeonId===site), boss=floors.find(r=>r.worldFixedEncounter?.boss===node.bossId);
  const sameStar=base.worldRoutes.nodes.filter(r=>r.rank===star);
  const middle=floors.find(r=>r.worldFixedEncounter?.boss&&r.worldFixedEncounter.boss!==node.bossId)
    ??base.dungeonFloors.find(r=>r.worldFixedEncounter?.boss&&sameStar.some(n=>n.id===r.dungeonId&&n.bossId!==r.worldFixedEncounter.boss));
  const ordinary=floors.find(r=>r.worldEncounter?.formation&&!r.worldFixedEncounter);
  const bountyNode=node.bounties?.length?node:sameStar.find(r=>r.bounties?.length), opt=bountyNode?.bounties[0];
  const bounty=opt&&base.dungeonFloors.find(r=>r.dungeonId===bountyNode.id&&r.floor===opt.floors[0]);
  const kinds=process.env.ONLY_BOSS==='1'?{boss}:{normal:ordinary,boss,...(middle?{middle}:{}),...(bounty?{bounty}:{})};
  const bossBase=makeEnemy(base,node.bossId,{dungeonId:site,boss:true});
  const inputCache=Object.fromEntries(Object.entries(kinds).map(([kind,row])=>[kind,Array.from({length:n},(_,i)=>{
    const seed=seedAt(i,0x4bd961fa),rng=rngFor(seed^0x59d9f385),season='spring';
    const enemies=kind==='bounty'?makeWorldBountyOffer(base,row.dungeonId,row,opt,season,rng).enemies:
      makeEncounter(base,row.dungeonId,row.floor,rng,{boss:kind!=='normal',season});
    return {seed,enemies:scope(enemies,row.dungeonId,row.floor)};
  })]));
  for(const variant of variants){
    assert(Object.hasOwn(loadouts,variant),variant);
    const tests=process.env.ENTRY==='1'?[[0,0,'entry']]:variant==='standard'?[[2,0,'middle'],[3,5,'boss'],[5,10,'boss']]:[[2,0,'middle']];
    for(const [fixtureProfile,enhancement,stage] of tests){
      const setup=fixture(base,star,bossBase,fixtureProfile,variant==='heavy_monk'?monkParty:party,stage);
      for(const mode of modes){
        const data=dataByMode[mode];
        const cfg=build(data,setup,mode,variant,star,enhancement);
        for(const [kind,inputs] of Object.entries(inputCache)){
          if(variant!=='standard'&&!['normal','boss'].includes(kind))continue;
          const rs=inputs.map(({seed,enemies})=>fight(data,cfg,enemies,seed,accuracy));
          rows.push({star,site:kinds[kind].dungeonId,floor:kinds[kind].floor,kind,mode,variant,fixtureProfile,enhancement,stage,accuracy,n,
            unavailable:cfg.unavailable,trims:cfg.trims,snapshot:cfg.snapshot,
            rank:cfg.g.rank,opponents:inputs.map(({seed,enemies})=>[seed,enemies.map(e=>[e.monsterId,e.lv])]),
            metrics:metrics(rs),outcomes:rs.map(r=>r.win?'W':r.timeout?'T':'L').join('')});
        }
      }
    }
  }
  console.error('★'+star+': '+rows.length+' rows');
}
console.log(JSON.stringify({seedSalt:'0x4bd961fa',formula:'public current (not C50)',rows},null,2));
