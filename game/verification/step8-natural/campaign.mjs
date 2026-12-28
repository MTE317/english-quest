// STEP8: current public game functions, no injected levels, equipment, resources, discoveries or job rights.
// The policy may use full map topology to pick a legal route; exploration itself must be earned.
import assert from 'node:assert/strict';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {SingleWriterLearningStore} from './single-writer.mjs';
import {loadLiveData,loadLiveLearning} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {worldEntries,worldNode,worldDataForRun,exitChoices} from '../../js/world-journey.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,travelWorldExit,chooseWorldBounty,returnItems} from '../../js/dungeon.js';
import {runBattle,seedFor,useInterBattleItems,emptyCost} from '../difficulty-step5/replay-combat.mjs';
import {rngFor} from '../../../sim/balance.mjs';
import {maxHp,maxMp,equipRecommended,equipmentRequiredLevel} from '../../js/character.js';
import {jobSkills,learnBlock,learnAndEquipSkill,upgradeSkillBlock,upgradeSkill,changeJobAndRecommend,jobChangeFee} from '../../js/growth.js';
import {availableStones} from '../../js/workshop-materials.js';
import {enhanceQuote,enhance,dismantle,canBrew,brew,promotionQuote,promoteGearRarity,reforgeQuote,reforge} from '../legacy-adventure-v3/workshop.js';
import {QUALITY_CRYSTALS,PROMOTION_CRYSTAL_ID} from '../../js/rarity-items.js';
import {RARITY_FIRST_IDS} from '../../js/rarity-first.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {recoverTownParty} from '../../js/town-recovery.js';
import {buyItem,itemShopStock,sellGear} from '../../js/town.js';
import {buyGuildHabitat,habitatPrice,hasGuildHabitat,guildHabitatOffers} from '../../js/guild-habitat.js';
import {claimHabitatReward,habitatRewardState} from '../../js/guild-habitat-rewards.js';
import {JOB_ARENA_TIERS,JOB_ARENA_VERSION,JOB_ARENA_BOSS_VERSION,INHERITANCE_GATE_VERSION,inheritanceCanChallenge,settleJobArenaVictory} from '../../js/arena-jobs.js';
import {CHAMPION_TIERS,CHAMPION_ARENA_VERSION,championCanChallenge,settleChampionVictory} from '../../js/arena-champions.js';
import {activeEnemyConceptRevision,applyEnemyConcepts} from '../../js/enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from '../../js/enemy-action-order.js';
import {createBattle,makeEnemy,finishBattle} from '../../js/battle.js';
import {recordMonsterDefeats} from '../../js/monster-knowledge.js';
import {horizonAllowance} from '../../js/horizon-skill-refresh.js';
import {activeOnHitStacking} from '../../js/on-hit-status.js';
import {assertExpeditionWeight} from '../../js/equipment-weight.js';
import {jobMaterials} from '../../js/job-materials.js';
import {ALCHEMY_TIERS,COMBAT_INCENSE_SLOTS} from '../../js/alchemy-v2.js';
import {LearningStore} from '../../js/storage.js';
import {Scheduler} from '../../js/srs.js';
import {QuestionPicker} from '../../js/picker.js';
import {arenaReviewWords} from '../../js/study.js';

