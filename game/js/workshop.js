import { ARMOR_DEFINITION_V1, armorAcquisitionDefinition, definitionForInstance, effectiveAlchemyRecipe, individualDefinition, individualRecipe, usesIndividualEquipment, withCraftFixedEffects } from './individual-equipment.js?v=individual-weapon-rules-1';
import { AFFIX_V2, usesAffixV2, commonAffixV2Candidates, affixV2Material, affixV2CraftRating } from './affix-rulebook-v2.js?v=affix-registry-1';
import { map1CraftAccess } from './map1-crafting.js?v=map1-crafting-1';
import { genericCraftNeed, essenceWeight } from './essences.js?v=renown-only-1';
import { roundGold, goldScale, roundEquipmentGold } from './gold.js?v=skill-growth-2';
import { parseAmounts, splitList } from './csv.js?v=skill-growth-2';
import { makeGear, maxHp, maxMp } from './character.js?v=individual-weapon-rules-1';
import { rollSet, rerollValue, enchantCost, facilityValueMul, numericEffect } from './enchantment-roll.js?v=crafted-redesign-1';
import { matchesNeed, parseMaterialNeed } from './town.js?v=return-rank-1';
import { currentRank } from './dungeon.js?v=return-rank-1';
import { consumeMaterials } from './temple.js?v=skill-growth-2';
import { describeEffect } from './equipment-effects.js?v=total-test-1';
import { equipmentTier, gearRarity } from './equipment-scaling.js?v=legacy-rarity-display-1';
import { STONE_STAGES, stoneRequirement, stonePayment, dismantleFragment, dismantleFragmentCount, stoneFragmentId, ENCHANT_POWDER_ID, enchantPowderCost } from './workshop-materials.js?v=total-test-1';

const facilityFor = () => 'workshop';
const capFor = (data, game, facility) => data.facilityRanks.find((r) => Number(r.rank) === (game.facilities[facility] ?? 1));

function pay(game, gold, materials = {}) {
  if (!Number.isSafeInteger(gold) || gold < 0) throw new Error('支払い金額が不正です。');
  if (game.gold < gold) throw new Error(`お金が足りません（${gold} G必要）。`);
  consumeMaterials(game, materials);
  game.gold -= gold;
}

function typeMaterials(data, game, needs) {
  const pool = { ...game.storage.materials };
  const picked = {};
  for (const need of needs) {
    let left = need.count;
    for (const [id, n] of Object.entries(pool)) {
      if (!left) break;
      if (n <= 0 || !matchesNeed(data, id, need)) continue;
      const amount = Math.min(n, left);
      pool[id] -= amount;
      picked[id] = (picked[id] ?? 0) + amount;
      left -= amount;
    }
    if (left) throw new Error(`素材が足りません（${need.text}）。`);
  }
  return picked;
}

/** 画面のボタン判定。実行処理と同じ素材の選び方を使う。 */
export function canBrew(data, game, recipe) {
  recipe = effectiveAlchemyRecipe(data, recipe);
  const item = data.items.get(recipe?.result);
  const qty = Number(recipe?.qty);
  if (!item || !Number.isInteger(qty) || qty <= 0 ||
      (game.facilities.alchemy ?? 1) < Number(recipe.workshop_rank) ||
      (game.items[item.id] ?? 0) + qty > 10 || game.gold < Number(recipe.gold)) return false;
  try {
    typeMaterials(data, game, parseMaterialNeed(data, recipe.materials));
    return true;
  } catch { return false; }
}

/** 公開レシピに既存の地域横断素材と、共通の製作評価を適用する。 */
function publishedCraftRecipe(data, recipe) {
  const materials = data.map1Crafting?.regionalMaterials.get(recipe.id);
  const affixQuality = data.map1Crafting?.affixQuality;
  if (!materials && !affixQuality) return recipe;
  return { ...recipe, ...(materials ? { materials, map1Crafting: true } : {}), affixQuality };
}

