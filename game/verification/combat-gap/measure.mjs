// Equal-quality controlled comparisons. Only opt-in verification, never imported by UI.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { liveStats } from '../difficulty-step6/profiles.mjs';
import { fixture, formations, prepareBenchmarkEnemies, profiles } from '../star-winrate/measure.mjs';
import { activeWorldEnemyCombatRules } from '../../js/dungeon.js';
import { battleMaxHp, collectBattleHits, createBattle, nextTurn, prepareQuizAction, setPending, resolvePending } from '../../js/battle.js';
import { gearDef, maxHp, maxMp } from '../../js/character.js';
import { equipmentWeight } from '../../js/equipment-weight.js';
import { runBattle, seedFor } from '../difficulty-step5/replay-combat.mjs';

const { values:v }=parseArgs({options:Object.fromEntries(['star','n','salt','scale','site','mode','lvs','rates','gaps','focus','roles','stat','only-focus','probe-kind','speed','armor-step','armor-start','armor-linear'].map(k=>[k,{type:'string'}]))});
const star=Number(v.star??5), n=Number(v.n??6), salt=Number(v.salt??0), mode=v.mode??'full';
const acceptedRoles=v.roles?.split(',');
const targetStat=v.stat??'both';
assert(['both','str','mag'].includes(targetStat));
const focused=v.focus?.split(',')??[];
const changeOnlyFocus=v['only-focus']==='true';
const probeKind=v['probe-kind']??'opening';
assert(['opening','main','peak'].includes(probeKind));
assert(!changeOnlyFocus||focused.length>0);
const scale=(v.scale??'1,1.5,2,3,5,8').split(',').map(Number);
const lvs=(v.lvs??'floor,ceiling').split(',').map(s=>s==='floor'?Math.max(1,(star-1)*10+1):s==='ceiling'?star*10:Number(s));
const rates=(v.rates??'80,95').split(',').map(Number);
const gaps=(v.gaps??(star===5?'3,2,1,0':'2,1,0')).split(',').map(Number).filter(gap=>star-gap>=1);
const speed=Number(v.speed??1), armorStep=Number(v['armor-step']??1), armorStart=Number(v['armor-start']??3);
const armorLinear=v['armor-linear']==null?null:Number(v['armor-linear']);
assert(armorLinear===null||Number.isFinite(armorLinear)&&armorLinear>=0);
const armorFactor=star=>armorLinear===null?armorStep**Math.max(0,star-armorStart):1+armorLinear*Math.max(0,star-armorStart);
const scaleBase=(n,factor)=>armorLinear===null?Math.round(n*factor):n*factor;
assert(speed>=1&&armorStep>=1&&armorStart>=1);
const live=await loadLiveData(), base=liveStats(live);
const rows=base.armorEquipment?.definitions;
assert(rows instanceof Map);
const definitions=new Map([...rows].map(([id,d])=>{
 const factor=armorFactor(d.star);
 if(factor===1||!['head','body','arm'].includes(d.slot)||!d.armorBaseStatsV1)return [id,d];
 return [id,{...d,armorBaseStatsV1:Object.fromEntries(Object.entries(d.armorBaseStatsV1).map(([k,n])=>[k,/^(def|res)$/i.test(k)?scaleBase(n,factor):n]))}];
}));
const intro=base.introEquipmentTrial;
assert(intro?.rows instanceof Map);
const trialRows=new Map([...intro.rows].map(([id,d])=>{
 const def=definitions.get(id)??base.equipment.get(id);
 const factor=armorFactor(d.star??def?.star??0);
 if(factor===1||!['head','body','arm'].includes(def?.slot)||!d.base)return [id,d];
 return [id,{...d,base:Object.fromEntries(Object.entries(d.base).map(([k,n])=>[k,/^(def|res)$/i.test(k)?scaleBase(n,factor):n]))}];
}));
const data={...base,armorEquipment:{...base.armorEquipment,definitions},introEquipmentTrial:{...intro,rows:trialRows}}, rules=activeWorldEnemyCombatRules(live);
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star&&(!v.site||v.site.split(',').includes(n.id)));
assert(nodes.length);assert(n>=1&&lvs.length&&rates.length&&gaps.length);
const builds=new Map();
function controlled(lv,gearStar){
 const key=[lv,gearStar].join(':'); if(builds.has(key))return builds.get(key);
 const p=profiles.find(p=>p.star===star&&p.stage===1);
 const g=fixture(data,{...p,lv,offset:gearStar-star,rarities:[[0,100]],enh:[0],useful:0},{supplies:'starter-budget'}).game;
 builds.set(key,g);
 return g;
}
function setup(lv,gap,armorOnly){
 const gearStar=star-gap;
 const g=structuredClone(controlled(lv,gearStar));
 if(armorOnly){
  const fixed=controlled(lv,Math.max(1,star-2));
  for(let i=0;i<6;i++){
   g.party[i].equip.weapon=structuredClone(fixed.party[i].equip.weapon);
   for(const slot of ["cloak","accessory1","accessory2"])g.party[i].equip[slot]=structuredClone(fixed.party[i].equip[slot]);
   assert(equipmentWeight(data,g.party[i]).ok);
   g.party[i].hp=maxHp(data,g.party[i]);g.party[i].mp=maxMp(data,g.party[i]);
  }
 }
 return g;
}
function enemies(node,f,k){
 const wave=prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor});
 const quick=wave.map((foe,i)=>({foe,i})).sort((a,b)=>b.foe.spd-a.foe.spd||a.i-b.i)[0]?.i;
 return wave.map((foe,i)=>{
  if(i===quick&&(!foe.boss))foe.spd=Math.round(foe.spd*speed);
  if(!changeOnlyFocus||focused.includes(foe.monsterId)){
   if(targetStat!=='mag')foe.str=Math.round(foe.str*k);
   if(targetStat!=='str')foe.mag=Math.round(foe.mag*k);
  }
  return foe;
 });
}
function attackProbe(g,node,f,seed,k,enemyIndex,guard,isolate=null){
 const b=createBattle(data,g,{enemies:enemies(node,f,k),seed,firstBattle:true,canFlee:false});
 b.round=isolate?2:1;
 const enemy=b.enemies[enemyIndex];
 function queue(side,i){return {side,i,action:0};}
 if(guard){
  b.queue=g.party.map((_,i)=>queue('ally',i));
  for(let i=0;i<6;i++){
   if(!nextTurn(data,g,b)||!prepareQuizAction(data,g,b))throw Error('guard probe: no clean turn');
   setPending(b,{type:'redesignGuard'},{wordId:'enemy-firepower-probe'});
   if(resolvePending(data,g,b,true)?.blocked)throw Error('guard probe: blocked');
  }
 }
 // Native damage & targeting; isolate a single enemy opportunity at full HP.
 // Queue editing is intentionally limited to this controlled diagnostic.
 b.queue=[queue('enemy',enemyIndex),...g.party.map((_,i)=>queue('ally',i))];
 if(isolate){
  const actual=enemy.skillProfile.skills.find(skill=>skill.id===isolate.id);
  assert(actual,'isolated attack is missing from the actual profile');
  const selected={...actual,when:{},priority:99};
  if(selected.kind==='charge'){
   enemy.redesignCharge={round:b.round,targets:g.party.map((_,i)=>i),skill:selected};
   b.queue=[];
  }else enemy.skillProfile={...enemy.skillProfile,skills:[selected]};
 }
 const hp=g.party.map((_,i)=>battleMaxHp(data,g,b,i));let action=null;
 const hits=collectBattleHits(b,()=>nextTurn(data,g,b,{onEnemyAction:(i,n)=>{if(i===enemyIndex)action=n;}}));
 const results=new Map();
 for(const h of hits){
  if(h.source?.side!=='enemy'||h.source.i!==enemyIndex||!h.source.direct||h.target.side!=='ally')continue;
  const slot=h.target.i, previous=results.get(slot)??{slot,magic:h.source.magic,damage:0};
  previous.damage+=h.damage;
  results.set(slot,previous);
 }
 return {action,enemyIndex,enemy:b.enemies[enemyIndex].monsterId,guard,hits:[...results.values()].map(h=>({...h,armorWeight:gearDef(data,g.party[h.slot].equip.body).armorWeight,hp:hp[h.slot],damagePct:100*h.damage/hp[h.slot],ko:g.party[h.slot].hp===0}))};
}
function run(g,node,f,seed,accuracy,k,normalOnly){
 const foes=enemies(node,f,k);
 const b=createBattle(data,g,{enemies:foes,seed,firstBattle:true,canFlee:false});
 const hits=new Map();
 const res=runBattle(data,g,b,seed,accuracy/100,normalOnly?'beginner':'standard',{normalOnly,maxQuestions:160,priorityDiagnostic:{trackRoles:true},observeDirectHit(hit,meta){
  const source=b.enemies[hit.source.i];
  // Display subdivisions of a single strike retain the exact same source object.
  let group=hits.get(hit.source);
  if(!group){group={...meta,damage:0,enemy:source.monsterId,magic:hit.source.magic,slot:hit.target.i,clock:b.enemyActionClock};hits.set(hit.source,group);}
  group.damage+=hit.damage;
 }});
 const byType={};
 for(const h of hits.values()){
  if(!h.fullHp)continue;
  const role=h.magic?'magic':'physical';
  const group=byType[role]??={n:0,max:0,oneHitKo:0};
  group.n++;group.max=Math.max(group.max,100*h.damage/h.maxHp);
  if(h.damage>=h.maxHp&&h.down)group.oneHitKo++;
 }
 const {outcome,rounds,questions,hpSpent,mpSpent,hpRemainingPct,mpRemainingPct,guards,knockouts,openingKnockouts,enemyActions,blocked,incapacitations,initialDamagePct,enemiesBeforeFirstAlly,beforeFirstInputKnockouts,openingSupportTurns,heals}=res;
 return {outcome,rounds,questions,hpSpent,mpSpent,hpRemainingPct,mpRemainingPct,guards,knockouts,openingKnockouts,enemyActions,blocked,incapacitations,initialDamagePct,enemiesBeforeFirstAlly,beforeFirstInputKnockouts,openingSupportTurns,heals,hits:byType,
   weapons:g.party.map(m=>gearDef(data,m.equip.weapon).star), armor:g.party.map(m=>Object.fromEntries(['head','body','arm'].filter(k=>m.equip[k]).map(k=>[k,gearDef(data,m.equip[k]).introEquipmentDefinition?.base??gearDef(data,m.equip[k]).armorBaseStatsV1])))};
}
for(const node of nodes){
 const waves=formations(data,node,n,salt);
 
 for(const [role,arr] of Object.entries(waves)){
  if(acceptedRoles&&!acceptedRoles.includes(role))continue;
  const cases=arr.map((f,i)=>[f,seedFor('enemy-firepower',salt,node.id,role,i)]);
  for(const [f,seed] of cases){
   const foes=f.foes.map(x=>x.monsterId);
   if(focused.length&&!foes.some(id=>focused.includes(id)))continue;
   if(mode==='probe'){
    for(const lv of lvs)for(const gap of gaps)for(const k of scale)for(const guard of [false,true])for(const [e] of f.foes.entries()){
     if(focused.length&&!focused.includes(foes[e]))continue;
     const opponent=enemies(node,f,k)[e];
     const options=probeKind==='opening'?[null]:[false,true].map(useMagic=>(opponent.skillProfile?.skills??[])
       .filter(s=>['attack','charge'].includes(s.kind)&&Boolean(s.magic)===useMagic)
       .sort((a,z)=>probeKind==='peak'?z.power-a.power:z.weight-a.weight||z.power-a.power)[0]).filter(Boolean);
     for(const isolated of options){
      const r=attackProbe(setup(lv,gap,true),node,f,seed,k,e,guard,isolated);
      console.log(JSON.stringify({star,speed,armorStep,armorLinear,armorStart,site:node.id,floor:f.floor,role,foes,lv,gap,k,seed,probeKind,attackId:isolated?.id??null,...r}));
     }
    }
    continue;
   }
   for(const lv of lvs)for(const gap of gaps)for(const accuracy of rates)for(const k of scale){
    const policies=mode==='repro'?['normal']:mode==='armor'?['armor']:mode==='skills'?['skill']:['normal','skill'];
    for(const policy of policies){
     const g=setup(lv,gap,policy==='armor');
     for(const arm of ['screen']){
      const r=run(structuredClone(g),node,f,seed,accuracy,k,policy!=='skill');
      console.log(JSON.stringify({arm,speed,armorStep,armorStart,star,site:node.id,floor:f.floor,role,foes,lv,gap,accuracy,k,policy,seed,encounterSeed:f.seed,...r}));
     }
    }
   }
  }
 }
}
