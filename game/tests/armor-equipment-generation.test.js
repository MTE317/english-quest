import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { allyElementMultiplier, allyStatusChance, battleStats, createBattle, makeEnemy } from '../js/battle.js';
import { ARMOR_DEFINITION_V1, definitionForInstance } from '../js/individual-equipment.js';
import { aptitudeMul, computeStats, gearDef, individualArmorBaseStats, makeGear, maxHp, maxMp } from '../js/character.js';
import { craftAccess } from '../verification/legacy-adventure-v3/workshop.js';
import { equipmentBaseRows } from '../js/equipment-picker-model.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';

const data = loadData({adventureV4:false, worldLayout: 'map5', armorPreview: false });
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const stage = { armorRulesGeneration: ARMOR_DEFINITION_V1, effectSchema: 2 };
const fit = game => game.party.find(m => m.equip.head?.id === 'heavy_head_t1');

test('610個別定義を読み込むが、防具世代の無効時は従来の入手先を使う', () => {
  assert.equal(data.armorEquipment.definitions.size, 610);
  const game = fresh(), gear = fit(game).equip.head;
  assert.equal(gear.armorRulesGeneration, undefined);
  assert.equal(gearDef(data, gear), data.equipment.get(gear.id));
  const old = { ...gear, effectSchema: 2 };
  assert.equal(definitionForInstance(data, old).armorBaseStatsV1, undefined);
  assert.notEqual(definitionForInstance(data, old), data.armorEquipment.definitions.get(gear.id));
  assert.ok(data.armorEquipment.definitions.has('u_bulk_bark'));
  assert.ok(!data.equipment.has('u_bulk_bark'), '試験世代では新IDの入手先を公開しない');
});

test('防具9種の専用品は固定相性を持ち、制作レシピを入れ替えても旧品は保存できる', () => {
  const active = loadData({adventureV4:false, worldLayout: 'map5' });
  const rows = [...active.armorEquipment.definitions.values()].filter(def => def.id.startsWith('affinity_'));
  assert.equal(rows.length, 48);
  assert.equal(new Set(rows.map(def => def.slot + ':' + def.armorWeight)).size, 9);
  const game = createNewGame(active, defaultPartySpecs(active));
  const storage = new MemoryStorage();
  for (const def of rows) {
    const legacyId = def.id.slice('affinity_'.length);
    const legacy = active.armorEquipment.definitions.get(legacyId);
    assert.deepEqual(def.armorBaseStatsV1, legacy.armorBaseStatsV1);
    assert.deepEqual(def.uniquePool, legacy.uniquePool);
    assert.equal(Object.values(def.intrinsicEffects).filter(value => value < 0).length, 1);
    if (def.slot === 'body') assert.equal(Object.values(def.intrinsicEffects).filter(value => value > 0).length, 2);
    assert.deepEqual(gearDef(active, makeGear(game, legacyId, stage)).intrinsicEffects, legacy.intrinsicEffects);
    const updatedGear = makeGear(game, def.id, stage);
    assert.equal(gearDef(active, updatedGear), def);
    game.storage.gear.push(updatedGear);
    if (def.armorClassification !== 'craft') continue;
    assert.equal(craftAccess(active, active.equipment.get(legacyId), 11), null);
    const next = craftAccess(active, active.equipment.get(def.id), 11).recipe;
    const previous = active.armorEquipment.recipes.get(legacyId);
    for (const key of ['materials', 'gold', 'workshop_rank']) assert.equal(next[key], previous[key]);
  }
  new GameSession({ storage }).startNew(game);
  const restored = new GameSession({ storage }).game;
  assert.deepEqual(restored.storage.gear.map(gear => gear.id), game.storage.gear.map(gear => gear.id));
  restored.party[0].equip.body = restored.storage.gear.find(gear => gear.id === 'affinity_cr2_heavy_body');
  const battle = { partyBuffs: {}, allies: restored.party.map(() => ({ buffs: {}, statuses: {} })) };
  assert.equal(allyElementMultiplier(active, restored, battle, 0, 'blunt'), .8);
  assert.equal(allyElementMultiplier(active, restored, battle, 0, 'slash'), .85);
  assert.equal(allyElementMultiplier(active, restored, battle, 0, 'thunder', true), 1.17);
});

