import test from 'node:test';
import assert from 'node:assert/strict';
import { maxHp, maxMp } from '../js/character.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data = await loadLiveData();
const expected = [
  { name: 'アルス', job: 'warrior', icon: 'human_01' },
  { name: 'リタ', job: 'knight', icon: 'human_02' },
  { name: 'バルト', job: 'thief', icon: 'human_07' },
  { name: 'コレット', job: 'white_mage', icon: 'human_04' },
  { name: 'オーウェン', job: 'bard', icon: 'human_03' },
  { name: 'シェラ', job: 'black_mage', icon: 'human_06' },
];

test('新規作成の初期6人は指定された名前・職業・顔画像と並び順になる', () => {
  const specs = defaultPartySpecs(data);
  assert.deepEqual(specs, expected);
  const game = createNewGame(data, specs);
  assert.deepEqual(game.party.map(({ name, job, icon }) => ({ name, job, icon })), expected);
  assert.deepEqual(game.party.map(member => member.equip.weapon.id),
    ['sword_t2', 'spear_t2', 'dagger_t2', 'staff_t2', 'instrument_t2', 'tome_t2']);
  assert.deepEqual(game.unlockedJobs, []);
  for (const member of game.party) {
    assert.equal(member.lv, 1);
    assert.equal(member.hp, maxHp(data, member));
    assert.equal(member.mp, maxMp(data, member));
    assert.ok(data.icons.some(icon => icon.id === member.icon), member.icon);
    assert.equal(data.equipment.get(member.equip.body.id).star, 1);
  }
  const saved = structuredClone(game);
  normalizeGame(data, saved);
  assert.deepEqual(saved.party, game.party);
});

test('作成画面で名前やジョブを編集してもデフォルト設定を変更しない', () => {
  const specs = defaultPartySpecs(data);
  specs[0].name = '変更';
  specs[0].job = 'hunter';
  specs[0].icon = 'human_03';
  assert.deepEqual(defaultPartySpecs(data), expected);
});

test('編成の設定がないデータでも同じ初期メンバーを使える', () => {
  const { party_names, party_jobs, party_icons, ...newGame } = data.balance.new_game;
  const legacy = { ...data, balance: { ...data.balance, new_game: newGame } };
  assert.deepEqual(defaultPartySpecs(legacy), expected);
});
