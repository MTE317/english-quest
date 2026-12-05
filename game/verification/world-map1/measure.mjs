// 現行戦闘エンジンで、新規6人・購入可能な初期装備のノンストップ遠征を計測する。
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadData, rngFor, chooseAction, prepareNextBattle, sourceFingerprint } from '../../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { buyGear, buyItem } from '../../js/town.js';
import { learnSkill, equipSkill, learnBlock, equipBlock } from '../../js/growth.js';
import { GameSession } from '../../js/save.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, surveyWorldExit, chooseWorldExit, returnToTown } from '../../js/dungeon.js';
import { nextTurn, prepareQuizAction, setPending, resolvePending } from '../../js/battle.js';
import { maxHp, maxMp, equipFromStorage } from '../../js/character.js';
import { worldNode } from '../../js/world-journey.js';
import { MemoryStorage } from '../../tests/helpers.js';

const data = loadData(), fingerprint = sourceFingerprint();
const restock = { potion:3, ether:2, revive_salts:1, antidote:1 };
const routes = {
  'MAP2 街道': [['01','forward'],['08','forward']],
  'MAP2 旧道': [['01','left'],['02','forward'],['04','forward']],
  'MAP2 花咲く丘': [['01','left'],['02','right'],['03','right'],['06','forward']],
  'MAP3 獣群の谷': [['01','right'],['13','forward'],['14','left']],
  'MAP4 野原': [['01','right'],['13','right']],
  'MAP5 井戸': [['01','left'],['02','left']],
  '任意 古城': [['01','forward'],['08','right'],['15']],
};
const N = Number(process.env.EQ_SAMPLES ?? 12);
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


function simulate(steps, accuracy, season, seed, fixtureLevel = null) {
  const {game} = preparedNewGame();
  if (fixtureLevel !== null) {
    // 戦力差だけを見る人工条件。育成経路や所要時間の測定ではない。
    game.worldJourney.visited.push('14');
    for (const member of game.party) {
      member.lv = fixtureLevel;
      member.ap += 200;
      investAp(member);
      member.hp = maxHp(data,member);
      member.mp = maxMp(data,member);
    }
  }
  game.day = 1 + data.seasons.indexOf(season) * (data.balance.calendar?.days_per_month ?? 30);
  const session = new GameSession({storage:new MemoryStorage()});
  session.startNew(game);
  startRun(data,session,{dungeonId:worldNode(data,steps[0][0]).id,stoneId:'00',quizState:{asked:0},seed});
  let questions = 0;
  const answer = rngFor(seed ^ 0x5f3759df);
  for (const [key,direction] of steps) {
    assert.equal(session.run.dungeonId,worldNode(data,key).id);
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
const out=[], trained=[];
const valleyOnly = process.env.EQ_VALLEY_ONLY === '1';

for (const [route,steps] of Object.entries(routes).filter(([route])=>!valleyOnly || route==='MAP3 獣群の谷')) for (const accuracy of [.65,.8,.95]) {
  const runs=[];
  for (const season of data.seasons) for (let i=0;i<N;i++) runs.push(simulate(steps,accuracy,season,172903+i*7919));
  const wins = runs.filter(r=>r.won);
  const failures = Object.fromEntries([...new Set(runs.filter(r=>!r.won).map(r=>`${r.key}:${r.floor}`))].sort()
    .map(key=>[key,runs.filter(r=>!r.won&&`${r.key}:${r.floor}`===key).length]));
  out.push({route,accuracy,runs:runs.length,wins:wins.length,questions:median(wins.map(r=>r.questions)),hp:median(wins.map(r=>r.hp)),failures});
}
for (const level of [8,12,16]) {
  const runs=[];
  for (const season of data.seasons) for (let i=0;i<N;i++) {
    runs.push(simulate([['14','left']],.8,season,172903+i*7919,level));
  }
  const wins=runs.filter(r=>r.won);
  trained.push({level,accuracy:.8,runs:runs.length,wins:wins.length,questions:median(wins.map(r=>r.questions)),hp:median(wins.map(r=>r.hp))});
}
writeFileSync(process.env.EQ_RESULT ?? new URL('./results.json',import.meta.url),JSON.stringify({fingerprint,samplesPerSeason:N,results:out,trainedValley:trained},null,2)+'\n');
console.table(out);
console.table(trained);