test('防具のDEF・RES・HPが別々に強化され、装備比較から実戦まで同じ値を使う', () => {
  const game = fresh(), m = fit(game), id = m.equip.head.id;
  m.equip.head = null;
  const before = computeStats(data, m), gear = makeGear(game, id, { ...stage, enh: 5 });
  const base = gearDef(data, gear).armorBaseStatsV1;
  const aptitude = aptitudeMul(data, m.job, gearDef(data, gear));
  const applied = individualArmorBaseStats(data, gear, m);
  assert.equal(applied.def, Math.ceil(base.DEF * 1.5 * aptitude));
  assert.notEqual(applied.def, applied.res);
  const shown = Object.fromEntries(equipmentBaseRows(data, m, gear).map(r => [r.id, r.value]));
  assert.equal(shown.def, Math.ceil(base.DEF * 1.5));
  m.equip.head = gear;
  const after = computeStats(data, m);
  const battle = createBattle(data, game, { enemies: [makeEnemy(data, 'slime', { lv: 1 })], seed: 1 });
  const inBattle = battleStats(data, game, battle, game.party.indexOf(m));
  for (const key of ['def', 'res', 'hp']) {
    assert.equal(after[key] - before[key], applied[key], key);
    assert.equal(inBattle[key], after[key], key);
  }
  assert.equal(after.hp, maxHp(data, m));
});

test('装飾品は二枠でそれぞれ加算し、UID・旧新の性能を保持して町でHP/MPを回復する', () => {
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
    assert.deepEqual([loaded.hp, loaded.mp], [maxHp(data, loaded), maxMp(data, loaded)]);
    session.save();
  }
});

test('★1〜7の装飾品は基礎能力が毎段階伸び、耐性は戦闘と再読込後も一定', () => {
  const active = loadData({adventureV4:false, worldLayout: 'map5' });
  const game = createNewGame(active, defaultPartySpecs(active));
  const member = game.party[0];
  const checkpoints = [0, 3, 5, 7, 10];
  for (const [id, key, expected] of [
    ['ring_t6', 'str', [13, 31, 41, 51, 60]],
    ['bracelet_t14', 'dex', [43, 88, 112, 136, 160]],
    ['necklace_t6', 'hp', [43, 73, 89, 105, 120]],
    ['charm_t6', 'mp', [17, 26, 32, 38, 44]],
    ['craft_resist_elem_res_slash', 'str', [3, 7, 10, 13, 16]],
  ]) {
    const gear = makeGear(game, id, stage);
    const values = Array.from({ length: 11 }, (_, enh) => individualArmorBaseStats(active, { ...gear, enh }, member)[key]);
    assert.deepEqual(checkpoints.map(enh => values[enh]), expected, id);
    assert.ok(values.slice(1).every((value, i) => value > values[i]), id);
  }

  const ring = makeGear(game, 'craft_resist_elem_res_slash', { ...stage, enh: 3 });
  // 世代タグのない旧個体は保存された強化値を新しい能力表で評価する。
  const oldNecklace = makeGear(game, 'necklace_t2', { enh: 5 });
  assert.equal(individualArmorBaseStats(active, oldNecklace, member).hp, 32);
  const poisonNecklace = makeGear(game, 'craft_resist_status_res_poison', { ...stage, enh: 3 });
  member.equip.accessory1 = ring;
  member.equip.accessory2 = poisonNecklace;
  game.storage.gear.push(oldNecklace);
  const battle = createBattle(active, game, { enemies: [makeEnemy(active, 'slime', { lv: 1 })], seed: 1 });
  const before = battleStats(active, game, battle, 0);
  const poison = allyStatusChance(active, game, battle, 0, 'poison', 1);
  assert.equal(allyElementMultiplier(active, game, battle, 0, 'slash'), .92);
  ring.enh = 10;
  poisonNecklace.enh = 10;
  const storage = new MemoryStorage();
  new GameSession({ storage }).startNew(game);
  const saved = new GameSession({ storage }).game;
  normalizeGame(active, saved);
  assert.deepEqual(saved.storage.gear[0], oldNecklace);
  const after = battleStats(active, saved, battle, 0);
  assert.equal(after.str - before.str, 9);
  assert.equal(after.hp - before.hp, 14);
  assert.equal(allyElementMultiplier(active, saved, battle, 0, 'slash'), .92);
  assert.equal(allyStatusChance(active, saved, battle, 0, 'poison', 1), poison);
});

