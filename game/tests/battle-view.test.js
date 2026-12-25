import test from 'node:test';
import assert from 'node:assert/strict';
import { battleConditionLabels, enemyDisplayOrders, battleEnemyMark, upcomingBattleActors } from '../js/ui/battle-view.js';
import { readCsv } from './helpers.js';

const data = { statusEffects: new Map(readCsv('status_effects.csv').rows.map((row) => [row.id, row])) };

test('戦闘の状態表示に障壁の残りHPと次の技能強化を含め、戦闘状態を変更しない', () => {
  const unit = { hp: 80, statuses: { poison: { turns: 2 } }, buffs: { barrier: [42, 3], str: [.2, 2] }, normalSkillReady: true };
  const before = structuredClone(unit);
  const labels = battleConditionLabels(data, unit);
  assert.deepEqual(labels, ['毒', '障壁 42 HP', '次の攻撃技能を強化']);
  assert.ok(!labels.some((label) => label.includes('%')));
  assert.deepEqual(unit, before);
});

test('障壁を消費し終えた時・効果終了時・戦闘不能時は有効な障壁として表示しない', () => {
  for (const barrier of [[0, 2], [-5, 2], [42, 0], [42, -1], [NaN, 2]]) {
    assert.deepEqual(battleConditionLabels(data, { hp: 80, statuses: {}, buffs: { barrier } }), []);
  }
  assert.deepEqual(battleConditionLabels(data, { hp: 0, statuses: {}, buffs: { barrier: [42, 3] }, normalSkillReady: true }), []);
  assert.deepEqual(battleConditionLabels(data, { statuses: {} }), []);
});

test('準備効果が消えたら技能強化表示も消え、既存の状態異常名は残る', () => {
  assert.deepEqual(battleConditionLabels(data, { hp: 80, statuses: { silence: {}, blind: {} }, buffs: {}, normalSkillReady: false }), ['沈黙', '暗闇']);
  assert.deepEqual(battleConditionLabels(data, { hp: 0, statuses: { curse: {} }, buffs: { barrier: [42, 3] } }), ['呪い']);
});

test('1〜5体のボスを中央寄りに表示し、敵の配列とDOMインデックスは変更しない', () => {
  for (let count = 1; count <= 5; count++) {
    for (let boss = 0; boss < count; boss++) {
      const enemies = Array.from({length: count}, (_, i) => ({id: i, boss: i === boss}));
      const before = structuredClone(enemies);
      const orders = enemyDisplayOrders(enemies);
      assert.equal(orders[boss], Math.floor((count - 1) / 2));
      assert.deepEqual([...orders].sort((a,b) => a-b), enemies.map(e => e.id));
      assert.deepEqual(enemies, before);
    }
    assert.deepEqual(enemyDisplayOrders(Array.from({length:count}, () => ({}))), Array.from({length:count}, (_,i) => i));
  }
  assert.deepEqual(enemyDisplayOrders([{boss:true}, ...Array.from({length:7},()=>({}))]), [0,1,2,3,4,5,6,7]);
});


test('次の行動は現在の行動列から、行動可能な味方と敵を最大3件表示する', () => {
  const game = { party: [{ hp: 10 }, { hp: 0 }, { hp: 10 }, { hp: 10 }] };
  const battle = {
    round: 1, rng: 317, turn: { side: 'ally', i: 0 },
    allies: [{ statuses: {} }, { statuses: {} }, { statuses: { sleep: {} } }, { statuses: { paralysis: {} } }],
    enemies: [{ hp: 10, statuses: { petrify: {} } }, { hp: 10, statuses: {} }, { hp: 10, statuses: {} }],
    queue: [
      { side: 'ally', i: 1 }, { side: 'enemy', i: 0 }, { side: 'ally', i: 2 },
      { side: 'enemy', i: 1 }, { side: 'ally', i: 3 }, { side: 'enemy', i: 2 }, { side: 'ally', i: 0 },
    ],
  };
  const before = structuredClone({ game, battle });
  assert.deepEqual(upcomingBattleActors(data, game, battle), battle.queue.slice(3, 6));
  assert.deepEqual({ game, battle }, before);
  battle.queue.unshift(battle.queue.pop());
  assert.deepEqual(upcomingBattleActors(data, game, battle), [battle.queue[0], ...battle.queue.slice(4, 6)]);
  battle.result = 'win';
  assert.deepEqual(upcomingBattleActors(data, game, battle), []);
});

test('ため中の敵は通常枠を飛ばし、実行できる巡末の行動だけを続けて表示する', () => {
  const game = { party: [{ hp: 10 }] };
  const ally = { side: 'ally', i: 0 };
  const chargingEnemy = (round, statuses = {}) => ({ hp: 10, statuses, redesignCharge: { round, skill: { magic: true }, targets: [0] } });
  const battle = {
    round: 2,
    allies: [{ statuses: {} }],
    enemies: [chargingEnemy(2), chargingEnemy(3), chargingEnemy(2, { silence: {} })],
    queue: [{ side: 'enemy', i: 0 }, ally, { side: 'enemy', i: 1 }, { side: 'enemy', i: 2 }],
  };
  assert.deepEqual(upcomingBattleActors(data, game, battle), [ally, { side: 'enemy', i: 0 }]);
  battle.round = 1;
  battle.queue = [];
  assert.deepEqual(upcomingBattleActors(data, game, battle), []);
});


test('希少種の頭上ラベルを非表示にし、逃走・ボス・エリートの表示は維持する', () => {
  assert.equal(battleEnemyMark({ rare: {}, hp: 10 }), '');
  assert.equal(battleEnemyMark({ rare: {}, hp: 0 }), '');
  assert.equal(battleEnemyMark({ rare: {}, hp: 0, fled: true }), '逃走');
  assert.equal(battleEnemyMark({ hp: 10 }), '');
  assert.equal(battleEnemyMark({ boss: true }), '👑');
  assert.equal(battleEnemyMark({ eliteId: 'saved' }), '◆');
  assert.equal(battleEnemyMark({ boss: true, eliteId: 'saved' }), '👑 ◆');
});
