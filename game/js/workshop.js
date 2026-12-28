import { materialAActive } from './material-economy-a.js';
import { stoneV3Active, stoneSalvageRolls, pickStone } from './adventure-stones-v3.js';
import { enhancementMana, manaPlan } from './mana.js?v=step9-debug-cleanup-1';
import { samePayment } from './material-payment.js?v=step9-debug-cleanup-1';
import { rarityFirstGear, rarityFirstQuality, validRarityWeights, rarityFirstTier, RARITY_FIRST_IDS } from './rarity-first.js?v=ultimate-rarity-2';
import { ARMOR_DEFINITION_V1, armorAcquisitionDefinition, definitionForInstance, effectiveAlchemyRecipe, individualDefinition, usesIndividualEquipment, withCraftFixedEffects } from './individual-equipment.js?v=gear12-1';
import { AFFIX_V2, usesAffixV2, focusCandidates, commonAffixV2Candidates, affixV2Material, affixV2CraftRating, rollCraftAffixSlots, additionalAffixV2Candidates, rollAdditionalAffixV2, effectFamily, affixV2CommonBasis, affixV2Sample } from './affix-rulebook-v2.js?v=alchemy-loot-1';
import { QUALITY_CRYSTALS, PROMOTION_CRYSTAL_ID, TRANSFER_CRYSTAL_ID, AFFIX_TRANSFER_GOLD, crystalQualityPosition, nextGearRarity } from './rarity-items.js?v=affix-transfer-1';
import { craftAccess } from './craft-access.js?v=gear12-1';
import { isRecipeUnlocked } from './recipe-unlocks.js?v=gear12-1';
export { craftAccess };
import { genericCraftNeed, essenceWeight } from './essences.js?v=gear12-1';
import { roundGold, goldScale, roundEquipmentGold } from './gold.js?v=skill-growth-2';
import { parseAmounts, splitList } from './csv.js?v=skill-growth-2';
import { isAffixV4Gear, affixV4Active } from './affix-design-v4.js';
import { starLuckCrystalId } from './adventure-effects-v4.js?v=battle-step3-1';
import { STAR_LUCK_DISMANTLE_CHANCE } from './adventure-rewards-v4.js?v=battle-step3-1';
import { equipmentPerformance, gearAffixValue, makeGear, maxHp, maxMp } from './character.js?v=battle-step3-1';
import { rollSet, rerollValue, rerollBlockReason, enchantCost, numericEffect } from './enchantment-roll.js?v=alchemy-loot-1';
import { matchesNeed, parseMaterialNeed } from './town.js?v=battle-step3-1';
import { workshopEnhanceCap } from './facilities.js';
import { basicMaterialPayment, basicMaterialStock } from './basic-materials.js?v=rarity-release-1';
import { consumeMaterials } from './temple.js?v=town-recovery-1';
import { describeEffect } from './equipment-effects.js?v=rarity-release-1';
import { equipmentTier, gearRarity, gearRarityLabel } from './equipment-scaling.js?v=rarity-release-1';
import { STONE_STAGES, STAR_STONES, starStoneActive, starStoneForGear, starStoneId, stoneRequirement, stonePayment, dismantleFragment, dismantleFragmentCount, stoneFragmentId, ENCHANT_POWDER_ID, enchantPowderCost } from './workshop-materials.js?v=step9-debug-cleanup-1';

function pay(game, gold, materials = {}) {
  if (!Number.isSafeInteger(gold) || gold < 0) throw new Error('支払い金額が不正です。');
  if (game.gold < gold) throw new Error(`お金が足りません（${gold} G必要）。`);
  consumeMaterials(game, materials);
  game.gold -= gold;
}

function typeMaterials(data, game, needs, { essenceId, preferSurplus = false, preview } = {}) {
  const pool = { ...game.storage.materials };
  const picked = {};
  for (const need of needs) {
    const material = data.materials.get(need.id);
    if (material?.kind === 'mana') {
      const plan = manaPlan(pool, material.rank, need.count);
      if (preview) preview.push({ ...need, ...plan });
      if (plan.missing && !preview) throw Error(`素材が足りません（${need.text}）。`);
      for (const [id, count] of Object.entries(plan.payment)) {
        pool[id] -= count;
        picked[id] = (picked[id] ?? 0) + count;
      }
      continue;
    }
    let left = need.count;
    const candidates = Object.entries(pool);
    if (need.bandKind) candidates.sort(([a,n],[b,m])=>{
      const grade=id=>data.materials.get(id)?.[need.bandKind==='mana'?'rank':'essenceStage']??Infinity;
      return (grade(a)-grade(b))||m-n||a.localeCompare(b,'en');
    });
    else if (preferSurplus) candidates.sort(([id,a],[other,b])=>b-a||id.localeCompare(other,'en'));
    for (const [id, n] of candidates) {
      if (!left) break;
      if (n <= 0 || !matchesNeed(data, id, need) || (need.exactStage && essenceId && id !== essenceId)) continue;
      const amount = Math.min(n, left);
      pool[id] -= amount;
      picked[id] = (picked[id] ?? 0) + amount;
      left -= amount;
    }
    if (preview) preview.push({ ...need, missing: left, available: candidates.reduce((sum, [id,n]) =>
      matchesNeed(data, id, need) ? sum + n : sum, 0) });
    else if (left) throw new Error(`素材が足りません（${need.text}）。`);
  }
  return picked;
}

function currentBrewRecipe(data, recipe) {
  if(affixV4Active(data))return null;
  // 公開調合は現在のレシピ表を正本とする。廃止された帰還の羽などの古い見積りを再使用しない。
  if (data.alchemyConsolidated) recipe = data.alchemyRecipes.find(r=>r.id===recipe?.id);
  if (!recipe) return null;
  return effectiveAlchemyRecipe(data,recipe);
}
export function brewMaterials(data, game, recipe) {
  recipe=currentBrewRecipe(data,recipe);
  if(!recipe)throw Error('調合レシピを使用できません。');
  const needs = parseMaterialNeed(data, recipe.materials);
  // 複数の★を指定するレシピでは、代用範囲が狭い低い★の分を先に確保する。
  const rank = need => data.materials.get(need.id)?.kind === 'mana' ? data.materials.get(need.id).rank : Infinity;
  needs.sort((a, b) => rank(a) - rank(b));
  const rows = [];
  const payment = typeMaterials(data, game, needs, { preview: rows });
  const missing = rows.find(row => row.missing);
  return { rows, payment: missing ? {} : payment, missing };
}

