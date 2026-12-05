// MAP1の最短路から、初期装備の新規6人で各公開MAP2ルートへ連続遠征する。
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadData, rngFor, chooseAction, prepareNextBattle, sourceFingerprint } from '../../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { buyGear, buyItem, revive, stayInn } from '../../js/town.js';
import { learnSkill, equipSkill, learnBlock, equipBlock } from '../../js/growth.js';
import { GameSession } from '../../js/save.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, surveyWorldExit, chooseWorldExit, enterWorldFrontier, returnToTown } from '../../js/dungeon.js';
import { nextTurn, prepareQuizAction, setPending, resolvePending } from '../../js/battle.js';
import { maxHp, maxMp, equipFromStorage } from '../../js/character.js';
import { worldNode } from '../../js/world-journey.js';
import { MemoryStorage } from '../../tests/helpers.js';

const data = loadData({worldLayout:'map2'}), fingerprint = sourceFingerprint();
const restock = { potion:3, ether:2, revive_salts:1, antidote:1 };
const route=(...steps)=>[['01','forward'],['08','forward'],...steps];
const routes={
  '10 水門の遺跡':route(['10']),
  '05 古い地下墓地→MAP8':route(['10','left'],['05','left']),
  '07 石守りの峠':route(['10','forward'],['09','forward'],['07']),
  '11 風鳴りの山道→MAP6':route(['10','forward'],['09','forward'],['07','forward'],['11','forward']),
  '12 森王の門→MAP7':route(['10','forward'],['09','forward'],['07','right'],['12','forward']),
};
const N = Number(process.env.EQ_SAMPLES ?? 4);
assert.ok(Number.isInteger(N) && N > 0);
function preparedNewGame() {
  const game = createNewGame(data, defaultPartySpecs(data));
  const kit = {
    warrior:['greatsword_t1','heavy_body_t1'], knight:['sword_t1','heavy_body_t1'],
    white_mage:['staff_t1','light_body_t1'], thief:['dagger_t1','light_body_t1'],
    hunter:['bow_t1','medium_body_t1'], black_mage:['tome_t1','light_body_t1'],
  };
  const purchases = [];
  for (const member of game.party) {
    const gearIds = kit[member.job];
    assert.ok(gearIds, `未定義の初期職: ${member.job}`);
    for (const [slot,id] of [['weapon',gearIds[0]],['body',gearIds[1]]]) {
      const before = game.gold;
      const gear = buyGear(data,game,id);
      equipFromStorage(data,game,member,slot,gear.uid);
      assert.equal(member.equip[slot].id,id);
      purchases.push({ job:member.job, id, gold:before-game.gold });
    }
    investAp(member);
  }
  for (const [id, expected] of Object.entries(restock)) {
    const before = game.gold;
    assert.equal(buyItem(data,game,id,expected),expected);
    purchases.push({ id,count:expected,gold:before-game.gold });
  }
  return { game,purchases };
}

function investAp(member) {
  for (const skill of [...data.skills.values()].filter(s => s.job===member.job && !s.isFinal)) {
    if (!learnBlock(data,member,skill)) {
      learnSkill(data,member,skill.id);
      if (!equipBlock(data,member,skill)) equipSkill(data,member,skill.id);
    }
  }
}


