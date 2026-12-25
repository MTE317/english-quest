import {grantFixtureArenaJobs,markFixtureArenaGate} from '../job-arena/fixtures.mjs';
// Paired STEP6 expeditions and arena job rewards. All runtime changes are process-local.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { expedition, legalRoute, readSnapshots } from '../difficulty-step5/replay.mjs';
import { runBattle, seedFor } from '../difficulty-step5/replay-combat.mjs';
import { JOB_ARENA_TIERS, arenaCanChallenge, grantArenaJobs } from '../../js/arena-jobs.js';
import { createBattle, makeEnemy } from '../../js/battle.js';
import { assertExpeditionWeight } from '../../js/equipment-weight.js';
import { horizonAllowance } from '../../js/horizon-skill-refresh.js';
import { recoverTownParty } from '../../js/town-recovery.js';
import { availableJobs } from '../../js/growth.js';

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: { counts:{type:'string'}, seeds:{type:'string',default:'8'}, salt:{type:'string',default:'6780601'},
    accuracy:{type:'string',default:'80'}, limit:{type:'string',default:'3'}, mode:{type:'string',default:'both'}, focus:{type:'boolean',default:false}, 'include-focused-optional':{type:'boolean',default:false} },
});
assert(positionals.length, 'Pass STEP5 snapshot JSONL/GZ files');
const num=(s,label)=>{const n=Number(s);assert(Number.isSafeInteger(n)&&n>=1,label);return n;};
const n=num(args.seeds,'seeds'),salt=num(args.salt,'salt'),limit=num(args.limit,'limit');
const accuracies=args.accuracy.split(',').map(x=>num(x,'accuracy'));
assert(accuracies.every(x=>x<=100));
assert(['both','arena','route'].includes(args.mode));
const live=await loadLiveData();
const review=JSON.parse(readFileSync(new URL('../../../docs/design/enemy-action-counts-20261215/review.json',import.meta.url)));
let counts;
if(args.counts)counts=JSON.parse(readFileSync(args.counts,'utf8'));
else {
  counts=Object.fromEntries(review.rows.filter(r=>r.candidate>1).map(r=>[r.id,r.candidate]));
}
assert(counts&&!Array.isArray(counts)&&typeof counts==='object');
for(const [id,count] of Object.entries(counts))assert(live.monsters.has(id)&&Number.isInteger(count)&&count>=1&&count<=4);
const baseline={...live,balance:{...live.balance,enemy_action_counts:{}}};
const candidate={...live,balance:{...live.balance,enemy_action_counts:counts}};
const source=positionals.flatMap(readSnapshots).filter(p=>!p.diary&&p.game.party.length===6);
const groups=new Map();
for(const p of source){
  const key=[p.star,p.stage,p.profile,p.composition??'balanced'].join(':');
  if(!groups.has(key))groups.set(key,[]);
  const group=groups.get(key);
  if(group.length<limit&&!group.some(q=>q.partySeed===p.partySeed))group.push(p);
}
const snapshots=[...groups.values()].flat();
const focused=new Set(review.rows.filter(r=>(counts[r.id]??1)>1).map(r=>r.representative?.dungeonId).filter(Boolean));
const sites=live.worldRoutes.nodes.filter(s=>!s.pending&&live.dungeonFloors.some(f=>f.dungeonId===s.id));
function arena(data,p,tier,seed,accuracy){
  const g=structuredClone(p.game);
  // Prerequisites are seeded as prior clears solely to isolate each tier; never grant its own jobs before combat.
  for(const prior of JOB_ARENA_TIERS.slice(0,tier.rank-1))grantFixtureArenaJobs(data,g,prior.id);
  markFixtureArenaGate(g,tier.id);
  assert(arenaCanChallenge(g,tier.id));
  const legal=new Set(availableJobs(data,g).map(x=>x.id));
  if(g.party.some(m=>!legal.has(m.job)))return {unobserved:true,reason:'snapshot jobs unavailable in this tier'};
  if(g.jobArenaClears?.[tier.id])return {unobserved:true,reason:'snapshot already cleared this tier'};
  try { assertExpeditionWeight(data,g,null); }
  catch { return {unobserved:true,reason:'snapshot gear exceeds current arena admission limits'}; }
  recoverTownParty(data,g);
  const enemy=makeEnemy(data,tier.enemyId,{lv:tier.recommendedLevel,boss:true});
  const b=createBattle(data,g,{enemies:[enemy],seed,canFlee:false,horizonMpBudget:horizonAllowance(data,g)});
  const r=runBattle(data,g,b,seed,accuracy/100,p.profile);
  const unlocked=r.outcome==='win'?grantArenaJobs(data,g,tier.id):[];
  if(r.outcome==='win'){
    assert.equal(g.jobArenaClears[tier.id],1);
    assert.deepEqual(grantArenaJobs(data,g,tier.id),[]);
  } else assert(!g.jobArenaClears?.[tier.id]);
  return {...r,unlocked:unlocked.length};
}
function compact(o){
  const keys=['unobserved','reason','outcome','traversed','wiped','returned','bossReached','bossWon','midbossReached','midbossWon','bountyAttempts','bountyWins','bossEntryHp','bossEntryMp','battles','questions','rounds','hpSpent','mpSpent','itemsUsed','alchemyUsed','itemCounts','endingKnockouts','unlocked'];
  return Object.fromEntries(keys.filter(key=>key in o).map(key=>[key,o[key]]));
}
for(const [index,p] of snapshots.entries()){
  const same=sites.filter(s=>s.rank===p.star&&(!args.focus||focused.has(s.id)));
  const best=same.find(s=>s.id===p.siteId);
  const fallback=args.mode==='arena'?null:same.find(s=>s.id!==p.siteId&&s.bossId&&legalRoute(live,p.game,s));
  const reachable=args.mode==='arena'?[]:[...new Set([best,fallback,...same.filter(s=>s.bossId||(args.focus&&args['include-focused-optional']))])].filter(s=>s&&legalRoute(live,p.game,s)).slice(0,2);
  for(const accuracy of accuracies) for(let k=0;k<n;k++){
    const seed=seedFor(salt,p.star,p.stage,p.partySeed,index,k);
    const core={star:p.star,stage:p.stage,partySeed:p.partySeed,profile:p.profile,composition:p.composition??'balanced',accuracy,seed};
    if(args.mode!=='arena')for(const site of reachable){
      const path=legalRoute(live,p.game,site), encountered=new Set();
      const run=(data,overrides)=>expedition(data,p,site,seed,accuracy,{route:path,diagnostic:{before({battle}){
        for(const e of battle.enemies){
          encountered.add(e.monsterId);
          assert.equal(e.actionCount??1,overrides[e.monsterId]??1,'expected native action-count override');
        }
      }}});
      const a=run(baseline,{}), b=run(candidate,counts);
      console.log(JSON.stringify({...core,mode:'route',site:site.id,observedExposure:[...encountered].some(id=>(counts[id]??1)>1),baseline:compact(a),candidate:compact(b)}));
    }
    if(args.mode!=='route'){
      const tier=JOB_ARENA_TIERS[p.star-1];
      if(!tier)continue;
      const a=arena(baseline,p,tier,seed,accuracy),b=arena(candidate,p,tier,seed,accuracy);
      console.log(JSON.stringify({...core,mode:'arena',tier:tier.rank,observedExposure:(counts[tier.enemyId]??1)>1,baseline:compact(a),candidate:compact(b)}));
    }
  }
}
