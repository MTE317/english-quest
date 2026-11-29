import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { conversionPreview, convertMaterials } from '../js/essences.js';
import { monsterPool } from '../js/encounter.js';
import { materialsForEnemy } from '../js/loot.js';
import { enchantFamilies, canCraft, craft } from '../js/workshop.js';
import { matchesNeed, parseMaterialNeed, reportQuest } from '../js/town.js';
import { stackSellPrice } from '../js/shop-selling.js';
import { makeGear } from '../js/character.js';
const data = realGameData({ world: true });
const fresh = () => createNewGame(data, defaultPartySpecs(data));

test('季節限定の敵も通常枠はcommon、季節固有のレア枠はseason_rareとして扱う', () => {
  for (const m of data.monsters.values()) {
    if (m.role !== 'season') continue;
    const common = data.materials.get(m.materialCommon), rare = data.materials.get(m.materialRare);
    // 未配置の追加種にはボス素材を再利用する既存データもある。ボス素材は変換しない。
    assert.ok(['common', 'boss'].includes(common.kind), m.id);
    if (common.kind === 'common') assert.ok(data.essences.conversions[common.id], common.id);
    // 追加種が共有する通年レア素材はrareのまま。
    if (rare.kind !== 'boss') assert.equal(rare.kind, rare.season ? 'season_rare' : 'rare', rare.id);
    assert.equal(data.essences.conversions[rare.id], undefined);
  }
  assert.ok(![...data.materials.values()].some(m => m.kind === 'season'));
});

test('現行マップの炎・氷・雷・光・闇を季節に入手して通常素材として変換できる', () => {
  for (const [monsterId, dungeonId, season, element] of [
    ['fire_lizard', 'world_f', 'summer', 'fire'],
    ['snow_hare', 'world_a', 'winter', 'ice'],
    ['thunderbird', 'world_k', 'summer', 'thunder'],
    ['glowmoss_sprite', 'world_e', 'summer', 'light'],
    ['wandering_armor', 'world_c', 'spring', 'dark'],
  ]) {
    const monster = data.monsters.get(monsterId);
    assert.ok(monsterPool(data, dungeonId, season).some(m => m.id === monsterId));
    assert.ok(!monsterPool(data, dungeonId, season === 'summer' ? 'winter' : 'summer').some(m => m.id === monsterId));
    const drop = materialsForEnemy(data, dungeonId, { monsterId, boss: false }, () => 0);
    assert.ok(drop.some(m => m.id === monster.materialCommon));
    assert.ok(drop.some(m => m.id === monster.materialRare));
    const g = fresh();
    g.storage.materials = { [monster.materialCommon]: 5, [monster.materialRare]: 5 };
    convertMaterials(data, g, { keepRequired: false });
    assert.equal(g.storage.materials[`essence_${element}_1`], 1);
    assert.equal(g.storage.materials[monster.materialRare], 5);
    assert.equal(g.storage.materials[monster.materialCommon] ?? 0, 0);
  }
});

test('通年と季節素材を合算し、旧在庫は季節外でも手動変換・再保存できる', () => {
  const g = fresh();
  g.storage.materials = { wind_spirit_mat: 2, pollen_bug_mat: 4, pollen_bug_rare: 3 };
  const storage = new MemoryStorage(), session = new GameSession({ storage });
  session.startNew(g); session.save();
  const restored = new GameSession({ storage });
  assert.deepEqual(restored.game.storage.materials, g.storage.materials);
  convertMaterials(data, restored.game, { keepRequired: false });
  assert.equal(restored.game.storage.materials.essence_wind_1, 1);
  assert.equal((restored.game.storage.materials.wind_spirit_mat ?? 0) + (restored.game.storage.materials.pollen_bug_mat ?? 0), 1);
  assert.equal(restored.game.storage.materials.pollen_bug_rare, 3);
  restored.save();
  assert.deepEqual(new GameSession({ storage }).game.storage.materials, restored.game.storage.materials);
});

test('季節通常素材も納品を保護し、レア素材条件とレア売値は維持する', () => {
  const g = fresh();
  g.storage.materials = { fire_lizard_mat: 7 };
  g.quests = [{ type: 'gather', rank: 2, materialIds: ['fire_lizard_mat'], count: 3 }];
  assert.equal(conversionPreview(data, g)[0].reserved, 3);
  assert.equal(conversionPreview(data, g)[0].output, 0);
  assert.ok(matchesNeed(data, 'fire_lizard_mat', parseMaterialNeed(data, '★1以上の通常素材:1')[0]));
  assert.ok(matchesNeed(data, 'fire_lizard_rare', parseMaterialNeed(data, '★1以上のまれな素材:1')[0]));
  assert.equal(stackSellPrice(data, 'material', 'fire_lizard_rare'), stackSellPrice(data, 'material', 'skeleton_rare'));
});

test('通常素材は直接エンチャント不可、季節限定レアだけ季節効果を方向付けできる', () => {
  const def = data.equipment.get('sword_t1');
  assert.deepEqual(enchantFamilies(data, def, data.materials.get('fire_lizard_mat')), []);
  assert.ok([...data.equipment.values()].some(e => enchantFamilies(data, e, data.materials.get('fire_lizard_rare')).includes('EXP')));
});

test('既存の季節装備レシピは同じ素材IDと個数で製作できる', () => {
  const g = fresh(), recipe = data.recipes.find(r => r.id === 'flame_sword');
  g.gold = 1e7; g.facilities.workshop = 12;
  g.storage.materials = Object.fromEntries(recipe.materials.split('|').map(p => { const [id, n] = p.split(':'); return [id, Number(n)]; }));
  g.storage.gear.push({ ...makeGear(g, recipe.derive_from), crafted: true });
  const def = data.equipment.get(recipe.id);
  assert.ok(canCraft(data, g, def));
  craft(data, g, def, () => .5);
  assert.ok(g.storage.gear.some(x => x.id === recipe.id && x.crafted));
});

test('季節限定レア素材も現在の季節の採集報酬として受け取れる', () => {
  const g = fresh();
  const monster = data.monsters.get('wandering_armor');
  const scoped = { ...data, monsters: new Map([[monster.id, monster]]) };
  g.quests = [{ uid: 987, questId: 'q2_gather', type: 'gather', rank: 2, dungeonId: 'world_c', materialIds: [monster.materialCommon], count: 1 }];
  g.storage.materials = { [monster.materialCommon]: 1 };
  reportQuest(scoped, g, 987, () => 0);
  assert.ok(g.storage.materials[monster.materialRare] > 0);
});
