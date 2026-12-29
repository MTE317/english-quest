import { fixedEquipmentRun } from './fixed-equipment-acquisition.js';
import { isFixedEquipmentGear } from './fixed-equipment.js?v=fixed-equipment-v1';
import { fixedDismantle, fixedDismantleQuote } from './fixed-equipment-economy.js';
// 公開工房：装備強化・分解のみ。旧制作・調合・エンチャント操作は検証専用。
import { materialAActive } from './material-economy-a.js';
import { stoneV3Active, stoneSalvageRolls, pickStone } from './adventure-stones-v3.js';
import { enhancementMana } from './mana.js?v=step9-debug-cleanup-1';
import { samePayment } from './material-payment.js?v=step9-debug-cleanup-1';
import { definitionForInstance } from './individual-equipment.js?v=gear12-1';
import { QUALITY_CRYSTALS } from './rarity-items.js?v=affix-transfer-1';
import { roundGold, goldScale, roundEquipmentGold } from './gold.js?v=skill-growth-2';
import { isAffixV4Gear, affixV4Active } from './affix-design-v4.js';
import { starLuckCrystalId } from './adventure-effects-v4.js?v=perf-step8-1';
import { STAR_LUCK_DISMANTLE_CHANCE } from './adventure-rewards-v4.js?v=perf-step8-1';
import { equipmentPerformance } from './character.js?v=perf-step8-1';
import { workshopEnhanceCap } from './facilities.js';
import { basicMaterialPayment, basicMaterialStock } from './basic-materials.js?v=rarity-release-1';
import { consumeMaterials } from './temple.js?v=town-recovery-1';
import { equipmentTier, gearRarity } from './equipment-scaling.js?v=rarity-release-1';
import { STONE_STAGES, STAR_STONES, starStoneActive, starStoneForGear, starStoneId, stoneRequirement, stonePayment, dismantleFragment, dismantleFragmentCount, stoneFragmentId, ENCHANT_POWDER_ID } from './workshop-materials.js?v=step9-debug-cleanup-1';

