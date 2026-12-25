import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadData, rngFor, chooseAction, prepareNextBattle, sourceFingerprint } from '../../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { buyGear, buyItem, itemShopStock, revive, reviveCost, stayInn } from '../../js/town.js';
import { feeTier } from '../legacy-town/legacy-town.mjs';
import { learnSkill, equipSkill, learnBlock, equipBlock } from '../../js/growth.js';
import { GameSession } from '../../js/save.js';
import { startRun, startNextBattle, afterBattle, chooseWorldExit, returnToTown, flushPendingLoot } from '../../js/dungeon.js';
import { nextTurn, prepareQuizAction, setPending, resolvePending } from '../../js/battle.js';
import { maxHp, maxMp, partyCanAct, equipFromStorage, equipRecommended } from '../../js/character.js';
import { worldEntries, worldNode } from '../../js/world-journey.js';
import { cureAtTemple } from '../../js/temple.js';
import { MemoryStorage } from '../../tests/helpers.js';

const data = loadData({ worldLayout: 'region1' }), fingerprint = sourceFingerprint();
const seasons = data.seasons.map(s => s.id);
const dates = data.balance.calendar?.days_per_month ?? 30;
const cases = [
  { id: 'left', steps: [['A','left'], ['B','forward'], ['D','forward'], ['G','forward']], goal: 'region1_frontier' },
  { id: 'right', steps: [['A','right'], ['C','forward'], ['D','forward'], ['G','forward']], goal: 'region1_frontier' },
  { id: 'cemetery', steps: [['A','left'], ['B','forward'], ['D','left'], ['E']] },
  { id: 'hill', steps: [['A','right'], ['C','right'], ['F']] },
];
const accuracies = [.65,.8,.95];
const mode = process.env.EQ_ROUTE_MODE ?? 'direct';
assert.ok(['direct','resupply','retry','rebuild'].includes(mode), mode);
const hasRetry = mode === 'retry' || mode === 'rebuild';
const maxRecoveryTrips = 3;
const count = Number(process.env.EQ_SAMPLES ?? '24');
assert.ok(Number.isInteger(count) && count > 0);
const firstSeed = 172903, seedStep = 7919;
const restock = { potion:3, ether:2, revive_salts:1, antidote:1 };
const itemIds = Object.keys(restock);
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

function readiness(game) {
  return {
    gold: game.gold,
    able: game.party.filter(member => partyCanAct({party:[member]})).length,
    hp: round(partyRatio(game,'hp')),
    mp: round(partyRatio(game,'mp')),
    items: itemCounts(game),
  };
}