/** MAP1の制作は踏破と討伐、既存の専用レシピは工房Lvで解放する。 */
export function craftAccess(data, def, workshopLevel, game) {
  if (!def) return null;
  const map1Recipe = data.map1Crafting?.recipes.get(def.id);
  if (map1Recipe) {
    return { recipe: map1Recipe, requiredLevel: null, ...map1CraftAccess(data, map1Recipe, game) };
  }
  if (def.unique) return null;
  const armor = armorAcquisitionDefinition(data, def.id);
  if (armor) {
    const recipe = data.armorEquipment.recipes.get(armor.recipeId);
    if (recipe?.status !== 'public' || !armor.uniquePool) return null;
    return { recipe: publishedCraftRecipe(data, recipe), requiredLevel: recipe.workshop_rank,
      unlocked: workshopLevel >= recipe.workshop_rank };
  }
  if (def.armorV1Addition) return null;
  if(usesIndividualEquipment(data)){
    const actual=individualDefinition(data,def.id);
    const recipe=individualRecipe(data,actual);
    if(!recipe||!actual.uniquePool)return null;
    const requiredLevel=Number(recipe.workshop_rank);
    return { recipe: publishedCraftRecipe(data, recipe), requiredLevel,
      unlocked: workshopLevel >= requiredLevel };
  }
  if(usesAffixV2(data) && !def.uniquePool)return null;
  const recipe = data.recipes.find(r => r.id === def.id);
  if (!recipe && !def.source?.includes('制作')) return null;
  const requiredLevel = recipe ? Number(recipe.workshop_rank) : Math.min(Infinity,
    ...data.facilityRanks.filter(r => Number(r.craft_star_cap) >= def.star).map(r => Number(r.rank)));
  if (!Number.isInteger(requiredLevel) || requiredLevel < 1) return null;
  const activeCap = recipe ? 0 : Number(data.facilityRanks.find(r => Number(r.rank) === workshopLevel)?.craft_star_cap);
  return { recipe, requiredLevel, unlocked: recipe ? workshopLevel >= requiredLevel : activeCap >= def.star };
}

function craftPayment(data, game, def) {
  const access = craftAccess(data, def, game.facilities.workshop ?? 1, game);
  if (!access) throw new Error('制作できない装備です。');
  if (!access.unlocked) {
    throw new Error(access.requirement ? '制作の解禁条件：' + access.requirement : '工房ランクが足りません。');
  }
  const { recipe } = access;
  const price = Number(recipe?.gold ?? data.economy.get(def.star)?.craft_gold);
  if (!Number.isFinite(price) || price < 0) throw new Error('制作費が未設定です。');
  if (game.gold < price) throw new Error(`お金が足りません（${price} G必要）。`);
  const materials = recipe
    ? parseAmounts(recipe.materials).reduce((amounts, { id, count }) =>
      ({ ...amounts, [id]: (amounts[id] ?? 0) + count }), {})
    : typeMaterials(data, game, [genericCraftNeed(data, def.star)]);
  if (Object.entries(materials).some(([id, count]) => (game.storage.materials[id] ?? 0) < count)) {
    throw new Error('素材が足りません。');
  }
  return { price, materials, recipe };
}

export function canCraft(data, game, def) {
  try {
    craftPayment(data, game, def);
    return true;
  } catch { return false; }
}

/** 施設の最大Lv（data/facilities.csv の max_rank）。 */
export function facilityMaxRank(data, id) {
  const max = data.facilities.find((f) => f.id === id)?.maxRank;
  return Number.isFinite(max) ? max : Infinity;
}

/** 次の投資で実際に増える内容。空の段階への支払いは許可しない。 */
export function facilityUnlocks(data, id, rank) {
  if (id === 'workshop') {
    const recipes = [...data.equipment.values()]
      .filter(def => craftAccess(data, def, rank)?.unlocked && !craftAccess(data, def, rank - 1)?.unlocked)
      .map(def => def.name);
    const grade = data.enchantGrades.find(r => Number(r.workshop_rank) === rank);
    return [...recipes, ...(grade ? [`エンチャント倍率 ${facilityValueMul(data,{facilities:{workshop:rank}})}倍`] : [])];
  }
  if (id === 'item_shop') return [
    ...[...data.items.values()].filter(it => it.source === '店' && it.price > 0 && it.shopRank === rank).map(it => it.name),
  ];
  if (id === 'alchemy') return data.alchemyRecipes.filter(r => Number(r.workshop_rank) === rank)
    .map(r => data.items.get(r.result)?.name ?? r.result);
  if (id === 'temple') return [...data.jobUnlocks.values()]
    .filter(r => r.method === '初期' && Number(r.temple_level) === rank
      && data.jobsById.get(r.job_id)?.skillsReady !== false && data.jobsById.has(r.job_id))
    .map(r => data.jobsById.get(r.job_id).name);
  return [];
}

