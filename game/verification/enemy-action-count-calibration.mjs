import {grantFixtureArenaJobs} from './job-arena/fixtures.mjs';
// Seed-paired comparisons. Neither arm rewrites a production file.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {loadLiveData} from './difficulty-design/live-data.mjs';
import {fixture,profiles,prepareBenchmarkEnemies} from './star-winrate/measure.mjs';
import {runBattle,seedFor} from './difficulty-step5/replay-combat.mjs';
import {target,wilson} from './difficulty-step5/report.mjs';
import {makeEnemy,createBattle} from '../js/battle.js';
import {maxHp,maxMp} from '../js/character.js';
import {activeWorldEnemyCombatRules} from '../js/dungeon.js';
import {pinEnemyStatPreview,encounterStatsForRun} from '../js/encounter-stat-preview.js';
import {JOB_ARENA_TIERS} from '../js/arena-jobs.js';
import {availableJobs} from '../js/growth.js';
const [indexArg='0',shardsArg='1',iterationsArg='4',salt='screen',...sources]=process.argv.slice(2);
const [index,shards,iterations]=[indexArg,shardsArg,iterationsArg].map(Number);
assert([index,shards,iterations].every(Number.isInteger)&&index>=0&&index<shards&&iterations>0);
const path=new URL('../../docs/design/enemy-action-counts-20261215/',import.meta.url);
const {rows}=JSON.parse(readFileSync(new URL('review.json',path)));
const pilot=JSON.parse(readFileSync(new URL('pilot.json',path)));
const priority=new Set(pilot.rows.filter(r=>Object.values(r.stages).some(s=>s.candidate.wins<s.baseline.wins)).map(r=>r.id));
const live=await loadLiveData(),pin={}; pinEnemyStatPreview(live,pin);
const d=encounterStatsForRun(live,pin), rules=activeWorldEnemyCombatRules(d);
const state=new Map(), fixtures=new Map();
const stats=['questions','rounds','hpSpent','mpSpent','initialDamagePct','itemsUsed','knockouts','incapacitations','enemyActions'];
function ingest(s){
  if(!s?.game?.party||s.game.party.length!==6||s.diary||!/^S[0-4]$/.test(s.stage))return;
  const key=[s.star,s.stage].join(':'), pool=state.get(key)??new Map();
  const id=[s.profile,s.composition??'balanced',s.partySeed].join(':');
  if(!pool.has(id))pool.set(id,s);
  state.set(key,pool);
}
for(const file of sources){
  const bytes=readFileSync(file), content=(file.endsWith('.gz')?gunzipSync(bytes):bytes).toString().trim();
  if(!content)continue;
  const records=content.startsWith('[')?JSON.parse(content):content.split('\n').map(l=>JSON.parse(l));
  for(const record of records){
    if(record?.game)ingest(record);
    else if(record.step5Snapshots)for(const sample of Object.values(record.step5Snapshots).flat(Infinity))ingest(sample);
    else if(record.rows)for(const s of record.rows)ingest(s);
  }
}
function parties(star,stage,arena){
  const key=[star,stage].join(':');
  const legal=game=>game.party.every(m=>availableJobs(d,game).some(j=>j.id===m.job));
  const real=[...(state.get(key)?.values()??[])].filter(s=>legal(s.game)).sort((a,b)=>(a.composition??'balanced').localeCompare(b.composition??'balanced')||a.partySeed-b.partySeed);
  const comp=[...new Set(real.map(s=>s.composition??'balanced'))];
  const natural=comp.flatMap(c=>real.filter(s=>(s.composition??'balanced')===c).slice(0,2));
  if(natural.length&&!arena)return natural;
  if(!fixtures.has(key+arena)){
    const p=profiles.find(p=>p.star===star&&p.id===stage);
    const {game}=fixture(d,p,{supplies:'shop'});
    if(arena)for(const tier of JOB_ARENA_TIERS.slice(0,star-1))grantFixtureArenaJobs(d,game,tier.id);
    assert(legal(game),'fixture contains locked job');
    fixtures.set(key+arena,{game,profile:'standard',composition:'balanced',partySeed:null,fixture:true});
  }
  return [...natural,fixtures.get(key+arena)];
}
function run(row,c,party,count,seed,accuracy){
  const tier=c.arena?JOB_ARENA_TIERS.find(t=>t.enemyId===row.id):null;
  const game=structuredClone(party.game);
  for(const m of game.party){m.persist=[];m.persistState={};m.hp=maxHp(d,m);m.mp=maxMp(d,m);}
  const enemies=c.ids.map(id=>{
    const e=makeEnemy(d,id,{dungeonId:c.dungeonId,boss:c.bossId===id,...(tier?{lv:tier.recommendedLevel}:{})});
    if(c.bountyId===id){e.bounty=true;e.boss=false;}
    if(id===row.id)e.actionCount=count;
    return e;
  });
  const foes=prepareBenchmarkEnemies(enemies,c.arena?null:{...rules,dungeonId:c.dungeonId,floor:c.floor});
  const b=createBattle(d,game,{enemies:foes,seed,canFlee:false,firstBattle:true});
  return runBattle(d,game,b,seed,accuracy,party.profile,{maxQuestions:400});
}
const selected=rows.filter(r=>r.candidate>1).sort((a,b)=>Number(priority.has(b.id))-Number(priority.has(a.id))||a.id.localeCompare(b.id));
for(const [position,row] of selected.entries()){
  if (position%shards!==index)continue;
  const c=row.representative,star=c.arena?row.stars[0]:d.dungeons.get(c.dungeonId).rank;
  const role=({strong:'elite',midboss:'midboss',regionalBoss:'boss',optionalBoss:'boss',bounty:'bounty',arena:'boss'})[row.grade];
  const records=[];
  for(const stage of ['S0','S1','S2','S3','S4'])for(const accuracy of [.65,.8,.95]){
    for(const [p,party] of parties(star,stage,c.arena).entries()){
      const n=iterations*(priority.has(row.id)?2:1), variants=Array.from({length:row.candidate},(_,i)=>i+1);
      const totals=variants.map(count=>({count,n,wins:0,timeouts:0,winToLoss:0,lossToWin:0,...Object.fromEntries(stats.map(k=>[k,0]))}));
      for(let k=0;k<n;k++){
        const seed=seedFor('enemy-action-calibration',salt,row.id,stage,p,k);
        const baseline=run(row,c,party,1,seed,accuracy);
        for(const t of totals){
          const a=t.count===1?baseline:run(row,c,party,t.count,seed,accuracy);
          t.wins+=Number(a.outcome==='win');t.timeouts+=Number(a.outcome==='timeout');
          t.winToLoss+=Number(baseline.outcome==='win'&&a.outcome==='loss');
          t.lossToWin+=Number(baseline.outcome==='loss'&&a.outcome==='win');
          for(const key of stats)t[key]+=a[key]??0;
        }
      }
      for(const t of totals)t.ci95=wilson(t.wins,t.n);
      records.push({stage,accuracy,party:p,composition:party.composition??'balanced',partySeed:party.partySeed,
        fixture:Boolean(party.fixture),target:c.arena?null:target(star,stage,role),totals});
    }
  }
  console.log(JSON.stringify({id:row.id,star,role,arena:c.arena,candidate:row.candidate,priority:priority.has(row.id),records}));
}
