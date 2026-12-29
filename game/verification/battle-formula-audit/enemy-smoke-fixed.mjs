// Every active catalog ID in a legally authored habitat/formation (or arena/rare path).
// Controlled gear/levels; guard-only player actions so enemies have opportunities.
// This is a runtime smoke, not natural progression, balance, or complete skill coverage.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {catalogMonsters} from '../../js/monster-catalog.js';
import {makeEncounter,makeWorldBountyOffer} from '../../js/encounter.js';
import {rareHabitatId,makeRare} from '../../js/rare-species.js';
import {makeEnemy,createBattle,nextTurn,prepareQuizAction,setPending,resolvePending} from '../../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {canEquip,maxHp,maxMp} from '../../js/character.js';
import {makeFixedEquipmentGear,isFixedEquipmentGear} from '../../js/fixed-equipment.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {prepareBenchmarkEnemies} from '../star-winrate/measure.mjs';
const d=await loadLiveData({fixedEquipmentPublicRelease:true}), active=catalogMonsters(d), ids=new Set(active.map(m=>m.id)), rules=activeWorldEnemyCombatRules(d);
const only=new Set(process.argv.slice(2)), sites=d.worldRoutes.nodes.filter(x=>!x.pending), siteMap=new Map(sites.map(x=>[x.id,x]));
const source=new Map(),candidates=[];
const floors=d.dungeonFloors.filter(x=>siteMap.has(x.dungeonId));
function add(foes,meta){if(!foes.length)return;const key=foes.map(e=>e.monsterId).sort().join('|')+'/'+meta.site+'/'+meta.kind;const candidate={foes,meta,key};candidates.push(candidate);for(const e of foes){if(!ids.has(e.monsterId))continue;if(!source.has(e.monsterId))source.set(e.monsterId,[]);source.get(e.monsterId).push(candidate);}}
function random(seed){return ()=>{seed=(seed+0x6d2b79f5)>>>0;let t=seed;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
let seenPool=new Set();
for(const row of floors){
 const node=siteMap.get(row.dungeonId),context={site:node.id,star:node.rank,floor:row.floor};
 if(row.worldFixedEncounter){add(makeEncounter(d,node.id,row.floor,random(22),{boss:true}),{...context,kind:'fixed',formation:row.worldFixedEncounter.id});continue;}
 const f=row.worldEncounter?.formation;if(!f)continue;
 for(const p of f.patterns??[]){
  const key=node.id+'/'+p.id+'/'+p.enemies.join('|');if(seenPool.has(key))continue;seenPool.add(key);
  // Select exactly one existing authored pattern using the real encounter constructor.
  // Never invent species/positions or alter combat stats; not a probability sample.
  const override={...row,worldEncounter:{...row.worldEncounter,formation:{...f,counts:{[p.count]:100},patterns:[{...p,weight:100}]}}};
  const foes=makeEncounter(d,node.id,row.floor,random(33),{rowOverride:override});
  assert.deepEqual(foes.map(e=>e.monsterId).sort(),[...p.enemies].sort());
  add(foes,{...context,kind:'ordinary',formation:p.id});
 }
}
for(const node of sites){
 for(const option of node.bounties??[]){
  const row=floors.find(r=>r.dungeonId===node.id&&r.floor===option.floors[0]);
  for(let n=0;n<3;n++){const foes=makeWorldBountyOffer(d,node.id,row,option,'all',random(911+n)).enemies;add(foes,{site:node.id,star:node.rank,floor:row.floor,kind:'bounty',formation:option.id});}
 }
 if(rareHabitatId(d,node.id)){
  const rare=makeRare(node.id),base=candidates.find(x=>x.meta.site===node.id&&x.meta.kind==='ordinary');
  if(base){const foes=structuredClone(base.foes);if(foes.length===8)foes.pop();foes.push(rare);add(foes,{...base.meta,kind:'rare',formation:rare.monsterId});}
 }
}
for(const m of active.filter(x=>x.arenaOnly))add([makeEnemy(d,m.id,{lv:m.fixedStats?.level??m.rank*10,boss:true})],{site:'arena',star:m.rank,floor:0,kind:'arena',formation:m.id});
const missing=[...ids].filter(id=>!source.has(id));assert.equal(missing.length,0,'Uncovered catalog IDs '+missing.join(','));
const target=new Set(only.size?[...only]:ids);
const templates=new Map();
function party(star){
 if(templates.has(star))return structuredClone(templates.get(star));
 const g=createNewGame(d,defaultPartySpecs(d)),catalog=d.fixedEquipmentCatalog,pool=catalog.atStar(star);
 for(const m of g.party){
  m.lv=Math.min(120,Math.max(5,star*10-1));
  m.learned=[];m.skillLevels={};m.loadout={actions:[],passives:[],ultimate:[]};
  for(const k of Object.keys(m.equip))m.equip[k]=null;
  const job=d.jobsById.get(m.job),weight=job.startArmorWeight;
  for(const slot of ['weapon','body','head','arm','offhand','cloak','accessory1','accessory2']){
   const def=pool.find(e=>slot==='weapon'?e.category==='weapon'&&e.subtype===job.startWeapon:
     slot==='offhand'?e.category==='shield'&&e.subtype==='small_shield':
     ['head','body','arm'].includes(slot)?e.slot===slot&&e.subtype===weight&&e.fixed.kind==='standard':
     slot==='cloak'?e.category==='cloak'&&e.fixed.kind==='cloak_balanced':
     e.category==='accessory'&&e.id.startsWith(slot==='accessory1'?'acc_stat_res_s':'acc_stat_hp_s'));
   if(!def)continue;
   const gear=makeFixedEquipmentGear(catalog,g,def.id,3);
   if(canEquip(d,m,slot,gear).ok)m.equip[slot]=gear;
  }
  assert(Object.values(m.equip).filter(Boolean).every(isFixedEquipmentGear));
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);assert(Number.isFinite(m.hp)&&m.hp>0);
 }
 templates.set(star,structuredClone(g));return g;
}
const tested=new Set(), actioned=new Set(), declared=new Map(), observed=new Map();let index=0,failed=0;
const picked=[];
while(target.size){
 // Greedy set-cover among real authored formations; prefer matching rare/arena
 // and full fixed/bounty formation to an isolated enemy.
 let best=null,score=0;
 for(const c of candidates){
  const count=new Set(c.foes.filter(e=>target.has(e.monsterId)).map(e=>e.monsterId)).size;
  if(!count)continue;
  if(count>score){score=count;best=c;}
 }
 assert(best,'missing uncovered candidates');
 for(const e of best.foes)target.delete(e.monsterId);
 picked.push(best);
}
for(const c of picked){
 const meta=c.meta, star=Math.max(1,Math.min(12,meta.star)),g=party(star), seed=Number(78001+index*97);index++;
 const foes=prepareBenchmarkEnemies(c.foes,{...rules,dungeonId:meta.site,floor:meta.floor});
 const b=createBattle(d,g,{enemies:foes,seed,canFlee:false});const actions={},declaredHere={},declaredNamesHere={},errs=[];
 for(const e of b.enemies){tested.add(e.monsterId);declaredHere[e.monsterId]=[...new Set(e.skillProfile?.skills?.map(s=>s.id)??[])];declaredNamesHere[e.monsterId]=[...new Set(e.skillProfile?.skills?.map(s=>s.name)??[])];for(const s of e.skillProfile?.skills??[]){if(!declared.has(e.monsterId))declared.set(e.monsterId,new Set());declared.get(e.monsterId).add(s.name);}}
 let questions=0,steps=0,blocked=0;
 try{
  while(!b.result&&b.round<=6&&steps++<150){
   const turn=nextTurn(d,g,b,{onEnemyAction:(i,name)=>{const id=b.enemies[i].monsterId;actioned.add(id);(actions[id]??={})[name]=(actions[id]?.[name]??0)+1;if(!observed.has(id))observed.set(id,new Set());observed.get(id).add(name);}});
   if(!turn||b.round>6||b.result)break;
   if(!prepareQuizAction(d,g,b))continue;
   setPending(b,{type:'redesignGuard'},{wordId:'audit-catalog'});
   const res=resolvePending(d,g,b,true);questions++;if(res.blocked)blocked++;
   for(const m of g.party)assert(Number.isFinite(m.hp)&&m.hp>=0&&Number.isFinite(m.mp)&&m.mp>=0);
   for(const e of b.enemies)for(const k of ['hp','maxHp','str','mag','def','res','spd','mp','maxMp'])assert(Number.isFinite(e[k])&&e[k]>=0,e.monsterId+' '+k+' '+e[k]);
  }
 }catch(e){errs.push(e.stack);failed++;}
 console.log(JSON.stringify({type:'formation',...meta,seed,foes:b.enemies.map(e=>e.monsterId),declaredHere,declaredNamesHere,actions,questions,round:b.round,outcome:b.result,blocked,steps,errors:errs}));
}
const desired=only.size?only:ids;
console.log(JSON.stringify({type:'summary',catalogIds:ids.size,sourceCoverage:source.size,formations:picked.length,desired:desired.size,tested:[...desired].filter(id=>tested.has(id)).length,activeWithAnnouncedAction:[...desired].filter(id=>actioned.has(id)).length,withoutAction:[...desired].filter(id=>!actioned.has(id)),failed,declaredNames:[...declared.values()].reduce((s,v)=>s+v.size,0),declaredObserved:[...declared].reduce((s,[id,names])=>s+[...names].filter(n=>observed.get(id)?.has(n)).length,0),observedNames:[...observed.values()].reduce((s,v)=>s+v.size,0),scope:'fixed public equipment +3 test fixtures, guard-only 6-round cap, legal source formations, not natural acquisition/difficulty/all conditions coverage'}));
if(failed)process.exitCode=1;
