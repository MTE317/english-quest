// Developer-only P1 holdout. No game balance changes, no natural resource
// injection. A separate cloned boss-only state receives HP/MP restoration to
// test attrition, which is explicitly NOT a natural route.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {loadPublicAdventureData} from '../difficulty-design/live-data.mjs';
import {MemoryStorage} from '../../tests/helpers.js';
import {GameSession} from '../../js/save.js';
import {normalizeSessionGame} from '../../js/game-state.js';
import {SingleWriterLearningStore} from '../step8-natural/single-writer.mjs';
import {Scheduler} from '../../js/srs.js';
import {QuestionPicker} from '../../js/picker.js';
import {worldEntries,worldDataForRun} from '../../js/world-journey.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,continueRun,chooseWorldBounty,returnItems,isBossBattle,useItemOutsideBattle,fieldItemChange} from '../../js/dungeon.js';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {validateFocus} from '../../js/fixed-equipment-drops.js';
import {buyItem,itemShopStock} from '../../js/town.js';
import {autoRecover} from '../../js/auto-recovery.js';
import {maxHp,maxMp,gearDef,computeStats,canEquip,equipFromStorage} from '../../js/character.js';
import {battleMaxHp,createBattle} from '../../js/battle.js';
import {runBattle,seedFor} from '../step2-simulation/replay-combat.mjs';
import {getPolicy,retreatReason} from '../step2-simulation/policy.mjs';

const [path,site='map2_stoneguard_pass']=process.argv.slice(2);
assert(path,'source checkpoint required');
const raw=readFileSync(path),source=JSON.parse(raw),sha=createHash('sha256').update(raw).digest('hex');
const repo=fileURLToPath(new URL('../../../',import.meta.url));
const head=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
// Harness-only commits are allowed, but the recorded source engine trees
// must match exactly and all production/engine dependencies must be clean.
assert.equal(execFileSync('git',['rev-parse','--verify',source.baselineSHA+'^{commit}'],{cwd:repo,encoding:'utf8'}).trim(),source.baselineSHA);
for(const [key,sha]of Object.entries(source.config.engineTrees)){
 assert.equal(execFileSync('git',['rev-parse','HEAD:'+key],{cwd:repo,encoding:'utf8'}).trim(),sha);
 assert.equal(execFileSync('git',['status','--porcelain','--',key],{cwd:repo,encoding:'utf8'}).trim(),'','modified engine path: '+key);
}
assert.equal(source.config.publicCampaign,true);assert.equal(source.config.accuracy,1);
const {data:d,catalog,srs}=await loadPublicAdventureData(),lex=catalog.lexicon;
const scheduler=new Scheduler(srs),node=d.worldRoutes.nodes.find(n=>n.id===site);
assert(node&&node.rank===2);
const sourceGame=source.game;
assert(sourceGame.party.every(m=>m.lv<=25),'checkpoint already evolved beyond appropriate ★2 level');
assert(!(sourceGame.cleared?.[site]>0),'source already cleared target boss');
const stone=sourceGame.worldJourney.stones.find(s=>worldEntries(d,sourceGame,s).some(n=>n.id===site));
assert(stone,'target unavailable from earned checkpoint');
const clone=structuredClone,print=r=>console.log(JSON.stringify(r));
const stat=(g,b)=>({hp:g.party.map(m=>Math.max(0,m.hp)),mp:g.party.map(m=>Math.max(0,m.mp)),
  hpMax:g.party.map((m,i)=>b?battleMaxHp(d,g,b,i):maxHp(d,m)),mpMax:g.party.map(m=>maxMp(d,m)),
  lv:g.party.map(m=>m.lv),gold:g.gold,items:clone(g.items),persistent:g.party.map(m=>clone(m.persist??[]))});
const sum=a=>a.reduce((n,x)=>n+x,0);
const ratio=(a,b)=>sum(a)/Math.max(1,sum(b));
const delta=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>{
 const n=(b[k]??0)-(a[k]??0);return n?[[k,n]]:[];}));
