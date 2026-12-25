import {grantFixtureArenaJobs} from '../job-arena/fixtures.mjs';
// Run on the production branch, no experimental patches or runtime flags.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {fixture,profiles,spec,formations,prepareBenchmarkEnemies,makeFixtureGear} from '../star-winrate/measure.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {chooseAction,rngFor} from '../../../sim/balance.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeEnemy,createBattle,allyStatusChance,enemyStatusChance,actionOptions,prepareQuizAction,nextTurn,resolvePending,setPending,targetKind,curedBy,rand,battleStats,finishBattle,canAct,enemyCanAct} from '../../js/battle.js';
import {canEquip,affixSum,maxHp,maxMp,gearDef} from '../../js/character.js';
import {definitionForInstance} from '../../js/individual-equipment.js';
import {commonAffixV2Candidates,affixV2CommonBasis,affixV2Sample,effectFamily} from '../../js/affix-rulebook-v2.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';
import {activeWorldEnemyCombatRules} from '../../js/dungeon.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
import {applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {equipmentWeight} from '../../js/equipment-weight.js';
import {reassessEnemyProfile, statusBaseRateFor, STATUS_URGENCY} from '../../js/status-balance.js';
import {skillCureStatuses} from '../../js/skill-cure-targets.js';
const [mode='battleB',out='live-results.json',shardArg='0',shardsArg='1',nArg='2']=process.argv.slice(2);
const [shard,shards,n]=[shardArg,shardsArg,nArg].map(Number);
const requestedAccuracy=process.env.STATUS_ACCURACY == null ? .8 : Number(process.env.STATUS_ACCURACY) / 100;
assert(requestedAccuracy>0&&requestedAccuracy<=1);
const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);
const d=encounterStatsForRun(live,pin),rules=activeWorldEnemyCombatRules(d);
spec.jobs=defaultPartySpecs(d).map(m=>m.job);
const ids=[...d.statusEffects.keys()];
const fixtures=new Map();
function profile(star,stage=2){return profiles.find(x=>x.star===star&&x.stage===stage)}
function baseGame(star,stage=2){const key=star+':'+stage;if(!fixtures.has(key))fixtures.set(key,fixture(d,profile(star,stage),{supplies:'shop'}).game);return structuredClone(fixtures.get(key));}
function heal(g){for(const m of g.party){m.hp=maxHp(d,m);m.mp=maxMp(d,m);m.persist=[];m.persistState={};}}
const sourceDefs=new Map();
function defs(star){if(!sourceDefs.has(star))sourceDefs.set(star,[...new Map(Array.from({length:star},(_,i)=>dropRefreshPool(d,i+1).flatMap(x=>x.defs)).flat().map(x=>[x.id,x])).values()]);return sourceDefs.get(star);}
function replaceAffix(member, gear, key, pos=.75){
 if(!gear?.affixes||!Object.keys(gear.affixes).length)return false;
 const def=definitionForInstance(d,gear);
 const row=commonAffixV2Candidates(d,def).find(x=>x.id===key);
 if(!row||!row.numeric)return false;
 const family=effectFamily(key),existing=Object.keys(gear.affixes);
 const old=existing.find(k=>effectFamily(k)===family)??existing.find(k=>!['STATUS_RATE','DOT_POWER','STATUS_RES','ALL_STATUS_RES'].includes(effectFamily(k)))??existing[0];
 if(old===key)return true;
 if(old==null)return false;
 const basis=affixV2CommonBasis(d,def,row,'common'),v=affixV2Sample(basis,()=>pos,d.balance.loot_refresh.affixMultiplier);
 delete gear.affixes[old];delete gear.affixOrigins[old];if(gear.affixPositions)delete gear.affixPositions[old];
 gear.affixes[key]=v;gear.affixOrigins[key]='common';if(basis.max>basis.min)(gear.affixPositions??={})[key]=pos;
 return true;
}
function specialized(g,star,id,kind,all=false){
 const ms=all?g.party:[g.party[0]];
 let changes=0,fixedIds=[];
 for(const m of ms){
  if(kind==='plain'){
   for(const gear of Object.values(m.equip))if(gear){gear.affixes={};gear.affixOrigins={};gear.affixPositions={};}continue;
  }
  if(['resist','fixedOnly','enchantOnly','allResist'].includes(kind)){
   const key=kind==='allResist'?'ALL_STATUS_RES':'STATUS_RES:'+id;
   const candidates=['enchantOnly','allResist'].includes(kind)?[]:defs(star).filter(x=>x.slot==='accessory'&&(x.intrinsicEffects?.[key]??x.fixedEffects?.[key]??0)>0).sort((a,b)=>b.star-a.star);
   const slot='accessory1',before=m.equip[slot];
   m.equip[slot]=null;
   for(const def of candidates){
    // Same-star or lower, common quality, actual issued definition, no additional random effects.
    const gear=makeFixtureGear(d,g,m,def,0,0,profile(star,2),seedFor('fixed',star,id,m.id,def.id));
    if(gear&&canEquip(d,m,slot,gear).ok){m.equip[slot]=gear;fixedIds.push(def.id);changes++;break;}
   }
   if(!m.equip[slot])m.equip[slot]=before;
   if(kind!=='fixedOnly')for(const slot of ['head','body','arm','accessory2'])if(replaceAffix(m,m.equip[slot],key))changes++;
  }else if(kind==='inflict'){
   for(const slot of ['weapon','cloak','accessory1','accessory2'])if(replaceAffix(m,m.equip[slot], 'STATUS_RATE:'+id))changes++;
   if(['poison','toxic','burn','bleed'].includes(id))for(const slot of ['accessory1','accessory2'])if(replaceAffix(m,m.equip[slot], 'DOT_POWER:'+id))changes++;
  }
  assert(equipmentWeight(d,m)?.ok!==false,'overweight fixture');
 }
 heal(g);
 return {changes,fixedIds};
}
const normalSite=d.worldRoutes.nodes.find(x=>x.rank===3&&!x.pending&&d.dungeonFloors.some(f=>f.dungeonId===x.id&&f.worldEncounter?.formation));
const normal=formations(d,normalSite,1).normal[0];assert(normal);
const probeFoes=prepareBenchmarkEnemies(normal.foes,{...rules,dungeonId:normalSite.id,floor:normal.floor});
const freshBattle=(g,seed,foes=probeFoes)=>createBattle(d,g,{enemies:structuredClone(foes),seed,firstBattle:true,canFlee:false});
function draws(p,seed,N=4000){const state={rng:seed};let hits=0;for(let k=0;k<N;k++)hits+=Number(rand(state)<p);return hits/N;}
const skillCures=skill=>skill ? skillCureStatuses(d,skill) : [];
const itemCures=item=>item?.effect==='cure_status';
function urgentCure(g,b,opts){
 const score=STATUS_URGENCY;
 const candidates=[];
 for(const [i,m] of g.party.entries())if(m.hp>0)for(const id of Object.keys(b.allies[i].statuses)){
  const st=d.statusEffects.get(id);if(!st)continue;
  for(const o of opts.skills.filter(x=>!x.reason&&!x.allyTargetReasons?.[i])){
   if(!skillCures(o.skill).some(s=>s.id===id))continue;
   const a={type:'skill',skillId:o.skill.id,target:i};
   const kind=targetKind(d,a,g.party[b.turn.i],b);
   if(!['ally','allies','self'].includes(kind)||kind==='self'&&b.turn.i!==i)continue;
   candidates.push({score:score[id]+2,action:a});
  }
  for(const o of opts.items.filter(x=>!x.reason&&x.item.effect==='cure_status'&&!x.allyTargetReasons?.[i]))if(curedBy(st,o.item.name))candidates.push({score:score[id],action:{type:'item',itemId:o.item.id,target:i}});
 }
 return candidates.sort((a,b)=>b.score-a.score)[0]?.action;
}
function battleRun(g,foes,seed,acc,{cure=true,initial=null}={}){
 const b=freshBattle(g,seed,foes),answers=rngFor(seed^0x5f3759df);
 const hpStart=g.party.reduce((s,m)=>s+maxHp(d,m),0),hp0=g.party.reduce((s,m)=>s+m.hp,0);
 if(initial){
  const {side,id}=initial,st=d.statusEffects.get(id),target=side==='ally'?b.allies[0]:b.enemies[0];
  target.statuses[id]={turns:st.turns,n:1,actor:side==='ally'?0:1,potency:1};
 }
 let questions=0,blocked=0,enemyActions=0,cureActions=0,hpLoss=0,ko=0,allyApplications=0,enemyApplications=0;
 const blacklist=new Set(), observations={ally:{},enemy:{}};
 function sample(statuses,prior,side){
  for(const [id,state] of Object.entries(statuses))if(!prior[id]||prior[id].turns<state.turns){
   const stats=observations[side][id]??={arrivals:0,refreshes:0,initialTurnSum:0};
   stats[prior[id]?'refreshes':'arrivals']++;stats.initialTurnSum+=state.turns??0;
  }
 }
 let successfulCureLogs=0;
 Object.defineProperty(b.log,'push',{value:function(...lines){
  successfulCureLogs+=lines.filter(line=>line.endsWith('の状態異常が治った')).length;
  return Array.prototype.push.apply(this,lines);
 }});
 function observe(fn){
  const hp=g.party.map(m=>m.hp),oldA=b.allies.map(x=>structuredClone(x.statuses)),oldE=b.enemies.map(x=>structuredClone(x.statuses));
  const r=fn();
  for(const [i,m] of g.party.entries()){hpLoss+=Math.max(0,hp[i]-m.hp);ko+=Number(hp[i]>0&&m.hp<=0);allyApplications+=Object.keys(b.allies[i].statuses).filter(x=>!oldA[i][x]).length;sample(b.allies[i].statuses,oldA[i],'ally');}
  for(const [i,e] of b.enemies.entries()){enemyApplications+=Object.keys(e.statuses).filter(x=>!oldE[i][x]).length;sample(e.statuses,oldE[i],'enemy');}
  return r;
 }
 for(let ticks=0;!b.result&&ticks<1200&&questions<240;ticks++){
  if(!observe(()=>nextTurn(d,g,b,{onEnemyAction:()=>enemyActions++})))break;
  if(!observe(()=>prepareQuizAction(d,g,b)))continue;
  const i=b.turn.i,raw=actionOptions(d,g,b,i);
  const opts={...raw,skills:raw.skills.filter(x=>!blacklist.has(i+':'+x.skill.id)&&!x.itemChoices?.length&&!x.civicItems?.length&&!x.natureChoices?.length&&(cure||!skillCures(x.skill).length)),items:cure?raw.items:raw.items.filter(x=>!itemCures(x.item))};
  let a=(cure?urgentCure(g,b,opts):null)??chooseAction(d,g,b,opts,{supportAware:true});
  if(a.type==='skill'){
   const o=opts.skills.find(x=>x.skill.id===a.skillId);
   if(o?.elements?.length&&!o.elements.includes(a.element))a={...a,element:o.elements[0]};
   if(!o||o.reason)a={type:'attack',target:b.enemies.findIndex(x=>x.hp>0&&!x.statuses.petrify)};
  }
  if(['skill','item','attack','landing'].includes(a.type)&&targetKind(d,a,g.party[i],b)==='enemy'&&!(b.enemies[a.target]?.hp>0))a={...a,target:b.enemies.findIndex(x=>x.hp>0&&!x.statuses.petrify)};
  if(b.enemies.some(e=>e.redesignCharge?.round===b.round&&e.redesignCharge.targets.includes(i))&&a.type==='attack')a={type:'redesignGuard'};
  const isCure=a.type==='skill'&&skillCures(opts.skills.find(o=>o.skill.id===a.skillId)?.skill??d.skills.get(a.skillId)).length>0||a.type==='item'&&itemCures(d.items.get(a.itemId));
  assert(cure||!isCure,'A cure action leaked into the no-cure policy');
  setPending(b,a,{wordId:'status-lab'});
  const r=observe(()=>resolvePending(d,g,b,answers()<acc));questions++;
  if(r?.blocked){blocked++;if(a.type==='skill')blacklist.add(i+':'+a.skillId);else throw Error('Blocked: '+r.blocked);}
  else if(isCure)cureActions++;
 }
 const hpEnd=g.party.reduce((s,m)=>s+m.hp,0);
 const outcome=b.result==='win'?'win':b.result==='lose'?'loss':'timeout';
 const result={outcome,questions,rounds:b.round,blocked,enemyActions,cureActions,hpLossPct:100*hpLoss/hpStart,hpEndPct:100*hpEnd/hpStart,ko,allyApplications,enemyApplications,successfulCureLogs,observations,carry:Object.keys(b.allies.flatMap(a=>Object.keys(a.statuses))).length};
 if(outcome==='win')finishBattle(d,g,b);
 return result;
}
const rows=[];
if(mode==='battleB'||mode==='allSites'||mode==='earlyCure'){
 const scenarios=[];
 // Deterministic native normal + fixed encounter per active star, prioritizing a site with meaningful ailments.
 for(let star=1;star<=(mode==='earlyCure'?3:7);star++){
  const nodes=d.worldRoutes.nodes.filter(x=>x.rank===star&&!x.pending);
  const pools=nodes.map(node=>({node,pools:formations(d,node,2,17)}));
  for(const role of ['normal','boss']){
   const entries=pools.flatMap(({node,pools})=>(pools[role]??[]).map(f=>({node,f,foes:prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor})})));
   const score=x=>x.foes.reduce((sum,e)=>sum+(e.skillProfile?.skills??[]).reduce((n,s)=>n+(s.ailments?.length??Number(Boolean(s.status))),0),0);
   const selected=entries.sort((a,b)=>score(b)-score(a));
   if(mode==='allSites'||mode==='earlyCure'){for(const node of nodes){const pick=selected.find(e=>e.node.id===node.id);if(pick)scenarios.push({star,role,foes:pick.foes,site:node.id});}}
   else if(selected[0])scenarios.push({star,role,foes:selected[0].foes,site:selected[0].node.id});
  }
 }
 if(mode!=='earlyCure')for(const t of JOB_ARENA_TIERS){
  const e=makeEnemy(d,t.enemyId,{lv:t.recommendedLevel,boss:true});applyEnemyConcepts({enemyConceptRevision:1},[e]);scenarios.push({star:t.rank,role:'arena',foes:[e],site:t.id});
 }
 for(const [idx,s] of scenarios.entries())if(idx%shards===shard){
  // Select most common authored ailment for a targeted build, no future RNG.
  const tally={};for(const e of s.foes)reassessEnemyProfile(e,d.monsters.get(e.monsterId)?.rank);
  for(const e of s.foes)for(const a of (e.skillProfile?.skills??[]).flatMap(x=>x.ailments??(x.status?[{id:x.status,rate:x.statusRate}]:[])))tally[a.id]=(tally[a.id]??0)+a.rate;
  const id=Object.keys(tally).filter(x=>ids.includes(x)).sort((a,b)=>tally[b]-tally[a])[0]??'poison';
  for(const kit of (mode==='earlyCure'?['standard']:mode==='allSites'?['standard','resist']:['standard','resist','stun']))for(const accuracy of (mode==='earlyCure'?[requestedAccuracy]:mode==='allSites'?[.8,.95]:[.8]))for(let j=0;j<n;j++){
   const g0=baseGame(s.star,s.role==='arena'?3:2);if(s.role==='arena')for(const prior of JOB_ARENA_TIERS.slice(0,s.star-1))grantFixtureArenaJobs(d,g0,prior.id);
   const setup=specialized(g0,s.star,kit==='inflict'?'poison':kit==='stun'?'stun':id,kit==='stun'?'inflict':kit,true);
   const seed=seedFor('native',s.site,s.role,j,accuracy);
   for(const cure of (mode==='earlyCure'?[true,false]:[true])){const g=structuredClone(g0);
    rows.push({star:s.star,role:s.role,site:s.site,kit,accuracy,seed,arm:'implementedB',id,setup,cure,...battleRun(g,s.foes,seed,accuracy,{cure})});
   }
  }
 }
}else if(mode==='bossstress'){
 const entries=d.worldRoutes.nodes.filter(x=>x.rank===3&&!x.pending).flatMap(node=>formations(d,node,1,13).boss.map(f=>({node,f,foes:prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor})})));
 const selected=entries.sort((a,b)=>b.foes.reduce((n,e)=>n+e.maxHp,0)-a.foes.reduce((n,e)=>n+e.maxHp,0))[0];
 assert(selected);
 for(const [idx,id] of ids.entries())if(idx%shards===shard)for(const cure of [true,false])for(let j=0;j<n;j++){
  const seed=seedFor('bossstress',id,j),g=baseGame(3,2);
  rows.push({id,side:'ally',cure,seed,arm:'implementedB',site:selected.node.id,...battleRun(g,selected.foes,seed,requestedAccuracy,{cure,initial:{id,side:'ally'}})});
 }
}else if(mode==='rates'){
 for(const [idx,id] of ids.entries())if(idx%shards===shard)for(const star of [3,7])for(const kit of ['standard','fixedOnly','enchantOnly','allResist','resist','inflict']){
  const g=baseGame(star),setup=specialized(g,star,id,kit),b=freshBattle(g,seedFor('rates',id,kit,star));
  const m=g.party[0],e=b.enemies[0];
  const st=d.statusEffects.get(id),base=statusBaseRateFor(d,id,.40);
  const ally=allyStatusChance(d,g,b,0,id,base);
  const gearRate=(affixSum(m,'STATUS_RATE',d)+affixSum(m,'STATUS_RATE:'+id,d))/100;
  const control=['skip_until_hit','skip_once','skip_chance','petrify','random_target','charm'].includes(st.kind);
  for(const boss of [false,true]){
   e.boss=boss;e.statusAffinity={};e.statusHits={};e.controlGuardUntil=0;
   const enemy=enemyStatusChance(d,e,b.round,id,base*(1+Math.min(1,gearRate)),control);
   rows.push({id,star,kit,boss,setup,ally,enemy,gearRate,drawAlly:draws(ally,seedFor('ally',id,kit),4000),drawEnemy:draws(enemy,seedFor('enemy',id,kit),4000)});
  }
 }
}else if(mode==='stress'){
 for(const [idx,id] of ids.entries())if(idx%shards===shard)for(const side of ['ally','enemy'])for(const cure of [true,false])for(let j=0;j<n;j++){
  const seed=seedFor('stress',id,side,j);
  const g=baseGame(3);
  rows.push({id,side,cure,seed,arm:'implementedB',...battleRun(g,probeFoes,seed,.8,{cure,initial:{id,side}})});
 }
}else if(mode==='jobs'){
 const baseline=[...spec.jobs];
 const jobOptions=d.worldRoutes.nodes.filter(x=>x.rank===7&&!x.pending).flatMap(node=>formations(d,node,1,17).boss.map(f=>({node,f,foes:prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor})})));
 const jobFoes=jobOptions.sort((a,b)=>b.foes.reduce((n,e)=>n+e.maxHp,0)-a.foes.reduce((n,e)=>n+e.maxHp,0))[0];
 assert(jobFoes);
 for(const [idx,job] of d.jobs.entries())if(idx%shards===shard){
  spec.jobs=[job.id,...baseline.slice(1)];
  fixtures.clear();
  const g=baseGame(7,3);
  assert(g.party[0].job===job.id,job.id);
  const setup=specialized(g,7,'paralysis','resist');
  for(let j=0;j<n;j++){
   const seed=seedFor('job',job.id,j);
   rows.push({job:job.id,setup,seed,star:7,site:jobFoes.node.id,...battleRun(structuredClone(g),jobFoes.foes,seed,.8)});
  }
 }
}else throw Error('unknown mode');
writeFileSync(out,JSON.stringify({mode,shard,shards,n,jobs:spec.jobs,rows},null,2));
console.log(mode,shard,rows.length);
