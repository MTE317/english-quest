import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { withStar2EnemyStats } from './pilot.mjs';
import { MemoryStorage } from '../../tests/helpers.js';
import { GameSession } from '../../js/save.js';
import { afterBattle, chooseWorldBounty, flushPendingLoot, seededRng, startNextBattle, startRun } from '../../js/dungeon.js';
import { planWorldBounty } from '../../js/encounter.js';
import { actionOptions, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { maxHp, maxMp } from '../../js/character.js';
import { chooseAction, prepareNextBattle, rngFor } from '../../../sim/balance.mjs';

const [path] = process.argv.slice(2);
const fixtures = JSON.parse(readFileSync(path, 'utf8')).results.public80.runs.map(run => run.star2EntrySnapshot);
assert.ok(fixtures.length && fixtures.every(Boolean), '全シードで★2初到達時の保存が必要です');
const live = await loadLiveData(), pilot = withStar2EnemyStats(live);

function replay(data, node, fixture) {
  const session = new GameSession({ storage: new MemoryStorage() });
  session.startNew(structuredClone(fixture.game));
  startRun(data, session, { dungeonId: fixture.site, stoneId: '00', worldStoneId: 'map_stone_2', seed: fixture.seed });
  // 初到達時の実取得装備・覚えたスキル・道具で、各地点に入場した場合を個別に比較する。
  session.updateRun((run, game) => {
    run.dungeonId = node.id;
    run.worldSeason = fixture.season;
    run.route = data.dungeonFloors.filter(row => row.dungeonId === node.id);
    run.bounty = planWorldBounty(data, game, node, seededRng(run), { presented: [] });
  });
  const answer = rngFor(fixture.seed ^ 0x31a981c2);
  const rows = [];
  while (session.run && session.run.state !== 'cleared') {
    if (session.run.state === 'loot') {
      flushPendingLoot(data, session);
      continue;
    }
    assert.equal(session.run.state, 'ready');
    prepareNextBattle(data, session.game);
    startNextBattle(data, session);
    if (session.run.state === 'bounty_choice') {
      chooseWorldBounty(data, session, 'skip', session.run.bountyEncounter.instanceId);
    }
    const b = session.run.battle, game = session.game;
    const ratio = (key, max) => game.party.reduce((n, m) => n + m[key], 0) / game.party.reduce((n, m) => n + max(data, m), 0);
    const row = { floor: session.run.floor, foes: b.enemies.map(e => e.monsterId), boss: b.enemies.some(e => e.boss),
      arrivalHp: ratio('hp', maxHp), arrivalMp: ratio('mp', maxMp), questions: 0 };
    let ticks = 0;
    while (!b.result && ticks++ < 1500 && nextTurn(data, game, b)) {
      if (!prepareQuizAction(data, game, b)) continue;
      const i = b.turn.i;
      const warned = b.enemies.some(e => e.redesignCharge?.round === b.round && e.redesignCharge.targets.includes(i));
      const action = warned ? { type: 'redesignGuard' } : chooseAction(data, game, b, actionOptions(data, game, b, i));
      setPending(b, action, { wordId: 'verification' });
      resolvePending(data, game, b, answer() < .8);
      row.questions++;
    }
    assert.ok(['win', 'lose'].includes(b.result), node.id + ' ' + row.floor);
    rows.push({ ...row, outcome: b.result, rounds: b.round });
    const settled = afterBattle(data, session);
    rows.at(-1).xp = settled.growth[0]?.xp ?? null;
  }
  return { cleared: session.run?.state === 'cleared', rows };
}

const results = [];
for (const node of live.worldRoutes.nodes.filter(n => n.rank === 2)) for (const fixture of fixtures) {
  const baseline = replay(live, node, fixture);
  const scaled = replay(pilot, node, fixture);
  assert.deepEqual(scaled.rows[0].foes, baseline.rows[0].foes, node.id);
  results.push({ site: node.id, seed: fixture.seed, baseline, scaled });
}
console.log(JSON.stringify(results, null, 2));
