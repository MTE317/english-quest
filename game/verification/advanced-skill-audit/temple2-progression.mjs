import { loadAuditData } from './audit-data.mjs';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { GameSession } from '../../js/save.js';
import { MemoryStorage } from '../../tests/helpers.js';
import { startRun,startNextBattle,chooseWorldBounty,afterBattle,flushPendingLoot,returnToTown } from '../../js/dungeon.js';
import { currentRank } from '../legacy-town/rank.js';
import { actionOptions,nextTurn,prepareQuizAction,setPending,resolvePending } from '../../js/battle.js';
import { buyItem,revive,sellGear,stayInn } from '../../js/town.js';
import { availableJobs, jobChangeFee, changeJob,jobSkills,learnBlock,learnSkill,upgradeSkillBlock,upgradeSkill,equipBlock,equipSkill } from '../../js/growth.js';
import { availableAp } from '../../js/ap.js';
import { chooseAction,prepareNextBattle,rngFor } from '../../../sim/balance.mjs';

const data=loadAuditData();
function spend(game){
  // Eager policy: fill base-job slots, then spend on equipped growth.
  for(const m of game.party){
    const skills=jobSkills(data,m.job);
    for(const s of skills.filter(s=>!s.isFinal)){
      if(!learnBlock(data,m,s))learnSkill(data,m,s.id);
      if(!equipBlock(data,m,s))equipSkill(data,m,s.id);
    }
    for(const id of [...m.loadout.actions,...m.loadout.passives]) {
      const s=data.skills.get(id);
      if(!upgradeSkillBlock(data,m,s))upgradeSkill(data,m,s.id);
    }
  }
}
function trial(seed,accuracy,policy){
 const s=new GameSession({storage:new MemoryStorage()});s.startNew(createNewGame(data,defaultPartySpecs(data)));
 const rand=rngFor(seed^0x6aa9b); let questions=0,battles=0,wipes=0;
 for(let lap=1;lap<=40;lap++){
  if(availableJobs(data,s.game).some(job=>job.id==='paladin') && s.game.gold>=jobChangeFee(data,s.game.party[0],'paladin')) {
    const ap=s.game.party.map(x=>availableAp(data,x));
    const before=s.game.gold, rank=currentRank(data,s.game).id, lv=s.game.party.map(m=>m.lv);
    const fee=changeJob(data,s.game,0,'paladin');
    if(availableAp(data,s.game.party[0])!==ap[0])throw Error('AP changed at switch');
    return {seed,accuracy,policy,completed:lap-1,battles,questions,wipes,ap,lv,rank,before,fee};
  }
  for(let i=0;i<s.game.party.length;i++)if(s.game.party[i].hp<=0)try{revive(data,s.game,i);}catch{}
  if(s.game.party.every(m=>m.hp<=0))return {seed,accuracy,policy,battles,stuck:'wipe recovery'};
  if(lap>1&&s.game.gold>500)stayInn(data,s.game,false);
  if(policy==='spend')spend(s.game);
  for (const [id,want] of [['potion',4],['antidote',1]]) if((s.game.items[id]??0)<want && s.game.gold>1500)
    buyItem(data,s.game,id,want-(s.game.items[id]??0));
  startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:Math.imul(seed+lap,0x45d9f3b)>>>0});
  while(s.run?.state==='ready'){
   prepareNextBattle(data,s.game);
   startNextBattle(data,s);
   if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
   const b=s.run.battle;
   let actions=0;
   while(nextTurn(data,s.game,b)){
    if(++actions>250)throw Error('battle cap');
    if(!prepareQuizAction(data,s.game,b))continue;
    let a=chooseAction(data,s.game,b,actionOptions(data,s.game,b,b.turn.i));
    if(a.type==='flee'||!a) a={type:'attack',target:b.enemies.findIndex(e=>e.hp>0)};
    setPending(b,a,{wordId:'scenario',reason:'neutral'});const r=resolvePending(data,s.game,b,rand()<accuracy);
    if(r.blocked) { setPending(b,{type:'attack',target:b.enemies.findIndex(e=>e.hp>0)},{wordId:'scenario',reason:'neutral'});resolvePending(data,s.game,b,true); }
    questions++;s.run.quiz.asked++;
   }
   const r=afterBattle(data,s); battles++;
   if(s.run)flushPendingLoot(data,s);
   if(r.result==='lose') { wipes++;break; }
  }
  if(s.run?.state==='cleared')returnToTown(data,s);
  if(s.run)throw Error('scope did not settle to town');
  for(const gear of [...s.game.storage.gear])if(!gear.locked)sellGear(data,s.game,gear.uid);
 }
 return {seed,accuracy,policy,battles,questions,wipes,stuck:'40 laps',rank:currentRank(data,s.game).id,ap:s.game.party.map(x=>x.ap),gold:s.game.gold};
}

for(const policy of ['bank','spend'])for(const accuracy of [.65,.8,.95])for(const seed of [11,23,47,89]) {
 console.log(JSON.stringify(trial(seed,accuracy,policy)));
}
