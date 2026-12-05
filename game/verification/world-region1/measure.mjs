import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadData, rngFor, chooseAction, prepareNextBattle, sourceFingerprint } from '../../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { buyGear, buyItem } from '../../js/town.js';
import { learnSkill, equipSkill, learnBlock, equipBlock } from '../../js/growth.js';
import { GameSession } from '../../js/save.js';
import { startRun, startNextBattle, afterBattle, chooseWorldExit, returnToTown, flushPendingLoot } from '../../js/dungeon.js';
import { nextTurn, prepareQuizAction, setPending, resolvePending } from '../../js/battle.js';
import { maxHp, maxMp, partyCanAct, equipFromStorage } from '../../js/character.js';
import { worldEntries, worldNode } from '../../js/world-journey.js';
import { MemoryStorage } from '../../tests/helpers.js';

const data = loadData(), fingerprint = sourceFingerprint();
const seasons = data.seasons.map(s => s.id);
const dates = data.balance.calendar?.days_per_month ?? 30;
const cases = [
  { id: 'left', steps: [['A','left'], ['B','forward'], ['D','forward'], ['G','forward']], goal: 'region1_frontier' },
  { id: 'right', steps: [['A','right'], ['C','forward'], ['D','forward'], ['G','forward']], goal: 'region1_frontier' },
  { id: 'cemetery', steps: [['A','left'], ['B','forward'], ['D','left'], ['E']] },
  { id: 'hill', steps: [['A','right'], ['C','right'], ['F']] },
];
const accuracies = [.65,.8,.95];
const count = 24, firstSeed = 172903, seedStep = 7919;
const itemIds = ['potion','ether','revive_salts','antidote'];
const itemCounts = game => Object.fromEntries(itemIds.map(id => [id, game.items[id] ?? 0]));
const round = n => Math.round(n * 100) / 100;
const partyRatio = (game, resource) => game.party.reduce((sum, m) => sum + m[resource] /
  Math.max(1, resource === 'hp' ? maxHp(data,m) : maxMp(data,m)), 0) / game.party.length;

// Enforce equipment by job, not by character index from an older party template.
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
    for (const skill of [...data.skills.values()].filter(s => s.job===member.job && !s.isFinal)) {
      if (!learnBlock(data,member,skill)) {
        learnSkill(data,member,skill.id);
        if (!equipBlock(data,member,skill)) equipSkill(data,member,skill.id);
      }
    }
  }
  for (const [id, expected] of Object.entries({ potion:3, ether:2, revive_salts:1, antidote:1 })) {
    const before = game.gold;
    assert.equal(buyItem(data,game,id,expected),expected);
    purchases.push({ id,count:expected,gold:before-game.gold });
  }
  return { game,purchases };
}

function simulate(route, season, accuracy, seed) {
  const { game } = preparedNewGame();
  game.day = 1 + seasons.indexOf(season) * dates;
  const storage = new MemoryStorage();
  let session = new GameSession({ storage });
  session.startNew(game);
  const startItems = itemCounts(game);
  assert.deepEqual(worldEntries(data, session.game).map(n => n.key), ['A']);
  startRun(data, session, { dungeonId:'region1_a', stoneId:'00', quizState:{ asked:0 }, seed });
  assert.equal(session.run.worldSeason, season);
  const answer = rngFor(seed ^ 0x5f3759df);
  const stages = [];
  let reloaded = false;
  for (const [key, direction] of route.steps) {
    const node = worldNode(data,key);
    assert.equal(session.run.dungeonId, node.id);
    let questions = 0, fights = 0, lastResult;
    while (session.run?.state === 'ready') {
      if (session.run.battlesDone) prepareNextBattle(data,session.game);
      startNextBattle(data,session);
      const b = session.run.battle;
      let iterations = 0;
      while (nextTurn(data,session.game,b)) {
        if (++iterations > 1500) throw new Error('action cap: '+JSON.stringify({ seed, route:route.id, key, season, accuracy }));
        if (!prepareQuizAction(data,session.game,b)) continue;
        setPending(b,chooseAction(data,session.game,b),{wordId:'synthetic',reason:'neutral'});
        resolvePending(data,session.game,b,answer() < accuracy);
        questions++; session.run.quiz.asked++;
      }
      fights++;
      lastResult = afterBattle(data,session);
      if (session.run) flushPendingLoot(data,session);
      if (!reloaded && session.run) {
        const before = structuredClone(session.run);
        session = new GameSession({ storage });
        assert.deepEqual(session.run, before);
        reloaded = true;
      }
    }
    const won = session.run?.state === 'cleared';
    stages.push({ key, questions, fights, won, wiped: lastResult?.wiped ?? false,
      hp: round(partyRatio(session.game,'hp')), mp: round(partyRatio(session.game,'mp')),
      alive: session.game.party.filter(m => partyCanAct({party:[m]})).length,
    });
    if (!won) break;
    assert.equal(fights,node.battles);
    if (direction) {
      const arrival = chooseWorldExit(data,session,direction,session.run.worldVisit);
      if (arrival) {
        assert.equal(arrival.stoneId,route.goal);
        assert.equal(session.run.state,'cleared');
        assert.ok(session.game.worldJourney.stones.includes(route.goal));
      }
    }
  }
  const cleared = stages.length === route.steps.length && stages.every(stage => stage.won);
  if (cleared) returnToTown(data,session);
  const endItems = itemCounts(session.game);
  return { route:route.id, season, accuracy, seed, cleared, reloaded, stages,
    endDay:session.game.day, goldDelta:session.game.gold-game.gold,
    consumed:Object.fromEntries(itemIds.map(id=>[id,startItems[id]-endItems[id]])),
    levels:session.game.party.map(m=>m.lv) };
}

