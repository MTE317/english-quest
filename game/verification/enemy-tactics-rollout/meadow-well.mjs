import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {chooseAction,prepareNextBattle,rngFor} from '../../../sim/balance.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {MemoryStorage} from '../../tests/helpers.js';
import {jobSkills,learnAndEquipSkill,learnBlock} from '../../js/growth.js';
import {afterBattle,chooseWorldBounty,flushPendingLoot,startNextBattle,startRun,travelWorldExit,returnToTown} from '../../js/dungeon.js';
import {nextTurn,setPending,resolvePending} from '../../js/battle.js';
import {enemyTacticsActionsV1} from '../../js/enemy-tactics-rollout.js?v=3';
import {maxHp,maxMp} from '../../js/character.js';

const data=await loadLiveData();
const seasons=['spring','summer','autumn','winter'];
const tactics=process.argv.includes('guard');
const bounties=process.argv.includes('bounty');
const trial=process.argv.find(x=>x.startsWith('torrent-round='))?.split('=')[1];
if(trial)enemyTacticsActionsV1.map1_well_keeper.find(s=>s.id==='torrent').when.fromRound=Number(trial);
const power=process.argv.find(x=>x.startsWith('torrent-power='))?.split('=')[1];
if(power)enemyTacticsActionsV1.map1_well_keeper.find(s=>s.id==='torrent').power=Number(power);
function run(mode,accuracy,seed,season) {
  const session=new GameSession({storage:new MemoryStorage()});
  session.startNew(createNewGame(data,defaultPartySpecs(data)));
  for(const m of session.game.party){
    const skill=jobSkills(data,m.job,m).find(s=>s.id.includes('-A')&&!s.isFinal&&!learnBlock(data,m,s));
    if(skill)learnAndEquipSkill(data,m,skill.id);
  }
  const equipped=session.game.party.map(m=>({job:m.job,skills:m.learned,gear:Object.values(m.equip).filter(Boolean).map(g=>g.id)}));
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed,quizState:{asked:0}});
  if(!session.run.enemyTacticsRevision)throw Error('公開ゲームの遠征経路が有効ではない');
  session.updateRun(r=>{r.worldSeason=season;if(mode==='old')delete r.enemyTacticsRevision;});
  const battles=[], answer=rngFor(seed^0x3e81d63a), consecutive=new Map(), turns={};
  let bossArrival=null, maxBlocks=0, blocks=0;
  while(session.run){
    const r=session.run;
    if(r.state==='loot'){flushPendingLoot(data,session);continue;}
    if(r.state==='cleared'){
      if(r.dungeonId==='map1_grassland'){travelWorldExit(data,session,'left',r.worldVisit);continue;}
      returnToTown(data,session);break;
    }
    if(r.state==='ready'){
      if(tactics)prepareNextBattle(data,session.game);
      startNextBattle(data,session);
    }
    if(session.run.state==='bounty_choice')chooseWorldBounty(data,session,bounties?'challenge':'skip',session.run.bountyEncounter.instanceId);
    const b=session.run.battle, party=session.game.party;
    if(!b)throw Error('unexpected state '+session.run.state);
    const boss=b.enemies.some(e=>e.monsterId==='map1_well_keeper');
    if(boss){
      bossArrival={hp:party.map(m=>m.hp),hpMax:party.map(m=>maxHp(data,m)),mp:party.map(m=>m.mp),mpMax:party.map(m=>maxMp(data,m))};
    }
    const observe=[];
    const push=b.log.push.bind(b.log);
    Object.defineProperty(b.log,'push',{value:(...entries)=>{observe.push(...entries);return push(...entries);}});
    consecutive.clear();
    function capture(){
      const linePattern=/^(.+)は.+で動けない$/;
      for(const line of observe.splice(0)){
        const m=line.match(linePattern);
        if(!m||!party.some(p=>p.name===m[1]))continue;
        blocks++;
        consecutive.set(m[1],(consecutive.get(m[1])??0)+1);
        maxBlocks=Math.max(maxBlocks,consecutive.get(m[1]));
      }
    }
    let questions=0;
    for(;;){
      const turn=nextTurn(data,session.game,b,{onEnemyAction:(_,name)=>{turns[name]=(turns[name]??0)+1;}});
      capture();
      if(!turn)break;
      consecutive.delete(party[turn.i].name);
      const warned=b.enemies.some(e=>e.redesignCharge?.round===b.round&&
        (e.redesignCharge.skill.targets==='all'||e.redesignCharge.targets.includes(turn.i)));
      const action=tactics&&warned?{type:'redesignGuard'}:chooseAction(data,session.game,b);
      setPending(b,action,{wordId:'verification',reason:'neutral'});
      resolvePending(data,session.game,b,answer()<accuracy);
      capture();
      questions++;
    }
    battles.push({site:r.dungeonId,ids:b.enemies.map(e=>e.monsterId),boss,result:b.result,rounds:b.round,questions});
    afterBattle(data,session);
    if(b.result==='fled')throw Error('unexpected flee');
  }
  return {mode,season,accuracy,seed,equipped,bossArrival,battles,blocks,maxBlocks,turns};
}
const n=Number(process.argv[2]??12), offset=Number(process.argv.find(x=>x.startsWith('offset='))?.split('=')[1]??0), rows=[];
for(const accuracy of [.65,.80,.95])for(const season of seasons)for(let i=0;i<n;i++){
  const seed=681392+(i+offset)*9323+seasons.indexOf(season)*113;
  for(const mode of (process.argv.includes('new-only')?['new']:['old','new']))rows.push(run(mode,accuracy,seed,season));
}
const round=n=>Math.round(n*100)/100;
const mean=list=>list.length?round(list.reduce((a,b)=>a+b,0)/list.length):null;
const sum=x=>x.reduce((a,b)=>a+b,0);
const summary=[];
for(const accuracy of [.65,.80,.95])for(const mode of ['old','new']){
 const all=rows.filter(r=>r.accuracy===accuracy&&r.mode===mode);
 if(!all.length)continue;
 const arrived=all.filter(r=>r.bossArrival), battles=all.flatMap(r=>r.battles);
 summary.push({accuracy,mode,runs:all.length,bossReached:arrived.length,wins:battles.filter(b=>b.boss&&b.result==='win').length,
   ordinaryRounds:mean(battles.filter(b=>!b.boss).map(b=>b.rounds)),bossRounds:mean(battles.filter(b=>b.boss).map(b=>b.rounds)),
   bossHpPct:mean(arrived.map(r=>100*sum(r.bossArrival.hp)/sum(r.bossArrival.hpMax))),bossMpPct:mean(arrived.map(r=>100*sum(r.bossArrival.mp)/sum(r.bossArrival.mpMax))),
   blockedActions:sum(all.map(r=>r.blocks)),maxConsecutiveBlocks:Math.max(...all.map(r=>r.maxBlocks)),
   questionsPerRun:mean(all.map(r=>sum(r.battles.map(b=>b.questions))))});
}
console.log(JSON.stringify({policy:tactics?'supplies-and-guard':'standard',bounties,trial,power,fixture:rows[0]?.equipped,summary,rows},null,2));
