import { genericCraftNeed, essenceWeight } from './essences.js?v=renown-only-1';
import { roundGold, goldScale } from './gold.js?v=skill-growth-2';
import { parseAmounts, splitList } from './csv.js?v=skill-growth-2';
import { makeGear } from './character.js?v=enhance-10pct-1';
import { rollSet, rerollValue, enchantCost, facilityValueMul, numericEffect } from './enchantment-roll.js?v=crafted-redesign-1';
import { matchesNeed, parseMaterialNeed } from './town.js?v=comprehensive-audit-1';
import { currentRank } from './dungeon.js?v=comprehensive-audit-1';
import { consumeMaterials } from './temple.js?v=skill-growth-2';
import { describeEffect } from './equipment-effects.js?v=total-test-1';
import { equipmentTier } from './equipment-scaling.js?v=crafted-redesign-1';
import { STONE_STAGES, stoneRequirement, stonePayment, dismantleFragment, stoneFragmentId, ENCHANT_POWDER_ID, ENCHANT_POWDER_COST } from './workshop-materials.js?v=total-test-1';

const facilityFor = () => 'workshop';
const capFor = (data, game, facility) => data.facilityRanks.find((r) => Number(r.rank) === (game.facilities[facility] ?? 1));

function pay(game, gold, materials = {}) {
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

/** 汎用装備は工房の制作可能★、専用装備はレシピ固有の必要Lvで解放する。 */
export function craftAccess(data, def, workshopLevel) {
  if (!def || def.unique) return null;
  const recipe = data.recipes.find(r => r.id === def.id);
  if (!recipe && !def.source?.includes('制作')) return null;
  const requiredLevel = recipe ? Number(recipe.workshop_rank) : Math.min(Infinity,
    ...data.facilityRanks.filter(r => Number(r.craft_star_cap) >= def.star).map(r => Number(r.rank)));
  if (!Number.isInteger(requiredLevel) || requiredLevel < 1) return null;
  const activeCap = recipe ? 0 : Number(data.facilityRanks.find(r => Number(r.rank) === workshopLevel)?.craft_star_cap);
  return { recipe, requiredLevel, unlocked: recipe ? workshopLevel >= requiredLevel : activeCap >= def.star };
}

function craftPayment(data, game, def) {
  const access = craftAccess(data, def, game.facilities.workshop ?? 1);
  if (!access) throw new Error('制作できない装備です。');
  if (!access.unlocked) throw new Error('工房ランクが足りません。');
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
  return { price, materials };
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
    return [...recipes, ...(grade ? [`エンチャント倍率 ${grade.value_mul}倍`] : [])];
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
  const item = data.items.get(recipe.result);
  const qty = Number(recipe.qty);
  if (!item || !Number.isInteger(qty) || qty <= 0) throw new Error('調合レシピを使用できません。');
  if ((game.facilities.alchemy ?? 1) < Number(recipe.workshop_rank)) throw new Error('調合所Lvが足りません。');
  if ((game.items[item.id] ?? 0) + qty > 10) throw new Error('持てる道具は1種類10個までです。');
  pay(game, Number(recipe.gold), typeMaterials(data, game, parseMaterialNeed(data, recipe.materials)));
  game.items[item.id] = (game.items[item.id] ?? 0) + qty;
  return `${item.name}を ${qty} 個作った。`;
}

export function craft(data, game, def, rng = Math.random) {
  const { price, materials } = craftPayment(data, game, def);
  const rolled = rollSet(data, def, 'unique', rng,
    { forceUnique: true, mul: facilityValueMul(data, game) });
  pay(game, price, materials);
  const gear = makeGear(game, def.id, {
    rarity: 'unique', affixes: rolled.affixes, affixOrigins: rolled.origins,
  });
  gear.crafted = true;
  game.storage.gear.push(gear);
  return `${def.name}を制作した。`;
}

export function enhance(data, game, gear, rng) {
  const def = data.equipment.get(gear.id);
  const row = data.enhanceRates.find((r) => Number(r.from_level) === gear.enh);
  const cap = Number(capFor(data, game, facilityFor(def))?.enhance_cap ?? 0);
  if (!row || Number(row.to_level) > cap) throw new Error('この工房での強化上限に達しています。');
  const base = equipmentTier(data, def.star).enhanceBase * Number(data.balance.enhance_cost_growth ?? 1.8) ** gear.enh;
  const stone = stoneRequirement(data, gear.enh);
  if (!stone) throw new Error('これ以上強化できません。');
  pay(game, roundGold(data, goldScale(data) * base * (def.slot === 'weapon' ? 1 : 0.5), 'ceil'), stonePayment(game, stone));
  const odds = Math.min(1, Number(row.success_rate) + 0.05 * (gear.enhanceFailures ?? 0));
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

export function dismantle(data, game, gear) {
  const index = game.storage.gear.indexOf(gear);
  if (index < 0) throw new Error('装備を所持品に入れてください。');
  const powder = dismantlePowder(gear);
  const stage = dismantleFragment(data, gear);
  game.storage.gear.splice(index, 1);
  const stock = game.storage.materials;
  const fragment = stoneFragmentId(STONE_STAGES.indexOf(stage) + 1);
  stock[fragment] = (stock[fragment] ?? 0) + 1;
  if (powder) stock[ENCHANT_POWDER_ID] = (stock[ENCHANT_POWDER_ID] ?? 0) + powder;
  return `装備を分解し、${stage.name}の欠片1個${powder ? `とエンチャント粉${powder}個` : ''}を得た。`;
}

/** まとめて分解の対象：所持品（装備中は含まない）から★とレアリティで選ぶ。強化済みは指定したときだけ。 */
export function bulkDismantleTargets(data, game, { stars = [], rarities = [], includeEnhanced = false } = {}) {
  const starSet = new Set(stars.map(Number)), raritySet = new Set(rarities);
  return (game.storage?.gear ?? []).filter((gear) => {
    const def = data.equipment.get(gear.id);
    if (!def || !starSet.has(Number(def.star ?? 1))) return false;
    if (!raritySet.has(gear.rarity ?? 'common')) return false;
    return includeEnhanced || !(gear.enh > 0);
  });
}

/** まとめて分解したときに得る素材（欠片の段階ごとの個数と粉の合計） */
export function bulkDismantleYield(data, gears) {
  const fragments = {};
  let powder = 0;
  for (const gear of gears) {
    const stage = dismantleFragment(data, gear);
    fragments[stage.name] = (fragments[stage.name] ?? 0) + 1;
    powder += dismantlePowder(gear);
  }
  return { count: gears.length, fragments, powder };
}

export function bulkDismantleText({ fragments, powder }) {
  return [...Object.entries(fragments).map(([name, n]) => `${name}の欠片${n}個`), powder ? `エンチャント粉${powder}個` : null]
    .filter(Boolean).join('・');
}

export function dismantleMany(data, game, filter) {
  const targets = bulkDismantleTargets(data, game, filter);
  if (!targets.length) throw new Error('条件に合う装備がありません。');
  const result = bulkDismantleYield(data, targets);
  for (const gear of targets) dismantle(data, game, gear);
  return `装備${result.count}個を分解し、${bulkDismantleText(result)}を得た。`;
}

export function reroll(data, game, gear, stat, rng) {
  const def = data.equipment.get(gear.id);
  if (!def || !numericEffect(stat)) throw new Error('この効果の数値は再抽選できません。');
  const value = rerollValue(data, def, gear, stat, rng, facilityValueMul(data, game));
  pay(game, enchantCost(data, def), { [ENCHANT_POWDER_ID]: ENCHANT_POWDER_COST });
  gear.affixes[stat] = value;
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
  const excluded = new Set(['STATUS_RATE', 'STATUS_RES', 'DOT_POWER', 'VS_DEBUFFED']);
  return [...new Set(enchantAffixes(data, def.slot)
    .flatMap((affix) => enchantVariants(data, affix.stat))
    .filter((family) => !excluded.has(family)))];
}

// 旧対応表は付与の許可条件ではなく、追加素材が確率を高める効果の表として使う。
export function enchantFamilies(data, def, material) {
  if (!material || material.kind === 'workshop') return [];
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


export function enchant(data, game, gear, materialId, rng = Math.random) {
  const def = data.equipment.get(gear.id);
  const material = materialId ? data.materials.get(materialId) : null;
  if (!def) throw new Error('装備がありません。');
  if (materialId && (!material || !enchantFamilies(data, def, material).length)) throw new Error('この素材では候補を絞れません。');
  const rolled = rollSet(data, def, gear.rarity, rng, {
    forceUnique: Boolean(gear.crafted),
    preferred: material ? enchantFamilies(data, def, material) : [],
    preferenceWeight: essenceWeight(data, def, material),
    weightedOnly: material?.kind === 'essence',
    mul: facilityValueMul(data, game),
  });
  pay(game, enchantCost(data, def), {
    [ENCHANT_POWDER_ID]: ENCHANT_POWDER_COST,
    ...(materialId ? { [materialId]: 1 } : {}),
  });
  gear.affixes = rolled.affixes;
  gear.affixOrigins = rolled.origins;
  delete gear.enchants;
  return `効果を${Object.keys(rolled.affixes).length}個に再抽選した。`;
}