// 調合は妨げない。支払い後に、対象★で強化に使える魔素が12個分残るかを表示する。
export function brewManaReserve(data, game, recipe, targetStar, quote = brewMaterials(data, game, recipe)) {
  if (quote.missing) return null;
  const current = currentBrewRecipe(data, recipe);
  const band = data.items.get(current?.result)?.alchemyV2;
  if (!band || !Number.isInteger(targetStar) || targetStar < band.minStar || targetStar > band.maxStar) return null;
  const stock = { ...game.storage.materials };
  for (const [id, count] of Object.entries(quote.payment)) stock[id] -= count;
  const recommended = 12;
  const { available } = manaPlan(stock, targetStar, recommended);
  return { targetStar, available, recommended, low: available < recommended };
}

/** 画面のボタン判定。実行処理と同じ素材の選び方を使う。 */
export function canBrew(data, game, recipe) {
  recipe = currentBrewRecipe(data, recipe);
  if(!recipe)return false;
  const item = data.items.get(recipe?.result);
  const qty = Number(recipe?.qty);
  if (!item || !Number.isInteger(qty) || qty <= 0 ||
      (item.effect !== 'return_town' || !item.alchemyV2) && (game.items[item.id] ?? 0) + qty > 10 || game.gold < Number(recipe.gold)) return false;
  try {
    return !brewMaterials(data, game, recipe).missing;
  } catch { return false; }
}

export function craftNeeds(data, def, recipe) {
  if (!def) return [];
  return recipe && !recipe.genericMaterials ? parseMaterialNeed(data,recipe.materials)
    : [genericCraftNeed(data,def.star)];
}

function craftPayment(data, game, def, { essenceId } = {}) {
  if (data.balance?.loot_refresh?.active === true) throw new Error('装備制作は廃止されました。');
  const access = craftAccess(data, def);
  if (!access) throw new Error('制作できない装備です。');
  if (!isRecipeUnlocked(data, game, def.id)) throw new Error('このレシピは未解放です。');
  const { recipe } = access;
  const price = Number(recipe?.gold ?? data.economy.get(def.star)?.craft_gold);
  if (!Number.isFinite(price) || price < 0) throw new Error('制作費が未設定です。');
  if (game.gold < price) throw new Error(`お金が足りません（${price} G必要）。`);
  const needs = recipe?.materialCraftV2 ? craftNeeds(data, def, recipe) : null;
  if (recipe?.materialCraftV2 && essenceId && !needs.some(need=>need.exactStage && matchesNeed(data,essenceId,need))) {
    throw Error('制作に使えないエッセンスです。');
  }
  const materials = needs ? typeMaterials(data,game,[...needs].sort((a,b)=>Number(!a.id)-Number(!b.id)),{essenceId,preferSurplus:true})
    : recipe && !recipe.genericMaterials
    ? parseAmounts(recipe.materials).reduce((amounts, { id, count }) =>
      ({ ...amounts, [id]: (amounts[id] ?? 0) + count }), {})
    : typeMaterials(data, game, [genericCraftNeed(data, def.star)]);
  if (Object.entries(materials).some(([id, count]) => (game.storage.materials[id] ?? 0) < count)) {
    throw new Error('素材が足りません。');
  }
  const guide = recipe?.affixQuality && (needs?.find(need => data.essenceDefs.has(need.id))?.id
    ?? Object.keys(materials).find(id=>data.essenceDefs.has(id)));
  return { price, materials, recipe, guide };
}

export function canCraft(data, game, def, options) {
  try {
    craftPayment(data, game, def, options);
    return true;
  } catch { return false; }
}

export function availableAlchemyRecipes(data, game) {
  return [...data.alchemyRecipes];
}

export function brew(data, game, recipe, expectedPayment) {
  recipe = currentBrewRecipe(data, recipe);
  if(!recipe)throw Error('調合レシピを使用できません。');
  const item = data.items.get(recipe.result);
  const qty = Number(recipe.qty);
  if (!item || !Number.isInteger(qty) || qty <= 0) throw new Error('調合レシピを使用できません。');
  if ((item.effect !== 'return_town' || !item.alchemyV2) && (game.items[item.id] ?? 0) + qty > 10) throw new Error('持てる道具は1種類10個までです。');
  const { payment, missing } = brewMaterials(data, game, recipe);
  if (missing) throw Error(`素材が足りません（${missing.text}）。`);
  if (expectedPayment && !samePayment(payment, expectedPayment)) throw Error('調合の消費内容が変わりました。もう一度確認してください。');
  pay(game, Number(recipe.gold), payment);
  game.items[item.id] = (game.items[item.id] ?? 0) + qty;
  return `${item.name}を ${qty} 個作った。`;
}

/** 製作と性能比較で同じレアリティ・基礎値を使う。 */
export function craftGearStats(def, recipe) {
  return {
    rarity: recipe?.common ? 'common' : 'unique',
    crafted: !recipe?.common,
    ...(def.armorBaseStatsV1 ? { armorRulesGeneration: ARMOR_DEFINITION_V1 } : {}),
    ...(recipe?.weaponBase != null ? { craftWeaponBase: recipe.weaponBase } : {}),
    ...(recipe?.baseMultiplier != null ? { craftBaseMultiplier: recipe.baseMultiplier } : {}),
    ...(recipe?.fixedEffects ? { craftFixedEffects: { ...recipe.fixedEffects } } : {}),
  };
}

export function craft(data, game, def, rng = Math.random, options) {
  def = armorAcquisitionDefinition(data, def.id) ?? (usesIndividualEquipment(data) ? individualDefinition(data, def.id) : def);
  const { price, materials, recipe, guide } = craftPayment(data, game, def, options);
  const stats = craftGearStats(def, recipe);
  def = withCraftFixedEffects(def, stats.craftFixedEffects);
  const quality = recipe?.affixQuality;
  const craftSlots = quality ? rollCraftAffixSlots(quality, rng) : undefined;
  const mul = 1;
  const rolled = rollSet(data, def, quality ? 'common' : stats.rarity, rng,
    { forceUnique: stats.crafted, craftSlots, mul, material: guide ? data.essenceDefs.get(guide) : null, source: 'craft' });
  const rating = quality && affixV2CraftRating(data, def, rolled.affixes, mul);
  pay(game, price, materials);
  const gear = Object.assign(makeGear(game, def.id, {
    affixes: rolled.affixes, affixOrigins: rolled.origins,
    affixGeneration:rolled.generation, effectSchema:rolled.effectSchema, affixContext:rolled.context,
  }), stats);
  if (rating) gear.craftRating = rating;
  if (recipe?.materialCraftV2 || recipe?.map1Crafting || recipe?.regionalCrafting || recipe?.weaponCrafting) {
    gear.craftPaidMaterials = materials;
    const catalog = (game.catalog ??= {});
    catalog.gear = [...new Set([...(catalog.gear ?? []), gear.id])];
  }
  game.storage.gear.push(gear);
  const label = rating && data.rarityTable.find(row => row.id === rating.rarity)?.name;
  return `${def.name}を制作した。${label ? ' レアリティ ' + label : ''}`;
}