function pay(game, gold, materials = {}) {
  if (!Number.isSafeInteger(gold) || gold < 0) throw new Error('支払い金額が不正です。');
  if (game.gold < gold) throw new Error(`お金が足りません（${gold} G必要）。`);
  consumeMaterials(game, materials);
  game.gold -= gold;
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
  if(fixedEquipmentRun(game)||isFixedEquipmentGear(gear))return {unlocked:false,reason:'固定装備は強化できません。'};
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

function equippedGearUids(game) {
  return new Set((game.party ?? []).flatMap(member =>
    Object.values(member.equip ?? {}).filter(Boolean).map(item => item.uid)));
}

// 品質指定に使う既存の魔晶石だけを装備等級から逆引きする。
const crystalByRarity = new Map(Object.entries(QUALITY_CRYSTALS).map(([id, rarity]) => [rarity, id]));

function disposeGear(data, game, gears, rng) {
  if(fixedEquipmentRun(game))return fixedDismantle(data,game,gears);
  if(gears.some(isFixedEquipmentGear))throw Error('新旧装備を混在して分解できません。');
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
export function bulkDismantleTargets(data, game, { all = false, stars = [], rarities = [], qualities = [], includeEnhanced = false } = {}) {
  const starSet = new Set(stars.map(Number)), raritySet = new Set(rarities);
  const equipped = equippedGearUids(game);
  const fixed=fixedEquipmentRun(game), qualitySet=new Set(qualities);
  return (game.storage?.gear ?? []).filter((gear) => {
    if(fixed!==isFixedEquipmentGear(gear))return false;
    if(fixed){
      const def=data.fixedEquipmentCatalog?.get(gear.id);
      return def?.category==='weapon'&&!gear.locked&&!equipped.has(gear.uid)
        &&(all===true||starSet.has(def.star)&&qualitySet.has(gear.quality));
    }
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
  if(gears.some(isFixedEquipmentGear))return fixedDismantleQuote(data,gears);
  const fragments = {};
  const stones = {};
  const craftRefund = {};
  const crystalRolls = [];
  const current = materialAActive(data);
  for (const gear of gears) {
    const star=Number(data.equipment.get(gear.id)?.star ?? 0);
    if (starStoneForGear(data,star)) {
      const id=starStoneId(star);
      const counts=data.balance.equipment_economy.starStones.salvage;
      const rarity = gearRarity(gear);
      stones[id]=(stones[id] ?? 0)+(counts[rarity] ?? 1);
      if(stoneV3Active(data)) {
        crystalRolls.push(...stoneSalvageRolls(definitionForInstance(data,gear),gear,rarity)
          .filter(row=>!current||row.id.startsWith("star_luck_")));
      } else {
        const v4=affixV4Active(data)||isAffixV4Gear(gear);
        const crystal = v4?starLuckCrystalId(star):crystalByRarity.get(rarity);
        const chance = v4?STAR_LUCK_DISMANTLE_CHANCE[rarity]:data.balance.equipment_economy.dismantle?.crystalChance?.[rarity];
        if (crystal && chance > 0 && data.materials.has(crystal)) crystalRolls.push({ id: crystal, chance });
      }
    } else if (!current && (!starStoneActive(data) || star!==0)) {
      const stage = dismantleFragment(data, gear);
      fragments[stage.name] = (fragments[stage.name] ?? 0) + dismantleFragmentCount(data, gear);
    }
    const fraction = data.balance?.equipment_economy?.dismantle_refund_fraction;
    if (!current && fraction) for (const [i, stage] of STONE_STAGES.entries()) {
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
    if (!current) for (const [id, paid] of Object.entries(gear.craftPaidMaterials ?? {})) {
      if (id === ENCHANT_POWDER_ID || !data.materials.has(id) || !Number.isSafeInteger(paid) || paid < 2) continue;
      craftRefund[id] = (craftRefund[id] ?? 0) + Math.floor(paid / 2);
    }
  }
  return { count: gears.length, fragments, powder: 0,
    ...(Object.keys(stones).length ? {stones} : {}),
    ...(Object.keys(craftRefund).length ? {craftRefund} : {}),
    ...(crystalRolls.length ? {crystalRolls} : {}) };
}

export function dismantleRewardLines({ fragments, powder, craftRefund, stones, crystalRolls, crystals, catalysts }, data) {
  const rewards = [...STAR_STONES.filter(({id})=>stones?.[id]).map(({id,name})=>`${name}を${stones[id]}個`), ...STONE_STAGES.filter(({name}) => fragments[name]).map(({name}) => `${name}の欠片${fragments[name]}個`),
    powder ? `エンチャント粉${powder}個` : null,
    ...Object.entries(craftRefund ?? {}).map(([id, qty]) => (data?.materials.get(id)?.name ?? id) + qty + '個'),
    ...Object.entries(catalysts ?? {}).map(([id, qty]) => (data?.materials.get(id)?.name ?? id) + 'を' + qty + '個'),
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
  if(fixedEquipmentRun(game)&&!expected)throw Error('分解の報酬を確認してください。');
  if (expected) {
    const now = bulkDismantleYield(data, targets);
    const uids = new Set(expected.uids);
    if (uids.size !== targets.length || expected.uids.length!==targets.length || targets.some(gear => !uids.has(gear.uid))
      || now.powder !== expected.powder || STONE_STAGES.some(({name}) =>
        (now.fragments[name] ?? 0) !== (expected.fragments[name] ?? 0))
      || JSON.stringify(now.crystalRolls) !== JSON.stringify(expected.crystalRolls)
      || !samePayment(now.craftRefund, expected.craftRefund) || !samePayment(now.stones, expected.stones) || !samePayment(now.catalysts, expected.catalysts)) {
      throw new Error('分解の対象か報酬が変わりました。もう一度確認してください。');
    }
  }
  const result = disposeGear(data, game, targets, rng);
  return `装備${result.count}個を分解し、${bulkDismantleText(result, data)}を得た。`;
}

