import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { createEnemyCountDebugSession } from './fixtures/debug-battle.js';
import { enemySpriteUrl } from '../js/ui/enemy-sprite.js';

const data = realGameData({ world: 'map1' });
const start = count => createEnemyCountDebugSession(data, { count, stoneId: '00' });

test('敵5体と8体の固定編成を、味方6人の新しいテスト戦闘に読み込む', () => {
  const five = start(5);
  const eight = start(8);
  const fiveEnemies = five.run.battle.enemies;
  const eightEnemies = eight.run.battle.enemies;
  assert.equal(fiveEnemies.length, 5);
  assert.equal(eightEnemies.length, 8);
  assert.equal(eight.run.battle.allies.length, 6);
  assert.deepEqual(fiveEnemies, eightEnemies.slice(0, 5));
  assert.equal(new Set(eightEnemies.map(enemy => enemy.monsterId)).size, 8);
  assert.ok(eightEnemies.every(enemy => enemy.hp === enemy.maxHp && enemy.hp > 0));
  assert.ok(eightEnemies.every(enemy => enemySpriteUrl(eight.run.dungeonId, enemy.monsterId)));

  fiveEnemies[0].hp = 0;
  assert.ok(start(5).run.battle.enemies[0].hp > 0);
  assert.throws(() => start(6), /5体か8体/);
});
