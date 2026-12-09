import test from 'node:test';
import assert from 'node:assert/strict';
import { createBattle, makeEnemy, nextTurn } from '../js/battle.js';
import { buildGameData } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';

const data = buildGameData(loadRaw());

function enemyHealTurn({ silenced = false, cursed = false, alternative = false } = {}) {
  const game = createNewGame(data, defaultPartySpecs(data));
  const caster = makeEnemy(data, 'cave_bat');
  const target = makeEnemy(data, 'slime');
  const backup = makeEnemy(data, 'nut_squirrel');
  assert.equal(caster.skillProfile.version, 2);
  const spell = caster.skillProfile.skills.find(skill => skill.kind === 'heal');
  assert.equal(spell.magic, true);
  assert.equal(spell.rate, 0.20);
  // Isolate the authored spell from unrelated weighted attacks; retain its
  // targeting rules, cost, and effects in the real enemy turn.
  caster.skillProfile = { ...caster.skillProfile, skills: [spell] };
  caster.mp = Math.max(caster.mp, spell.mp);
  target.hp = Math.max(1, Math.floor(target.maxHp * .15));
  backup.hp = Math.max(1, Math.floor(backup.maxHp * .35));
  assert.notEqual(target.maxHp, caster.maxHp, 'the fixture must distinguish recipient HP from caster HP');
  if (silenced) caster.statuses.silence = { turns: 3 };
  if (cursed) target.statuses.curse = { turns: 3 };
  const enemies = [caster, target, ...(alternative ? [backup] : [])];
  const battle = createBattle(data, game, { enemies, seed: 917 });
  battle.round = 1;
  battle.queue = [{ side: 'enemy', i: 0 }, { side: 'ally', i: 0 }];
  const initial = enemies.map(enemy => enemy.hp);
  const actions = [];
  assert.ok(nextTurn(data, game, battle, { onEnemyAction: (_i, name) => actions.push(name) }));
  return { spell, enemies, initial, actions };
}

test('現行の敵回復は受け手の最大HP割合で回復する', () => {
  const { enemies, initial, actions, spell } = enemyHealTurn();
  assert.deepEqual(actions, [spell.name]);
  assert.equal(enemies[1].hp - initial[1], Math.round(enemies[1].maxHp * .20));
});

test('沈黙中の敵は魔法回復を使えない', () => {
  const { enemies, initial, actions, spell } = enemyHealTurn({ silenced: true });
  assert.ok(!actions.includes(spell.name));
  assert.equal(enemies[1].hp, initial[1]);
});

test('敵回復は呪われた味方を飛ばし、ほかに候補がなければ発動しない', () => {
  const { enemies, initial, actions, spell } = enemyHealTurn({ cursed: true, alternative: true });
  assert.deepEqual(actions, [spell.name]);
  assert.equal(enemies[1].hp, initial[1]);
  assert.equal(enemies[2].hp - initial[2], Math.round(enemies[2].maxHp * .20));
  const onlyCursed = enemyHealTurn({ cursed: true });
  assert.ok(!onlyCursed.actions.includes(onlyCursed.spell.name));
  assert.equal(onlyCursed.enemies[1].hp, onlyCursed.initial[1]);
});