function enhanceBasicMaterials(data, game, def, target) {
  const count = data.balance?.equipment_economy?.enhance?.weaponBasicMaterialsByTarget?.[target];
  if (!data.monsterMaterialDrops || def.slot !== 'weapon' || !count) return null;
  const star = def.star;
  const same = basicMaterialStock(data, game, star);
  const lower = basicMaterialStock(data, game, star - 1);
  const options = [];
  for (let substitute = 0; substitute <= count; substitute++) {
    const sameCount = count - substitute;
    const lowerCount = substitute * 2;
    if (sameCount > same.owned || lowerCount > lower.owned) continue;
    options.push({ sameCount, lowerCount, materials: {
      ...basicMaterialPayment(same, sameCount), ...basicMaterialPayment(lower, lowerCount),
    } });
  }
  return { star, count, owned: same.owned, lowerOwned: lower.owned, options };
}

export function enhanceQuote(data, game, gear) {
  const def = definitionForInstance(data, gear);
  if (!def) return null;
  if (!equipmentPerformance(data, game, gear, undefined, { def, includeAptitude: false }).canEnhance) {
    return { def, unlocked: false, reason: '強化で上がる性能がありません。' };
  }
  const row = data.enhanceRates.find(r => Number(r.from_level) === gear.enh);
  const stone = stoneRequirement(data, gear.enh, def.star);
  if (!row || !stone) return null;
  const cap = workshopEnhanceCap(data, game);
  const pricing = data.balance?.equipment_economy;
  const rule = pricing?.enhance;
  const income = pricing?.workshopIncomeByStar?.[def.star - 1] ?? data.economy.get(def.star)?.run_income;
  const slotMul = def.slot === 'weapon' ? 1 : rule?.nonWeaponGoldMultiplier ?? 0.5;
  const base = rule ? income * rule.goldIncomeRatios[gear.enh]
    : goldScale(data) * equipmentTier(data, def.star).enhanceBase * Number(data.balance.enhance_cost_growth ?? 1.8) ** gear.enh;
  const price = rule ? roundEquipmentGold(base * slotMul) : roundGold(data, base * slotMul, 'ceil');
  const odds = stone.star ? 1 : Math.min(1, Number(row.success_rate) + (rule?.pityPerFailure ?? 0.05) * (gear.enhanceFailures ?? 0));
  const unlocked = Number(row.to_level) <= cap;
  const basicMaterials = stone.star ? null : enhanceBasicMaterials(data, game, def, Number(row.to_level));
  const mana = stone.star ? enhancementMana(data, game, stone.star, Number(row.to_level)) : null;
  return { def, row, stone, price, odds, unlocked, basicMaterials, mana };
}

export function enhance(data, game, gear, rng, { lowerBasicCount, expectedStonePayment, expectedManaPayment } = {}) {
  const quote = enhanceQuote(data, game, gear);
  if (!quote?.unlocked) throw new Error(quote?.reason ?? 'この工房での強化上限に達しています。');
  const {def, row, stone, price, odds, basicMaterials} = quote;
  const basicPayment = lowerBasicCount === undefined ? basicMaterials?.options[0]
    : basicMaterials?.options.find(option => option.lowerCount === lowerBasicCount);
  if (basicMaterials && !basicPayment) throw new Error('強化に必要な基本素材が足りません。');
  const payment = stonePayment(game, stone);
  if (stone.star) {
    if (expectedStonePayment && !samePayment(payment, expectedStonePayment)) throw new Error('強化石の消費内容が変わりました。もう一度確認してください。');
    const history={...gear.enhancePaidStarStones};
    for (const [id,count] of Object.entries(payment)) {
      const total=(history[id] ?? 0)+count;
      if (!Number.isSafeInteger(total) || total<count) throw new Error('強化の投入履歴が不正です。');
      history[id]=total;
    }
    const { mana } = quote;
    if (mana?.missing) throw Error(`★${mana.star}の魔素があと${mana.missing}個必要です。`);
    if (expectedManaPayment && !samePayment(mana?.payment, expectedManaPayment))
      throw Error('魔素の消費内容が変わりました。もう一度確認してください。');
    // 全素材を一括で決済。分解還元の履歴には石だけを記録する。
    pay(game, price, mana ? { ...payment, ...mana.payment } : payment);
    gear.enhancePaidStarStones=history;
    gear.enh=Number(row.to_level);
    gear.enhanceFailures=0;
    return `${def.name}を +${gear.enh} に強化した。`;
  }
  const index = STONE_STAGES.findIndex(x => x.id === stone.id) + 1;
  const actual = 3 * (payment[stone.id] ?? 0) + (payment[stoneFragmentId(index)] ?? 0);
  const history = gear.enhancePaidFragments ?? {};
  const tracked = data.balance?.equipment_economy?.enhance;
  const total = (history[index] ?? 0) + actual;
  if (tracked && (!Number.isSafeInteger(total) || total < actual)) throw new Error('強化の投入履歴が不正です。');
  pay(game, price, payment);
  // +値から逆算せず、成功・失敗の両方で実際の支払だけを個体に追加記録する。
  if (tracked) gear.enhancePaidFragments = { ...history, [index]: total };
  if (rng() >= odds) {
    gear.enhanceFailures = (gear.enhanceFailures ?? 0) + 1;
    return '強化に失敗した。次の成功率が上がります。';
  }
  if (basicPayment) consumeMaterials(game, basicPayment.materials);
  gear.enh = Number(row.to_level);
  gear.enhanceFailures = 0;
  return `${def.name}を +${gear.enh} に強化した。`;
}

// 過去の比較スクリプト向けの契約。現行分解処理からは呼ばない。
export const dismantlePowder = () => 0;

function equippedGearUids(game) {
  return new Set((game.party ?? []).flatMap(member =>
    Object.values(member.equip ?? {}).filter(Boolean).map(item => item.uid)));
}

// 品質指定に使う既存の魔晶石だけを装備等級から逆引きする。
const crystalByRarity = new Map(Object.entries(QUALITY_CRYSTALS).map(([id, rarity]) => [rarity, id]));

