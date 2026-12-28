import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { installDropRefreshMaterials, rollDropRefreshMaterials, dropRefreshMaterialCandidates, refreshBattlePowder } from '../js/drop-refresh-materials.js';
import { basicMaterialLabel, basicMaterialStock, basicMaterialPayment } from '../js/basic-materials.js';
import { rankJobOfferingQuote, unlockJob } from '../js/temple.js';
import { effectiveAlchemyRecipe } from '../js/individual-equipment.js';
import { brew, canBrew, enhance, enhanceQuote } from '../verification/legacy-adventure-v3/workshop.js';
import { makeGear } from '../js/character.js';
import {v3AdventureRaw,  readJson } from './helpers.js';
import { loadRaw, measureSupply } from '../verification/monster-materials-v2/supply.mjs';

function dataForRefresh(active = true) {
  const raw = v3AdventureRaw(loadRaw());
  raw.balance = { ...raw.balance, loot_refresh: { ...raw.balance.loot_refresh, active } };
  const data = buildGameData({ ...raw, materialCraftRecipes: readJson('material_craft_recipes_v2.json') });
  // このヘルパーを単独でテストする場合も、gamedataへ組み込んだ場合も同じ条件。
  return data.dropRefreshMaterialCounts ? data : installDropRefreshMaterials(data);
}

test('魔素は地点の★と敵分類に従い、役割別の確率で独立抽選する', () => {
  const data = dataForRefresh();
  for (const [role, chance, count] of [['normal', .4, 1], ['strong', .5, 2], ['midboss', .6, 3], ['boss', .7, 5], ['bounty', .7, 5]]) {
    const enemy = { monsterId: 'nut_squirrel' };
    const roll = manaRoll => {
      const rolls = [manaRoll, .999];
      return rollDropRefreshMaterials(data, enemy, 3, role, () => rolls.shift());
    };
    assert.deepEqual(roll(chance - .001), [{ id: 'mana_star_3', count }]);
    assert.deepEqual(roll(chance), []);
    assert.deepEqual(roll(.999), []);
    assert.deepEqual(dropRefreshMaterialCandidates(data, enemy.monsterId, 3, role)[0],
      { id: 'mana_star_3', chance, min: count, max: count });
  }
  assert.strictEqual(data.materials.get('mana_star_12').name, '魔素 ★12');
  assert.throws(() => rollDropRefreshMaterials(data, {}, 13, 'normal', () => 0), /報酬が未定義/);
});

test('エッセンスは敵系統・地点等級、粉は戦闘単位、強化石は直接落ちない', () => {
  const data = dataForRefresh();
  const rows = rollDropRefreshMaterials(data, { monsterId: 'nut_squirrel' }, 7, 'normal', () => 0);
  assert.deepEqual(rows.map(row => row.id), ['mana_star_7', 'essence_v2_beast_dragon_4']);
  assert.ok(rows.every(row => data.materials.has(row.id)));
  const roll = () => .4;
  assert.ok(!rollDropRefreshMaterials(data, { monsterId: 'nut_squirrel' }, 7, 'normal', roll).some(row => row.id.includes('essence')));
  assert.ok(rollDropRefreshMaterials(data, { monsterId: 'nut_squirrel' }, 7, 'normal', roll, .5).some(row => row.id.includes('essence')));
});

test('調合素材は魔素へ統一、Gと完成個数は維持', () => {
  const data = dataForRefresh();
  const find = id => effectiveAlchemyRecipe(data, data.alchemyRecipes.find(row => row.id === id));
  const feather = find('rc_return_feather');
  assert.equal(feather.materials, 'mana_star_1:5');
  assert.equal(Number(feather.gold), 10000);
  assert.equal(find('rc_buff_str_3').materials, 'mana_star_5:4');
  assert.equal(find('rc_buff_str_4').materials, 'mana_star_7:5');
  assert.equal(find('rc_sres_all_1'), undefined);
  const game = { rank: 'E', gold: 20000, items: {}, storage: { materials: { mana_star_1: 6, mana_star_2: 30 } } };
  assert.ok(canBrew(data, game, feather));
  brew(data, game, feather);
  assert.deepEqual(game.storage.materials, { mana_star_1: 1, mana_star_2: 30 });
  assert.equal(game.items.return_feather, 1);
  assert.equal(game.gold, 10000);
  assert.ok(!canBrew(data, game, feather));
});

