import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { availableJobs, changeJob } from '../js/growth.js';
import { makeGear } from '../js/character.js';
import { GameSession } from '../js/save.js';
import { rankJobCandidates, rankJobOfferingQuote, unlockJob } from '../js/temple.js';
import { enhance, enhanceQuote } from '../js/workshop.js';
import { MemoryStorage, readJson } from './helpers.js';
import { loadRaw, measureSupply } from '../verification/monster-materials-v2/supply.mjs';

const data = buildGameData(loadRaw());
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const jobIds = game => availableJobs(data, game).map(job => job.id);

test('昇格は追加職の納品候補を増やし、必要な素材★と個数は職の解放段階で決まる', () => {
  const game = fresh();
  const stages = [['E', 0], ['E+', 6, 1, 2], ['D', 12, 1, 2], ['D+', 18, 2, 3],
    ['C', 24, 2, 3], ['C+', 30, 3, 4], ['B', 36, 3, 4], ['S', 36]];
  for (const [rank, candidates, star, count] of stages) {
    game.rank = rank;
    assert.equal(rankJobCandidates(data, game).length, candidates);
    assert.equal(jobIds(game).length, 8);
    if (!star) continue;
    const requiredLevel = data.ranks.find(row => row.id === rank).facilityCap;
    const newJobs = rankJobCandidates(data, game)
      .filter(job => Number(data.jobUnlocks.get(job.id).temple_level) === requiredLevel);
    assert.equal(newJobs.length, 6);
    for (const job of newJobs) {
      const quote = rankJobOfferingQuote(data, game, job.id);
      assert.deepEqual([quote.star, quote.count, quote.eligible], [star, count, true]);
    }
  }
});

test('ジョブ納品は全員共通で一度、転職料は仲間ごとの初回に発生する', () => {
  const game = fresh();
  game.gold = 20_000;
  game.storage.materials = { slime_mat: 1, nut_squirrel_mat: 1, slime_rare: 3, goblin_mat: 3 };
  const before = structuredClone(game);
  assert.throws(() => unlockJob(data, game, 'samurai'), /冒険者ランク/);
  assert.deepEqual(game, before);
  game.rank = 'E+';
  assert.throws(() => changeJob(data, game, 0, 'samurai'), /まだ選べない/);
  assert.throws(() => unlockJob(data, game, 'dragoon'), /冒険者ランク/);
  const missing = structuredClone(game);
  delete missing.storage.materials.slime_mat;
  const missingBefore = structuredClone(missing);
  assert.throws(() => unlockJob(data, missing, 'samurai'), /基本素材が足りません/);
  assert.deepEqual(missing, missingBefore);

  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(game);
  assert.match(session.transactTown(draft => unlockJob(data, draft, 'samurai')), /侍を解放/);
  const restored = new GameSession({ storage }).game;
  normalizeGame(data, restored);
  assert.deepEqual(restored.unlockedJobs, ['samurai']);
  assert.deepEqual(restored.storage.materials, { slime_rare: 3, goblin_mat: 3 });
  assert.equal(restored.gold, 20_000);
  assert.equal(restored.party[0].job, 'warrior');
  assert.throws(() => unlockJob(data, restored, 'samurai'), /解放済み/);
  assert.equal(changeJob(data, restored, 0, 'samurai'), 3600);
  assert.equal(changeJob(data, restored, 1, 'samurai'), 3600);
  assert.equal(changeJob(data, restored, 0, 'warrior'), 0);
  assert.equal(changeJob(data, restored, 0, 'samurai'), 0);
  assert.equal(restored.gold, 12_800);
});

test('旧セーブでランクや神殿Lvによって開いていた職と、転職履歴を引き継ぐ', () => {
  const game = fresh();
  delete game.rankJobOfferingVersion;
  game.rank = 'D';
  game.facilities.temple = 4;
  game.unlockedJobs = ['sage'];
  game.party[0].visitedJobs.push('alchemist');
  const stock = structuredClone(game.storage.materials);
  normalizeGame(data, game);
  const previous = jobIds(game);
  assert.equal(previous.length, 28);
  assert.ok(previous.includes('samurai') && previous.includes('alchemist') && previous.includes('sage'));
  assert.deepEqual(game.storage.materials, stock);
  game.rank = 'C';
  assert.ok(rankJobCandidates(data, game).some(job => job.id === 'spellblade'));
  normalizeGame(data, game);
  assert.deepEqual(jobIds(game), previous);
});