function disposeGear(data, game, gears, rng) {
  const storage = game.storage.gear;
  const selected = new Set(gears);
  const uids = new Set(gears.map(gear => gear.uid));
  if (!gears.length || selected.size !== gears.length || uids.size !== gears.length || uids.has(null) || uids.has(undefined)) {
    throw new Error('装備の識別情報が不正です。');
  }
  const equipped = equippedGearUids(game);
  let found = 0;
  const retained = [];
  for (const gear of storage) {
    if (!uids.has(gear.uid)) { retained.push(gear); continue; }
    if (!selected.delete(gear) || equipped.has(gear.uid) || gear.locked || !data.equipment.has(gear.id)) {
      throw new Error('分解できる装備を所持品に入れてください。');
    }
    found++;
  }
  if (found !== gears.length) throw new Error('分解できる装備を所持品に入れてください。');
  const { crystalRolls = [], ...quote } = bulkDismantleYield(data, gears);
  const updated = { ...game.storage.materials };
  for (const [i, { name }] of STONE_STAGES.entries()) {
    const qty = quote.fragments[name];
    if (qty) add(stoneFragmentId(i + 1), qty);
  }
  for (const [id,qty] of Object.entries(quote.stones ?? {})) add(id,qty);
  for (const [id, qty] of Object.entries(quote.craftRefund ?? {})) add(id, qty);
  // 見積やキャンセルでは抽選しない。単品も一括も対象1点ごとに1回だけ判定。
  for (const { id:fixed, chance, choices } of crystalRolls) {
    if (rng() < chance) {
      const id=choices?pickStone(choices,rng):fixed;
      add(id, 1);
      const crystals = quote.crystals ??= {};
      crystals[id] = (crystals[id] ?? 0) + 1;
    }
  }
  game.storage.gear = retained;
  game.storage.materials = updated;
  return quote;

  function add(id, qty) {
    const total = (updated[id] ?? 0) + qty;
    if (!Number.isSafeInteger(total) || total < 0) throw new Error('素材の所持数が不正です。');
    updated[id] = total;
  }
}

export function dismantle(data, game, gear, rng = Math.random) {
  return `装備を分解し、${bulkDismantleText(disposeGear(data, game, [gear], rng), data)}を得た。`;
}

/** まとめて分解の対象：全件指定は強化済みも含む。装備中・保護中はどの条件でも除外。 */
export function bulkDismantleTargets(data, game, { all = false, stars = [], rarities = [], includeEnhanced = false } = {}) {
  const starSet = new Set(stars.map(Number)), raritySet = new Set(rarities);
  const equipped = equippedGearUids(game);
  return (game.storage?.gear ?? []).filter((gear) => {
    const def = data.equipment.get(gear.id);
    if (!def || gear.locked || equipped.has(gear.uid)) return false;
    if (all === true) return true;
    if (!starSet.has(Number(def.star ?? 1))) return false;
    if (!raritySet.has(gearRarity(gear))) return false;
    return includeEnhanced || !(gear.enh > 0);
  });
}

/** 分解の確定報酬と魔晶石の抽選条件。乱数は消費しない。 */
export function bulkDismantleYield(data, gears) {
  const fragments = {};
  const stones = {};
  const craftRefund = {};
  const crystalRolls = [];
  for (const gear of gears) {
    const star=Number(data.equipment.get(gear.id)?.star ?? 0);
    if (starStoneForGear(data,star)) {
      const id=starStoneId(star);
      const counts=data.balance.equipment_economy.starStones.salvage;
      const rarity = gearRarity(gear);
      stones[id]=(stones[id] ?? 0)+(counts[rarity] ?? 1);
      const v4=affixV4Active(data)||isAffixV4Gear(gear);
      const crystal = v4?starLuckCrystalId(star):crystalByRarity.get(rarity);
      const chance = v4?STAR_LUCK_DISMANTLE_CHANCE[rarity]:data.balance.equipment_economy.dismantle?.crystalChance?.[rarity];
      if(stoneV3Active(data))crystalRolls.push(...stoneSalvageRolls(definitionForInstance(data,gear),gear,rarity).filter(row=>!materialAActive(data)||row.id.startsWith("star_luck_")));
      else if (crystal && chance > 0 && data.materials.has(crystal)) {
        crystalRolls.push({ id: crystal, chance });
      }
    } else if (!starStoneActive(data) || star!==0) {
      const stage = dismantleFragment(data, gear);
      fragments[stage.name] = (fragments[stage.name] ?? 0) + dismantleFragmentCount(data, gear);
    }
    const fraction = data.balance?.equipment_economy?.dismantle_refund_fraction;
    if (fraction) for (const [i, stage] of STONE_STAGES.entries()) {
      const paid = gear.enhancePaidFragments?.[i + 1];
      if (!Number.isSafeInteger(paid) || paid <= 0) continue;
      const give = Math.floor(paid * fraction);
      if (give) fragments[stage.name] = (fragments[stage.name] ?? 0) + give;
    }
    for (const [id,paid] of Object.entries(gear.enhancePaidStarStones ?? {})) {
      if (!STAR_STONES.some(row=>row.id===id) || !Number.isSafeInteger(paid) || paid<=0) continue;
      const give=Math.floor(paid*(fraction ?? 0));
      if (give) stones[id]=(stones[id] ?? 0)+give;
    }
    for (const [id, paid] of Object.entries(gear.craftPaidMaterials ?? {})) {
      if (id === ENCHANT_POWDER_ID || !data.materials.has(id) || !Number.isSafeInteger(paid) || paid < 2) continue;
      craftRefund[id] = (craftRefund[id] ?? 0) + Math.floor(paid / 2);
    }
  }
  return { count: gears.length, fragments, powder: 0,
    ...(Object.keys(stones).length ? {stones} : {}),
    ...(Object.keys(craftRefund).length ? {craftRefund} : {}),
    ...(crystalRolls.length ? {crystalRolls} : {}) };
}

export function dismantleRewardLines({ fragments, powder, craftRefund, stones, crystalRolls, crystals }, data) {
  const rewards = [...STAR_STONES.filter(({id})=>stones?.[id]).map(({id,name})=>`${name}を${stones[id]}個`), ...STONE_STAGES.filter(({name}) => fragments[name]).map(({name}) => `${name}の欠片${fragments[name]}個`),
    powder ? `エンチャント粉${powder}個` : null,
    ...Object.entries(craftRefund ?? {}).map(([id, qty]) => (data?.materials.get(id)?.name ?? id) + qty + '個'),
    ...Object.entries(crystals ?? {}).map(([id, qty]) => (data?.materials.get(id)?.name ?? id) + 'を' + qty + '個')]
    .filter(Boolean);
  const chances = new Map();
  for (const { id, chance, choices } of crystalRolls ?? []) {
    const label = (choices?choices.map(([key])=>data?.materials.get(key)?.name??key).join(' または '):(data?.materials.get(id)?.name ?? id)) + ' ' + Math.round(chance*1000)/10 + '%';
    chances.set(label, (chances.get(label) ?? 0) + 1);
  }
  const preview = [...chances].map(([label, count]) => count === 1 ? label : label + '×' + count + '回');
  return { rewards, preview };
}

