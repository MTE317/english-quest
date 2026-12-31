// Targeted, real continuation from an earned checkpoint: never import a gate
// or victory from another run. Try legally reachable missing arena-gate sites,
// then enter the arena using the returned assets of the *same* successful run.
// Distinct from an independent natural campaign or unrestricted win rate.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {loadPublicAdventureData} from '../difficulty-design/live-data.mjs';
import {currentBaseline,readEarnedCheckpoint,openArenaFixture,arenaInventory,measureNativeArena} from './earned-arena.mjs';
import {JOB_ARENA_TIERS,arenaGateStatus,inheritanceCanChallenge} from '../../js/arena-jobs.js';
import {worldEntries,worldDataForRun} from '../../js/world-journey.js';
import {itemShopStock,buyItem} from '../../js/town.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown} from '../../js/dungeon.js';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';

const print=x=>console.log(JSON.stringify(x));
function buySupplies(data,g,star){
  const initialGold=g.gold;
  // Spend only actual earned money; retain at least half. Use owned potions
  // of every grade for already met quantities, and do not conjure any items.
  const budget=Math.floor(initialGold*.5);
  const targets={heal_hp:5,heal_mp:7,revive_pct:3},purchases=[];
  for(const [effect,n] of Object.entries(targets)){
    const owned=Object.entries(g.items).reduce((sum,[id,count])=>sum+(data.items.get(id)?.effect===effect?count:0),0);
    const item=itemShopStock(data,g).filter(x=>x.item.effect===effect&&x.item.shopRank<=star)
      .sort((a,b)=>b.item.value-a.item.value||a.price-b.price||a.item.id.localeCompare(b.item.id))[0];
    if(!item)continue;
    const count=Math.min(Math.max(0,n-owned),Math.floor((budget-(initialGold-g.gold))/item.price));
    if(count>0){
      const before=g.gold,bought=buyItem(data,g,item.item.id,count);
      purchases.push({id:item.item.id,bought,cost:before-g.gold});
    }
  }
  assert(g.gold>=initialGold-budget);
  return purchases;
}
async function main(path){
  assert(path,'BASE_SHA=<earned-source-commit> node earned-arena-gate-route.mjs checkpoint.json');
  const baseline=currentBaseline(process.env.BASE_SHA);
  const c=readEarnedCheckpoint(path,baseline.baselineSHA),{data,catalog}=await loadPublicAdventureData(),lex=catalog.lexicon;
  const missing=JOB_ARENA_TIERS.find(t=>!arenaGateStatus(c.row.game,t.id).bossDefeated);
  assert(missing,'no gate-site gap; use plain earned-arena runner');
  const parentGate=JOB_ARENA_TIERS.map(t=>[t.id,arenaGateStatus(c.row.game,t.id)]);
  const candidates=c.row.game.worldJourney.stones.flatMap(stone=>worldEntries(data,c.row.game,stone).map(node=>({stone,node})))
    .filter(({node})=>missing.gateSites.some(g=>g.siteId===node.id))
    .sort((a,b)=>a.node.rank-b.node.rank||a.node.id.localeCompare(b.node.id));
  const accuracy=Number(process.env.ARENA_ACCURACY??.8);
  const draws=Number(process.env.GATE_TRIALS??1),retries=Number(process.env.ARENA_RETRIES??2),repeatFinal=process.env.ARENA_REPEAT_FINAL==='1';
  assert(accuracy>0&&accuracy<=1&&Number.isInteger(draws)&&draws>=1&&draws<=5&&Number.isInteger(retries)&&retries>=1&&retries<=3);
  const runnerHash=createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url)))
    .update(readFileSync(new URL('./earned-arena.mjs',import.meta.url)))
    .update(readFileSync(new URL('../step2-simulation/replay-combat.mjs',import.meta.url))).digest('hex');
  print({type:'gate-route-manifest',...baseline,runnerHash,source:c.source,parentGate,missing:missing.id,
    candidates:candidates.map(e=>e.node.id),accuracy,draws,retries,repeatFinal,scope:'targeted earned branch; first actual gate win only, no injected progression'});
  let returned=null,branch=null;
  outer:for(const {node,stone} of candidates)for(let trial=0;trial<draws;trial++){
    const f=openArenaFixture(data,lex,c),s=f.session,purchases=buySupplies(data,s.game,node.rank);
    const before=arenaInventory(s.game),seed=seedFor('earned-gate-route',c.source.sha256,node.id,trial);
    recoverTownParty(data,s.game);
    assert(s.save());startRun(data,s,{dungeonId:node.id,worldStoneId:stone,stoneId:'00',seed,quizState:{}});
    let outcome='unresolved',attempt=0,answers=0;const records=[];
    for(let guard=0;s.run&&guard<400;guard++){
      const run=s.run;
      if(run.state==='cleared'){returnToTown(data,s);outcome='clear';break;}
      if(run.state==='loot'||run.pendingLoot?.length){flushPendingLoot(data,s);continue;}
      if(run.state==='return_point'){continueRun(s);continue;}
      if(run.state==='bounty_choice'){chooseWorldBounty(data,s,'skip',run.bountyEncounter.instanceId);continue;}
      assert.equal(run.state,'ready');
      if(!run.battle&&attempt)autoRecover(data,s.game,{useItems:true,maxSteps:60});
      if(!run.battle)startNextBattle(data,s);
      if(s.run.state==='bounty_choice')continue;
      const b=s.run.battle,bd=worldDataForRun(data,s.run);assert(b&&f.words.length);
      // Reuse actual reviewed words from the source without extending its
      // learning history or asserting actual new learning data. Neutral XP
      // learning factor; independent answer correctness draws as in STEP4.
      const m=runBattle(bd,s.game,b,seedFor(seed,attempt++),accuracy,'advanced',{maxQuestions:400,
        beforeResolve:()=>{b.pending.question.wordId=f.words[answers++%f.words.length].id;}});
      records.push({floor:run.floor,index:run.battleIndex,...m});
      if(m.outcome==='timeout'){outcome='timeout';break;}
      assert(s.save());const r=afterBattle(data,s);
      if(m.outcome!=='win'){outcome=m.outcome;break;}
      assert.equal(r.result,'win');
    }
    if(outcome==='clear')assert(!s.run&&arenaGateStatus(s.game,missing.id).bossDefeated,'native site victory did not open required gate');
    const row={type:'gate-route',site:node.id,trial,seed,outcome,purchases,before,after:s.run?null:arenaInventory(s.game),
      battles:records,questions:answers,gate:arenaGateStatus(s.game,missing.id)};
    print(row);
    if(outcome==='clear'){returned=f;branch={site:node.id,trial,seed,questions:answers,afterHash:createHash('sha256').update(JSON.stringify(row.after)).digest('hex')};break outer;}
  }
  if(!returned){print({type:'gate-route-unavailable',tier:missing.id,reason:'no legally reachable gate-site expedition won'});return;}
  returned.source={...returned.source,kind:'earned-targeted-route-branch',targetedGateVictory:branch};
  for(const tier of JOB_ARENA_TIERS){
    if(!inheritanceCanChallenge(returned.session.game,tier.id)){
      print({type:'gate-route-unavailable',tier:tier.id,reason:'actual prerequisite unavailable',gate:arenaGateStatus(returned.session.game,tier.id)});break;
    }
    let win=false;
    for(let retry=0;retry<retries;retry++){
      const row=measureNativeArena(data,returned,tier,seedFor('earned-gate-chain',c.source.sha256,branch.seed,tier.id,retry),accuracy,{mode:'advanced'});
      print({...row,retry,branch:branch.site});
      if(row.outcome==='win'){win=true;break;}
    }
    if(!win)break;
    if(repeatFinal&&tier.rank===JOB_ARENA_TIERS.length){
      const purchases=buySupplies(data,returned.session.game,tier.rank);
      assert(returned.session.save());
      print({type:'gate-route-repeat-preparation',tier:tier.id,purchases,gold:returned.session.game.gold,jobCount:returned.session.game.unlockedJobs.length});
      const row=measureNativeArena(data,returned,tier,seedFor('earned-gate-repeat',c.source.sha256,branch.seed,tier.id),accuracy,{mode:'advanced'});
      if(row.outcome==='win')assert.deepEqual(row.unlocked,[]);
      print({...row,repeat:true,branch:branch.site});
    }
  }
}
await main(process.argv[2]);
