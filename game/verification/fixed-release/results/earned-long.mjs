import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=process.env.EQ_ROOT??process.cwd();
const mod=async p=>import(root+'/'+p);
const {loadLiveData,loadLiveLearning}=await mod('game/verification/difficulty-design/live-data.mjs');
const d=await loadLiveData({fixedEquipmentPublicRelease:true});
const {gearDef,equipRecommended,maxHp,maxMp}=await mod('game/js/character.js');
const {worldEntries,worldDataForRun}=await mod('game/js/world-journey.js');
const {itemShopStock,buyItem}=await mod('game/js/town.js');
const {GameSession}=await mod('game/js/save.js');
const {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty,continueRun,returnToTown,returnItems}=await mod('game/js/dungeon.js');
const {adventureContextV4,quoteAdventureEffectsV4}=await mod('game/js/adventure-effects-v4.js');
const {recoverTownParty}=await mod('game/js/town-recovery.js');
const {autoRecover}=await mod('game/js/auto-recovery.js');
const {runBattle,seedFor}=await mod('game/verification/step2-simulation/replay-combat.mjs');
const {QuestionPicker}=await mod('game/js/picker.js');
const {Scheduler}=await mod('game/js/srs.js');
const {SingleWriterLearningStore}=await mod('game/verification/step8-natural/single-writer.mjs');
const lex=(await loadLiveLearning()).lexicon,scheduler=new Scheduler(JSON.parse(fs.readFileSync(root+'/data/srs.json','utf8')));
class Storage{m=new Map();getItem(k){return this.m.get(k)??null;}setItem(k,v){this.m.set(k,String(v));}removeItem(k){this.m.delete(k);}}
const names=['alpha','gamma'];
for(const name of names){
 const c=JSON.parse(fs.readFileSync((process.env.EQ_EARNED_DIR??'/tmp/eq-equipment-analysis/')+''+name+'.checkpoint.json','utf8'));
 const nodes=c.game.worldJourney.stones.flatMap(stone=>worldEntries(d,c.game,stone).filter(n=>n.rank===3).map(node=>({stone,node})));
 for(const {stone,node} of nodes.filter(x=>x.node.id==='map1_valley'||x.node.battles===4)){
  for(const v of ['baseline','prepared','scout']){
   for(let j=0;j<3;j++){
    const s=new GameSession({storage:new Storage(),now:()=>1700000000000});assert(s.startNew(structuredClone(c.game)));
    const ls=new Storage();ls.m=new Map(c.learning);const learnStore=new SingleWriterLearningStore(ls);
    const g=s.game, initialGold=g.gold, initialUIDs=new Set(g.storage.gear.map(i=>i.uid)), startStar3=g.party.filter(m=>m.equip.weapon&&gearDef(d,m.equip.weapon).star===3).length;
    let q=0,wins=0,battles=0,outcome='unknown',banked=0,drawn=0,knockouts=0,blocked=0,diag=[];
    if(v!=='baseline')for(const m of g.party)equipRecommended(d,g,m,{targetStar:3});
    const target=v==='baseline'?{hi_potion:8,ether:4,hi_revive_salts:3,panacea:1,antidote:2}: {ether:5,hi_potion:4,revive_salts:3,potion:3,antidote:2,numb_remedy:1,wake_herb:1};
    const stock=itemShopStock(d,g); let budget=v==='baseline'?Math.floor(g.gold*.30):Math.floor(g.gold*.80),spent=0;
    for(const [id,want] of Object.entries(target)){
     const price=stock.find(x=>x.item.id===id)?.price;if(!price)continue;const n=Math.min(want-(g.items[id]??0),Math.floor((budget-spent)/price));if(n<=0)continue;
     const old=g.gold;try{buyItem(d,g,id,n);spent+=old-g.gold;}catch(e){console.log('purchase rejected',id,e.message);}
    }
    recoverTownParty(d,g);
    const seed=seedFor('equipment-readiness-3',name,node.id,j);
    const ctx=adventureContextV4(d,g,node.id),sel=[];
    // Earned status barrier and offensive jewel only, if valid affordable. No grant.
    if(v==='prepared'){
      for(const e of [{key:'offense',target:'physical'},{key:'status_guard',target:'lock'}]){
       try{const quote=quoteAdventureEffectsV4(g,ctx,[...sel,e]);if(quote.gold<=g.gold*.30)sel.push(e);}catch{}
      }
    }
    const quote=quoteAdventureEffectsV4(g,ctx,sel);startRun(d,s,{quizState:{},dungeonId:node.id,stoneId:'00',worldStoneId:stone,seed,adventureSelection:sel,adventureQuote:quote});
    while(s.run&&battles<20){
      if(s.run.state==='cleared'){banked=s.run.backpack.gear.length;returnToTown(d,s);outcome='clear';break;}
      if(s.run.state==='loot'){flushPendingLoot(d,s);continue;}
      if(s.run.state==='return_point'){continueRun(s);continue;}
      if(s.run.state==='bounty_choice'){chooseWorldBounty(d,s,v==='baseline'?'challenge':'skip',s.run.bountyEncounter.instanceId);continue;}
      assert.equal(s.run.state,'ready');
      if(v==='scout'&&wins>=2&&s.run.backpack.gear.some(i=>gearDef(d,i).star>=3)&&returnItems(d,s.game,s.run).includes('return_feather')){banked=s.run.backpack.gear.length;returnToTown(d,s,'return_feather');outcome='scout';break;}
      if(wins&&!s.run.battle)autoRecover(d,s.game,{useItems:true});
      if(!s.run.battle)startNextBattle(d,s);
      if(s.run.state==='bounty_choice')continue;
      const b=s.run.battle,bd=worldDataForRun(d,s.run);assert(b);
      const picker=new QuestionPicker({lex,store:learnStore,scheduler,stoneId:s.run.stoneId,nowMs:Date.UTC(2026,0,1,3),state:s.run.quiz});
      const rs=runBattle(bd,s.game,b,seedFor(seed,battles,b.enemies.map(e=>e.monsterId).join(',')),c.config.accuracy,v==='baseline'?'standard':'advanced',{maxQuestions:400,...(v==='baseline'?{}:{priorityDiagnostic:{guardOnVisibleWarning:true}}),beforeResolve:({correct:ok})=>{
        const t=c.totals.questions+q;
        const time=Date.UTC(2026,0,1,3)+Math.floor(t/180)*86400000+(t%180)*30000;
        const selected=picker.next(time);assert(selected?.word);
        learnStore.reviewAnswer(selected.word.id,scheduler,{id:'eq-ready:'+name+':'+node.id+':'+j+':'+q,correct:ok,time,index:ok?0:1});
        picker.report(selected.word.id,ok);s.run.quiz=picker.toState();const rewards=b.learningRewards??={answers:0,total:0}; const weights=bd.balance.rewards?.learning_weights??{due:1.2,new:1.2,retry:1,practice:.8};
        rewards.answers++;rewards.total+=ok?(weights[selected.reason]??1):1;q++;
      }});
      battles++;knockouts+=rs.knockouts;blocked+=rs.blocked;
      diag.push({outcome:rs.outcome,q:rs.questions,hp:Math.round(rs.hpRemainingPct),mp:Math.round(rs.mpRemainingPct),down:rs.endingKnockouts});
      if(rs.outcome==='timeout'){outcome='timeout';break;}
      assert(s.save());const settlement=afterBattle(d,s);
      if(rs.outcome!=='win'){outcome=rs.outcome;break;}
      wins++;drawn+=settlement.loot?.gear.length??0;
    }
    console.log(JSON.stringify({name,site:node.id,v,j,outcome,battles,wins,q,spent,quote:quote.gold,sel,knockouts,blocked,drawn,banked,firstWeapon3:startStar3,finalGold:s.game.gold,diag}));
    if((outcome==='clear'||outcome==='scout')&&v!=='baseline'){
     const gained=s.game.storage.gear.filter(i=>!initialUIDs.has(i.uid));
     const before3=s.game.party.filter(m=>m.equip.weapon&&gearDef(d,m.equip.weapon).star===3).length;
     for(const m of s.game.party)equipRecommended(d,s.game,m,{targetStar:3});
     const after3=s.game.party.filter(m=>m.equip.weapon&&gearDef(d,m.equip.weapon).star===3).length;
     console.log(JSON.stringify({name,site:node.id,v,j,gained:gained.length,star3:gained.filter(i=>gearDef(d,i).star===3).length,before3,after3}));
     fs.writeFileSync((process.env.EQ_EARNED_DIR??'/tmp/eq-equipment-analysis/')+''+name+'-'+node.id+'-'+v+'-'+j+'.town.json',JSON.stringify(s.game));
    }
   }
  }
 }
}