test('新世代で初期配布と工房を有効にし、町で全再付与した1個だけ世代を切り替える', async () => {
  const active = loadData({adventureV4:false, worldLayout: 'map5', armorPreview: true });
  const { canCraft, craft, craftAccess, enchant } = await import('../verification/legacy-adventure-v3/workshop.js');
  const { seededRng } = await import('./helpers.js');
  const game = createNewGame(active, defaultPartySpecs(active));
  assert.equal(game.armorRulesGeneration, 1);
  assert.equal(game.party[0].equip.body.armorRulesGeneration, 1);
  assert.equal(game.party[0].equip.weapon.armorRulesGeneration, undefined);
  const recipe = active.armorEquipment.recipes.get('cr_rook_mantle');
  assert.equal(recipe.status, 'public');
  const def = active.equipment.get(recipe.itemId);
  game.facilities.workshop = recipe.workshop_rank;
  game.gold = recipe.gold + 100000;
  for (const entry of recipe.materials.split('|')) {
    const [id, count] = entry.split(':');
    game.storage.materials[id] = Number(count);
  }
  const before = game.gold;
  assert.ok(canCraft(active, game, def));
  craft(active, game, def, seededRng(2));
  assert.equal(game.storage.gear.at(-1).armorRulesGeneration, 1);
  assert.equal(game.gold, before - recipe.gold);
  assert.ok(!canCraft(active, game, def));
  assert.equal(craftAccess(active, active.equipment.get('heavy_head_t1'), 11), null);
  const old = makeGear(game, 'heavy_head_t1', { enh: 2 });
  const oldTwin = makeGear(game, 'heavy_head_t1');
  const twin = structuredClone(oldTwin);
  game.storage.materials.enchant_powder = 20;
  enchant(active, game, old, '', seededRng(9));
  assert.equal(old.armorRulesGeneration, 1);
  assert.equal(old.enh, 2);
  assert.deepEqual(oldTwin, twin);
});

test('旧遠征の開始世代・残HPと既存装備は再開/全滅で不変、新規遠征だけ世代1を保存', () => {
  const active = loadData({adventureV4:false, worldLayout: 'map5', armorPreview: true });
  const storage = new MemoryStorage();
  const old = new GameSession({ storage });
  const initial = fresh();
  old.startNew(initial);
  old.enterDungeon({ dungeonId: 'world_a', stoneId: '00' });
  const resumed = new GameSession({ storage });
  normalizeGame(active, resumed.game, resumed.run);
  assert.equal(resumed.run.armorRulesGeneration, undefined);
  assert.equal(resumed.game.armorRulesGeneration, undefined);
  assert.equal(fit(resumed.game).equip.head.armorRulesGeneration, undefined);
  assert.equal(fit(resumed.game).hp, fit(initial).hp);
  resumed.wipe();
  normalizeGame(active, resumed.game);
  assert.equal(resumed.game.armorRulesGeneration, 1);
  assert.deepEqual(fit(resumed.game).equip.head, fit(initial).equip.head);
  resumed.enterDungeon({ dungeonId: 'world_a', stoneId: '00' });
  const rerun = new GameSession({ storage });
  assert.equal(rerun.run.armorRulesGeneration, 1);
  assert.equal(rerun.run.snapshot.armorRulesGeneration, 1);
});

