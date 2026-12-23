// Independent starts, with the expedition engine settling each battle and retaining attrition.
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { fixture, profiles, spec } from '../star-winrate/measure.mjs';
import { apByLevel } from '../gear-gap/earned-ap.mjs';
import { defaultPartySpecs } from '../../js/game-state.js';
import { maxHp, maxMp } from '../../js/character.js';
import { GameSession } from '../../js/save.js';
import { MemoryStorage } from '../../tests/helpers.js';
import {
  startRun, startNextBattle, afterBattle, chooseWorldBounty, flushPendingLoot, returnToTown, continueRun,
} from '../../js/dungeon.js';
import { runBattle, seedFor } from '../difficulty-step5/replay-combat.mjs';
import { prepareNextBattle } from '../../../sim/balance.mjs';
import { dropRefreshRole } from '../../js/drop-refresh.js';

const data = await loadLiveData();
spec.jobs = defaultPartySpecs(data).map(m => m.job);
const [mode = 'base', count = '30', shard = '0', parts = '1', from = '0'] = process.argv.slice(2);
const [n, part, total, first] = [count, shard, parts, from].map(Number);
assert([n,part,total,first].every(Number.isSafeInteger) && n > 0 && part >= 0 && part < total && first >= 0);
const cache = new Map();
const roles = ['normal','strong','midboss','boss','bounty'];
const gates = ['05','38'];
assert(['base','legacy','live','before','middle','fresh','entry'].includes(mode));
const sites = data.worldRoutes.nodes.filter(node => {
  if (['live','legacy'].includes(mode)) return gates.includes(node.key);
  if (mode === 'base') return node.rank >= 6 && node.rank <= 11;
  if (mode === 'entry') return [7,9,10].includes(node.rank);
  return node.rank === 10 && node.battles >= 6;
});

function party(node) {
  const star = node.rank, gap = Number(mode === 'entry'), lv = (star - gap) * 10;
  if (!cache.has(star)) {
    const profile = profiles.find(p => p.star === Math.min(8,star) && p.stage === 2);
    const ap = apByLevel[Math.min(lv,70)];
    const setup = fixture(data, {...profile, star, lv, offset:-gap, ap}, {supplies:'starter-budget'});
    cache.set(star, setup.game);
  }
  return structuredClone(cache.get(star));
}

function measure(node, i) {
  const key = node.key, star = node.rank;
  const session = new GameSession({storage:new MemoryStorage()});
  const game = party(node);
  const worldStoneId = 'map_stone_' + node.region;
  game.worldJourney.stones.push(worldStoneId);
  game.worldJourney.visited.push(key);
  session.startNew(game);
  startRun(data, session, {worldStoneId, dungeonId:node.id, stoneId:'00', seed:seedFor('upper',key,i)});
  if (mode === 'legacy') session.updateRun(r => { r.lateRestVersion = 1; });
  const row = {key, star, mode, i, fights:[], win:0};
  for (let floor=1; floor<=node.battles; floor++) {
    if (session.run.state === 'return_point') continueRun(session);
    const g = session.game;
    // Candidate rests exist only in this replay. Leave the game's published settings intact.
    if ((mode === 'before' && floor === node.battles) ||
        (mode === 'middle' && floor === Math.ceil(node.battles / 2) + 1) ||
        (mode === 'fresh' && floor === node.battles)) {
      for (const m of g.party) {
        if (m.hp <= 0) continue;
        const hp = maxHp(data,m), mp = maxMp(data,m);
        m.hp = Math.min(hp, m.hp + Math.round(hp * (mode === 'fresh' ? 1 : .35)));
        m.mp = Math.min(mp, m.mp + Math.round(mp * (mode === 'fresh' ? 1 : .25)));
      }
    }
    if (floor > 1) prepareNextBattle(data,g);
    startNextBattle(data,session);
    if (session.run.state === 'bounty_choice') {
      chooseWorldBounty(data,session,'skip',session.run.bountyEncounter.instanceId);
    }
    const battle = session.run.battle;
    const role = roles[Math.max(...battle.enemies.map(e => roles.indexOf(dropRefreshRole(data,e))))];
    const entry = session.game.party.map(m => [m.hp, maxHp(data,m), m.mp, maxMp(data,m)]);
    const foes = battle.enemies.map(e => [e.monsterId,e.lv,e.hp,e.actionCount]);
    const result = runBattle(data,session.game,battle,seedFor('answers',key,i,floor),1,'standard',{maxQuestions:600});
    assert.equal(result.questions,result.correct);
    assert(['win','loss'].includes(result.outcome));
    row.fights.push({role, entry, foes, q:result.questions, outcome:result.outcome,
      end:session.game.party.map(m => [m.hp,m.mp])});
    afterBattle(data,session);
    if (result.outcome === 'loss') break;
    flushPendingLoot(data,session);
    if (floor === node.battles) {
      assert.equal(session.run.state,'cleared');
      returnToTown(data,session);
      assert(session.game.cleared[node.id]);
      row.win = 1;
    }
  }
  return row;
}

for (let i=first+part; i<first+n; i+=total) {
  for (const node of sites) console.log(JSON.stringify(measure(node,i)));
}
