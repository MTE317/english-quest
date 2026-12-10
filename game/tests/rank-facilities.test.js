import { readLegacyRulesJson } from './helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { availableJobs, jobChangeFee } from '../js/growth.js';
import { facilityLevel, workshopEnhanceCap } from '../js/facilities.js';
import { facilityValueMul } from '../js/enchantment-roll.js';
import { buildGameData, GAME_FILES } from '../js/gamedata.js';
import { createNewGame, normalizeGame } from '../js/game-state.js';
import { questRankPoints } from '../verification/legacy-town/legacy-town.mjs';
import { checkRankUp, nextRankStatus, itemShopStock, buyItem } from '../js/town.js';
import { availableAlchemyRecipes, brew, canBrew } from '../js/workshop.js';
import { readCsv, readJson } from './helpers.js';

const data = buildGameData(Object.fromEntries(Object.entries(GAME_FILES).map(([key, name]) =>
  [key, name.endsWith('.json') ? readLegacyRulesJson(name) : readCsv(name).rows])));
const fresh = () => createNewGame(data, ['warrior','knight','black_mage','white_mage','thief','bard']
  .map(job => ({ job, name: job, icon: 'x' })));

test('依頼ポイントは★と種別に従い、ランクが上がっても減らない', () => {
  const game = fresh();
  const q = { rank: 2, questId: 'q2_hunt', type: 'hunt' };
  assert.equal(questRankPoints(data, game, q), 30);
  assert.equal(questRankPoints(data, game, { ...q, type: 'boss' }), 90);
  assert.equal(questRankPoints(data, game, { ...q, type: 'bounty' }), 150);
  game.rank = 'S';
  assert.equal(questRankPoints(data, game, q), 30);
});

test('累積名声で複数段階を昇格すると4施設が自動解放され、所持金を消費しない', () => {
  const game = fresh();
  const recipe = data.alchemyRecipes.find(row => row.id === 'rc_resist_fire_1');
  game.gold = 1000;
  game.storage.materials = { essence_fire_1: 1 };
  assert.equal(workshopEnhanceCap(data, game), 3);
  assert.equal(availableJobs(data, game).length, 8);
  assert.ok(!itemShopStock(data, game).some(({ item }) => item.id === 'hi_potion'));
  assert.equal(canBrew(data, game, recipe), false);
  assert.throws(() => brew(data, game, recipe), /調合所Lv/);

  game.rankPoints = data.ranks.find(row => row.id === 'D').pointsRequired;
  assert.equal(checkRankUp(data, game).length, 2);
  assert.equal(game.rank, 'D');
  assert.equal(game.gold, 1000);
  assert.equal(workshopEnhanceCap(data, game), 7);
  assert.equal(availableJobs(data, game).length, 20);
  assert.equal(jobChangeFee(data, game.party[0], 'dragoon'), 7800);
  assert.ok(availableAlchemyRecipes(data, game).includes(recipe));
  assert.equal(canBrew(data, game, recipe), true);
  const potion = itemShopStock(data, game).find(({ item }) => item.id === 'hi_potion');
  buyItem(data, game, potion.item.id, 1);
  brew(data, game, recipe);
  assert.equal(game.gold, 1000 - potion.price - Number(recipe.gold));
});

test('旧セーブのランク・累積点・工房投資と合格済みの試験を引き継ぐ', () => {
  const game = fresh();
  game.rank = 'R04'; game.rankPoints = 51;
  game.rankFacilityVersion = undefined;
  delete game.equipmentTransition;
  game.facilities = { weapon_workshop: 2, armor_workshop: 4, accessory_workshop: 3, item_shop: 2, inn: 3 };
  game.examsPassed = ['R04'];
  normalizeGame(data, game);
  assert.equal(game.rank, 'C');
  assert.ok(game.rankPoints >= data.ranks.find(r => r.id === 'C').pointsRequired);
  assert.equal(game.facilities.workshop, 4);
  assert.equal(game.facilities.equipment_shop, undefined);
  assert.equal(game.equipmentTransition.restoredGold, 0);
  assert.equal(game.facilities.alchemy, 2);
  assert.equal(game.facilities.inn, undefined);
  assert.deepEqual(game.examsPassed, ['R04'], '旧合格記録は参照も変更もしない');
  const snapshot = structuredClone(game.facilities);
  normalizeGame(data, game);
  assert.deepEqual(game.facilities, snapshot);
});

