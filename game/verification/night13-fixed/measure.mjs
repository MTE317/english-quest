import {grantFixtureArenaJobs} from '../job-arena/fixtures.mjs';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {fixture,formations,prepareBenchmarkEnemies,profiles,spec} from '../star-winrate/measure.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {createBattle,makeEnemy,battleRewards} from '../../js/battle.js';
import {applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
import {maxHp,maxMp,canEquip,gearDef,equipmentRequiredLevel} from '../../js/character.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';

const [starText,saltText='69113',nText='12',policy='standard']=process.argv.slice(2);
const star=Number(starText),salt=Number(saltText),reps=Number(nText);
assert([1,2,3,4].includes(star)&&Number.isSafeInteger(salt)&&salt>0&&Number.isSafeInteger(reps)&&reps>0&&['standard','expert'].includes(policy));
const live=await loadLiveData(),d=liveStats(live),rules=activeWorldEnemyCombatRules(live);
const initial=createNewGame(d,defaultPartySpecs(d));
spec.jobs=initial.party.map(m=>m.job);
const median=x=>x.toSorted((a,b)=>a-b)[Math.floor(x.length/2)];
const roles=['normal','strong','midboss','boss','bounty'];
const formationsByStar=new Map();
for(let tier=1;tier<=4;tier++)formationsByStar.set(tier,d.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===tier)
  .flatMap(node=>Object.entries(formations(d,node,3,salt)).flatMap(([role,rows])=>rows.map(row=>({node,role,row})))));
