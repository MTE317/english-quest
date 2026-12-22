import assert from 'node:assert/strict';
import test from 'node:test';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { installStartingEquipment } from '../js/starter-equipment.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const live = await loadLiveData();

test('公開初期装備はv3を使い、キャッシュされたv2ローダーが廃止済みの項目を読まない', () => {
  assert.equal(live.balance.new_game.starting_equipment_v2, undefined);
  assert.equal(live.startingEquipment.size, 8);
  assert.deepEqual(live.startingEquipment.get('warrior'), { weapon: 'sword_t2', body: 'heavy_body_t2', offhand: 'shield_t1' });
  assert.deepEqual(live.startingEquipment.get('knight'), { weapon: 'spear_t2', body: 'heavy_body_t2', offhand: 'shield_t1' });
  const game = createNewGame(live, defaultPartySpecs(live));
  assert.deepEqual(game.party.filter(m => m.equip.offhand).map(m => m.job),
    ['warrior', 'knight', 'thief', 'white_mage', 'bard']);
  assert.equal(game.storage.gear.length, 0);
  for (const member of game.party) {
    assert.deepEqual(Object.values(member.equip).filter(Boolean).map(gear => live.equipment.get(gear.id).star), member.job === 'black_mage' ? [1, 1] : [1, 1, 1]);
    assert.ok(Object.values(member.equip).filter(Boolean).every(gear => gear.enh === 0 && Object.keys(gear.affixes).length === 0));
  }
});

test('v3のローダーはキャッシュされた★0・★1時代のv2データでも公開★1を設定する', () => {
  const { starting_equipment_v3: { weapons }, ...newGame } = live.balance.new_game;
  const oldWeapons = Object.fromEntries(Object.entries(weapons).map(([job, id]) => [job, id.replace(/_t2$/, '_t1')]));
  for (const legacy of [{ weapons: oldWeapons, body_stats: { heavy: {}, medium: {}, light: {} } }, { weapons }]) {
    const data = { ...live, startingEquipment: undefined, balance: { ...live.balance,
      new_game: { ...newGame, starting_equipment_v2: legacy } } };
    installStartingEquipment(data);
    assert.deepEqual(data.startingEquipment, live.startingEquipment);
  }
});