export function bulkDismantleText(result, data) {
  const { rewards, preview } = dismantleRewardLines(result, data);
  return rewards.join('・') + (preview.length ? '（追加抽選：' + preview.join('、') + '）' : '');
}

export function dismantleMany(data, game, filter, expected = null, rng = Math.random) {
  const targets = bulkDismantleTargets(data, game, filter);
  if (!targets.length) throw new Error('条件に合う装備がありません。');
  if (expected) {
    const now = bulkDismantleYield(data, targets);
    const uids = new Set(expected.uids);
    if (uids.size !== targets.length || targets.some(gear => !uids.has(gear.uid))
      || now.powder !== expected.powder || STONE_STAGES.some(({name}) =>
        (now.fragments[name] ?? 0) !== (expected.fragments[name] ?? 0))
      || JSON.stringify(now.crystalRolls) !== JSON.stringify(expected.crystalRolls)
      || !samePayment(now.craftRefund, expected.craftRefund) || !samePayment(now.stones, expected.stones)) {
      throw new Error('分解の対象か報酬が変わりました。もう一度確認してください。');
    }
  }
  const result = disposeGear(data, game, targets, rng);
  return `装備${result.count}個を分解し、${bulkDismantleText(result, data)}を得た。`;
}

function clampEquippedVitals(data, game, gear) {
  for (const member of game.party ?? []) {
    if (!Object.values(member.equip ?? {}).includes(gear)) continue;
    member.hp = Math.min(member.hp, maxHp(data, member));
    member.mp = Math.min(member.mp, maxMp(data, member));
  }
}

export function qualityCrystalBlockReason(data, gear, stat) {
  if(affixV4Active(data)||isAffixV4Gear(gear))return '新エンチャントの数値は固定されています。';
  if (!rarityFirstGear(gear) || gear.effectSchema !== AFFIX_V2) return '新方式のドロップ装備のみ使用できます。';
  if (gear.rarity === 'common' || gear.affixOrigins?.[stat] !== 'common') return 'この効果の数値は再抽選できません。';
  const def = definitionForInstance(data,gear);
  return def ? rerollBlockReason(data,def,gear,stat) : '装備がありません。';
}

export function reroll(data, game, gear, stat, rng, crystalId) {
  if(affixV4Active(data)||isAffixV4Gear(gear))throw Error('新エンチャントの数値は再抽選できません。');
  const def = definitionForInstance(data,gear);
  if (!def || !numericEffect(stat)) throw new Error('この効果の数値は再抽選できません。');
  const mul=1;
  let position;
  const ranked = rarityFirstGear(gear);
  if(ranked && (gear.rarity==='common'||gear.affixOrigins?.[stat]!=='common'))throw Error('この効果の数値は再抽選できません。');
  if (crystalId != null) {
    if (!Object.hasOwn(QUALITY_CRYSTALS, crystalId) || !data.materials.has(crystalId)) throw Error('指定できない魔晶石です。');
    const reason = qualityCrystalBlockReason(data,gear,stat);
    if (reason) throw Error(reason);
  }
  const value = rerollValue(data, def, gear, stat, ranked ? ()=>{
    position=crystalId == null ? rng() : crystalQualityPosition(crystalId,rng);return position;
  } : rng, mul);
  const valueContext = { source: 'reroll', workshopMultiplier: mul };
  const rating = gear.craftRating && affixV2CraftRating(data, def, { ...gear.affixes, [stat]: value },
    gear.affixContext?.workshopMultiplier ?? 1, { ...gear.affixValueContext, [stat]: valueContext });
  pay(game, enchantCost(data, def, 'value'), { [ENCHANT_POWDER_ID]: enchantPowderCost(data, 'value'),
    ...(crystalId == null ? {} : { [crystalId]: 1 }) });
  gear.affixes[stat] = value;
  if (ranked) (gear.affixPositions ??= {})[stat]=position;
  if (gear.effectSchema === AFFIX_V2) (gear.affixValueContext ??= {})[stat] = valueContext;
  if (rating) gear.craftRating = rating;
  clampEquippedVitals(data, game, gear);
  const owner = game.party?.find(member => Object.values(member.equip ?? {}).includes(gear));
  return `${describeEffect(data, stat, gearAffixValue(data, gear, def, owner ?? game, stat, value))} に変わった。`
    + (crystalId == null ? '' : `（${data.materials.get(crystalId).name}を1個使用）`);
}

export function promotionQuote(data, gear) {
  if(affixV4Active(data)||isAffixV4Gear(gear))return {reason:'新方式の装備は昇格できません。'};
  if (!rarityFirstGear(gear) || gear.effectSchema !== AFFIX_V2 || !gear.dropRefresh)
    return { reason:'新方式のドロップ装備のみ昇格できます。' };
  const def = definitionForInstance(data,gear);
  if (!def || def.star < 1 || gear.starterIssued) return { reason:'初期装備は昇格できません。' };
  const rarity = nextGearRarity(gear);
  if (!rarity) return { reason:'これ以上レアリティを上げられません。' };
  const previousSlots = RARITY_FIRST_IDS.indexOf(gear.rarity);
  const ids = Object.keys(gear.affixes ?? {});
  if (ids.length !== previousSlots || ids.some(id=>gear.affixOrigins?.[id]!=='common'))
    return { reason:'エンチャント枠数または付与元が不正です。' };
  const fill = data.balance?.loot_refresh?.rarityFirst?.gapFill?.[previousSlots + 1];
  if (!Number.isFinite(fill) || !Number.isFinite(gear.dropRarityFill) || fill < gear.dropRarityFill || !data.materials.has(PROMOTION_CRYSTAL_ID))
    return { reason:'装備昇格の設定が不正です。' };
  if (!additionalAffixV2Candidates(data,def,ids).length)
    return { reason:'追加できるエンチャント候補がありません。' };
  return { rarity, fill, previousSlots, slots:previousSlots + 1 };
}