test('武器強化の共通在庫は魔素に切り替え、非公開設定では基の素材を使う', () => {
  const data = dataForRefresh();
  const old = dataForRefresh(false);
  const game = { storage: { materials: { mana_star_1: 5, mana_star_2: 8, nut_squirrel_mat: 9 } } };
  assert.deepEqual(basicMaterialPayment(basicMaterialStock(data, game, 1), 2), { mana_star_1: 2 });
  assert.deepEqual(basicMaterialPayment(basicMaterialStock(old, game, 1), 2), { nut_squirrel_mat: 2 });
  assert.equal(basicMaterialStock(data, game, 2).owned, 8);
  assert.equal(basicMaterialStock(data, game, 0).owned, 0);
  assert.equal(old.materials.has('mana_star_1'), false);
  assert.equal(basicMaterialLabel(data, 2), '魔素 ★2');
});

test('G制のジョブ解放は魔素を消費せず、旧モードだけ魔素納品を使う', () => {
  const data=dataForRefresh();
  const rule=data.jobUnlocks.get('samurai');
  const offering=data.balance.job_change.unlock_materials_by_temple_level[rule.temple_level];
  const materials={[`mana_star_${offering.star}`]:offering.count};
  const initial={rank:'E+',gold:10000,unlockedJobs:[],party:[],storage:{materials}};
  const goldGame=structuredClone(initial);
  assert.equal(rankJobOfferingQuote(data,goldGame,'samurai'),null);
  unlockJob(data,goldGame,'samurai');
  assert.deepEqual(goldGame.unlockedJobs,['samurai']);
  assert.deepEqual(goldGame.storage.materials,materials);
  assert.equal(goldGame.gold,7000);
  const legacy={...data,balance:{...data.balance,job_change:{...data.balance.job_change,
    gold_unlock:{...data.balance.job_change.gold_unlock,active:false}}}};
  const jobGame=structuredClone(initial);
  assert.ok(rankJobOfferingQuote(legacy,jobGame,'samurai').eligible);
  unlockJob(legacy,jobGame,'samurai');
  assert.deepEqual(jobGame.unlockedJobs,['samurai']);
  assert.deepEqual(jobGame.storage.materials,{});
});

test('＋5は同★の魔素3個を併用し、下位石代用・確定成功・G費用を維持', () => {
  const data=dataForRefresh(), old=dataForRefresh(false);
  const game={rank:'C',party:[],gold:10000,storage:{materials:{mana_star_2:4,enhancement_stone_star_2:2,enhancement_stone_star_1:9}}};
  const gear=makeGear(game,'sword_t4',{enh:4});
  const quote=enhanceQuote(data,game,gear);
  assert.equal(quote.stone.count,5);
  assert.equal(quote.price,1050);
  assert.equal(quote.price,enhanceQuote(old,game,gear).price);
  assert.equal(quote.basicMaterials,null);
  assert.equal(quote.odds,1);
  const poor=structuredClone(game); poor.gold=quote.price-1;
  const poorGear=structuredClone(gear), beforePoor=structuredClone(poor), beforeGear=structuredClone(poorGear);
  assert.throws(()=>enhance(data,poor,poorGear,()=>0),/お金/);
  assert.deepEqual(poor,beforePoor);
  assert.deepEqual(poorGear,beforeGear);
  enhance(data,game,gear,()=>{throw Error('確定成功は抽選しない');});
  assert.equal(game.gold,8950);
  assert.equal(gear.enh,5);
  assert.deepEqual(game.storage.materials,{mana_star_2:1});
  assert.deepEqual(gear.enhancePaidStarStones,{enhancement_stone_star_2:2,enhancement_stone_star_1:9});
});

test('公開45地点の通常編成と賞金首の全候補で現行の工房素材供給を引ける', () => {
  const data = dataForRefresh();
  const conditions = measureSupply(data);
  assert.equal(new Set(conditions.map(row => row.id)).size, 45);
  for (const { id, star, foes, bountyFoes } of conditions) {
    for (const monsterId of new Set([...Object.keys(foes), ...Object.keys(bountyFoes)])) {
      const rows = dropRefreshMaterialCandidates(data, monsterId, star, 'normal');
      assert.ok(rows.some(row => data.essenceDefs.has(row.id)), `${id}: ${monsterId} has no essence`);
      assert.ok(!rows.some(row => row.id.startsWith('enhancement_stone_')), `${id}: ${monsterId} must not drop stones`);
      assert.ok(!rows.some(row => row.id === 'enchant_powder'), `${id}: ${monsterId} must not give per-enemy powder`);
    }
  }
});
