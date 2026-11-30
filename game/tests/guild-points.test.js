import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { createNewGame, normalizeGame } from '../js/game-state.js';
import { guildPointBase, ensureGuildRecords, awardBattleGuildPoints, awardFirstClear } from '../js/guild-points.js';
import { planWorldBounty } from '../js/encounter.js';
import { worldNode } from '../js/world-journey.js';

const data = realGameData({ world: true });
const specs = ['warrior','knight','white_mage','black_mage','thief','bard'].map(job => ({ name: job, job, icon: 'human_01' }));
const gp = data.balance.guild_points;
const fresh = () => { const g = createNewGame(data, specs); g.rankPoints = 0; g.catalog = { defeats: {} }; ensureGuildRecords(data, g); return g; };
const bossNode = () => data.worldRoutes.nodes.find(n => n.bossId);

test('初踏破は1回だけ、地点の★×初踏破倍率', () => {
  const g = fresh(), node = worldNode(data, 'A'), run = {};
  const line = awardFirstClear(data, g, run, node);
  assert.equal(line.points, guildPointBase(data, node.rank) * gp.first_clear_multiplier);
  assert.equal(awardFirstClear(data, g, run, node), null);
  assert.equal(g.rankPoints, line.points);
  assert.deepEqual(run.guildPoints, [line]);
});

test('ボスは初回が高く、2回目以降も繰り返し入る', () => {
  const g = fresh(), node = bossNode(), run = { dungeonId: node.id };
  const boss = () => [{ monsterId: node.bossId, boss: true, hp: 0 }];
  const first = awardBattleGuildPoints(data, g, run, boss());
  assert.equal(first[0].points, guildPointBase(data, node.rank) * gp.boss_first_multiplier);
  const again = awardBattleGuildPoints(data, g, run, boss());
  assert.equal(again[0].points, guildPointBase(data, node.rank) * gp.boss_repeat_multiplier);
  const third = awardBattleGuildPoints(data, g, run, boss());
  assert.equal(third[0].points, again[0].points);
  assert.deepEqual(awardBattleGuildPoints(data, g, run, [{ monsterId: node.bossId, boss: true, hp: 5 }]), []);
});

test('賞金首は毎回、モンスターの★×賞金首倍率', () => {
  const g = fresh(), m = data.monsters.get('wb_01_spirit');
  const run = { dungeonId: worldNode(data, 'A').id };
  for (let i = 0; i < 2; i++) {
    const [line] = awardBattleGuildPoints(data, g, run, [{ monsterId: m.id, boss: true, bounty: true, hp: 0 }]);
    assert.equal(line.points, guildPointBase(data, m.rank) * gp.bounty_kill_multiplier);
  }
});

test('図鑑はドロップ欄が開いた時に1回だけ', () => {
  const g = fresh(), node = worldNode(data, 'A');
  const id = data.worldRoutes.nodes.length && [...data.monsters.values()].find(m => m.role === 'normal' && m.dungeons.includes(node.id)).id;
  const run = { dungeonId: node.id };
  g.catalog.defeats[id] = 29;
  assert.deepEqual(awardBattleGuildPoints(data, g, run, [{ monsterId: id, hp: 0 }]), []);
  g.catalog.defeats[id] = 30;
  const [line] = awardBattleGuildPoints(data, g, run, [{ monsterId: id, hp: 0 }]);
  assert.equal(line.points, guildPointBase(data, data.monsters.get(id).rank) * gp.bestiary_multiplier);
  g.catalog.defeats[id] = 31;
  assert.deepEqual(awardBattleGuildPoints(data, g, run, [{ monsterId: id, hp: 0 }]), []);
});

test('導入前のセーブは済んだ初踏破・ボスを記録だけにし、ポイントを二重に渡さない', () => {
  const g = createNewGame(data, specs), node = bossNode();
  g.catalog = { defeats: {} };
  g.cleared = { [node.id]: 2 }; g.catalog.defeats[node.bossId] = 1; g.rankPoints = 300;
  delete g.guildRecords;
  ensureGuildRecords(data, g);
  assert.equal(awardFirstClear(data, g, {}, node), null);
  const [line] = awardBattleGuildPoints(data, g, { dungeonId: node.id }, [{ monsterId: node.bossId, boss: true, hp: 0 }]);
  assert.equal(line.points, guildPointBase(data, node.rank) * gp.boss_repeat_multiplier);
});