export function promoteGearRarity(data, game, gear, rng = Math.random) {
  const quote = promotionQuote(data,gear);
  if (quote.reason) throw Error(quote.reason);
  if ((game.storage.materials[PROMOTION_CRYSTAL_ID] ?? 0) < 1) throw Error('創世の結晶が足りません。');
  const def = definitionForInstance(data,gear);
  const mul = 1;
  const added = rollAdditionalAffixV2(data,def,Object.keys(gear.affixes ?? {}),rng,mul);
  pay(game,0,{[PROMOTION_CRYSTAL_ID]:1});
  gear.rarity = quote.rarity;
  gear.dropRarityFill = quote.fill;
  (gear.affixes ??= {})[added.id] = added.value;
  (gear.affixOrigins ??= {})[added.id] = 'common';
  if (added.position !== undefined) (gear.affixPositions ??= {})[added.id] = added.position;
  (gear.affixValueContext ??= {})[added.id] = {source:'reroll',workshopMultiplier:mul};
  clampEquippedVitals(data,game,gear);
  return `創世の結晶を1個使用し、${def.name}が${data.rarityTable.find(row=>row.id===quote.rarity)?.name ?? quote.rarity}に昇格した。`;
}

// 新方式のドロップ装備だけを対象とし、再鍛造に限り0枠も許可。
function rankedDropDefinition(data, gear, allowEmpty = false) {
  if(affixV4Active(data)||isAffixV4Gear(gear))return;
  if (!rarityFirstGear(gear) || gear.effectSchema !== AFFIX_V2 || !gear.dropRefresh || gear.starterIssued) return;
  const count = RARITY_FIRST_IDS.indexOf(gear.rarity), ids = Object.keys(gear.affixes ?? {});
  if (count < (allowEmpty ? 0 : 1) || count !== ids.length || new Set(ids.map(effectFamily)).size !== count
      || ids.some(id => gear.affixOrigins?.[id] !== 'common' || !Number.isFinite(gear.affixes[id]))) return;
  const def = definitionForInstance(data, gear);
  return def?.star >= 1 ? def : undefined;
}

export function transferSourceBlockReason(data, game, source) {
  if (!source || !game.storage.gear.includes(source) || equippedGearUids(game).has(source.uid))
    return '移植元は装備を外し、所持品に入れてください。';
  if (source.locked) return '保護中の装備は移植元にできません。';
  if (!rankedDropDefinition(data, source)) return '共通エンチャントのある新方式のドロップ装備が対象です。';
  return '';
}

function transferSourceEffect(data, source, key) {
  const def = rankedDropDefinition(data, source);
  if (!def || !Object.hasOwn(source.affixes, key)) return;
  const row = commonAffixV2Candidates(data, def).find(row => row.id === key);
  if (!row) return;
  const hasPosition = row.numeric && row.max > row.min;
  const position = hasPosition ? source.affixPositions?.[key] : undefined;
  if (hasPosition && !rarityFirstQuality(position)) return;
  return { key, position };
}

export function transferableAffixKeys(data, source) {
  return Object.keys(source?.affixes ?? {}).filter(key => transferSourceEffect(data, source, key));
}

// 同じ抽選位置を移植先の★・部位の元幅に適用。乱数を新たに引かない。
export function affixTransferOptions(data, game, source, key, target) {
  if (!target || source?.uid === target.uid) return [];
  const effect = transferSourceEffect(data, source, key);
  const def = rankedDropDefinition(data, target);
  if (!effect || !def) return [];
  const row = commonAffixV2Candidates(data, def).find(row => row.id === key);
  if (!row) return [];
  const basis = row.numeric ? affixV2CommonBasis(data, def, row, 'common') : null;
  const hasPosition = Boolean(basis && basis.max > basis.min);
  if (hasPosition !== (effect.position !== undefined)) return [];
  const mul = 1;
  const value = basis ? affixV2Sample(basis, () => effect.position ?? 0, mul) : row.min;
  if (!Number.isFinite(value)) return [];
  const ids = Object.keys(target.affixes);
  return ids.filter(replaced => !ids.some(id => id !== replaced && effectFamily(id) === row.family))
    .map(replaced => ({ replaced, key, value, position: effect.position, mul }));
}

function transferOwnedGear(game, uid) {
  if (uid == null) return;
  const all = [...game.storage.gear, ...(game.party ?? []).flatMap(member =>
    Object.values(member.equip ?? {}).filter(Boolean))];
  const matches = all.filter(gear => gear.uid === uid);
  return matches.length === 1 ? matches[0] : undefined;
}

export function affixTransferQuote(data, game, sourceUid, key, targetUid, replaced) {
  const source = transferOwnedGear(game, sourceUid), target = transferOwnedGear(game, targetUid);
  const reason = transferSourceBlockReason(data, game, source);
  if (reason) return { reason };
  const option = affixTransferOptions(data, game, source, key, target).find(x => x.replaced === replaced);
  if (!option) return { reason:'そのエンチャントは移植先の指定枠に付与できません。' };
  if (!data.materials.has(TRANSFER_CRYSTAL_ID)) return { reason:'移植素材の設定がありません。' };
  return { ...option, gold: AFFIX_TRANSFER_GOLD, material: TRANSFER_CRYSTAL_ID,
    // 確認画面が古い場合、別個体の消滅・上書きを防ぐ。
    sourceSnapshot: JSON.stringify(source), targetSnapshot: JSON.stringify(target) };
}

export function transferAffix(data, game, sourceUid, key, targetUid, replaced, expected) {
  const quote = affixTransferQuote(data, game, sourceUid, key, targetUid, replaced);
  if (quote.reason) throw Error(quote.reason);
  if (expected && JSON.stringify(quote) !== JSON.stringify(expected))
    throw Error('移植する装備か効果が変わりました。もう一度確認してください。');
  const source = transferOwnedGear(game, sourceUid), target = transferOwnedGear(game, targetUid);
  const def = definitionForInstance(data, target);
  // 先に全検証と支払い。素材・G不足では装備の消滅も書換えも発生しない。
  if ((game.storage.materials[TRANSFER_CRYSTAL_ID] ?? 0) < 1) throw Error('継承の結晶が足りません。');
  pay(game, quote.gold, { [quote.material]: 1 });
  replaceCommonAffix(target, replaced, { id:key, ...quote }, quote.mul);
  game.storage.gear = game.storage.gear.filter(gear => gear !== source);
  clampEquippedVitals(data, game, target);
  const owner = game.party?.find(member => Object.values(member.equip ?? {}).includes(target));
  return `${def.name}に${describeEffect(data, key, gearAffixValue(data, target, def, owner ?? game, key, quote.value))}を移植した。`;
}