function restock(g,extra){
 const targets={potion:4,ether:extra?6:1,revive_salts:2,antidote:2,numb_remedy:1,wake_herb:1,throat_drop:1};
 const budget=Math.min(Math.floor(g.gold*(extra?.45:.30)),g.gold-d.worldRoutes.expeditionFee-2500);
 const old=g.gold,before=clone(g.items),stock=itemShopStock(d,g);
 for(const [id,want]of Object.entries(targets)){
  const p=stock.find(x=>x.item.id===id)?.price;if(!p)continue;
  const count=Math.min(want-(g.items[id]??0),Math.floor((budget-(old-g.gold))/p));
  if(count<=0)continue;
  try{buyItem(d,g,id,count);}catch(e){if(!/持てない|足りない/.test(e.message))throw e;}
 }
 return {budget,spent:old-g.gold,bought:delta(before,g.items),items:clone(g.items)};
}
function fresh(){
 const storage=new MemoryStorage(),ls=new MemoryStorage();
 for(const [k,v]of source.learning)ls.setItem(k,v);
 const session=new GameSession({storage,now:()=>1700000000000});
 assert(session.startNew(clone(sourceGame)));normalizeSessionGame(d,session);
 const store=new SingleWriterLearningStore(ls);
 let answers=source.totals.questions+(source.totals.arenaQuestions??0);
 return {session,store,nextAnswer(){return answers++;},get answers(){return answers;}};
}
function runFight(bd,g,b,seed,{guard=false,learn=null,variant='standard'}={}){
 const entry=stat(g,b),actions={},perSlot={},damageBySide={ally:0,enemy:0},hits=[],enemyBefore=b.enemies.map(e=>({id:e.monsterId,hp:e.hp,maxHp:e.maxHp,mp:e.mp,maxMp:e.maxMp,actionCount:e.actionCount,placement:e.redesignBossPlacement??null}));
 const res=runBattle(bd,g,b,seed,1,'standard',{maxQuestions:400,
  ...(guard?{priorityDiagnostic:{guardOnVisibleWarning:true}}:{}),
  beforeResolve:({correct,action,slot})=>{
   if(learn)learn(b,correct);
   const key=slot+':'+(action.skillId??action.itemId??action.type);actions[key]=(actions[key]??0)+1;
   const row=perSlot[slot]??={actions:0,mpAtStart:g.party[slot].mp,skills:0,attacks:0,items:0,guards:0};
   row.actions++;if(action.type==='skill')row.skills++;if(action.type==='attack')row.attacks++;if(action.type==='item')row.items++;if(action.type==='redesignGuard')row.guards++;
  },
  onHit:h=>{if(h.damage>0){damageBySide[h.target.side]+=h.damage;hits.push({round:b.round,target:h.target,source:h.source,damage:h.damage,effectiveness:h.effectiveness});}}});
 return {variant,seed,entry,exit:stat(g,b),enemyBefore,enemyAfter:b.enemies.map(e=>({id:e.monsterId,hp:e.hp,maxHp:e.maxHp})),result:res,actions,perSlot,damageBySide,hits};
}
function diagnostic(bd,g,b,seed,variant,guard=false){
 const gg=clone(g),bb=clone(b);
 if(variant==='boss-full'||variant==='boss-mp-only')for(let i=0;i<gg.party.length;i++){
  const m=gg.party[i];m.mp=maxMp(bd,m);
  if(variant==='boss-full')m.hp=battleMaxHp(bd,gg,bb,i);
 }
 // Accuracy input is seeded 100%; game commands are identical to normal
 // policy, but the diagnostic does not submit rewards or mutate learning.
 return runFight(bd,gg,bb,seed,{guard,variant});
}
function gearProbe(bd,g,b,run,seed,change=false){
 const gg=clone(g),owner=gg.party.find(m=>m.job==='white_mage');
 assert(owner);const old=computeStats(bd,owner),before=stat(gg),oldUid=owner.equip.accessory1.uid;
 if(change){
   const candidate=gg.storage.gear.find(x=>x.uid===18);assert(candidate&&canEquip(bd,owner,'accessory1',candidate).ok,'earned accessory unavailable');
   equipFromStorage(bd,gg,owner,'accessory1',candidate.uid);
   assert(gg.storage.gear.some(x=>x.uid===oldUid));
 }
 const now=computeStats(bd,owner);
 // Explicit isolated full-resource comparison, not an in-dungeon gear change.
 // Native constructor receives actual pre-init enemy list and original battle
 // RNG; rebuilding the unchanged control tests preservation of the baseline.
 for(const m of gg.party){m.hp=maxHp(bd,m);m.mp=maxMp(bd,m);}
 assert.equal(owner.mp,before.mpMax[gg.party.indexOf(owner)],'gear probe changed MP capacity');
 assert.equal(b.round,0);assert(run.bossEncounter?.enemies?.length);
 const bb=createBattle(bd,gg,{enemies:clone(run.bossEncounter.enemies),seed:b.rng,
   canFlee:b.canFlee,firstBattle:b.firstBattle,healingRulesGeneration:run.healingRulesGeneration??0,
   onHitStackingGeneration:run.onHitStackingGeneration??0,horizonMpBudget:run.horizonMpBudget??null,
   fixedPhoenixUsed:run.fixedPhoenixUsed??{},expeditionStoneSnapshot:run.expeditionStoneSnapshot??null});
 bb.incense=clone(b.incense??[]);bb.incenseBuffs=clone(b.incenseBuffs??{});
 if(b.forestGateExperienceMultiplier)bb.forestGateExperienceMultiplier=b.forestGateExperienceMultiplier;
 assert.equal(bb.rng,b.rng);assert.deepEqual(bb.enemies.map(x=>[x.monsterId,x.hp,x.maxHp,x.actionCount]),b.enemies.map(x=>[x.monsterId,x.hp,x.maxHp,x.actionCount]));
 return {slot:'accessory1',oldUid,newUid:owner.equip.accessory1.uid,statsBefore:old,statsAfter:now,originalRng:b.rng,
   ...runFight(bd,gg,bb,seed,{variant:change?'boss-full-healer-accessory':'boss-full-rebuilt-control'})};
}
// Manual recovery available to a real player. Save purchased MP items for
// the last fight; one emergency ether at most if a support/caster has <8 MP
// and at least four ethers remain. HP/KO/status items still use native field
// commands when the no-item healing pass cannot restore the party.
function reservedRecovery(g,boss){
 if(boss)return {policy:'all-native-at-boss',result:autoRecover(d,g,{useItems:true})};
 const result=autoRecover(d,g,{useItems:false}),used=[];
 function use(id,i){if(g.items[id]>0&&fieldItemChange(d,d.items.get(id),g.party[i])){useItemOutsideBattle(d,g,id,i);used.push({id,slot:i});return true;}return false;}
 for(const [i,m]of g.party.entries())if(m.hp<=0)use('revive_salts',i);
 for(const [i,m]of g.party.entries())if(m.hp>0){
   for(const id of ['antidote','wake_herb','numb_remedy','throat_drop'])if(m.persist?.length)use(id,i);
   for(let n=0;n<4&&m.hp<maxHp(d,m)*.65;n++)if(!use('potion',i))break;
 }
 const emergency=g.party.map((m,i)=>({m,i})).filter(x=>x.m.hp>0&&['white_mage','black_mage','bard'].includes(x.m.job)&&x.m.mp<8).sort((a,b)=>a.m.mp-b.m.mp)[0];
 if(emergency&&(g.items.ether??0)>=4)use('ether',emergency.i);
 return {policy:'reserve-mp-for-boss',result,used,reserveRemaining:g.items.ether??0};
}
function route(seed,variant){
 const f=fresh(),s=f.session,g=s.game,extra=variant!=='standard',guard=variant==='extra-mp-guard';
 const bought=restock(g,extra),before=stat(g);
 const quote=quoteAdventureEffectsV4(g,adventureContextV4(d,g,node.id),[]);
 const focus=validateFocus(d.fixedEquipmentCatalog,node.rank,{mode:'precise',category:'weapon',subtype:'tome'});
 const oldGold=g.gold;
 startRun(d,s,{quizState:{},dungeonId:site,stoneId:'00',worldStoneId:stone,seed,adventureSelection:[],adventureQuote:quote,equipmentFocus:focus});
 assert.equal(s.game.gold,oldGold-d.worldRoutes.expeditionFee);
 print({type:'route-start',seed,variant,bought,before,departureFee:d.worldRoutes.expeditionFee,sourceTrip:source.trip});
 let battleIndex=0,outcome='incomplete',bossReached=false;
 for(let step=0;s.run&&step<node.battles*8+15;step++){
  const r=s.run;
  if(r.state==='cleared'){returnToTown(d,s);outcome='clear';break;}
  if(r.state==='loot'){flushPendingLoot(d,s);continue;}
  if(r.state==='return_point'){continueRun(s);continue;}
  if(r.state==='bounty_choice'){chooseWorldBounty(d,s,'skip',r.bountyEncounter.instanceId);continue;}
  assert.equal(r.state,'ready');
  if(battleIndex&&!r.battle){
   const a=stat(s.game);
   const recovered=variant==='reserved-mp'?reservedRecovery(s.game,isBossBattle(d,r)):autoRecover(d,s.game,{useItems:true});
   const z=stat(s.game);
   print({type:'field-recovery',seed,variant,battleIndex,before:a,after:z,itemDelta:delta(a.items,z.items),recovered});
   const retreat=retreatReason(getPolicy('standard'),{canReturn:returnItems(d,s.game,r).includes('return_feather'),alive:s.game.party.filter(m=>m.hp>0).length,hpRatio:ratio(z.hp,z.hpMax),mpRatio:ratio(z.mp,z.mpMax),hasLoot:Boolean(r.backpack?.gear?.length),isBoss:isBossBattle(d,r)});
   if(retreat){returnToTown(d,s,'return_feather');outcome='retreat';print({type:'retreat',seed,variant,retreat});break;}
  }
  if(!r.battle)startNextBattle(d,s);
  if(s.run.state==='bounty_choice')continue;
  const b=s.run.battle,bd=worldDataForRun(d,s.run),boss=Boolean(b.enemies.some(e=>e.boss&&!e.bounty)&&s.run.floor===node.battles);
  const combatSeed=seedFor(seed,battleIndex,b.enemies.map(e=>e.monsterId).join(','));
  if(boss){
   bossReached=true;
   if(variant==='standard'&&process.env.HOLDOUT_GEAR==='1'){
    print({type:'gear-diagnostic',seed,routeVariant:variant,data:gearProbe(bd,s.game,b,s.run,combatSeed,false)});
    print({type:'gear-diagnostic',seed,routeVariant:variant,data:gearProbe(bd,s.game,b,s.run,combatSeed,true)});
   }else if(variant==='standard'){
    print({type:'boss-diagnostic',seed,routeVariant:variant,data:diagnostic(bd,s.game,b,combatSeed,'boss-full')});
    print({type:'boss-diagnostic',seed,routeVariant:variant,data:diagnostic(bd,s.game,b,combatSeed,'boss-mp-only')});
    print({type:'boss-diagnostic',seed,routeVariant:variant,data:diagnostic(bd,s.game,b,combatSeed,'boss-consumed-guard',true)});
   }
  }
  const picker=new QuestionPicker({lex,store:f.store,scheduler,stoneId:s.run.stoneId,nowMs:Date.UTC(2026,0,1,3)+Math.floor(f.answers/180)*86400000,state:s.run.quiz});
  const learn=(battle,ok)=>{
   const n=f.nextAnswer(),time=Date.UTC(2026,0,1,3)+Math.floor(n/180)*86400000+(n%180)*30000;
   const selected=picker.next(time);assert(selected?.word,'actual learning question');
   battle.pending.question.wordId=selected.word.id;
   f.store.reviewAnswer(selected.word.id,scheduler,{id:'holdout:'+seed+':'+n,correct:ok,time,index:ok?0:1});
   picker.report(selected.word.id,ok);s.run.quiz=picker.toState();
   const rw=battle.learningRewards??={answers:0,total:0};
   const weights=bd.balance.rewards?.learning_weights??{due:1.2,new:1.2,retry:1,practice:.8};rw.answers++;rw.total+=ok?(weights[selected.reason]??1):1;
  };
  const result=runFight(bd,s.game,b,combatSeed,{guard,learn,variant});
  print({type:'battle',seed,variant,battleIndex,boss,data:result});
  battleIndex++;assert(f.store.flush());
  if(result.result.outcome==='timeout'){s.rollbackRun();outcome='timeout';break;}
  afterBattle(d,s);
  if(b.result!=='win'){outcome=b.result;break;}
 }
 assert(!s.run,'route did not settle');
 print({type:'route-summary',seed,variant,outcome,bossReached,battles:battleIndex,exit:stat(s.game),bought});
}
print({type:'manifest',baselineSHA:source.baselineSHA,runnerCommit:head,sourceSHA256:sha,sourceTrip:source.trip,site,sourceConfig:source.config,
 sourceParty:sourceGame.party.map(m=>({job:m.job,lv:m.lv,ap:m.ap,equipment:Object.fromEntries(Object.entries(m.equip).map(([k,v])=>[k,v?{id:v.uid,star:gearDef(d,v).star,quality:v.quality??null}:null])),stats:computeStats(d,m),loadout:m.loadout})),
 caveat:'source actual later checkpoint (trip60) than trip53 loss; no paid effects; matched seed optional bounty skipped; no re-equipping/training; diagnostic restores only HP/MP without settlement'});
const seeds=[seedFor('campaign-battle','a',53,site),seedFor('early-boss-holdout',site,1),seedFor('early-boss-holdout',site,2)];
for(const seed of seeds.filter((v,i)=>!process.env.HOLDOUT_SEED_INDEX||i===Number(process.env.HOLDOUT_SEED_INDEX)))for(const variant of (process.env.HOLDOUT_GEAR==='1'?['standard']:process.env.HOLDOUT_RESERVE==='1'?['reserved-mp']:['standard','extra-mp','extra-mp-guard']))route(seed,variant);
