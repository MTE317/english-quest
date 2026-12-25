import {grantFixtureArenaJobs} from './job-arena/fixtures.mjs';
// 個別コンセプト改訂前後の小標本・同一seed比較。正式な難易度査定ではない。
// node game/verification/enemy-concepts-pilot.mjs [seeds=4]
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {loadLiveData} from './difficulty-design/live-data.mjs';
import {fixture,profiles,spec,prepareBenchmarkEnemies} from './star-winrate/measure.mjs';
import {makeEnemy,createBattle,nextTurn,prepareQuizAction,actionOptions,setPending,resolvePending,targetKind} from '../js/battle.js';
import {activeWorldEnemyCombatRules} from '../js/dungeon.js';
import {applyEnemyConcepts} from '../js/enemy-concepts.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {JOB_ARENA_TIERS} from '../js/arena-jobs.js';
import {chooseAction,rngFor} from '../../sim/balance.mjs';

const n=Number(process.argv[2]??4);
const stagesToRun=process.argv[3]?[process.argv[3]]:['S0','S2'];
assert(stagesToRun.every(x=>['S0','S2'].includes(x)));
assert(Number.isInteger(n)&&n>0);
const path=new URL('../../docs/design/enemy-multi-action-concepts-20261216/',import.meta.url);
const review=JSON.parse(readFileSync(new URL('../enemy-action-counts-20261215/review.json',path),'utf8'));
const ledger=JSON.parse(readFileSync(new URL('ledger.json',path),'utf8'));
const decisions=new Map(ledger.rows.map(r=>[r.id,r]));
const baselineCounts=Object.fromEntries(ledger.rows.filter(r=>r.previousCount>1).map(r=>[r.id,r.previousCount]));
const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);
const d=encounterStatsForRun(live,pin), rules=activeWorldEnemyCombatRules(d);
const hash=s=>[...s].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261);
const cache=new Map();
function template(star,stage,arena){
  const key=[star,stage,arena].join(':');
  if(!cache.has(key)){
    const p=profiles.find(p=>p.star===star&&p.id===stage);
    assert(p,'fixture missing '+key);
    const {game}=fixture(d,p,{supplies:'shop'});
    if(arena)for(const tier of JOB_ARENA_TIERS.slice(0,star-1))grantFixtureArenaJobs(d,game,tier.id);
    cache.set(key,game);
  }
  return structuredClone(cache.get(key));
}
function run(row,stage,proposed,seed){
  const c=row.representative;
  const star=c.arena?row.stars[0]:d.dungeons.get(c.dungeonId).rank;
  const g=template(star,stage,c.arena);
  const enemies=c.ids.map(id=>{
    const e=makeEnemy(d,id,{dungeonId:c.dungeonId,boss:c.bossId===id});
    if(c.bountyId===id){e.bounty=true;e.boss=false;}
    if(!proposed)e.actionCount=baselineCounts[id]??1;
    return e;
  });
  const combat={...rules,enemyConceptRevision:proposed?rules.enemyConceptRevision:0,dungeonId:c.dungeonId,floor:c.floor};
  const foes=prepareBenchmarkEnemies(enemies,c.arena?null:combat);
  if(c.arena)applyEnemyConcepts(combat,foes);
  const b=createBattle(d,g,{enemies:foes,seed,canFlee:false,firstBattle:true});
  const answer=rngFor(seed^0x5f3759df);
  let questions=0,steps=0,enemyActions=0;
  while(!b.result&&steps++<1500&&questions<400){
    if(!nextTurn(d,g,b,{onEnemyAction:()=>enemyActions++}))break;
    if(!prepareQuizAction(d,g,b))continue;
    const i=b.turn.i,o=actionOptions(d,g,b,i);
    let action=chooseAction(d,g,b,o,{supportAware:true});
    if(b.enemies.some(e=>e.redesignCharge?.round===b.round&&e.redesignCharge.targets.includes(i)))action={type:'redesignGuard'};
    else if(o.ultimate&&!o.ultimate.reason&&o.ultimate.skill.kind==='attack'&&['attack','skill'].includes(action.type)){
      const u={type:'skill',skillId:o.ultimate.skill.id,target:b.enemies.findIndex(e=>e.hp>0)};
      if(['enemy','enemies'].includes(targetKind(d,u,g.party[i],b)))action=u;
    }
    setPending(b,action,{wordId:'multi-action-pilot'});
    resolvePending(d,g,b,answer()<spec.accuracy);questions++;
  }
  return {win:b.result==='win',timeout:!['win','lose'].includes(b.result),rounds:b.round,questions,enemyActions,ko:g.party.filter(m=>m.hp<=0).length};
}
function metrics(rows){
  return {n:rows.length,wins:rows.filter(x=>x.win).length,timeouts:rows.filter(x=>x.timeout).length,
    ...Object.fromEntries(['rounds','questions','enemyActions','ko'].map(k=>[k,Math.round(rows.reduce((v,x)=>v+x[k],0)/rows.length*100)/100]))};
}

const rows=[];const candidates=review.rows.filter(r=>decisions.has(r.id));
for (const [index,row] of candidates.entries()){
  const stages={};
  for(const stage of stagesToRun){
    const baseline=[],proposed=[];
    for(let k=0;k<n;k++){
      const seed=hash([row.id,stage,k].join(':'));
      baseline.push(run(row,stage,false,seed));
      proposed.push(run(row,stage,true,seed));
    }
    stages[stage]={baseline:metrics(baseline),candidate:metrics(proposed),winToLoss:baseline.filter((x,i)=>x.win&&!proposed[i].win).length,lossToWin:baseline.filter((x,i)=>!x.win&&proposed[i].win).length};
  }
  rows.push({id:row.id,grade:row.grade,candidate:decisions.get(row.id).actionCount,stages});
  if((index+1)%5===0||index+1===candidates.length)console.error('pilot '+(index+1)+'/'+candidates.length);
}
const summary={nPerStageArm:n,candidates:rows.length,simulations:rows.length*2*stagesToRun.length*n,accuracy:spec.accuracy,
  stages:Object.fromEntries(stagesToRun.map(stage=>[stage,Object.fromEntries(['baseline','candidate'].map(key=>[key,{
    wins:rows.reduce((sum,r)=>sum+r.stages[stage][key].wins,0),
    n:rows.reduce((sum,r)=>sum+r.stages[stage][key].n,0),
    timeouts:rows.reduce((sum,r)=>sum+r.stages[stage][key].timeouts,0),
  }]))]))};
writeFileSync(new URL('pilot.json',path),JSON.stringify({status:'exploratory comparison of pre-change and branch implementation / spoilers',summary,rows},null,2)+'\n');
console.log(JSON.stringify(summary,null,2));