// 個別再付与や移植で効果名が変わっても表示順を維持する。
function replaceCommonAffix(target, replaced, { id, value, position }, mul) {
  target.affixes = Object.fromEntries(Object.entries(target.affixes).map(([key, old]) =>
    key === replaced ? [id, value] : [key, old]));
  delete target.affixOrigins[replaced];
  delete target.affixPositions?.[replaced];
  delete target.affixValueContext?.[replaced];
  target.affixOrigins[id] = 'common';
  if (position !== undefined) (target.affixPositions ??= {})[id] = position;
  (target.affixValueContext ??= {})[id] = { source:'reroll', workshopMultiplier:mul };
  delete target.rerollAffixKey;
}

export function reforgeQuote(data, gear, crystalId = '') {
  const def = rankedDropDefinition(data, gear, true);
  const rule = data.balance.equipment_economy.enchant.reforge;
  if (!def || !validRarityWeights(rule?.weights)) return {reason:'再鍛造できるドロップ装備を選んでください。'};
  const weights = [...rule.weights];
  const minimum = def.unique ? RARITY_FIRST_IDS.indexOf(data.balance.loot_refresh.rarityFirst.namedMinimum) : 0;
  for (let i = 0; i < minimum; i++) {
    weights[minimum] += weights[i];
    weights[i] = 0;
  }
  const powder = enchantPowderCost(data,'reforge');
  const materials = { [ENCHANT_POWDER_ID]:powder };
  let target;
  if (crystalId !== '') {
    if (typeof crystalId !== 'string' || !Object.hasOwn(QUALITY_CRYSTALS, crystalId) || !data.materials.has(crystalId))
      return {reason:'指定できない魔晶石です。'};
    const rarity = QUALITY_CRYSTALS[crystalId];
    const slots = RARITY_FIRST_IDS.indexOf(rarity);
    if (slots < minimum || !Number.isSafeInteger(rule.crystalCount) || rule.crystalCount < 1)
      return {reason:'魔晶石による再鍛造の設定が不正です。'};
    materials[crystalId] = rule.crystalCount;
    weights.fill(0);
    weights[slots] = 100;
    target = { rarity, slots, fill:data.balance.loot_refresh.rarityFirst.gapFill[slots] };
  }
  const index = RARITY_FIRST_IDS.indexOf(gear.rarity);
  const down = weights.slice(0, index).reduce((n, weight) => n + weight, 0);
  return { weights, down, same:weights[index], up:100 - down - weights[index],
    gold:enchantCost(data,def,'reforge'), powder, materials, target };
}

export function reforge(data, game, gear, rng = Math.random, crystalId) {
  const quote = reforgeQuote(data, gear, crystalId);
  if (quote.reason) throw Error(quote.reason);
  const def = definitionForInstance(data, gear);
  const tier = quote.target ?? rarityFirstTier({ ...data.balance.loot_refresh.rarityFirst, weights:quote.weights }, rng);
  const rolled = rollSet(data, def, 'common', rng, { generation:AFFIX_V2, craftSlots:tier.slots,
    captureQuality:true, source:'workshop', mul:1 });
  pay(game, quote.gold, quote.materials);
  gear.rarity = tier.rarity;
  gear.dropRarityFill = tier.fill;
  applyEnchantRoll(gear, rolled, true);
  clampEquippedVitals(data, game, gear);
  return def.name + 'を再鍛造した。' + gearRarityLabel(data, tier.rarity) + '・' + tier.slots + '枠。';
}

export function singleSlotOptions(data, gear, key) {
  const def = rankedDropDefinition(data, gear);
  if (!def || !Object.hasOwn(gear.affixes, key)) return { reason:'個別再付与の対象外です。' };
  const kept = Object.keys(gear.affixes).filter(id => id !== key);
  if (!kept.length) return { reason:'1枠の装備は安価な全再付与をお使いください。' };
  const pool = new Set(additionalAffixV2Candidates(data, def, kept).map(row => row.id));
  const accepts = material => material?.kind === 'essence' &&
    affixV2Material(data, def, material).preferred.some(id => pool.has(id));
  return { def, kept, accepts, gold:enchantCost(data,def,'single'), powder:enchantPowderCost(data,'single') };
}

export function reenchantSlot(data, game, gear, key, materialId, rng = Math.random) {
  if(affixV4Active(data)||isAffixV4Gear(gear))throw Error('新エンチャントは再付与できません。');
  const options = singleSlotOptions(data, gear, key);
  if (options.reason) throw Error(options.reason);
  const { def, kept, accepts, gold, powder } = options;
  const material = materialId ? data.materials.get(materialId) : null;
  if (materialId && !accepts(material)) throw Error('この枠に使えないエッセンスです。');
  const mul = 1;
  const next = rollAdditionalAffixV2(data, def, kept, rng, mul, material);
  pay(game, gold, { [ENCHANT_POWDER_ID]:powder, ...(materialId ? { [materialId]:1 } : {}) });
  replaceCommonAffix(gear, key, next, mul);
  clampEquippedVitals(data, game, gear);
  return def.name + 'の1枠を再付与した。' + describeEffect(data, next.id, next.value);
}

// ドロップ品のランダム効果は維持し、工房の候補と数値だけを個別化する。
function enchantAffixes(data, slot) {
  const key = ['head', 'body', 'arm', 'shield'].includes(slot) ? 'armor' : slot;
  const rules = data.affixes.filter((a) => a.slot === key && a.stat !== 'VS_DEBUFFED').map((a) => ({ ...a }));
  for (const override of data.enchantOverrides) {
    if (override.slot !== key) continue;
    const existing = rules.find((a) => a.stat === override.stat);
    if (existing) existing.max = Number(override.max);
    else rules.push({ slot: key, stat: override.stat, max: Number(override.max), scales: false });
  }
  return rules;
}

function enchantVariants(data, family) {
  if (family === 'TYPE_BONUS') return [...data.monsterTypes.keys()].map((id) => `${family}:${id}`);
  if (family === 'STATUS_RATE' || family === 'STATUS_RES' || family === 'VS_STATUS') {
    const ids = [...data.statusEffects.keys()];
    if (family === 'VS_STATUS') ids.push('statdown');
    return ids.map((id) => `${family}:${id}`);
  }
  if (family === 'DOT_POWER') return ['poison', 'toxic', 'burn', 'bleed'].map((id) => `${family}:${id}`);
  if (family === 'ELEM_DMG' || family === 'ELEM_RES') {
    return [...data.elements.values()].filter((e) => e.id !== 'none').map((e) => `${family}:${e.id}`);
  }
  if (family === 'ELEMENT') return [...data.elements.values()]
    .filter((e) => e.kind === '魔法' && e.id !== 'none').map((e) => `${family}:${e.id}`);
  return [family];
}