test('武器の+5・+7・+10で素材が必要になり、1つ下の★を2対1で混ぜられる', () => {
  const game = fresh();
  game.rank = 'C';
  game.gold = 10_000;
  const weapon = makeGear(game, 'sword_t4', { enh: 4 });
  game.storage.materials = { goblin_mat: 4, slime_mat: 6, enhancement_stone_2: 2,
    enhancement_stone_3: 3, enhancement_stone_5: 8 };
  assert.deepEqual(enhanceQuote(data, game, weapon).basicMaterials.options.map(option => option.materials),
    [{ goblin_mat: 1 }, { slime_mat: 2 }]);
  enhance(data, game, weapon, () => 0, { lowerBasicCount: 2 });
  assert.equal(weapon.enh, 5);
  assert.equal(game.storage.materials.goblin_mat, 4);
  assert.equal(game.storage.materials.slime_mat, 4);
  assert.equal(enhanceQuote(data, game, weapon).basicMaterials, null);

  weapon.enh = 6;
  enhance(data, game, weapon, () => 0, { lowerBasicCount: 2 });
  assert.equal(weapon.enh, 7);
  assert.equal(game.storage.materials.goblin_mat, 3);
  assert.equal(game.storage.materials.slime_mat, 2);

  weapon.enh = 9;
  enhance(data, game, weapon, () => 0);
  assert.equal(weapon.enh, 10);
  assert.equal(game.storage.materials.goblin_mat, undefined);
  assert.equal(game.storage.materials.slime_mat, 2);
});

test('強化失敗は石とGを払い、基本素材は成功時に消費する', () => {
  const game = fresh();
  game.rank = 'C';
  game.gold = 10_000;
  const weapon = makeGear(game, 'sword_t6', { enh: 6 });
  game.storage.materials = { goblin_mat: 3, slime_mat: 10, enhancement_stone_3: 6 };
  const before = structuredClone(game);
  assert.throws(() => enhance(data, game, weapon, () => { throw Error('抽選しない'); }), /基本素材/);
  assert.deepEqual(game, before);
  game.storage.materials.goblin_mat = 4;
  const quote = enhanceQuote(data, game, weapon);
  assert.deepEqual(quote.basicMaterials.options.map(option => option.lowerCount), [4]);
  assert.match(enhance(data, game, weapon, () => .99), /失敗/);
  assert.equal(weapon.enh, 6);
  assert.equal(weapon.enhanceFailures, 1);
  assert.equal(game.gold, before.gold - quote.price);
  assert.equal(game.storage.materials.enhancement_stone_3, 3);
  assert.equal(game.storage.materials.goblin_mat, 4);
  enhance(data, game, weapon, () => 0);
  assert.equal(weapon.enh, 7);
  assert.equal(game.storage.materials.goblin_mat, undefined);
  assert.equal(game.storage.materials.slime_mat, 10);
});

test('盾は節目でも基本素材が不要で、★1武器は同じ★の基本素材で強化できる', () => {
  const game = fresh();
  game.rank = 'E+';
  game.gold = 10_000;
  game.storage.materials = { enhancement_stone_2: 4, slime_rare: 1 };
  const shield = makeGear(game, 'shield_t1', { enh: 4 });
  enhance(data, game, shield, () => 0);
  assert.equal(shield.enh, 5);
  const weapon = makeGear(game, 'sword_t1', { enh: 4 });
  assert.deepEqual(enhanceQuote(data, game, weapon).basicMaterials.options, []);
  game.storage.materials.slime_mat = 1;
  enhance(data, game, weapon, () => 0);
  assert.equal(weapon.enh, 5);
  assert.deepEqual(game.storage.materials, { slime_rare: 1 });
});


test('公開MAP1〜5の通常経路に、納品と★1〜7の武器強化に必要な基本素材がある', () => {
  const current = buildGameData({ ...loadRaw(), materialCraftRecipes: readJson('material_craft_recipes_v2.json'),
    recipeUnlocks: readJson('recipe_unlocks.json') });
  const supply = measureSupply(current);
  const bySeasonAndStar = new Set(supply.flatMap(row => Object.entries(row.supply)
    .filter(([id, count]) => count > 0 && current.monsterMaterialDrops.materials.get(id)?.kind === 'common')
    .map(([id]) => `${row.season}:${current.monsterMaterialDrops.materials.get(id).rank}`)));
  const weaponStars = new Set([...current.recipeUnlocks.requirements.keys()]
    .map(id => current.equipment.get(id)).filter(def => def.slot === 'weapon').map(def => def.star));
  const game = createNewGame(current, defaultPartySpecs(current));
  game.rank = 'B';
  for (const job of rankJobCandidates(current, game)) {
    const quote = rankJobOfferingQuote(current, game, job.id);
    if (quote) weaponStars.add(quote.star);
  }
  assert.deepEqual([...weaponStars].sort((a,b) => a - b), [1, 2, 3, 4, 5, 6, 7]);
  for (const season of current.seasons) for (const star of weaponStars) {
    assert.ok(bySeasonAndStar.has(`${season.id}:${star}`), `賞金首を除く通常の遠征から ${season.id} に ★${star} の供給が必要`);
  }
});