test('全ランクで工房の強化上限と現行エンチャント倍率が解放される', () => {
  const modern = { ...data, equipmentRules: readJson('equipment_rules.json') };
  const game = fresh();
  assert.deepEqual(data.ranks.map(row => row.facilityCap), [1,2,3,4,5,6,7,8,9,10,11]);
  assert.deepEqual(data.ranks.map(({ id }) => {
    game.rank = id;
    return [workshopEnhanceCap(modern, game), facilityValueMul(modern, game)];
  }), [[3,1],[5,1.03],[7,1.06],[9,1.09],[10,1.12],[10,1.15],[10,1.18],
    [10,1.21],[10,1.24],[10,1.27],[10,1.3]]);
  game.rank = 'E';
  game.facilities.workshop = 4;
  assert.equal(workshopEnhanceCap(modern, game), 9, '旧セーブの利用可能な段階を保持');
});

test('神殿Lv7で追加職を解放し、旧Lv12と所持装備は失われない', () => {
  const game = fresh();
  game.rank = 'S'; game.gold = 2000000;
  assert.equal(facilityLevel(data, game, 'temple'), 7);
  game.facilities.workshop = 12;
  game.facilities.equipment_shop = 12;
  game.facilities.warehouse = 5;
  game.rankFacilityVersion = 1;
  delete game.equipmentTransition;
  game.storage.gear.push({ uid: 999, id: [...data.equipment.keys()][0] });
  normalizeGame(data, game);
  assert.equal(game.facilities.workshop, 11);
  assert.equal(game.facilities.equipment_shop, undefined);
  assert.equal(game.equipmentTransition.shopLevel, 11);
  assert.equal(game.facilities.warehouse, undefined);
  assert.equal(game.storage.gear.at(-1).uid, 999);
});

test('新規は基本8職、昇格で実装済み職が増え、既存セーブの取得職は保持', () => {
  const game = fresh();
  assert.equal(availableJobs(data, game).length, 8);
  game.rank = 'E+';
  assert.equal(availableJobs(data, game).length, 14);
  const legacy = fresh();
  delete legacy.templeUnlockVersion;
  legacy.facilities.temple = 1;
  normalizeGame(data, legacy);
  assert.ok(availableJobs(data, legacy).length >= 26);
  const count = availableJobs(data, legacy).length;
  normalizeGame(data, legacy);
  assert.equal(availableJobs(data, legacy).length, count);
});
test('調合のまとめレシピは設定されたランクで解放される', () => {
  const game = fresh();
  const batch = data.alchemyRecipes.find(row => row.id === 'rc_incense_grand_batch');
  game.rank = 'A';
  assert.ok(!availableAlchemyRecipes(data, game).includes(batch));
  game.rank = 'A+';
  assert.ok(availableAlchemyRecipes(data, game).includes(batch));
});

test('神殿はBで44職まで解放し、伝説職は個別条件で扱う', () => {
  const game = fresh();
  assert.deepEqual(data.ranks.map(({ id }) => {
    game.rank = id;
    return availableJobs(data, game).length;
  }), [8,14,20,26,32,38,44,44,44,44,44]);
  assert.equal(facilityLevel(data, game, 'temple'), 7);
  const available = new Set(availableJobs(data, game).map(job => job.id));
  for (const job of data.jobs) if (job.skillsReady !== false) assert.equal(available.has(job.id), job.tier !== 'legendary', job.id);
});