const data=await loadLiveData();
const lex=(await loadLiveLearning()).lexicon;
const scheduler=new Scheduler(JSON.parse(await readFile(new URL('../../../data/srs.json',import.meta.url),'utf8')));
const seed=Number(process.env.SEED??317),accuracy=Number(process.env.ACCURACY??1);
const maxRuns=Number(process.env.MAX_RUNS??110),lastStar=Number(process.env.LAST_STAR??12);
const profile=process.env.PROFILE??'standard',incenseMode=process.env.INCENSE??'standard',recoveryMode=process.env.RECOVERY??'efficient';
assert(Number.isSafeInteger(seed)&&accuracy>=0&&accuracy<=1&&maxRuns>0&&lastStar>=1&&lastStar<=12);
const routePolicy=process.env.ROUTE_POLICY??'baseline', batchLearning=process.env.BATCH_LEARNING==='1';
const stateFile=process.env.STATE_FILE;
const config={seed,accuracy,profile,incenseMode,recoveryMode,maxRuns,routePolicy,batchLearning};
let restored=null;
if(stateFile)try{restored=JSON.parse(await readFile(stateFile,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
if(restored){assert.equal(restored.version,1);assert(maxRuns>=restored.config.maxRuns);assert.deepEqual({...restored.config,maxRuns},config);}
const gameStorage=new MemoryStorage(),learningStorage=new MemoryStorage();
if(restored){gameStorage.m=new Map(restored.gameStorage);learningStorage.m=new Map(restored.learningStorage);}
const session=new GameSession({storage:gameStorage});
if(restored)assert(session.hasSave&&!session.inDungeon,'checkpoint must be a valid town save');
else assert(session.startNew(createNewGame(data,defaultPartySpecs(data))));
const store=batchLearning?new SingleWriterLearningStore(learningStorage):new LearningStore(learningStorage);
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending), byKey=new Map(nodes.map(n=>[n.key,n]));
const stones=new Map(data.worldRoutes.stones.map(s=>[s.id,s]));
const finalBoss=n=>Boolean(n.fixedBattles?.[n.battles]?.boss&&n.bossKind!=='中ボス');
const hard=n=>Boolean(n.bossId||Object.keys(n.fixedBattles??{}).length);
// The displayed historical node.level is not the current placed-enemy level.
const enemyLevel=(n,id)=>data.encounterStatPreview?.revisions.get(n.rank+':'+data.encounterStatPreview.active[n.rank])?.get(id)?.level??data.monsters.get(id)?.fixedStats?.level??n.level;
const meanEnemyLevel=n=>avg(n.sections.flatMap(s=>Array.from({length:s.battles},()=>avg(s.pool.map(id=>enemyLevel(n,id))))).concat(Object.values(n.fixedBattles??{}).map(s=>avg(s.enemies.map(id=>enemyLevel(n,id))))));
const routeLvl=n=>routePolicy==='adaptive'?meanEnemyLevel(n):n.level;
const level=g=>Math.min(...g.party.map(m=>m.lv));
const avg=(list)=>list.reduce((a,b)=>a+b,0)/list.length;
const gearSnapshot=g=>g.party.map(m=>({job:m.job,lv:m.lv,ap:m.ap,weapon:data.equipment.get(m.equip.weapon?.id)?.star??0,enh:m.equip.weapon?.enh??0,equip:Object.values(m.equip).filter(Boolean).map(x=>({star:data.equipment.get(x.id)?.star??0,rarity:x.rarity,enh:x.enh}))}));
const count=(obj,re)=>Object.entries(obj).filter(([id])=>re.test(id)).reduce((s,[,n])=>s+n,0);
const stock=g=>({gold:g.gold,mana:count(g.storage.materials,/^mana_star_/),essence:count(g.storage.materials,/^essence_v2_/),stone:count(g.storage.materials,/^enhancement_stone_star_/),powder:g.storage.materials.enchant_powder??0,crystals:count(g.storage.materials,/^rarity_/),feather:g.items.return_feather??0});
const delta=(a,b)=>Object.fromEntries(Object.keys(a).map(k=>[k,b[k]-a[k]]));
const add=(target,source)=>{for(const [k,n] of Object.entries(source))target[k]=(target[k]??0)+n;};
const track=(row,kind,g,fn)=>{const before=stock(g),r=fn();add(row.flow[kind]??={},delta(before,stock(g)));return r;};
const failure=new Map(restored?.failure),attempts=new Map(restored?.attempts),arenaAttempts=new Map(restored?.arenaAttempts);
let {totalQuestions=0,totalCorrect=0,expeditionIndex=0,globalBattle=0}=restored??{};
const startTime=Date.UTC(2026,0,1,12); // deterministic 180 answers/day; not wall-clock player time
const clock=()=>startTime+Math.floor(totalQuestions/180)*86400000+(totalQuestions%180)*30000;
const recoveryRatio=(g)=>({hp:avg(g.party.map(m=>m.hp/maxHp(data,m))),mp:avg(g.party.map(m=>m.mp/Math.max(1,maxMp(data,m)))),alive:g.party.filter(m=>m.hp>0).length});
function planPaths(g,star){
  const lev=level(g), best=new Map(),queue=[];
  // Route planning uses the topology only, never writes visited/cleared/stones.
  const penalty=n=>n.battles+(hard(n)?4:0)+Math.max(0,routeLvl(n)-lev)*.32+Math.min(6,failure.get(n.id)??0)*2;
  const put=(key,path,cost,stoneId)=>{if((best.get(key)?.cost??Infinity)<=cost)return;const found={key,path,cost,stoneId};best.set(key,found);queue.push(found);};
  for(const s of g.worldJourney.stones) for(const n of worldEntries(data,g,s)) if(n.rank<=star) put(n.key,[n.key],penalty(n),s);
  while(queue.length){
    queue.sort((a,b)=>a.cost-b.cost||a.key.localeCompare(b.key)); const here=queue.shift();
    if(best.get(here.key)!==here)continue;
    const n=byKey.get(here.key);
    const edges=n?n.exits:(stones.get(here.key)?.entries??[]).map(to=>({to}));
    for(const e of edges){
      if(e.clears?.some(key=>!g.cleared?.[byKey.get(key)?.id??key])||e.flags?.some(key=>!g.worldFlags?.[key]))continue;
      const next=byKey.get(e.to);
      if(next&&next.rank<=star)put(next.key,[...here.path,next.key],here.cost+penalty(next),here.stoneId);
      else if(stones.has(e.to))put(e.to,[...here.path,e.to],here.cost,here.stoneId);
    }
  }
  return best;
}
function pickRoute(g,star){
  const lev=level(g), paths=planPaths(g,star);
  const entries=nodes.filter(n=>n.rank===star&&paths.has(n.key));
  if(!entries.length)return null;
  const cleared=n=>Boolean(g.cleared?.[n.id]);
  const bossDone=entries.some(n=>finalBoss(n)&&cleared(n));
  const targetLevel=star*10;
  // First explore manageable routes; attempt a level-appropriate boss periodically.
  const wantBoss=!bossDone&&(lev>=targetLevel-3||!entries.some(n=>!hard(n)));
  const score=n=>{
    const p=paths.get(n.key),fails=failure.get(n.id)??0,tries=attempts.get(n.id)??0;
    const boss=hard(n), delta=routeLvl(n)-lev;
    let s=p.cost*.45 + Math.max(0,delta)*1.25+Math.max(0,-delta-5)*.25+fails*4 + Math.min(8,tries*.30);
    if(!cleared(n))s-=4;
    if(boss&&!wantBoss)s+=lev<n.level+2?18:8;
    if(wantBoss&&finalBoss(n)&&!cleared(n))s-=20;
    if(wantBoss&&!finalBoss(n))s+=5;
    if(bossDone&&boss)s+=4;
    if(routePolicy==='adaptive'){
      // Close to zero XP, rank a new viable enemy band ahead of an easy grind.
      // Extra boss priority at higher levels offsets some previous-failure penalty.
      s-=Math.min(4,tries*.30);
      s+=Math.max(0,lev-routeLvl(n)-2)*4;
      if(wantBoss&&finalBoss(n)&&!cleared(n))s-=Math.min(18,Math.max(0,lev-(targetLevel-3))*5);
    }
    // Success at the current level is preferred to burning an entire expedition on repeated wipe.
    return s;
  };
  return entries.sort((a,b)=>score(a)-score(b)||a.id.localeCompare(b.id)).map(n=>({node:n,...paths.get(n.key)}))[0];
}
const jobPlans=[['paladin',1],['elementalist',5],['ninja',2],['strategist',4],['druid',3],['hero',0]];
const jobDone=new Set(restored?.jobDone);
function prepTown(row,star,next){
  session.transactTown(g=>{
    // Real guild rewards: claim only currently completed, not yet claimed.
    track(row,'guild',g,()=>{
      const ready=habitatRewardState(data,g).rows.filter(r=>r.complete&&!r.claimed);
      for(const r of ready)claimHabitatReward(data,g,r.key);
      row.guildClaims+=ready.length;
      if(next&&guildHabitatOffers(data,g).some(o=>o.id===next.id)&&!hasGuildHabitat(g,next.id)){
        const fee=habitatPrice(data,next.id);
        if(fee&&g.gold>fee+500&&fee<=g.gold*.35){buyGuildHabitat(data,g,next.id);row.guildBuys++;}
      }
    });
    track(row,'jobs',g,()=>{
      for(const [id,i] of jobPlans){
        const m=g.party[i];if(jobDone.has(id)||!g.unlockedJobs.includes(id))continue;
        const options=jobMaterials(data,g,m,id);
        const mana=options?.mana.find(x=>x.enough),essence=options?.essences.filter(x=>x.enough).sort((a,b)=>b.owned-a.owned)[0];
        if(!mana||!essence||g.gold<jobChangeFee(data,m,id)+500){row.jobBlocked++;continue;}
        changeJobAndRecommend(data,g,i,id,{manaId:mana.id,essenceId:essence.id});jobDone.add(id);row.jobChanges.push(id);
      }
    });
    for(const m of g.party){
      const prior=m.ap;
      const candidates=jobSkills(data,m.job,m);
      for(const s of candidates)if(!learnBlock(data,m,s)){learnAndEquipSkill(data,m,s.id);row.skillsLearned++;}
      // Raise equipped skills by at most one rank per town visit after learning.
      for(const id of [...new Set([...(m.loadout?.actions??[]),...(m.loadout?.passives??[]),...(m.loadout?.ultimate?[m.loadout.ultimate]:[])])]){
        const s=data.skills.get(id);if(s&&!upgradeSkillBlock(data,m,s)){upgradeSkill(data,m,id);row.skillUpgrades++;}
      }
      row.apSpent+=prior-m.ap;
      equipRecommended(data,g,m);
    }
    track(row,'salvage',g,()=>{
      let weaponKept=0,n=0;
      for(const gear of [...g.storage.gear].sort((a,b)=>(data.equipment.get(b.id)?.star??0)-(data.equipment.get(a.id)?.star??0))){
        const def=data.equipment.get(gear.id);
        if(!def||gear.locked||!g.party.some(m=>m.lv>=equipmentRequiredLevel(def,data)))continue;
        if(def.slot==='weapon'&&weaponKept++<10)continue;
        if(n++%3===0){sellGear(data,g,gear.uid);row.sold++;}
        else{dismantle(data,g,gear,rngFor(seedFor(seed,expeditionIndex,gear.uid)));row.dismantled++;}
      }
    });
    track(row,'shop',g,()=>{
      const shop=itemShopStock(data,g),hp=avg(g.party.map(m=>maxHp(data,m))),mp=avg(g.party.map(m=>maxMp(data,m)));
      const budget=Math.min(g.gold*.28,star<=2?3000:star*4500);let spent=0;
      const desired=[{effects:['heal_hp','heal_hp_pct'],amount:5,max:hp*.6},{effects:['heal_mp','heal_mp_pct'],amount:5,max:mp*.65},{effects:['revive_pct'],amount:2,max:100}];
      const value=(it,max)=>it.effect.endsWith('_pct')?it.value/100*max:it.value;
      for(const q of desired){
        const opts=shop.filter(x=>q.effects.includes(x.item.effect)).sort((a,b)=>Math.min(b.item.value===null?0:value(b.item,q.max),q.max)/b.price-Math.min(value(a.item,q.max),q.max)/a.price);
        let held=Object.entries(g.items).filter(([id])=>q.effects.includes(data.items.get(id)?.effect)).reduce((s,[,n])=>s+n,0);
        for(const opt of opts){
          if(held>=q.amount)break;const n=Math.min(q.amount-held,Math.floor((budget-spent)/opt.price),Math.floor((g.gold-500)/opt.price));
          if(n<=0)continue;
          const old=g.gold;held+=buyItem(data,g,opt.item.id,n);spent+=old-g.gold;
        }
      }
      if(!(g.items.return_feather>0)&&g.gold>=18000){buyItem(data,g,'return_feather',1);}
    });
    track(row,'enhance',g,()=>{
      const gear=g.party.flatMap(m=>Object.values(m.equip).filter(Boolean)).sort((a,b)=>{
        const p=x=>data.equipment.get(x.id)?.slot==='weapon'?(x.enh<3?0:2):1;return p(a)-p(b)||a.enh-b.enh;
      });
      for(const x of gear){
        const def=data.equipment.get(x.id),target=def.slot==='weapon'?5:2;
        if(def.star<Math.max(1,star-1)||x.enh>=target)continue;
        const q=enhanceQuote(data,g,x);if(!q?.unlocked)continue;
        if(g.gold<q.price+500){row.blockGold++;continue;}
        if(availableStones(g,q.stone)<q.stone.count){row.blockStone++;continue;}
        if(q.mana?.missing){row.blockMana++;continue;}
        enhance(data,g,x,rngFor(seedFor(seed,expeditionIndex,x.uid,x.enh)));row.upgrades++;
      }
      // Use earned crystals for a legal improvement, never a fabricated rarity.
      for(const m of g.party){const x=m.equip.weapon;if(!x||data.equipment.get(x.id)?.star!==star)continue;
        const q=promotionQuote(data,x);
        if(!q.reason&&(g.storage.materials[PROMOTION_CRYSTAL_ID]??0)>0){
          promoteGearRarity(data,g,x,rngFor(seedFor(seed,expeditionIndex,x.uid,'promote')));row.promotions++;
        }
        for(const [id,rarity] of Object.entries(QUALITY_CRYSTALS).reverse()){
          if(RARITY_FIRST_IDS.indexOf(rarity)<=RARITY_FIRST_IDS.indexOf(x.rarity))continue;
          const q=reforgeQuote(data,x,id);
          if(q.reason||g.gold<q.gold+1000||!Object.entries(q.materials??{}).every(([k,n])=>(g.storage.materials[k]??0)>=n))continue;
          reforge(data,g,x,rngFor(seedFor(seed,expeditionIndex,x.uid,'reforge')),id);row.reforges++;break;
        }
      }
    });
    recoverTownParty(data,g);
  });
}
function prepareIncense(row,node){
  if(incenseMode==='none')return {};
  const tier=ALCHEMY_TIERS.find(t=>t.minStar<=node.rank&&node.rank<=t.maxStar);if(!tier)return {};
  const plan={};
  session.transactTown(g=>track(row,'alchemy',g,()=>{
    const families=hard(node)?['offense','reward_gold','status_guard']:['reward_gold','reward_essence'];
    const budget=g.gold*.16;let spent=0;
    for(const family of families){
      const id=family+'_g'+tier.grade,r=data.alchemyRecipes.find(x=>x.result===id);
      if(!r)continue;
      if(!(g.items[id]>0)){
        if(!canBrew(data,g,r)||g.gold<1000||spent+(Number(r.gold??r.price??0))>budget){row.brewBlocked++;continue;}
        const old=g.gold;brew(data,g,r);spent+=old-g.gold;row.brewCount++;
      }
      const target=family==='offense'?'physical':family==='status_guard'?'継続ダメージ':undefined;
      if(Object.keys(plan).length<COMBAT_INCENSE_SLOTS.length){plan[COMBAT_INCENSE_SLOTS[Object.keys(plan).length]]={id,target};row.incense[family]=(row.incense[family]??0)+1;}
    }
  }));
  return plan;
}
function actualBattle(row,bdata,arena=false){
  const g=session.game,run=session.run,b=run.battle;
  const picker=arena?null:new QuestionPicker({lex,store,scheduler,stoneId:run.stoneId,nowMs:clock(),state:run.quiz});
  const beforeItems={...g.items};
  const kind=arena?'arena':b.encounterKind==='bounty'?'bounty':b.enemies.some(e=>e.boss&&!e.bounty)?(run.floor===worldNode(data,run.dungeonId).battles&&finalBoss(worldNode(data,run.dungeonId))?'boss':'midboss'):b.enemies.some(e=>data.monsters.get(e.monsterId)?.role==='strong')?'strong':'normal';
  const metric=row.battleKinds[kind]??={battles:0,wins:0,questions:0,winQuestions:0,lossQuestions:0,blocked:0,mp:0,hp:0,ko:0};
  let actions=0;
  globalThis.__championMemo=process.env.MEMO!=='0';
  let result;
  try{
    result=runBattle(bdata,g,b,seedFor(seed,expeditionIndex,++globalBattle),accuracy,profile,{maxQuestions:360,onAction:({correct,skillId,blocked,type})=>{
      const time=clock();let selection;
      if(arena){const i=(run.challengeQuestions??0)%run.questionPool.length;run.challengeQuestions=(run.challengeQuestions??0)+1;selection={word:lex.wordsById.get(run.questionPool[i]),reason:'practice'};}
      else selection=picker.next(time);
      assert(selection?.word,'question picker exhausted');
      store.reviewAnswer(selection.word.id,scheduler,{id:seed+':'+totalQuestions,correct,time,index:correct?0:1});
      if(picker){picker.report(selection.word.id,correct);run.quiz=picker.toState();}
      const rewards=b.learningRewards??={answers:0,total:0};
      const weights=bdata.balance.rewards?.learning_weights??{due:1.2,new:1.2,retry:1,practice:.8};
      rewards.answers++;rewards.total+=correct?(weights[selection.reason]??1):1;
      row.learningReasons[selection.reason]=(row.learningReasons[selection.reason]??0)+1;
      totalQuestions++;totalCorrect+=Number(correct);row.questions++;row.correct+=Number(correct);
      if(skillId)row.skillUse[skillId]=(row.skillUse[skillId]??0)+1;
      if(blocked)row.blockedActions++;
      actions++;
    }});
  }finally{globalThis.__championMemo=false;}
  assert.equal(actions,result.questions);
  if(batchLearning)assert(store.flush(),'learning flush');
  metric.battles++;metric.questions+=result.questions;metric.blocked+=result.blocked;metric.mp+=result.mpSpent;metric.hp+=result.hpSpent;metric.ko+=result.knockouts;
  if(result.outcome==='win'){metric.wins++;metric.winQuestions+=result.questions;}else metric.lossQuestions+=result.questions;
  for(const [id,n] of Object.entries(beforeItems))if(n>(g.items[id]??0))row.itemsUsed[id]=(row.itemsUsed[id]??0)+n-(g.items[id]??0);
  if(result.outcome==='timeout'){row.timeouts++;session.rollbackRun(g=>recoverTownParty(data,g));return {outcome:'timeout'};}
  assert(session.save(),'battle save');return result;
}
function challengeArenas(row,star){
  for(const [type,tiers] of [['jobs',JOB_ARENA_TIERS],['champion',CHAMPION_TIERS]]){
    for(const tier of tiers){
      const g=session.game,champion=type==='champion',can=champion?championCanChallenge(data,g,tier.id):inheritanceCanChallenge(g,tier.id);
      const old=arenaAttempts.get(tier.id);
      if(!can||g.jobArenaClears?.[tier.id]||g.championArenaClears?.[tier.id]||level(g)<tier.recommendedLevel||old===level(g))continue;
      const pool=arenaReviewWords(lex,store).map(w=>w.id);if(!pool.length)continue;
      arenaAttempts.set(tier.id,level(g));const before=stock(g);
      assertExpeditionWeight(data,g);recoverTownParty(data,g);
      const horizonMpBudget=horizonAllowance(data,g);
      session.enterDungeon({challenge:'arena',jobArenaVersion:JOB_ARENA_VERSION,...(champion?{championArenaVersion:CHAMPION_ARENA_VERSION}:{jobArenaBossVersion:JOB_ARENA_BOSS_VERSION,inheritanceGateVersion:INHERITANCE_GATE_VERSION}),arenaTier:tier.id,label:tier.name,questionPool:pool,stoneId:lex.wordsById.get(pool[0]).stoneId,onHitStackingGeneration:activeOnHitStacking(data),...(horizonMpBudget&&{horizonMpBudget})},run=>{pinEnemyActionCounts(data,run);run.enemyConceptRevision=activeEnemyConceptRevision(data);});
      const run=session.run,enemies=[makeEnemy(enemyActionDataForRun(data,run),tier.enemyId,{lv:tier.recommendedLevel,boss:true})];
      applyEnemyConcepts(run,enemies);
      session.setBattle(createBattle(data,session.game,{enemies,seed:seedFor(seed,tier.id,level(session.game)),canFlee:true,healingRulesGeneration:run.healingRulesGeneration??0,onHitStackingGeneration:run.onHitStackingGeneration??0,horizonMpBudget:run.horizonMpBudget??null}));
      const r=actualBattle(row,data,true);
      row.arenas.push({tier:tier.id,lv:level(session.game),outcome:r.outcome,questions:r.questions});
      if(r.outcome==='win'){
        session.endBattle((game,run)=>{finishBattle(data,game,run.battle);recordMonsterDefeats(game,run.battle.enemies);});
        if(champion)settleChampionVictory(data,session);
        else session.leaveDungeon((game,run)=>{settleJobArenaVictory(data,game,run);recoverTownParty(data,game);});
      }else if(session.run)session.rollbackRun(g=>recoverTownParty(data,g));
      add(row.flow.arena??={},delta(before,stock(session.game)));
    }
  }
}
function fieldRecovery(row){
  const g=session.game,ratios=recoveryRatio(g);
  if(recoveryMode==='efficient'&&ratios.hp>=.82&&ratios.mp>=.45&&ratios.alive===6)return;
  const beforeItems={...g.items};
  session.updateRun((_,game)=>{
    if(recoveryMode==='full')autoRecover(data,game,{useItems:true});
    else {
      // Use magic when injured, then threshold-based finite supplies; prevent
      // spending an ether after every small loss solely to fill the entire bar.
      if(ratios.hp<.82||ratios.alive<6)autoRecover(data,game,{useItems:false});
      useInterBattleItems(data,game,profile,emptyCost(),maxHp);
    }
  });
  for(const [id,n] of Object.entries(beforeItems))if(n>(session.game.items[id]??0))row.itemsUsed[id]=(row.itemsUsed[id]??0)+n-(session.game.items[id]??0);
}
function expedition(row,plan){
  const start=byKey.get(plan.path[0]);prepTown(row,row.star,start);
  const incenseSelection=prepareIncense(row,start),before=stock(session.game);
  const q0=totalQuestions,lv0=level(session.game),path=[start.id];
  expeditionIndex++;
  assert(worldEntries(data,session.game,plan.stoneId).some(n=>n.id===start.id));
  startRun(data,session,{dungeonId:start.id,worldStoneId:plan.stoneId,stoneId:'00',seed:seedFor(seed,expeditionIndex),quizState:{},incenseSelection});
  row.runs++;let pos=0,cleared=0,wipe=false,retreated=false;
  while(session.run){
    flushPendingLoot(data,session);let run=session.run,g=session.game,node=worldNode(data,run.dungeonId);
    if(run.state==='cleared'){
      cleared++;row.clears++;row.siteClears[node.id]=(row.siteClears[node.id]??0)+1;failure.set(node.id,0);
      const requested=plan.path[pos+1];
      const exits=exitChoices(data,g,run,run.worldSeason).filter(e=>e.open&&e.to);
      const freshStone=exits.find(e=>stones.has(e.to)&&!g.worldJourney.stones.includes(e.to));
      const chosen=exits.find(e=>e.to===requested)??freshStone;
      if(chosen){
        if(stones.has(chosen.to)){
          travelWorldExit(data,session,chosen.direction,run.worldVisit);
          returnToTown(data,session);break;
        }
        // Recover before the next dungeon. Save and return if a known destination can be reached on a new departure.
        const next=byKey.get(chosen.to);
        if([...g.worldJourney.stones].some(id=>worldEntries(data,g,id).some(n=>n.key===next.key))){returnToTown(data,session);break;}
        fieldRecovery(row);
        if(recoveryRatio(session.game).hp<.55||recoveryRatio(session.game).alive<4){returnToTown(data,session);break;}
        travelWorldExit(data,session,chosen.direction,session.run.worldVisit);pos++;path.push(next.id);continue;
      }
      returnToTown(data,session);break;
    }
    if(run.state==='bounty_choice'){
      const r=recoveryRatio(g),bountyLevel=routePolicy==='adaptive'?Math.max(...node.bounties.map(b=>enemyLevel(node,b.id))):node.level+3,challenge=level(g)>=bountyLevel&&r.hp>=.8&&r.mp>=.6&&r.alive===6;
      chooseWorldBounty(data,session,challenge?'challenge':'skip',run.bountyEncounter.instanceId);row.bountyOffers++;row.bounties+=Number(challenge);continue;
    }
    if(!run.battle){
      if(run.floor>1||run.battlesDone>0){
        fieldRecovery(row);
      }
      run=session.run;g=session.game;
      const r=recoveryRatio(g);
      if((r.hp<.4||r.alive<3)&&returnItems(data,g,run).includes('return_feather')){returnToTown(data,session,'return_feather');retreated=true;row.retreats++;break;}
      startNextBattle(data,session);if(!session.run.battle)continue;
    }
    const r=actualBattle(row,worldDataForRun(data,session.run));row.battles++;
    if(r.outcome==='timeout'){wipe=true;break;}
    const outcome=afterBattle(data,session);
    if(outcome.result==='win'){row.wins++;row.gross+=outcome.loot?.gold??0;}
    else if(outcome.result==='lose'){wipe=true;failure.set(node.id,(failure.get(node.id)??0)+1);break;}
  }
  if(wipe)row.wipes++;
  attempts.set(plan.node.id,(attempts.get(plan.node.id)??0)+1);
  if(wipe||retreated)failure.set(plan.node.id,(failure.get(plan.node.id)??0)+1);
  add(row.flow.expedition??={},delta(before,stock(session.game)));
  row.paths[path.join('>')]=(row.paths[path.join('>')]??0)+1;
  row.expHistory.push({path,goal:plan.node.id,cleared,wipe,retreated,questions:totalQuestions-q0,lv0,lv1:level(session.game),G:session.game.gold});
}
async function checkpoint(star,row){
  if(!stateFile)return;
  assert(!session.inDungeon,'only checkpoint at town');
  if(batchLearning)assert(store.flush());
  const saved={version:1,config,star,row,gameStorage:[...gameStorage.m],learningStorage:[...learningStorage.m],failure:[...failure],attempts:[...attempts],arenaAttempts:[...arenaAttempts],jobDone:[...jobDone],totalQuestions,totalCorrect,expeditionIndex,globalBattle};
  await writeFile(stateFile+'.tmp',JSON.stringify(saved));await rename(stateFile+'.tmp',stateFile);
}
for(let star=restored?.star??1;star<=lastStar;star++){
  const g=session.game,row=restored?.star===star&&restored.row?restored.row:{star,seed,accuracy,profile,incenseMode,recoveryMode,start:stock(g),startLevel:level(g),startStones:g.worldJourney.stones.length,runs:0,clears:0,wipes:0,retreats:0,battles:0,wins:0,questions:0,correct:0,gross:0,upgrades:0,promotions:0,reforges:0,skillsLearned:0,skillUpgrades:0,apSpent:0,jobChanges:[],jobBlocked:0,blockGold:0,blockMana:0,blockStone:0,brewCount:0,brewBlocked:0,incense:{},guildBuys:0,guildClaims:0,sold:0,dismantled:0,bountyOffers:0,bounties:0,arenas:[],blockedActions:0,timeouts:0,itemsUsed:{},battleKinds:{},skillUse:{},learningReasons:{},flow:{},siteClears:{},paths:{},expHistory:[]};
  const goal=star*10;
  const bossDone=()=>nodes.some(n=>n.rank===star&&finalBoss(n)&&session.game.cleared?.[n.id]>0);
  let stop='run-limit';
  for(let i=row.runs;i<maxRuns;i++){
    if(level(session.game)>=goal&&bossDone()){stop='stage-complete';break;}
    const plan=pickRoute(session.game,star);
    if(!plan){stop='no-legal-route';break;}
    expedition(row,plan);
    if(i%5===4||i===0)console.error(JSON.stringify({star,run:i+1,lv:level(session.game),questions:row.questions,clears:row.clears,wipes:row.wipes,retreats:row.retreats,stones:session.game.worldJourney.stones.length,G:session.game.gold,goal:plan.node.id}));
    if(i%5===4)challengeArenas(row,star);
    await checkpoint(star,row);
    if(row.timeouts>=3){stop='timeouts';break;}
    if(row.expHistory.length>=12&&row.expHistory.slice(-12).every(x=>x.wipe||x.retreated)&&row.expHistory.slice(-12).every(x=>x.lv1===x.lv0)){stop='stalled';break;}
  }
  prepTown(row,star,null);challengeArenas(row,star);
  row.stop=stop;row.endLevel=level(session.game);row.end=stock(session.game);row.bossDone=bossDone();row.stones=session.game.worldJourney.stones.length;row.knownSites=session.game.worldJourney.visited.length;row.uniqueClears=Object.keys(session.game.cleared??{}).length;row.gear=gearSnapshot(session.game);row.learnedWords=store.size;row.masteredWords=store.everLearned.size;row.totalQuestions=totalQuestions;row.totalCorrect=totalCorrect;
  for(const k of Object.keys(row.start))assert.equal(row.end[k],row.start[k]+Object.values(row.flow).reduce((s,f)=>s+(f[k]??0),0),'resource ledger '+star+' '+k);
  assert.equal([...store.daily.values()].reduce((s,d)=>s+d.answered,0),totalQuestions,'learning ledger');
  console.log(JSON.stringify(row));
  if(stop==='stage-complete'||(level(session.game)>=goal&&bossDone()))await checkpoint(star+1,null);
  if(stop!=='stage-complete'&&!(level(session.game)>=goal&&bossDone()))break;
}