function restInTown(game, spent) {
  const entryGold = game.gold;
  const costs = { revival:0, cure:0, inn:0, items:0 };
  const pay = (category, action) => {
    const before = game.gold;
    const result = action();
    costs[category] += before - game.gold;
    return result;
  };
  for (const [i, member] of game.party.entries()) {
    if (member.hp <= 0 && game.gold >= reviveCost(data,member)) pay('revival', () => revive(data,game,i));
    const cureCost = data.balance.temple?.cure_gold
      ?? data.economy.get(Math.max(1,...Object.keys(game.cleared ?? {}).map(id=>data.dungeons.get(id)?.rank ?? 1))).curse_cure;
    if (member.persist?.length && game.gold >= cureCost) pay('cure', () => cureAtTemple(data,game,member));
    investAp(member);
    equipRecommended(data,game,member);
  }
  const innCost = data.economy.get(feeTier(data,game)).inn_cheap;
  if (game.gold >= innCost) pay('inn', () => stayInn(data,game,false));
  for (const [id, target] of Object.entries(restock)) {
    const price = itemShopStock(data,game).find(x=>x.item.id===id)?.price;
    const count = price > 0 ? Math.min(Math.floor(game.gold/price),target-(game.items[id] ?? 0)) : 0;
    if (count > 0) {
      const bought = pay('items', () => buyItem(data,game,id,count));
      spent.restocked[id] = (spent.restocked[id] ?? 0)+bought;
    }
  }
  spent.gold += entryGold-game.gold;
  spent.visits++;
  return costs;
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
  let prepared = false;
  let attemptedRetry = false;
  let retry = null;
  const town = { gold:0,visits:0,restocked:{} };
  const steps = route.steps;
  const playNode = (key, answerRng = answer) => {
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
        resolvePending(data,session.game,b,answerRng() < accuracy);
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
    return { key, questions, fights, won, wiped: lastResult?.wiped ?? false,
      hp: round(partyRatio(session.game,'hp')), mp: round(partyRatio(session.game,'mp')),
      alive: session.game.party.filter(m => partyCanAct({party:[m]})).length,
    };
  };
  for (let index=0; index<steps.length; index++) {
    const [key,direction] = steps[index];
    const node = worldNode(data,key);
    assert.equal(session.run.dungeonId, node.id);
    const stage = playNode(key);
    const { won, fights } = stage;
    stages.push(stage);
    if (!won) {
      if (hasRetry && !attemptedRetry && index===steps.length-1 && !session.run) {
        attemptedRetry = true;
        const before = readiness(session.game);
        const costs = restInTown(session.game,town);
        const firstRest = readiness(session.game);
        const recoveryTrips = [];
        let after = firstRest;
        if (mode === 'rebuild' && node.id === 'region1_g') {
          // 基礎戦力が戻るまで、手前の草原を最大3周。峠用の正誤乱数は消費しない。
          for (let i = 0; i < maxRecoveryTrips && after.able > 0 && (after.able < 6 || after.hp < .85); i++) {
            const tripSeed = (seed ^ Math.imul(i+1, 0x1e35a7bd)) >>> 0;
            startRun(data,session,{ dungeonId:'region1_a',stoneId:'00',quizState:{asked:0},seed:tripSeed });
            const trip = playNode('A',rngFor(tripSeed ^ 0x275ead3f));
            if (trip.won) returnToTown(data,session);
            const goldAfterTrip = session.game.gold;
            const recoveryCosts = restInTown(session.game,town);
            recoveryTrips.push({ ...trip, goldBefore:after.gold, goldAfterTrip, costs:recoveryCosts });
            after = readiness(session.game);
            if (!trip.won) break;
          }
        }
        const canEnter = worldEntries(data,session.game).some(n=>n.id===node.id);
        const ready = mode !== 'rebuild' || node.id !== 'region1_g' || (after.able === 6 && after.hp >= .85);
        retry = { before, costs, firstRest, after, recoveryTrips, lossFight:fights, started:after.able > 0 && canEnter && ready,
          blocked: after.able === 0 ? 'no-member-able' : !canEnter ? 'entrance-unavailable' : ready ? null : 'party-not-ready' };
        if (!retry.started) break;
        startRun(data,session,{ dungeonId:node.id,stoneId:'00',quizState:{asked:0},seed:seed^0x08b62e58 });
        index--;
        continue;
      }
      break;
    }
    assert.equal(fights,node.battles);
    if (mode !== 'direct' && !prepared && index===steps.length-2) {
      // Return after clearing the waypoint. The final site is not yet visited, so replay the waypoint from its unlocked entrance.
      prepared = true;
      returnToTown(data,session);
      restInTown(session.game,town);
      if (!partyCanAct(session.game)) break;
      startRun(data,session,{ dungeonId:node.id,stoneId:'00',quizState:{asked:0},seed:seed^0x2fa332cc });
      index--;
      continue;
    }
    if (direction) {
      const arrival = chooseWorldExit(data,session,direction,session.run.worldVisit);
      if (arrival) {
        assert.equal(arrival.stoneId,route.goal);
        assert.equal(session.run.state,'cleared');
        assert.ok(session.game.worldJourney.stones.includes(route.goal));
      }
    }
  }
  const cleared = stages.at(-1)?.key===route.steps.at(-1)[0] && Boolean(stages.at(-1)?.won)
    && (route.goal ? session.game.worldJourney.stones.includes(route.goal) : true);
  if (cleared) returnToTown(data,session);
  const endItems = itemCounts(session.game);
  return { route:route.id, season, accuracy, seed, cleared, reloaded, stages,
    endDay:session.game.day, goldDelta:session.game.gold-game.gold,town,attemptedRetry,retry,
    consumed:Object.fromEntries(itemIds.map(id=>[id,startItems[id]+(town.restocked[id] ?? 0)-endItems[id]])),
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
const byRetry = [];
for (const route of cases) for (const accuracy of accuracies) {
  const r = runs.filter(r=>r.route===route.id && r.accuracy===accuracy);
  const wins = r.filter(r=>r.cleared);
  if (hasRetry) {
    const attempted = r.filter(x=>x.retry);
    const started = attempted.filter(x=>x.retry.started);
    const blocked = attempted.filter(x=>!x.retry.started);
    byRetry.push({ route:route.id, accuracy, eligible:attempted.length, started:started.length,
      won:started.filter(x=>x.cleared).length,
      blocked:Object.fromEntries(['no-member-able','entrance-unavailable',...(mode === 'rebuild' ? ['party-not-ready'] : [])].map(k=>[k,blocked.filter(x=>x.retry.blocked===k).length])),
      medianFirstLossFight:median(attempted.map(x=>x.retry.lossFight)),
      medianGoldBefore:median(attempted.map(x=>x.retry.before.gold)),
      medianGoldAfter:median(attempted.map(x=>x.retry.after.gold)),
      medianRevival:median(attempted.map(x=>x.retry.costs.revival)),
      medianCure:median(attempted.map(x=>x.retry.costs.cure)),
      medianInn:median(attempted.map(x=>x.retry.costs.inn)),
      medianItems:median(attempted.map(x=>x.retry.costs.items)),
      restoredAll:attempted.filter(x=>x.retry.after.able===6).length,
      medianAbleOnRetry:median(started.map(x=>x.retry.after.able)),
      medianHpOnRetry:median(started.map(x=>x.retry.after.hp)),
      medianMpOnRetry:median(started.map(x=>x.retry.after.mp)),
      medianRetryLossFight:median(started.filter(x=>!x.cleared).map(x=>x.stages.at(-1).fights)),
      ...(mode === 'rebuild' && route.goal ? {
        recoveryApplicants:attempted.filter(x=>x.retry.recoveryTrips.length).length,
        recoveryWipes:attempted.filter(x=>x.retry.recoveryTrips.some(y=>y.wiped)).length,
        fullyReady:attempted.filter(x=>x.retry.after.able===6 && x.retry.after.hp>=.85).length,
        medianRecoveryTrips:median(attempted.map(x=>x.retry.recoveryTrips.length)),
        medianExtraQuestions:median(attempted.map(x=>sum(x.retry.recoveryTrips,'questions'))),
        medianAbleAfterRecovery:median(attempted.map(x=>x.retry.after.able)),
      } : {}),
    });
  }
  byRoute.push({ route:route.id,accuracy,runs:r.length,clears:wins.length,
    wipes:r.filter(x=>x.stages.some(s=>s.wiped)).length,
    medianWinTownCost:median(wins.map(x=>x.town.gold)),
    attemptedRetries:r.filter(x=>x.attemptedRetry).length,
    medianWinQuestions:median(wins.map(x=>sum(x.stages,'questions'))),
    medianWinHP:median(wins.map(x=>x.stages.at(-1).hp)), medianWinMP:median(wins.map(x=>x.stages.at(-1).mp)),
    medianWinGold:median(wins.map(x=>x.goldDelta)),
    medianWinItems:median(wins.map(x=>Object.values(x.consumed).reduce((a,b)=>a+b,0))),
    seasons:Object.fromEntries(seasons.map(s=>[s,wins.filter(w=>w.season===s).length])) });
  for (const [key] of route.steps) {
    const stage = r.map(x=>x.stages.findLast(s=>s.key===key)).filter(Boolean);
    const stageWins = stage.filter(x=>x.won);
    byStage.push({ route:route.id, accuracy, key, reached:stage.length, cleared:stageWins.length,
      medianWinQuestions:median(stageWins.map(x=>x.questions)), medianWinHP:median(stageWins.map(x=>x.hp)),
      medianWinMP:median(stageWins.map(x=>x.mp)), minWinAlive:stageWins.length ? Math.min(...stageWins.map(x=>x.alive)) : null });
  }
}
const fixture = preparedNewGame();
const meta = { mode, fingerprint, sourceUnchanged:sourceFingerprint()===fingerprint, count, accuracies, firstSeed, seedStep,
  fixture:{goldAfterPreparation:fixture.game.gold, items:itemCounts(fixture.game), purchases:fixture.purchases,
    party:fixture.game.party.map(m=>({job:m.job,skills:m.learned,equipment:Object.fromEntries(Object.entries(m.equip).filter(([,g])=>g).map(([slot,g])=>[slot,g.id]))}))}, byRoute, byStage, ...(hasRetry ? { byRetry } : {}), totalRuns:runs.length,
  reloaded:runs.filter(r=>r.reloaded).length };
const report = process.env.EQ_RETRY_SUMMARY === '1' && hasRetry
  ? Object.fromEntries(['mode','fingerprint','sourceUnchanged','count','accuracies','firstSeed','seedStep',
    'totalRuns','reloaded','byRetry'].map(k => [k,meta[k]]))
  : meta;
const output = new URL(process.env.EQ_RESULT ?? (mode==='direct' ? './results-direct-after.json' : `./results-${mode}.json`),import.meta.url);
writeFileSync(output, JSON.stringify(report,null,2)+'\n');
console.table(byRetry.length ? byRetry : byRoute);