const award=(node,foes,seed)=>battleRewards(d,initial,createBattle(d,structuredClone(initial),{enemies:structuredClone(foes),seed}),{dungeonId:node.id,levelBasedXp:true,campaignXpBalance:true}).ap[0];
const medianAP=[1,2,3].map(tier=>median(formationsByStar.get(tier).filter(x=>x.role==='normal').map(x=>award(x.node,x.row.foes,x.row.seed))));
const budget=lv=>Math.round(initial.party[0].ap+medianAP.reduce((a,ap,i)=>a+ap*(i===0?65:130)*Math.max(0,Math.min(1,(lv-(i===0?1:i*10))/(i===0?9:10))),0));
const focus=process.env.NIGHT13_FOCUSED==='1';
const pool=formationsByStar.get(star);
const targets=[];
for(const role of roles){
  const rows=pool.filter(x=>x.role===role).map(x=>({...x,level:Math.max(...x.row.foes.map(e=>e.lv))}));
  const seen=new Set(), unique=rows.filter(x=>{const id=JSON.stringify([x.node.id,x.row.foes.map(e=>[e.monsterId,e.lv,Boolean(e.eliteId)])]);if(seen.has(id))return false;seen.add(id);return true;})
    .toSorted((a,b)=>a.level-b.level||a.node.id.localeCompare(b.node.id));
  for(const i of [...new Set([0,Math.floor(unique.length/2),unique.length-1])])if(unique[i])targets.push(unique[i]);
}
if(star===3)for(const row of pool.filter(x=>x.role==='boss'&&x.node.id==='map2_forest_king_gate').slice(0,1)){
  if(!targets.some(x=>x.node.id===row.node.id&&x.role==='boss'))targets.push({...row,level:Math.max(...row.row.foes.map(e=>e.lv))});
}
if(star<=3){
  const arena=JOB_ARENA_TIERS[star-1],foes=[makeEnemy(d,arena.enemyId,{lv:arena.recommendedLevel,boss:true})];
  applyEnemyConcepts(rules,foes);
  targets.push({node:{id:'arena'},role:'arena',row:{foes,floor:0},level:arena.recommendedLevel});
}
const storage=new Map();
function fixed(lv,tier,quality='common'){
 const key=[lv,tier,quality].join(':');if(storage.has(key))return storage.get(key);
 const standard=profiles.find(p=>p.star===tier&&p.stage===1);
 const v=fixture(d,{...standard,lv,ap:budget(lv),offset:0,rarities:quality==='rare3'?[[2,100]]:[[0,100]],enh:quality==='rare3'?[3]:[0],useful:0},{supplies:'starter'}).game;
 assert.deepEqual(v.party.map(m=>m.job),spec.jobs);
 storage.set(key,v);return v;
}
function fixtureFor(lv,tier,swap,quality){
 const g=structuredClone(fixed(lv,tier,quality));
 if(swap){
   const low=fixed(lv,star-2,quality);
   for(const [i,m] of g.party.entries())for(const slot of swap)m.equip[slot]=structuredClone(low.party[i].equip[slot]);
 }
 for(const m of g.party){
   m.hp=maxHp(d,m);m.mp=maxMp(d,m);
   assert.equal(equipmentWeight(d,m).ok,true);
   for(const [slot,item] of Object.entries(m.equip))if(item)assert(canEquip(d,m,slot,item).ok);
 }
 return g;
}
const targetBands={same:[[95,99],[75,90],[55,75],[30,50],[25,40],[20,35]],up5:[[65,80],[35,55],[20,35],[5,20],[5,15],[0,10]],down5:[[99,100],[95,99],[80,95],[65,85],[55,75],[55,75]],gear1:[[65,85],[25,45],[10,25],[5,15],[0,10],[0,5]],gear2:Array.from({length:6},()=>[0,5])};
const fam=['normal','strong','midboss','boss','bounty','arena'];
function armConfig(role,id) {
 const arms=[['current',{}]];
 if(focus&&star===1&&role==='boss'&&id==='map1_old_road')arms.push(['pressure140',{str:1.40,mag:1.40}],['speed170',{spd:1.70}]);
 if(star===2&&role==='normal')arms.push(['entry-pressure90',{str:.90,mag:.90}]);
 if(star===3&&role==='boss'&&id==='map2_forest_king_gate')arms.push(['final-defense90',{def:.90,res:.90}],['final-pressure90',{str:.90,mag:.90}]);
 if(star===2&&role==='arena'){
  if(focus)arms.push(['arena-str95',{str:.95}],['arena-both95',{str:.95,mag:.95}],['arena-str90',{str:.90}],['arena-hp92',{hp:.92}],['arena-hp85',{hp:.85}]);
  else arms.push(['arena-pressure90',{str:.90,mag:.90}],['arena-pressure82',{str:.82,mag:.82}]);
 }
 return arms;
}
const patch=(foes,factors,key)=>{for(const e of foes)if(key!=='boss'||e.boss){
 for(const [stat,f] of Object.entries(factors)){
  assert((stat!=='hp'||focus&&star===2&&key==='arena')&&Number.isFinite(e[stat]));
  e[stat]=Math.max(1,Math.round(e[stat]*f));
  if(stat==='hp')e.maxHp=e.hp;
  if(e.baseStats&&Number.isFinite(e.baseStats[stat]))e.baseStats[stat]=Math.max(1,Math.round(e.baseStats[stat]*f));
 }
}};
for(const [idx,b] of targets.entries()){
  const {node,role,row,level}=b;
  if(focus&&!(star===1&&role==='boss'&&node.id==='map1_old_road'||star===2&&role==='arena'||star===3&&role==='boss'&&node.id==='map2_forest_king_gate'))continue;
  const cases=[['same',level,star],['up5',Math.max(1,level-5),star],['down5',level+5,star]];
  if(star>=2)cases.push(['gear1',level,star-1]);
  if(star>=3)cases.push(['gear2',level,star-2],['weapon2',level,star,['weapon']],['armor2',level,star,['body','head','arm','offhand']]);
  const variants=armConfig(role,node.id);
  const qualities=policy==='expert'?['rare3']:['common'];
  for(const [tag,lv,tier,swap] of cases)for(const quality of qualities){
    if(focus&&star===2&&!['same','gear1'].includes(tag))continue;
    if(lv<equipmentRequiredLevel({star:tier},d)||tag==='up5'&&level<6){
      console.log(JSON.stringify({kind:'ineligible',star,role,site:node.id,idx,tag,lv,tier,quality})); continue;
    }
    const witness=fixtureFor(lv,tier,swap,quality);
    if(role==='arena')for(const t of JOB_ARENA_TIERS.slice(0,star-1))grantFixtureArenaJobs(d,witness,t.id);
    const summary=Object.fromEntries(variants.map(([x])=>[x,{n:0,wins:0,blocked:0,timeouts:0,questions:[],hp:[],mp:[],ko:[],enemyActions:[],guards:[],items:[]}]));
    for(let rep=0;rep<reps;rep++){
      const seed=seedFor('night13-fixed',salt,star,node.id,role,idx,tag,quality,rep);
      for(const [arm,factors] of variants){
       const g=structuredClone(witness),foes=role==='arena'?structuredClone(row.foes):prepareBenchmarkEnemies(row.foes,{...rules,dungeonId:node.id,floor:row.floor});
       patch(foes,factors,role);
       const battle=createBattle(d,g,{enemies:foes,seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(d,g)??null});
       const r=runBattle(d,g,battle,seed,1,policy,{priorityDiagnostic:{}});
       assert.equal(r.questions,r.correct);
       const out=summary[arm];
       out.n++;out.wins+=Number(r.outcome==='win');out.blocked+=r.blocked;out.timeouts+=Number(r.outcome==='timeout');
       out.questions.push(r.questions);out.hp.push(r.hpRemainingPct);out.mp.push(r.mpRemainingPct);out.ko.push(r.knockouts);out.enemyActions.push(r.enemyActions);out.guards.push(r.guards);out.items.push(r.itemsUsed);
       console.log(JSON.stringify({kind:'battle',star,role,site:node.id,idx,floor:row.floor,tag,lv,tier,quality,seed,arm,enemyLevel:level,foes:foes.map(e=>e.monsterId),ap:budget(lv),...r}));
      }
    }
    const target=star<=3?targetBands[tag]?.[fam.indexOf(role)]??null:null;
    for(const [arm,out] of Object.entries(summary)) console.error(JSON.stringify({kind:'aggregate',star,role,site:node.id,idx,tag,lv,tier,quality,arm,target,
     n:out.n,wins:out.wins,blocked:out.blocked,timeouts:out.timeouts,questionsMedian:median(out.questions),hpMedian:median(out.hp),mpMedian:median(out.mp),koMedian:median(out.ko),enemyActionsMedian:median(out.enemyActions),guardsMedian:median(out.guards),itemsMedian:median(out.items)}));
  }
}