export function facilityUpgrade(data, game, id) {
  const rank = (game.facilities[id] ?? 1) + 1;
  const row = data.facilityRanks.find((r) => Number(r.rank) === rank);
  if (id === 'equipment_shop' || !row || !data.facilities.some((f) => f.id === id) || rank > facilityMaxRank(data, id)) throw new Error('施設をこれ以上強化できません。');
  if (rank > currentRank(data, game).facilityCap) throw new Error('冒険者ランクによる施設投資の上限です。');
  if (!facilityUnlocks(data, id, rank).length) throw new Error('このLvの解放内容はまだ実装されていません。');
  const cost = Number(row.invest_cost);
  const materialRule = row.materials ? parseMaterialNeed(data, row.materials) : [];
  pay(game, cost, typeMaterials(data, game, materialRule));
  game.facilities[id] = rank;
  return `施設ランクが ${rank} に上がった。`;
}

export function brew(data, game, recipe) {
  recipe = effectiveAlchemyRecipe(data, recipe);
  const item = data.items.get(recipe.result);
  const qty = Number(recipe.qty);
  if (!item || !Number.isInteger(qty) || qty <= 0) throw new Error('調合レシピを使用できません。');
  if ((game.facilities.alchemy ?? 1) < Number(recipe.workshop_rank)) throw new Error('調合所Lvが足りません。');
  if ((game.items[item.id] ?? 0) + qty > 10) throw new Error('持てる道具は1種類10個までです。');
  pay(game, Number(recipe.gold), typeMaterials(data, game, parseMaterialNeed(data, recipe.materials)));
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
    ...(recipe?.fixedEffects ? { craftFixedEffects: { ...recipe.fixedEffects } } : {}),
  };
}

export function craft(data, game, def, rng = Math.random) {
  def = armorAcquisitionDefinition(data, def.id) ?? (usesIndividualEquipment(data) ? individualDefinition(data, def.id) : def);
  const { price, materials, recipe } = craftPayment(data, game, def);
  const stats = craftGearStats(def, recipe);
  def = withCraftFixedEffects(def, stats.craftFixedEffects);
  const quality = recipe?.affixQuality;
  const mul = facilityValueMul(data, game);
  const rolled = rollSet(data, def, quality ? 'common' : stats.rarity, rng,
    { forceUnique: stats.crafted, craftSlots: quality?.slots, mul, source: 'craft' });
  const rating = quality && affixV2CraftRating(data, def, rolled.affixes, mul);
  pay(game, price, materials);
  const gear = Object.assign(makeGear(game, def.id, {
    affixes: rolled.affixes, affixOrigins: rolled.origins,
    affixGeneration:rolled.generation, effectSchema:rolled.effectSchema, affixContext:rolled.context,
  }), stats);
  if (rating) gear.craftRating = rating;
  if (recipe?.map1Crafting) {
    gear.craftPaidMaterials = materials;
    const catalog = (game.catalog ??= {});
    catalog.gear = [...new Set([...(catalog.gear ?? []), gear.id])];
  }
  game.storage.gear.push(gear);
  const label = rating && data.rarityTable.find(row => row.id === rating.rarity)?.name;
  return `${def.name}を制作した。${label ? ' レアリティ ' + label : ''}`;
}

export function enhanceQuote(data, game, gear) {
  const def = data.equipment.get(gear.id);
  const row = data.enhanceRates.find(r => Number(r.from_level) === gear.enh);
  const stone = stoneRequirement(data, gear.enh);
  if (!def || !row || !stone) return null;
  const cap = Number(capFor(data, game, facilityFor(def))?.enhance_cap ?? 0);
  const pricing = data.balance?.equipment_economy;
  const rule = pricing?.enhance;
  const income = pricing?.workshopIncomeByStar?.[def.star - 1] ?? data.economy.get(def.star)?.run_income;
  const slotMul = def.slot === 'weapon' ? 1 : rule?.nonWeaponGoldMultiplier ?? 0.5;
  const base = rule ? income * rule.goldIncomeRatios[gear.enh]
    : goldScale(data) * equipmentTier(data, def.star).enhanceBase * Number(data.balance.enhance_cost_growth ?? 1.8) ** gear.enh;
  const price = rule ? roundEquipmentGold(base * slotMul) : roundGold(data, base * slotMul, 'ceil');
  const odds = Math.min(1, Number(row.success_rate) + (rule?.pityPerFailure ?? 0.05) * (gear.enhanceFailures ?? 0));
  const unlocked = Number(row.to_level) <= cap;
  return { def, row, stone, price, odds, unlocked };
}

