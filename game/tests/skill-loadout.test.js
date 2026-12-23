import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData, GAME_FILES } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { actionOptions, createBattle, makeEnemy } from '../js/battle.js';
import { changeJob, usedCapacity } from '../js/growth.js';
import { moveSkill, replaceSkills, saveLoadout } from '../js/skill-loadout.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage, readCsv, readJson } from './helpers.js';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, file]) =>
  [key, file.endsWith('.json') ? readJson(file) : readCsv(file).rows]));
raw.warriorSkillRefresh = { ...raw.warriorSkillRefresh, enabled: true };
const data = buildGameData(raw);
const attacks = ['warrior-A01', 'warrior-A02', 'knight-A01', 'warrior-A06'].map(id => 'V2-' + id);
const finals = ['warrior', 'knight', 'black_mage', 'white_mage'].map(job => `V2-${job}-U01`);
function setup() {
  const game = createNewGame(data, defaultPartySpecs(data));
  const m = game.party[0];
  m.learned = [...attacks, ...finals, 'V2-warrior-P01'];
  m.loadout = { actions: attacks.slice(0, 3), passives: ['V2-warrior-P01'], ultimate: finals.slice(0, 3) };
  return { game, m };
}

test('並び替えを仲間別に保存して再開・転職後の実戦でも通常技能・奥義の順番を維持', () => {
  const { game } = setup();
  const storage = new MemoryStorage(), session = new GameSession({ storage });
  assert.ok(session.startNew(game));
  const other = structuredClone(session.game.party[1].loadout);
  saveLoadout(data, session, 0, (_, m) => {
    assert.equal(moveSkill(data, m, 'actions', attacks[0], -1), false);
    assert.equal(moveSkill(data, m, 'passives', m.loadout.passives[0], 1), false);
    assert.ok(moveSkill(data, m, 'actions', attacks[1], -1));
    assert.ok(moveSkill(data, m, 'ultimate', finals[1], 1));
  });
  const resumed = new GameSession({ storage }).game;
  normalizeGame(data, resumed);
  assert.deepEqual(resumed.party[1].loadout, other);
  resumed.gold = 100000;
  changeJob(data, resumed, 0, 'knight');
  const battle = createBattle(data, resumed, { enemies: [makeEnemy(data, 'slime')], seed: 1 });
  const options = actionOptions(data, resumed, battle, 0);
  assert.deepEqual(options.skills.map(e => e.skill.id), [attacks[1], attacks[0], attacks[2]]);
  assert.deepEqual(options.ultimates.map(e => e.skill.id), [finals[0], finals[2], finals[1]]);
});

test('複数を外す場合は最初の空きに挿入し、奥義・解除は種類ごとに独立', () => {
  const { game, m } = setup();
  replaceSkills(data, game, m, 'actions', [attacks[2], attacks[0]], attacks[3]);
  assert.deepEqual(m.loadout.actions, [attacks[3], attacks[1]]);
  replaceSkills(data, game, m, 'ultimate', [finals[1]], finals[3]);
  assert.deepEqual(m.loadout.ultimate, [finals[0], finals[3], finals[2]]);
  replaceSkills(data, game, m, 'actions', m.loadout.actions);
  assert.deepEqual(m.loadout.actions, []);
  assert.equal(m.loadout.passives.length, 1);
  assert.equal(m.loadout.ultimate.length, 3);
});

test('満枠・重複・未習得・種別違いの交換は既存セットを壊さない', () => {
  const { game, m } = setup();
  const before = structuredClone(m.loadout);
  for (const [kind, remove, id] of [
    ['ultimate', [], finals[3]], ['actions', [attacks[1]], attacks[0]],
    ['actions', [attacks[1]], 'V2-thief-A01'], ['passives', m.loadout.passives, attacks[3]],
  ]) {
    assert.throws(() => replaceSkills(data, game, m, kind, remove, id));
    assert.deepEqual(m.loadout, before);
  }
  assert.ok(usedCapacity(data, m).actions > 0);
});

test('遠征中・保存失敗時は交換前の状態を保つ', () => {
  const { game, m } = setup();
  const session = new GameSession({ storage: new MemoryStorage() });
  assert(session.startNew(game));
  const before = structuredClone(m.loadout);
  const swap = () => saveLoadout(data, session, 0, (g, target) =>
    replaceSkills(data, g, target, 'actions', [attacks[0]], attacks[3]));
  session.state.run = {};
  assert.throws(swap, /遠征中/);
  session.state.run = null;
  session.store.write = () => false;
  assert.throws(swap, /保存/);
  assert.deepEqual(session.game.party[0].loadout, before);
});