test('全再付与の保存失敗は旧装備・G・粉を保持し、再試行後は旧刻印を含まない上限だけを適用する', async () => {
  const active = loadData({adventureV4:false, worldLayout: 'map5', armorPreview: true });
  const { enchant, enchantDefinition } = await import('../verification/legacy-adventure-v3/workshop.js');
  const { enchantCost } = await import('../js/enchantment-roll.js');
  const { enchantPowderCost } = await import('../js/workshop-materials.js');
  const { seededRng } = await import('./helpers.js');
  const storage = new MemoryStorage(), setItem = storage.setItem.bind(storage);
  let deny = false;
  storage.setItem = (key, value) => {
    if (deny) throw new Error('quota fixture');
    return setItem(key, value);
  };
  const session = new GameSession({ storage });
  const game = fresh(), m = fit(game), gear = m.equip.head;
  gear.enchants = [{ stat: 'HP', value: 120 }];
  m.hp = maxHp(active, m);
  game.storage.materials.enchant_powder = 20;
  game.gold = 10000;
  session.startNew(game);
  const snapshot = structuredClone(session.game);
  const work = g => enchant(active, g, fit(g).equip.head, '', seededRng(9));
  deny = true;
  assert.throws(() => session.transactTown(work), /保存できなかった/);
  assert.deepEqual(session.game, snapshot);
  deny = false;
  session.transactTown(work);
  const checked = new GameSession({ storage }).game;
  const loaded = fit(checked);
  assert.equal(loaded.equip.head.uid, gear.uid);
  assert.equal(loaded.equip.head.armorRulesGeneration, 1);
  assert.equal(loaded.equip.head.enchants, undefined);
  assert.equal(loaded.hp, maxHp(active, loaded));
  assert.ok(loaded.hp < m.hp);
  assert.equal(checked.gold, snapshot.gold - enchantCost(active, enchantDefinition(active, gear)));
  assert.equal(checked.storage.materials.enchant_powder, snapshot.storage.materials.enchant_powder - enchantPowderCost(active));
});

test('1万装備の旧新世代混在でも、遠征途中の再読込・全滅復元でUIDと順序を保持する', () => {
  const active = loadData({adventureV4:false, worldLayout: 'map5', armorPreview: true });
  const g = fresh(), storage = new MemoryStorage();
  g.storage.gear = Array.from({ length: 10000 }, (_, i) => makeGear(g, i % 2 ? 'u_bulk_bark' : 'heavy_head_t1',
    i % 2 ? { ...stage, rarity: 'unique' } : {}));
  normalizeGame(active, g);
  const snapshot = structuredClone(g.storage.gear);
  const initial = new GameSession({ storage });
  initial.startNew(g);
  initial.enterDungeon({ dungeonId: 'world_a', stoneId: '00' });
  // Exercise compact saved copies with a changed generation-bearing item.
  initial.updateRun((_run, state) => { state.storage.gear[55].enh = 1; });
  const resumed = new GameSession({ storage });
  normalizeGame(active, resumed.game, resumed.run);
  assert.equal(resumed.run.armorRulesGeneration, 1);
  assert.equal(resumed.game.storage.gear[55].enh, 1);
  assert.equal(resumed.game.storage.gear[55].armorRulesGeneration, 1);
  assert.deepEqual(resumed.run.snapshot.storage.gear, snapshot);
  resumed.wipe();
  const after = new GameSession({ storage });
  assert.deepEqual(after.game.storage.gear, snapshot);
  assert.equal(after.game.nextUid, g.nextUid);
});

test('検証済みの公開候補は新規開始だけ新しい初期防具にし、既存の武器・UIDは取り替えない', () => {
  const active = loadData({adventureV4:false, worldLayout: 'map5' });
  const legacy = fresh();
  const worn = structuredClone(legacy.party.map(m => m.equip));
  const g = createNewGame(active, defaultPartySpecs(active));
  assert.equal(g.party.flatMap(m => Object.values(m.equip)).filter(x => x?.armorRulesGeneration === 1).length, 6);
  assert.ok(g.party.every(m => m.equip.weapon.armorRulesGeneration === undefined));
  normalizeGame(active, legacy);
  assert.equal(legacy.armorRulesGeneration, 1);
  assert.deepEqual(legacy.party.map(m => m.equip), worn);
});

test('切替前から開いていた同じv4保存の画面は、更新済みセーブを上書きできない', () => {
  const current = loadData({adventureV4:false, worldLayout: 'map5' });
  const storage = new MemoryStorage();
  const first = new GameSession({ storage });
  first.startNew(fresh());
  const stale = new GameSession({ storage });
  const updated = new GameSession({ storage });
  normalizeGame(current, updated.game);
  updated.game.storage.gear.push(makeGear(updated.game, 'u_bulk_bark', { ...stage, rarity: 'unique' }));
  assert.equal(updated.save(), true);
  const after = structuredClone(updated.game);
  assert.equal(stale.save(), false);
  assert.equal(stale.deleteSave(), false);
  assert.deepEqual(new GameSession({ storage }).game, after);
});