test('旧クエストは保証金を返して片付け、もう一度整えても二重に返さない', () => {
  const g = createNewGame(data, specs);
  g.gold = 100; g.quests = [{ type: 'gather', depositPaid: 40 }, { type: 'hunt', depositPaid: 10 }];
  g.board = { quests: [] }; g.explorationStories = { x: 1 };
  delete g.questRetirementVersion;
  normalizeGame(data, g);
  assert.equal(g.gold, 150);
  assert.deepEqual(g.quests, []);
  assert.equal(g.explorationStories, undefined);
  assert.ok(g.notices.some(n => n.includes('50 G')));
  g.quests = [{ depositPaid: 99 }];
  normalizeGame(data, g);
  assert.equal(g.gold, 150);
});

test('ワールドの賞金首は地点ごとの候補から出て、誘い香で出やすくなる', () => {
  const g = fresh(), node = worldNode(data, 'A');
  let plain = 0, lured = 0, seed = 1;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 3000; i++) {
    const p = planWorldBounty(data, g, node, rng);
    if (p) { plain++; assert.ok(data.monsters.get(p.monsterId).dungeons.includes(node.id)); assert.equal(data.monsters.get(p.monsterId).role, 'bounty'); }
    if (planWorldBounty(data, g, node, rng, { lure: true })) lured++;
  }
  assert.ok(plain > 0, 'bounty spawns');
  assert.ok(lured > plain, `${lured} > ${plain}`);
  const empty = data.worldRoutes.nodes.find(n => ![...data.monsters.values()].some(m => m.role === 'bounty' && m.dungeons.includes(n.id)));
  if (empty) assert.equal(planWorldBounty(data, g, empty, () => 0), null);
});

test('ポイントがたまれば遠征の勝利で試験のいらないランクに素材なしで上がり、試験のあるランクでは止まる', async () => {
  const { MemoryStorage } = await import('./helpers.js');
  const { GameSession } = await import('../js/save.js');
  const { startRun, startNextBattle, afterBattle } = await import('../js/dungeon.js');
  const { nextRankStatus } = await import('../js/town.js');
  const s = new GameSession({ storage: new MemoryStorage() });
  s.startNew(createNewGame(data, specs));
  const ePlus = data.ranks.find(r => r.id === 'E+');
  const dRank = data.ranks.find(r => r.id === 'D');
  s.update(g => { g.rankPoints = dRank.pointsRequired + 10; g.storage.materials = { slime_mat: 3, fort_bandit_mat: 99 }; });
  startRun(data, s, { dungeonId: 'world_a', stoneId: '00', quizState: null, seed: 3 });
  if (!s.run.battle) startNextBattle(data, s);
  const b = s.run.battle; b.result = 'win'; for (const e of b.enemies) e.hp = 0;
  afterBattle(data, s, () => {});
  assert.equal(s.game.rank, ePlus.id);
  assert.ok(s.run.rankUps.some(line => line.includes(ePlus.title)));
  assert.equal(s.game.storage.materials.slime_mat, 3, '試験のないランクは素材を納品しない');
  assert.equal(nextRankStatus(data, s.game).next.id, 'D');
  assert.ok(nextRankStatus(data, s.game).needs.includes('英語試験に合格する'));
});

test('試験のないランクは素材がなくても名声ポイントだけで上がり、試験のあるランクは素材と試験が要る', async () => {
  const { checkRankUp, nextRankStatus, promotionMaterialStatus } = await import('../js/town.js');
  const g = createNewGame(data, specs);
  g.storage.materials = {}; g.examsPassed = [];
  for (const rank of data.ranks.filter(r => !r.needsExam && r.materialStar))
    assert.equal(promotionMaterialStatus(data, g, rank).ready, true, rank.id);
  g.rankPoints = data.ranks.find(r => r.id === 'D+').pointsRequired;
  assert.ok(checkRankUp(data, g).length > 0);
  assert.equal(g.rank, 'E+', 'D は試験が要るので E+ で止まる');
  assert.ok(nextRankStatus(data, g).needs.includes('英語試験に合格する'));
  g.rank = 'D';
  assert.deepEqual(checkRankUp(data, g).length, 1);
  assert.equal(g.rank, 'D+');
});