function simulate(steps, accuracy, season, seed, preparation = null) {
  const {game} = preparedNewGame();
  if (Number.isInteger(preparation)) {
    // Lv感度だけを見る人工条件。通常プレイでの到達時間・装備入手検証ではない。
    game.worldJourney.stones.push('map_stone_2');
    for (const member of game.party) {
      member.lv=preparation;
      member.hp=maxHp(data,member);
      member.mp=maxMp(data,member);
    }
    steps=steps.slice(2);
  }
  game.day = 1 + data.seasons.indexOf(season) * (data.balance.calendar?.days_per_month ?? 30);
  const session = new GameSession({storage:new MemoryStorage()});
  session.startNew(game);
  startRun(data,session,{dungeonId:worldNode(data,steps[0][0]).id,worldStoneId:Number.isInteger(preparation)?'map_stone_2':undefined,stoneId:'00',quizState:{asked:0},seed});
  let questions = 0;
  const answer = rngFor(seed ^ 0x5f3759df);
  for (const [key,direction] of steps) {
    const id = worldNode(data,key).id;
    if (key==='10' && session.run.worldFrontier) {
      if(preparation==='rest') {
        returnToTown(data,session);
        try {
          session.update(team=>{
            for (const [index,member] of team.party.entries()) {
              if(member.hp<=0) revive(data,team,index);
              investAp(member);
            }
            stayInn(data,team,false);
            for(const [item,count] of Object.entries(restock)) {
              const missing=Math.max(0,count-(team.items[item]??0));
              if(missing) buyItem(data,team,item,missing);
            }
          });
        } catch(error) { return {won:false,key:'town',floor:0,questions,reason:error.message}; }
        startRun(data,session,{dungeonId:id,worldStoneId:'map_stone_2',stoneId:'00',quizState:{asked:0},seed:(seed+1)>>>0});
      } else enterWorldFrontier(data,session,id,session.run.worldVisit);
    }
    assert.equal(session.run.dungeonId,id);
    while (session.run?.state === 'ready') {
      if (session.run.battlesDone) prepareNextBattle(data,session.game);
      const floor = session.run.floor;
      startNextBattle(data,session);
      if (session.run.state==="bounty_choice") chooseWorldBounty(data,session,"skip",session.run.bountyEncounter.instanceId);
      const b = session.run.battle;
      let iterations = 0;
      while (nextTurn(data,session.game,b)) {
        if (++iterations>2000) throw new Error(`action cap: ${key}/${floor}/${seed}`);
        if (!prepareQuizAction(data,session.game,b)) continue;
        setPending(b,chooseAction(data,session.game,b),{wordId:'synthetic',reason:'neutral'});
        resolvePending(data,session.game,b,answer() < accuracy);
        questions++; session.run.quiz.asked++;
      }
      afterBattle(data,session);
      if (!session.run) return {won:false,key,floor,questions};
    }
    assert.equal(session.run.state,'cleared');
    if (direction) {
      surveyWorldExit(data,session,direction,session.run.worldVisit);
      chooseWorldExit(data,session,direction,session.run.worldVisit);
    }
  }
  returnToTown(data,session);
  const hp = session.game.party.reduce((n,m) => n+m.hp/maxHp(data,m),0)/session.game.party.length;
  return {won:true,questions,hp};
}
function median(xs) {
  if (!xs.length) return null;
  xs.sort((a,b)=>a-b);
  const middle = Math.floor(xs.length/2);
  return Math.round((xs.length%2 ? xs[middle] : (xs[middle-1]+xs[middle])/2)*100)/100;
}
const out=[];

for (const [route,steps] of Object.entries(routes)) for (const accuracy of [.65,.8,.95]) {
  const runs=[];
  for (const season of data.seasons) for (let i=0;i<N;i++) runs.push(simulate(steps,accuracy,season,172903+i*7919));
  const wins = runs.filter(r=>r.won);
  const failures = Object.fromEntries([...new Set(runs.filter(r=>!r.won).map(r=>`${r.key}:${r.floor}`))].sort()
    .map(key=>[key,runs.filter(r=>!r.won&&`${r.key}:${r.floor}`===key).length]));
  out.push({route,accuracy,runs:runs.length,wins:wins.length,questions:median(wins.map(r=>r.questions)),hp:median(wins.map(r=>r.hp)),failures});
}
const comparison=[];
const preparationCases=[...Object.keys(routes).map(route=>({route,condition:'rest'})),
  ...[6,8,10,12].map(condition=>({route:'10 水門の遺跡',condition}))];
for (const {route,condition} of preparationCases) {
  const runs=[];
  for (const season of data.seasons) for (let i=0;i<N;i++) runs.push(simulate(routes[route],.8,season,172903+i*7919,condition));
  const wins=runs.filter(r=>r.won);
  const failures=Object.fromEntries([...new Set(runs.filter(r=>!r.won).map(r=>`${r.key}:${r.floor}`))].sort()
    .map(key=>[key,runs.filter(r=>!r.won&&`${r.key}:${r.floor}`===key).length]));
  comparison.push({route,condition,accuracy:.8,runs:runs.length,wins:wins.length,questions:median(wins.map(r=>r.questions)),hp:median(wins.map(r=>r.hp)),failures});
}
writeFileSync(process.env.EQ_RESULT ?? new URL('./balance-smoke.json',import.meta.url),JSON.stringify({fingerprint,samplesPerSeason:N,results:out,preparation:comparison},null,2)+'\n');
console.table(comparison);
console.table(out);