export function enhance(data, game, gear, rng) {
  const quote = enhanceQuote(data, game, gear);
  if (!quote?.unlocked) throw new Error('この工房での強化上限に達しています。');
  const {def, row, stone, price, odds} = quote;
  const payment = stonePayment(game, stone);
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
  gear.enh = Number(row.to_level);
  gear.enhanceFailures = 0;
  return `${def.name}を +${gear.enh} に強化した。`;
}

export const dismantlePowder = (gear) => Math.min(3, Math.ceil(
  (Object.keys(gear.affixes ?? {}).length + (gear.enchants ?? []).length) / 2));

function equippedGearUids(game) {
  return new Set((game.party ?? []).flatMap(member =>
    Object.values(member.equip ?? {}).filter(Boolean).map(item => item.uid)));
}

function disposeGear(data, game, gears) {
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
  const quote = bulkDismantleYield(data, gears);
  const updated = { ...game.storage.materials };
  for (const [i, { name }] of STONE_STAGES.entries()) {
    const qty = quote.fragments[name];
    if (qty) add(stoneFragmentId(i + 1), qty);
  }
  if (quote.powder) add(ENCHANT_POWDER_ID, quote.powder);
  for (const [id, qty] of Object.entries(quote.craftRefund ?? {})) add(id, qty);
  game.storage.gear = retained;
  game.storage.materials = updated;
  return quote;

  function add(id, qty) {
    const total = (updated[id] ?? 0) + qty;
    if (!Number.isSafeInteger(total) || total < 0) throw new Error('素材の所持数が不正です。');
    updated[id] = total;
  }
}

export function dismantle(data, game, gear) {
  return `装備を分解し、${bulkDismantleText(disposeGear(data, game, [gear]), data)}を得た。`;
}

/** まとめて分解の対象：所持品（装備中は含まない）から★とレアリティで選ぶ。強化済みは指定したときだけ。 */
export function bulkDismantleTargets(data, game, { stars = [], rarities = [], includeEnhanced = false } = {}) {
  const starSet = new Set(stars.map(Number)), raritySet = new Set(rarities);
  const equipped = equippedGearUids(game);
  return (game.storage?.gear ?? []).filter((gear) => {
    const def = data.equipment.get(gear.id);
    if (gear.locked || equipped.has(gear.uid)) return false;
    if (!def || !starSet.has(Number(def.star ?? 1))) return false;
    if (!raritySet.has(gearRarity(gear))) return false;
    return includeEnhanced || !(gear.enh > 0);
  });
}

/** まとめて分解したときに得る素材（欠片の段階ごとの個数と粉の合計） */
export function bulkDismantleYield(data, gears) {
  const fragments = {};
  const craftRefund = {};
  let powder = 0;
  for (const gear of gears) {
    const stage = dismantleFragment(data, gear);
    fragments[stage.name] = (fragments[stage.name] ?? 0) + dismantleFragmentCount(data, gear);
    powder += dismantlePowder(gear);
    const fraction = data.balance?.equipment_economy?.dismantle_refund_fraction;
    if (fraction) for (const [i, stage] of STONE_STAGES.entries()) {
      const paid = gear.enhancePaidFragments?.[i + 1];
      if (!Number.isSafeInteger(paid) || paid <= 0) continue;
      const give = Math.floor(paid * fraction);
      if (give) fragments[stage.name] = (fragments[stage.name] ?? 0) + give;
    }
    for (const [id, paid] of Object.entries(gear.craftPaidMaterials ?? {})) {
      if (!data.materials.has(id) || !Number.isSafeInteger(paid) || paid < 2) continue;
      craftRefund[id] = (craftRefund[id] ?? 0) + Math.floor(paid / 2);
    }
  }
  return { count: gears.length, fragments, powder, ...(Object.keys(craftRefund).length ? { craftRefund } : {}) };
}

export function bulkDismantleText({ fragments, powder, craftRefund }, data) {
  return [...STONE_STAGES.filter(({name}) => fragments[name]).map(({name}) => `${name}の欠片${fragments[name]}個`),
    powder ? `エンチャント粉${powder}個` : null,
    ...Object.entries(craftRefund ?? {}).map(([id, qty]) => (data?.materials.get(id)?.name ?? id) + qty + '個')]
    .filter(Boolean).join('・');
}

function sameRefund(current = {}, expected = {}) {
  const entries = Object.entries(current);
  return entries.length === Object.keys(expected).length && entries.every(([id, count]) => expected[id] === count);
}

