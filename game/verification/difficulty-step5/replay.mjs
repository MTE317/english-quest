// STEP5 verification. Clone observed campaign saves, never rewrite them or the public rules.
import assert from 'node:assert/strict';
import { readFileSync, createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { formations,prepareBenchmarkEnemies } from '../star-winrate/measure.mjs';
import { MemoryStorage } from '../../tests/helpers.js';
import { GameSession } from '../../js/save.js';
import { maxHp, maxMp } from '../../js/character.js';
import { createBattle } from '../../js/battle.js';
import { horizonAllowance } from '../../js/horizon-skill-refresh.js';
import { afterBattle, activeWorldEnemyCombatRules, chooseWorldBounty, continueRun, enterWorldFrontier, flushPendingLoot, returnItems,
  returnToTown, startNextBattle, startRun, travelWorldExit } from '../../js/dungeon.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../../js/encounter-stat-preview.js';
import { dropRefreshRole } from '../../js/drop-refresh.js';
import { currentSeasonId, exitChoices, worldEntries, worldNode, worldDataForRun } from '../../js/world-journey.js';
import { seedFor, runBattle, emptyCost, consumeCost, combinedCost, useInterBattleItems, remaining } from './replay-combat.mjs';

const matchClasses={normal:'normal',strong:'elite',midboss:'midboss',boss:'boss',bounty:'bounty'};
const roles=Object.keys(matchClasses);
const numeric=(str)=>(str??'').split(',').filter(Boolean).map(Number);
const capStar=x=>Number.isSafeInteger(x)&&x>=1&&x<=7;
const maxBattle=(p)=>p.game.party.length===6&&p.game.party.every(m=>Number.isInteger(m.lv)&&m.lv>0);
export function readSnapshots(path) {
  const bytes=readFileSync(path),body=(bytes[0]===31&&bytes[1]===139?gunzipSync(bytes):bytes).toString().trim();
  const json=body.startsWith('[')?JSON.parse(body):body.split('\n').filter(Boolean).map(line=>JSON.parse(line));
  assert(Array.isArray(json)&&json.length,'snapshot file is empty');
  for(const p of json) assert(capStar(p.star)&&/^S[0-4]$/.test(p.stage)&&p.game&&maxBattle(p)&&p.partySeed!=null,
    'invalid or non-restorable reference: '+JSON.stringify({star:p.star,stage:p.stage,partySeed:p.partySeed}));
  return json;
}

export function strongestRole(data,enemies) {
  return matchClasses[roles[Math.max(...enemies.map(e=>roles.indexOf(dropRefreshRole(data,e))))]]??'normal';
}
function fullParty(data,g) {
  for(const m of g.party) {
    m.persist=[];m.persistState={};m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  return g;
}
function meta(snapshot,node,seed,accuracy) {
  return {star:node.rank,stage:snapshot.stage,profile:snapshot.profile??'standard',composition:snapshot.composition??'balanced',
    partySeed:snapshot.partySeed,partyId:snapshot.id??[snapshot.profile,snapshot.composition,snapshot.diary,snapshot.source?.route,snapshot.partySeed,snapshot.stage,snapshot.star,snapshot.metrics?.battles??null].join(':'),
    reference:snapshot.reference??snapshot.source?.reference??null,route:[snapshot.source?.route,snapshot.source?.arrivalClass].filter(Boolean).join(':')||null,
    sampleSource:[snapshot.replayCohort,snapshot.source?.prep?'supplemental-trained':snapshot.source?.kind].filter(Boolean).join(':')||null,
    countermeasure:snapshot.source?.qualifiers?.prepared?.length?'available-prepared-items':'no-verified-prepared-items',
    diary:Boolean(snapshot.diary),
    seed,accuracy,siteId:node.id,siteName:node.name};
}

export function standalone(data,snapshot,node,formation,role,seed,accuracy,combat=activeWorldEnemyCombatRules(data),{publishedNewBattle=false}={}){
  const g=fullParty(data,structuredClone(snapshot.game));
  const foes=prepareBenchmarkEnemies(formation.foes,{...combat,dungeonId:node.id,floor:formation.floor});
  const b=createBattle(data,g,{enemies:foes,seed,firstBattle:true,canFlee:false,
    ...(publishedNewBattle?{horizonMpBudget:horizonAllowance(data,g)??null}:{})});
  const obs=runBattle(data,g,b,seed,accuracy/100,snapshot.profile);
  return {...meta(snapshot,node,seed,accuracy),mode:'battle',enemyClass:matchClasses[role],classSource:role,
    enemyIds:foes.map(e=>e.monsterId),eliteIds:foes.map(e=>e.eliteId??null),floor:formation.floor,
    encounterSeed:formation.seed,season:formation.season,...obs};
}

const routeCost=node=>node.battles??1;
// Routes may traverse a newly discovered legitimate stone, but never unlock using an artificial flag.
export function legalRoute(data,g,target) {
  const season=currentSeasonId(data,{day:(g.day??1)+data.worldRoutes.expeditionDays});
  const queue=(g.worldJourney?.stones??[]).flatMap(stone=>worldEntries(data,g,stone).map(node=>
    ({stone,path:[{key:node.key,node}],cost:routeCost(node)})));
  // Only newly fulfilled exit predicates can distinguish two arrivals.
  // Enumerating full visited sets was exponential on cyclic large maps, even
  // when a target was season-locked. Positive costs prevent same-state loops.
  const gates=new Set(data.worldRoutes.nodes.flatMap(node=>node.exits.flatMap(edge=>
    (edge.clears??[]).map(id=>worldNode(data,id)?.id??id))).filter(id=>!(g.cleared?.[id]>0)));
  const best=new Map();
  while (queue.length) {
    queue.sort((a,b)=>a.cost-b.cost||a.path.length-b.path.length);
    const p=queue.shift(), here=p.path.at(-1).node;
    if (here.id===target.id) return {...p,season};
    const clears=Object.fromEntries(p.path.filter(x=>gates.has(x.node.id)).map(x=>[x.node.id,1]));
    // Normally current node matters; prerequisite-completion paths may reach the same key with different clears.
    const key=here.key+':'+Object.keys(clears).sort().join(',');
    if((best.get(key)??Infinity)<=p.cost)continue;
    best.set(key,p.cost);
    for(const exit of exitChoices(data,g,{dungeonId:here.id,bossDefeated:Boolean(here.bossId),worldClears:clears},season)) {
      if(!exit.open||exit.town)continue;
      const dest=worldNode(data,exit.to);
      if(dest) {
        queue.push({...p,path:[...p.path,{key:dest.key,node:dest,direction:exit.direction}],cost:p.cost+routeCost(dest)});
      } else {
        const stone=data.worldRoutes.stones.find(x=>x.id===exit.to);
        if(!stone) continue;
        const scoped={...g,worldJourney:{...g.worldJourney,stones:[...new Set([...g.worldJourney.stones,stone.id])]}};
        for(const node of worldEntries(data,scoped,stone.id)) {
          queue.push({...p,path:[...p.path,{key:node.key,node,direction:exit.direction,frontier:stone.id}],cost:p.cost+routeCost(node)});
        }
      }
    }
  }
  return null;
}

export function expedition(data,snapshot,node,seed,accuracy,{maxBattles=80,route=undefined,challengeTargetBounty=false,diagnostic=null}={}){
  const g=structuredClone(snapshot.game);
  g.gold=snapshot.goldSpendable??g.gold; // unsettled expedition payout is not spendable in town
  const path=route===undefined?legalRoute(data,g,node):route;
  if(!path)return {unobserved:true,reason:'no legal route from saved unlocks in native departure season'};
  const fee=data.worldRoutes.expeditionFee;
  if(g.gold<fee)return {unobserved:true,reason:'native expedition fee exceeds saved gold'};
  const session=new GameSession({storage:new MemoryStorage(),now:()=>seed});
  diagnostic?.prepareTown?.(g,fee);
  assert.equal(session.startNew(g),true,'native save could not initialize from snapshot');
  startRun(data,session,{dungeonId:path.path[0].node.id,worldStoneId:path.stone,stoneId:'00',quizState:{asked:0},seed});
  const reportTown=(reason)=>diagnostic?.settled?.({reason, game:session.game, run:session.run});
  const returnMeasured=(...args)=>{
    diagnostic?.beforeSettlement?.({reason:'return',game:session.game,run:session.run});
    const result=returnToTown(...args);
    reportTown('return');
    return result;
  };
  const cost=emptyCost(),profile=snapshot.profile??'standard';
  let encounters=0,rounds=0,questions=0,correct=0,outcome=null,siteReached=false,bossReached=false,bossWon=false,bossEntry=null,
      initialDamagePct=null,at=0,ending=remaining(data,session.game),targetBattles=0,midbossReached=false,midbossWon=false;
  const seen=new Set(),enemyIds=new Set();
  let bountyOffers=0,bountyAttempts=0,bountyWins=0;
  const fixed=data.dungeonFloors.filter(r=>r.dungeonId===node.id&&r.lastBattleIsBoss).map(r=>r.worldFixedEncounter?.boss??node.bossId).filter(Boolean);
  const bossPresent=fixed.some(monsterId=>dropRefreshRole(data,{monsterId,boss:true})==='boss');
  const midbossPresent=fixed.some(monsterId=>dropRefreshRole(data,{monsterId,boss:true})==='midboss');
  let season=session.run.worldSeason;
  while(session.run&&encounters<maxBattles) {
    const run=session.run, current=run.dungeonId, here=current===node.id;
    siteReached ||= here;
    if(run.state==='loot'){flushPendingLoot(data,session);continue;}
    if(run.state==='return_point'){continueRun(session);continue;}
    if(run.state==='cleared'){
      if(here){returnMeasured(data,session);outcome='clear';break;}
      const next=path.path[++at];
      assert(next,'legal approach path ended before target');
      const options=exitChoices(data,session.game,run,season);
      if(!options.some(e=>e.open&&e.direction===next.direction)){
        returnMeasured(data,session);outcome='return';break;
      }
      travelWorldExit(data,session,next.direction,run.worldVisit);
      if(next.frontier)enterWorldFrontier(data,session,next.node.id,session.run.worldVisit);
      assert.equal(session.run.dungeonId,next.node.id,'native path advanced to the wrong site');
      continue;
    }
    assert.equal(run.state,'ready','unexpected native expedition state');
    if(encounters>0) {
      useInterBattleItems(data,session.game,profile,cost,maxHp);
      const feather=returnItems(data,session.game,run)[0];
      const down=session.game.party.filter(m=>m.hp<=0||m.persist?.includes('petrify')).length;
      if(feather&&down>=3&&run.backpack.gear.length>=3){
        const before={...session.game.items};returnMeasured(data,session,feather);
        consumeCost(data,cost,before,session.game.items);outcome='return';break;
      }
    }
    startNextBattle(data,session);
    const opt=session.run.bountyEncounter;
    if(session.run.state==='bounty_choice'){
      if(here)bountyOffers++;
      chooseWorldBounty(data,session,here&&challengeTargetBounty?'challenge':'skip',opt.instanceId);
    }
    const battle=session.run.battle, role=strongestRole(data,battle.enemies), runData=worldDataForRun(data,session.run);
    const targetBoss=here&&role==='boss', targetBounty=here&&role==='bounty';
    if(targetBounty)bountyAttempts++;
    if(here){
      targetBattles++;
      seen.add(role);
      for(const e of battle.enemies)enemyIds.add(e.monsterId);
      if(role==='midboss')midbossReached=true;
      if(targetBoss){bossReached=true;bossEntry??=remaining(runData,session.game,battle);}
    }
    const battleAnswerSeed=seedFor(seed,encounters,current);
    const context=diagnostic?{data:runData,game:session.game,battle,run:session.run,here,role,encounters,battleAnswerSeed}:null;
    const battleOptions=diagnostic?.before?.(context);
    const obs=runBattle(runData,session.game,battle,battleAnswerSeed,accuracy/100,profile,battleOptions);
    diagnostic?.after?.(context,obs);
    encounters++;questions+=obs.questions;correct+=obs.correct;rounds+=obs.rounds;
    combinedCost(cost,obs);
    ending={hp:obs.hpAfter,mp:obs.mpAfter,hpMax:obs.hpMax,mpMax:obs.mpMax,down:obs.endingKnockouts};
    if(here)initialDamagePct??=obs.initialDamagePct;
    if(targetBoss&&obs.outcome==='win')bossWon=true;
    if(targetBounty&&obs.outcome==='win')bountyWins++;
    if(here&&role==='midboss'&&obs.outcome==='win')midbossWon=true;
    if(obs.outcome==='timeout'){outcome='timeout';break;}
    session.run.quiz.asked=questions;
    if(battle.result==='lose')diagnostic?.beforeSettlement?.({reason:'wipe',game:session.game,run:session.run});
    const done=afterBattle(data,session);
    diagnostic?.settledBattle?.({game:session.game,run:session.run,result:done,context});
    if(done.result==='lose')reportTown('wipe');
    if(done.result==='lose'){outcome='wipe';break;}
    if(done.result==='fled'){
      const feather=returnItems(data,session.game,session.run)[0];
      if(feather){const before={...session.game.items};returnMeasured(data,session,feather);consumeCost(data,cost,before,session.game.items);}
      outcome='return';break;
    }
  }
  if(!outcome&&session.run?.state==='cleared'&&session.run.dungeonId===node.id){returnMeasured(data,session);outcome='clear';}
  return {...meta(snapshot,node,seed,accuracy),mode:'expedition',enemyClass:null,enemyIds:[...enemyIds],classes:[...seen],
    season,siteReached,bossPresent,bossReached,bossWon,midbossPresent,midbossReached,midbossWon,bountyOffers,bountyAttempts,bountyWins,
    traversed:outcome==='clear',wiped:outcome==='wipe',returned:outcome==='return'||outcome==='clear',
    bossEntryHp:bossEntry?.hp??null,bossEntryMp:bossEntry?.mp??null,
    outcome:outcome??'timeout',path:path.path.map(x=>x.node.id),battles:encounters,targetBattles,rounds,questions,correct,
    initialDamagePct,hpAfter:ending.hp,hpMax:ending.hpMax,mpAfter:ending.mp,mpMax:ending.mpMax,
    hpRemainingPct:ending.hpMax?100*ending.hp/ending.hpMax:null,mpRemainingPct:ending.mpMax?100*ending.mp/ending.mpMax:null,endingKnockouts:ending.down,
    ...cost};
}

async function write(stream,value){
  if(!stream.write(JSON.stringify(value)+'\n'))await once(stream,'drain');
}
async function main() {
  const {values:v,positionals}=parseArgs({allowPositionals:true,options:{out:{type:'string'},
    stars:{type:'string',default:'1,2,3,4,5,6,7'}, sites:{type:'string'}, stages:{type:'string'}, cohort:{type:'string'},
    profiles:{type:'string'}, compositions:{type:'string'}, diary:{type:'string',default:'both'},
    accuracy:{type:'string',default:'80'},mode:{type:'string',default:'both'},
    seeds:{type:'string',default:'12'}, 'route-seeds':{type:'string'}, 'shard-index':{type:'string',default:'0'},
    'shard-count':{type:'string',default:'1'}, 'max-route-battles':{type:'string',default:'80'},'published-new-battle':{type:'boolean',default:false}
  }});
  assert.equal(positionals.length,1,'Pass one .jsonl/.jsonl.gz snapshot file');
  assert(v.out,'Supply --out <rows.jsonl>');
  assert(['battle','expedition','both'].includes(v.mode),'invalid mode');
  assert(['both','true','false'].includes(v.diary),'invalid diary filter');
  const valid=v=>Number.isInteger(v)&&v>0;
  const seedCount=Number(v.seeds), routeCount=Number(v['route-seeds']??v.seeds),maxBattles=Number(v['max-route-battles']);
  const shard=Number(v['shard-index']), shards=Number(v['shard-count']);
  assert(valid(seedCount)&&valid(routeCount)&&valid(maxBattles)&&valid(shards)&&Number.isInteger(shard)&&shard>=0&&shard<shards);
  const stars=numeric(v.stars), accuracies=numeric(v.accuracy);
  assert(stars.length&&stars.every(capStar)&&accuracies.length&&accuracies.every(x=>[60,65,80,95,100].includes(x)));
  const include=(group,name)=>!group||group.split(',').includes(name);
  const snapshots=readSnapshots(positionals[0]).filter(s=>stars.includes(s.star)&&include(v.stages,s.stage)&&
    include(v.profiles,s.profile)&&include(v.compositions,s.composition)&&
    (v.diary==='both'||String(Boolean(s.diary))===v.diary)).map(s=>({...s,replayCohort:v.cohort}));
  assert(snapshots.length,'No requested snapshots available');
  const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);
  const data=encounterStatsForRun(live,pin),rules=activeWorldEnemyCombatRules(live);
  const sites=live.worldRoutes.nodes.filter(n=>stars.includes(n.rank)&&!n.pending&&include(v.sites,n.id)&&
    live.dungeonFloors.some(row=>row.dungeonId===n.id));
  assert(sites.length,'No requested published sites available');
  const output=createWriteStream(v.out), coverage=createWriteStream(v.out+'.coverage.jsonl');
  let task=0,rows=0,skipped=0;
  const cached=new Map();
  for(const p of snapshots)for(const site of sites.filter(s=>s.rank===p.star)){
    const spendable=p.goldSpendable??p.game.gold;
    if(task++%shards!==shard)continue;
    if(process.env.EQ5_TRACE==='1')console.error(JSON.stringify({task,site:site.id,stage:p.stage,seed:p.partySeed,mode:v.mode,cohort:v.cohort,rows}));
    let pools=null,route=null;
    if(v.mode!=='expedition'){
      if(!cached.has(site.id))cached.set(site.id,formations(data,site,seedCount,0));
      pools=cached.get(site.id);
      for(const role of roles)if(!pools[role].length){
        skipped++;await write(coverage,{...meta(p,site,null,null),mode:'battle',enemyClass:matchClasses[role],reason:'no authored/rolled encounter of this class in the current published site'});
      }
    }
    if(v.mode!=='battle') {
      route=legalRoute(live,p.game,site);
      if(!route||spendable<live.worldRoutes.expeditionFee){
        skipped++;await write(coverage,{...meta(p,site,null,null),mode:'expedition',reason:route?'native expedition fee exceeds saved gold':'no legal route from saved unlocks in native departure season'});
      }
    }
    for(const accuracy of accuracies) {
      if (pools)for(const role of roles)for(const [i,formation] of pools[role].entries()){
        // Battle seeds are paired across accuracy/S-stage and compositions, without reusing the encounter RNG stream.
        const seed=seedFor(site.id,'single',role,i);
        await write(output,standalone(data,p,site,formation,role,seed,accuracy,rules,{publishedNewBattle:v['published-new-battle']}));rows++;
      }
      if(route&&spendable>=live.worldRoutes.expeditionFee)for(let i=0;i<routeCount;i++){
        const seed=seedFor(site.id,'route',i);
        await write(output,expedition(live,p,site,seed,accuracy,{maxBattles,route}));rows++;
      }
    }
  }
  for(const f of [output,coverage]){f.end();await once(f,'finish');}
  console.error(JSON.stringify({snapshots:snapshots.length,sites:sites.length,shard,shards,rows,skipped,enemyStatRevisions:pin.enemyStatRevisions??{}}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