// 部位で付与できるすべての個別効果。素材なしでもここから抽選する。
export function enchantCandidates(data, def) {
  if(usesAffixV2(data))return commonAffixV2Candidates(data,def).map(row=>row.id);
  const excluded = new Set(['STATUS_RATE', 'STATUS_RES', 'DOT_POWER', 'VS_DEBUFFED']);
  return [...new Set(enchantAffixes(data, def.slot)
    .flatMap((affix) => enchantVariants(data, affix.stat))
    .filter((family) => !excluded.has(family)))];
}

// 旧対応表は付与の許可条件ではなく、追加素材が確率を高める効果の表として使う。
export function enchantFamilies(data, def, material) {
  if (!material || material.kind === 'workshop') return [];
  if(usesAffixV2(data))return affixV2Material(data,def,material).preferred;
  if (material.kind === 'essence') {
    const allowed = data.enchantSources.filter(r =>
      (r.source_kind === 'element' && r.source_value === material.element) ||
      (r.source_kind === 'monster_type' && material.types.includes(r.source_value)))
      .flatMap(r => splitList(r.families)).filter(f => f !== 'ANY');
    const candidates = new Set(enchantCandidates(data, def));
    return [...new Set(allowed.flatMap(f => enchantVariants(data, f)))].filter(f => candidates.has(f));
  }
  // 季節限定レア・ボス素材は直接使用可能。通常素材はエッセンスへ変換して使う。
  if (data.essences && !['season_rare', 'boss'].includes(material.kind)
    && data.monsters.get(material.sourceMonster)?.role !== 'boss') return [];
  const monster = data.monsters.get(material.sourceMonster);
  const matches = { element: [material.element], monster_type: monster?.types ?? [],
    monster_status: monster?.status ? [monster.status, 'ANY'] : [],
    material_kind: [material.kind === 'season_rare' ? 'season' : material.kind,
      ...(!material.element || material.element === 'none' ? ['neutral'] : []),
      ...(monster?.role === 'boss' ? ['boss'] : [])] };
  const allowed = data.enchantSources.filter((r) => matches[r.source_kind]?.includes(r.source_value))
    .flatMap((r) => splitList(r.families)).filter((family) => family !== 'ANY');
  const candidates = new Set(enchantCandidates(data, def));
  const expand = (family) => {
    if (family === 'TYPE_BONUS' && monster?.types?.length)
      return monster.types.map((id) => `TYPE_BONUS:${id}`);
    if (['STATUS_RATE', 'STATUS_RES', 'VS_STATUS', 'DOT_POWER'].includes(family)
      && monster?.status && enchantVariants(data, family).includes(`${family}:${monster.status}`))
      return [`${family}:${monster.status}`];
    return enchantVariants(data, family);
  };
  return [...new Set(allowed.flatMap(expand))].filter((family) => candidates.has(family));
}


export function enchantDefinition(data, gear) {
  if (gear.dropRefresh) return definitionForInstance(data,gear);
  if (gear.craftRating) {
    const def = definitionForInstance(data, gear);
    return def?.uniquePool ? { ...def, uniquePool: undefined } : def;
  }
  if (gear.armorRulesGeneration === ARMOR_DEFINITION_V1) return definitionForInstance(data, gear);
  const armor = armorAcquisitionDefinition(data, gear.id);
  return armor && ['public','starter_only'].includes(armor.armorStatus)
    ? armor : individualDefinition(data, gear.id, usesIndividualEquipment(data) ? AFFIX_V2 : 0);
}

export function enchant(data, game, gear, materialId, rng = Math.random, focusId) {
  if(affixV4Active(data)||isAffixV4Gear(gear))throw Error('新エンチャントは再付与できません。');
  const def = enchantDefinition(data, gear);
  const material = materialId ? data.materials.get(materialId) : null;
  if (!def) throw new Error('装備がありません。');
  if (!gear.dropRefresh && def.affixV2Unavailable) throw new Error('旧装備の固有候補を保持するため全再付与できません。');
  if (focusId && (!rankedDropDefinition(data, gear) || !focusCandidates(data, def, material).includes(focusId)))
    throw Error('このエッセンスでは対象を指定できません。');
  if (!focusId && materialId && (!material || !enchantFamilies(data, def, material).length)) throw new Error('この素材では候補を絞れません。');
  const quality = gear.craftRating && data.map1Crafting?.affixQuality;
  const ranked = rarityFirstGear(gear);
  const craftSlots = ranked ? RARITY_FIRST_IDS.indexOf(gear.rarity)
    : quality ? Object.keys(gear.affixes ?? {}).length : undefined;
  if (ranked && craftSlots < 0) throw Error('装備レアリティが不正です。');
  if (craftSlots === 0) throw new Error('エンチャントが0枠のため、全再付与できません。');
  const mul = 1;
  const rolled = rollSet(data, def, quality || ranked ? 'common' : gear.rarity, rng, {
    forceUnique: Boolean(gear.crafted), craftSlots,
    preferred: material ? enchantFamilies(data, def, material) : [],
    preferenceWeight: essenceWeight(data, def, material),
    weightedOnly: material?.kind === 'essence',
    mul, material, source:'workshop', captureQuality:ranked, focusId,
  });
  const rating = quality && affixV2CraftRating(data, def, rolled.affixes, mul);
  pay(game, enchantCost(data, def), {
    [ENCHANT_POWDER_ID]: enchantPowderCost(data),
    ...(materialId ? { [materialId]: focusId ? data.balance.equipment_economy.enchant.full.focusCount : 1 } : {}),
  });
  applyEnchantRoll(gear, rolled, ranked);
  if (rating) gear.craftRating = rating;
  if (def.armorBaseStatsV1) gear.armorRulesGeneration = ARMOR_DEFINITION_V1;
  clampEquippedVitals(data, game, gear);
  return `効果を${Object.keys(rolled.affixes).length}個に再抽選した。`;
}

function applyEnchantRoll(gear, rolled, ranked) {
  delete gear.rerollAffixKey;
  gear.affixes = rolled.affixes;
  if (ranked) gear.affixPositions=rolled.positions;
  gear.affixOrigins = rolled.origins;
  if (rolled.generation) gear.affixGeneration = rolled.generation;
  else delete gear.affixGeneration;
  if(rolled.effectSchema===AFFIX_V2){
    gear.effectSchema=AFFIX_V2;
    gear.affixContext=rolled.context;
  }
  delete gear.affixValueContext;
  delete gear.enchants;
}