export function dismantleMany(data, game, filter, expected = null) {
  const targets = bulkDismantleTargets(data, game, filter);
  if (!targets.length) throw new Error('条件に合う装備がありません。');
  if (expected) {
    const now = bulkDismantleYield(data, targets);
    const uids = new Set(expected.uids);
    if (uids.size !== targets.length || targets.some(gear => !uids.has(gear.uid))
      || now.powder !== expected.powder || STONE_STAGES.some(({name}) =>
        (now.fragments[name] ?? 0) !== (expected.fragments[name] ?? 0))
      || !sameRefund(now.craftRefund, expected.craftRefund)) {
      throw new Error('分解の対象か報酬が変わりました。もう一度確認してください。');
    }
  }
  const result = disposeGear(data, game, targets);
  return `装備${result.count}個を分解し、${bulkDismantleText(result, data)}を得た。`;
}

export function reroll(data, game, gear, stat, rng) {
  const def = definitionForInstance(data,gear);
  if (!def || !numericEffect(stat)) throw new Error('この効果の数値は再抽選できません。');
  const mul=facilityValueMul(data,game,gear.affixGeneration??0);
  const value = rerollValue(data, def, gear, stat, rng, mul);
  const valueContext = { source: 'reroll', workshopMultiplier: mul };
  const rating = gear.craftRating && affixV2CraftRating(data, def, { ...gear.affixes, [stat]: value },
    gear.affixContext?.workshopMultiplier ?? 1, { ...gear.affixValueContext, [stat]: valueContext });
  pay(game, enchantCost(data, def, 'value'), { [ENCHANT_POWDER_ID]: enchantPowderCost(data, 'value') });
  gear.affixes[stat] = value;
  if (gear.effectSchema === AFFIX_V2) (gear.affixValueContext ??= {})[stat] = valueContext;
  if (rating) gear.craftRating = rating;
  return `${describeEffect(data, stat, value)} に変わった。`;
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
  if (gear.craftRating) {
    const def = definitionForInstance(data, gear);
    return def?.uniquePool ? { ...def, uniquePool: undefined } : def;
  }
  if (gear.armorRulesGeneration === ARMOR_DEFINITION_V1) return definitionForInstance(data, gear);
  const armor = armorAcquisitionDefinition(data, gear.id);
  return armor && ['public','starter_only'].includes(armor.armorStatus)
    ? armor : individualDefinition(data, gear.id, usesIndividualEquipment(data) ? AFFIX_V2 : 0);
}

export function enchant(data, game, gear, materialId, rng = Math.random) {
  const def = enchantDefinition(data, gear);
  const material = materialId ? data.materials.get(materialId) : null;
  if (!def) throw new Error('装備がありません。');
  if(def.affixV2Unavailable)throw new Error('旧装備の固有候補を保持するため全再付与できません。');
  if (materialId && (!material || !enchantFamilies(data, def, material).length)) throw new Error('この素材では候補を絞れません。');
  const quality = gear.craftRating && data.map1Crafting?.affixQuality;
  const mul = facilityValueMul(data, game);
  const rolled = rollSet(data, def, quality ? 'common' : gear.rarity, rng, {
    forceUnique: Boolean(gear.crafted), craftSlots: quality?.slots,
    preferred: material ? enchantFamilies(data, def, material) : [],
    preferenceWeight: essenceWeight(data, def, material),
    weightedOnly: material?.kind === 'essence',
    mul, material, source:'workshop',
  });
  const rating = quality && affixV2CraftRating(data, def, rolled.affixes, mul);
  pay(game, enchantCost(data, def), {
    [ENCHANT_POWDER_ID]: enchantPowderCost(data),
    ...(materialId ? { [materialId]: 1 } : {}),
  });
  gear.affixes = rolled.affixes;
  gear.affixOrigins = rolled.origins;
  if (rolled.generation) gear.affixGeneration = rolled.generation;
  else delete gear.affixGeneration;
  if(rolled.effectSchema===AFFIX_V2){
    gear.effectSchema=AFFIX_V2;
    gear.affixContext=rolled.context;
  }
  if (rating) gear.craftRating = rating;
  delete gear.affixValueContext;
  delete gear.enchants;
  if (def.armorBaseStatsV1) {
    gear.armorRulesGeneration = ARMOR_DEFINITION_V1;
    for (const member of game.party ?? []) {
      if (!Object.values(member.equip ?? {}).some(e => e === gear)) continue;
      member.hp = Math.min(member.hp, maxHp(data, member));
      member.mp = Math.min(member.mp, maxMp(data, member));
    }
  }
  return `効果を${Object.keys(rolled.affixes).length}個に再抽選した。`;
}


