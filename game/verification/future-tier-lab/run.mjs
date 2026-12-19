// Synthetic balance hypotheses only. Never import from public runtime.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,formations,prepareBenchmarkEnemies,profiles} from '../star-winrate/measure.mjs';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {xpToNext,maxHp,maxMp,computeStats,canEquip,gearDef} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {createBattle} from '../../js/battle.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';

const count=Number(process.argv[2]??8), onlyStar=Number(process.argv[3]??0);
assert(onlyStar===0||[8,9,10,11,12].includes(onlyStar));
assert(Number.isInteger(count)&&count>=1&&count<=128);
const live=await loadLiveData(),pin={};
pinEnemyStatPreview(live,pin);
const source=encounterStatsForRun(live,pin);
const template=profiles.find(p=>p.star===7&&p.stage===2);
const roles=['normal','strong','boss'];
const nodes=source.worldRoutes.nodes.filter(n=>n.rank===7&&!n.pending);
assert(nodes.length);
const rules=activeWorldEnemyCombatRules(source);
const encounters=Object.fromEntries(roles.map(role=>[role,nodes.flatMap(n=>formations(source,n,count,9551)[role].map(f=>
 ({site:n.id,floor:f.floor,foes:prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:n.id,floor:f.floor})})))]));
for(const role of roles)assert(encounters[role].length>0,'need a real provenance formation for '+role);

// Compare an approximate linear base-stat extension against a growth path with
// stronger enemy HP and power. Skills, traits and action counts stay identical.
const candidates={
 gradual:{h:.115,p:.105,d:.08,s:.045,gear:'linear'},
 pressure:{h:.17,p:.14,d:.10,s:.055,gear:'linear'},
 authoredTiers:{h:.115,p:.105,d:.08,s:.045,gear:'authored'},
};
function projectedGear(data,star,model){
 const ref=data.equipmentTiers.get(7), current=data.equipmentTiers.get(star);
 assert(ref&&current);
 const grow=stat=>{
  if(model==='authored'){
   if(stat==='weapon')return current.weaponBase/ref.weaponBase;
   if(stat==='spell'||stat==='scytheSpell')return current.spellLevelBase/ref.spellLevelBase;
   if(stat==='def'||stat==='res')return current.armorBase/ref.armorBase;
  }
  return 1+(star-7)*(stat==='weapon'||stat==='spell'||stat==='scytheSpell'?.12:stat==='def'||stat==='res'?.115:.055);
 };
 const tiers=new Map(data.equipmentTiers);
 for(let t=8;model==='linear'&&t<=12;t++){
  const tier=tiers.get(7);
  tiers.set(t,Object.fromEntries(Object.entries(tier).map(([k,v])=>[k,k==='affixScale'?v:Number.isFinite(v)?v*(1+(t-7)*.10):v])));
 }
 // Exact ★7 IDs are private analogs in memory: only tagged ★7 fixture gear
 // receives the projected row. Slot, weapon type, fixed effects, weight unchanged.
 const project=d=>d?.star===7?{...d,star}:d;
 const projDefinitions=m=>m&&({...m,definitions:new Map([...m.definitions].map(([id,d])=>[id,project(d)]))});
 const rows=new Map([...data.introEquipmentTrial.rows].map(([id,r])=>[
  id,r.star===7?{...r,star,base:Object.fromEntries(Object.entries(r.base).map(([stat,v])=>[stat,Math.round(v*grow(stat))]))}:r,
 ]));
 return {...data,balance:{...data.balance,player:{...data.balance.player,level_cap:120}},equipmentTiers:tiers,
  equipment:new Map([...data.equipment].map(([id,d])=>[id,project(d)])),
  individualEquipment:projDefinitions(data.individualEquipment),armorEquipment:projDefinitions(data.armorEquipment),
  introEquipmentTrial:{...data.introEquipmentTrial,rows}};
}
function projectEnemies(foes,star,role,model){
 const gap=star-7, start=10*(star-1);
 return structuredClone(foes).map((e,i)=>{
  const lv=start+(e.boss?10:role==='strong'&&i===0?8:2+i%5);
  const scale=(v,r)=>Math.round(v*(1+gap*r));
  const hp=scale(e.maxHp,model.h),mp=scale(e.maxMp,model.p);
  const stats={hp,mp,str:scale(e.str,model.p),mag:scale(e.mag,model.p),def:scale(e.def,model.d),res:scale(e.res,model.d),spd:scale(e.spd,model.s)};
  return {...e,lv,...stats,maxHp:hp,maxMp:mp,baseStats:{...e.baseStats,...stats}};
 });
}
for(let star=8;star<=12;star++){
 if(onlyStar&&onlyStar!==star)continue;
 const start=(star-1)*10,exp=Array.from({length:10},(_,i)=>xpToNext(source,start+i)).reduce((a,b)=>a+b,0);
 for(const [state,gearStar,rarity,enh,lv] of [['prior',star-1,2,3,start+2],['current',star,2,3,start+2],['prepared',star,3,5,start+7]]){
  const fixtureGame=fixture(source,{...template,lv,ap:700,offset:0,enh:[enh],rarities:[[rarity,100]]},{supplies:'starter'}).game;
  for(const [candidate,model] of Object.entries(candidates)){
  const data=projectedGear(source,gearStar,model.gear),game=structuredClone(fixtureGame);
  // Synthetic controlled AP and no donated combat consumables.
  game.items={};
  for(const m of game.party){
   m.hp=maxHp(data,m);m.mp=maxMp(data,m);
   assert(equipmentWeight(data,m).ok);
   for(const [slot,g] of Object.entries(m.equip).filter(([,g])=>g)){
    assert(canEquip(data,m,slot,g).ok,'illegal fixture gear '+slot);
    assert.equal(gearDef(data,g).star,gearStar,'fixture did not use projected tier');
   }
  }
  console.log(JSON.stringify({kind:'template',star,state,candidate,lv,gearStar,exp,campaign:false,party:game.party.map(m=>({job:m.job,hp:m.hp,mp:m.mp,...Object.fromEntries(['def','res','attack'].map(k=>[k,computeStats(data,m)[k]])),weight:equipmentWeight(data,m).total,remainingAp:m.ap}))}));
  for(const role of roles)for(let i=0;i<count;i++){
   const g=structuredClone(game),f=encounters[role][i%encounters[role].length],seed=seedFor('future-tier-forecast',star,role,i);
   const enemies=projectEnemies(f.foes,star,role,model);
   const b=createBattle(data,g,{enemies,seed,canFlee:false,firstBattle:true,horizonMpBudget:horizonAllowance(data,g)});
   const {outcome,questions,rounds,knockouts,hpSpent,mpSpent,enemyActions}=runBattle(data,g,b,seed,.8,'expert',{maxQuestions:240});
   console.log(JSON.stringify({kind:'synthetic-battle',star,state,candidate,role,i,seed,outcome,questions,rounds,knockouts,hpSpent,mpSpent,enemyActions}));
  }
 }
}
}