const runs = [];
for (const route of cases) for (const season of seasons) for (const accuracy of accuracies) {
  for (let i = 0; i < count; i++) runs.push(simulate(route,season,accuracy,firstSeed + i * seedStep));
}
const median = values => {
  const sorted = values.slice().sort((a,b)=>a-b);
  const mid = Math.floor(sorted.length/2);
  return sorted.length ? round(sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2) : null;
};
const sum = (arr,key) => arr.reduce((acc,x)=>acc+x[key],0);
const byRoute = [];
const byStage = [];
for (const route of cases) for (const accuracy of accuracies) {
  const r = runs.filter(r=>r.route===route.id && r.accuracy===accuracy);
  const wins = r.filter(r=>r.cleared);
  byRoute.push({ route:route.id,accuracy,runs:r.length,clears:wins.length,
    wipes:r.filter(x=>x.stages.some(s=>s.wiped)).length,
    medianWinQuestions:median(wins.map(x=>sum(x.stages,'questions'))),
    medianWinHP:median(wins.map(x=>x.stages.at(-1).hp)), medianWinMP:median(wins.map(x=>x.stages.at(-1).mp)),
    medianWinGold:median(wins.map(x=>x.goldDelta)),
    medianWinItems:median(wins.map(x=>Object.values(x.consumed).reduce((a,b)=>a+b,0))),
    seasons:Object.fromEntries(seasons.map(s=>[s,wins.filter(w=>w.season===s).length])) });
  for (const [key] of route.steps) {
    const stage = r.flatMap(x=>x.stages).filter(x=>x.key===key);
    const stageWins = stage.filter(x=>x.won);
    byStage.push({ route:route.id, accuracy, key, reached:stage.length, cleared:stageWins.length,
      medianWinQuestions:median(stageWins.map(x=>x.questions)), medianWinHP:median(stageWins.map(x=>x.hp)),
      medianWinMP:median(stageWins.map(x=>x.mp)), minWinAlive:stageWins.length ? Math.min(...stageWins.map(x=>x.alive)) : null });
  }
}
const fixture = preparedNewGame();
const meta = { fingerprint, sourceUnchanged:sourceFingerprint()===fingerprint, count, accuracies, firstSeed, seedStep,
  fixture:{goldAfterPreparation:fixture.game.gold, items:itemCounts(fixture.game), purchases:fixture.purchases,
    party:fixture.game.party.map(m=>({job:m.job,skills:m.learned,equipment:Object.fromEntries(Object.entries(m.equip).filter(([,g])=>g).map(([slot,g])=>[slot,g.id]))}))}, byRoute, byStage, totalRuns:runs.length,
  reloaded:runs.filter(r=>r.reloaded).length };
const output = new URL('./results.json',import.meta.url);
writeFileSync(output, JSON.stringify(meta,null,2)+'\n');
console.table(byRoute);
