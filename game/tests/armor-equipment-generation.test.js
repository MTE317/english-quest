import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { ARMOR_DEFINITION_V1, definitionForInstance } from '../js/individual-equipment.js';
import { aptitudeMul, computeStats, gearDef, individualArmorBaseStats, makeGear, maxHp, maxMp } from '../js/character.js';
import { equipmentBaseRows } from '../js/equipment-picker-model.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';

const data = loadData({ worldLayout: 'map5' });
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const stage = { armorRulesGeneration: ARMOR_DEFINITION_V1, effectSchema: 2 };
const fit = game => game.party.find(m => m.equip.head?.id === 'heavy_head_t1');

test('506個別定義を読み込むが、従来の定義・入手先は置換しない', () => {
  assert.equal(data.armorEquipment.definitions.size, 506);
  const game = fresh(), gear = fit(game).equip.head;
  assert.equal(gear.armorRulesGeneration, undefined);
  assert.equal(gearDef(data, gear), data.equipment.get(gear.id));
  const old = { ...gear, effectSchema: 2 };
  assert.equal(definitionForInstance(data, old).armorBaseStatsV1, undefined);
  assert.notEqual(definitionForInstance(data, old), data.armorEquipment.definitions.get(gear.id));
  assert.ok(data.armorEquipment.definitions.has('u_bulk_bark'));
  assert.ok(!data.equipment.has('u_bulk_bark'), '試験世代では新IDの入手先を公開しない');
});

test('防具のDEF・RES・HPが別々に強化され、装備比較から実戦まで同じ値を使う', () => {
  const game = fresh(), m = fit(game), id = m.equip.head.id;
  m.equip.head = null;
  const before = computeStats(data, m), gear = makeGear(game, id, { ...stage, enh: 5 });
  const base = gearDef(data, gear).armorBaseStatsV1;
  const aptitude = aptitudeMul(data, m.job, gearDef(data, gear));
  const applied = individualArmorBaseStats(data, gear, m);
  assert.ok(Math.abs(applied.def - base.DEF * 1.5 * aptitude) < 1e-9);
  assert.notEqual(applied.def, applied.res);
  const shown = Object.fromEntries(equipmentBaseRows(data, m, gear).map(r => [r.id, r.value]));
  assert.equal(shown.def, Math.round(base.DEF * 1.5 * 100) / 100);
  m.equip.head = gear;
  const after = computeStats(data, m);
  for (const key of ['def', 'res', 'hp']) assert.ok(Math.abs(after[key] - before[key] - applied[key]) <= 1, key);
  assert.equal(after.hp, maxHp(data, m));
});

test('装飾品は二枠でそれぞれ加算し、同じIDでもUID・旧新の性能・残HP/MPは再読込で保持する', () => {
  const game = fresh(), m = fit(game);
  const def = [...data.armorEquipment.definitions.values()].find(x =>
    x.slot === 'accessory' && x.armorStatus === 'public' && x.armorBaseStatsV1.HP > 0 && data.equipment.has(x.id));
  assert.ok(def);
  const a = makeGear(game, def.id, stage), b = makeGear(game, def.id, stage);
  const old = makeGear(game, def.id);
  game.storage.gear.push(old);
  const hp = maxHp(data, m);
  m.equip.accessory1 = a;
  m.equip.accessory2 = b;
  const newHp = maxHp(data, m);
  assert.ok(Math.abs(newHp - hp - 2 * individualArmorBaseStats(data, a, m).hp) <= 1);
  m.hp = Math.min(3, newHp);
  m.mp = Math.min(2, maxMp(data, m));
  const storage = new MemoryStorage();
  new GameSession({ storage }).startNew(game);
  for (let i = 0; i < 2; i++) {
    const session = new GameSession({ storage });
    normalizeGame(data, session.game);
    const loaded = fit(session.game);
    assert.deepEqual([loaded.equip.accessory1, loaded.equip.accessory2, session.game.storage.gear[0]], [a, b, old]);
    assert.equal(maxHp(data, loaded), newHp);
    assert.deepEqual([loaded.hp, loaded.mp], [m.hp, m.mp]);
    session.save();
  }
});
