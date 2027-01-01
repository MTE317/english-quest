import { isFixedEquipmentGear } from './fixed-equipment.js?v=fixed-equipment-v1';
import { fixedGearSaleRaw, validateGearEconomyGeneration } from './fixed-equipment-economy.js?v=loot-search-1';
import { affixV4Active } from './affix-design-v4.js';
import { roundGold, roundEquipmentGold, assertShopBalances } from './gold.js?v=skill-growth-2';
// 町の基本：暦・各施設・取引。
// data に数や式として書かれていないものは、シミュレーター（sim/world.py）と同じ値を TOWN_FORMULAS に置く（docs/requests.md で依頼済み）。
import { evaluate } from './expr.js?v=skill-growth-2';
import { gearDef } from './character.js?v=collection-xp-d-1';
import { addItem } from './loot.js?v=collection-xp-d-1';

export const TOWN_FORMULAS = Object.freeze({
  days_per_month: 30, // balance.json の calendar.days_per_month があればそちらを使う
  sell_price: 'run_income * 0.04 * (1 + 0.8 * rarity_index)',
});

// ---------------- 暦と月末 ----------------
export function daysPerMonth(data) {
  return data.balance.calendar?.days_per_month ?? TOWN_FORMULAS.days_per_month;
}
/** 旧遠征・比較用の暦。現行ワールドでは季節なし。 */
export function calendarOf(data, day) {
  if (data.seasonCalendarRetired) return {season:null};
  const dpm = daysPerMonth(data);
  const monthIndex = Math.floor((day - 1) / dpm);
  const seasons = data.seasons ?? [];
  return {
    month: monthIndex + 1, dayOfMonth: ((day - 1) % dpm) + 1, daysLeft: dpm - ((day - 1) % dpm),
    season: seasons.length ? seasons[monthIndex % seasons.length] : null,
  };
}

// ---------------- 店 ----------------

/** 道具屋の品ぞろえ：販売元が店の全商品。現行の帰還の羽は5,000Gで販売。 */
export function itemShopStock(data, game) {
  return [...data.items.values()].filter((it) => it.source === '店' && it.price > 0
    && (data.worldRoutes?.version !== 2 || it.effect !== 'return_town' || data.alchemyConsolidated || affixV4Active(data)))
    .map((it) => ({ item: it, price: roundGold(data, it.price) }));
}
export const unlimitedShopItem = (data,id) => (affixV4Active(data)||data.alchemyConsolidated===true) && id==='return_feather';
export function buyItem(data, game, itemId, count = 1) {
  if(!Number.isSafeInteger(count)||count<1)throw Error('購入数が不正です');
  const e = itemShopStock(data, game).find((x) => x.item.id === itemId);
  if (!e) throw new Error('売っていない');
  assertShopBalances(game);
  const room = Math.min(count, Math.floor(game.gold / e.price));
  if (room <= 0) throw new Error('お金が足りない');
  const unlimited = unlimitedShopItem(data, itemId);
  const left = unlimited ? 0 : addItem(game, itemId, room);
  if (unlimited) {
    const total=(game.items[itemId]??0)+room;
    if(!Number.isSafeInteger(total))throw Error('所持数が不正です');
    game.items[itemId]=total;
  }
  const bought = room - left;
  if (bought <= 0) throw new Error('これ以上持てない');
  game.gold -= bought * e.price;
  return bought;
}

/** 所持装備を売る値段 */
export function sellPrice(data, gear) {
  if(isFixedEquipmentGear(gear))return roundEquipmentGold(fixedGearSaleRaw(data,gear));
  const def = gearDef(data, gear);
  const sale = data.balance?.equipment_economy?.sale;
  if (sale) {
    const star = Math.min(sale.baseByStar.length, Math.max(1, def.star));
    const rarity = gear.dropRefresh ? gear.craftRating?.rarity ?? gear.rarity : def.unique || gear.crafted ? 'unique' : gear.rarity;
    const raw = sale.baseByStar[star - 1] * (sale.rarityMultipliers[rarity] ?? sale.rarityMultipliers.common);
    return roundEquipmentGold(raw);
  }
  const star = Math.min(data.economy.size, Math.max(1, def.star));
  const ri = Math.max(0, data.rarityTable.findIndex((r) => r.id === gear.rarity));
  return roundGold(data, evaluate(TOWN_FORMULAS.sell_price, { run_income: data.economy.get(star).run_income, rarity_index: ri }));
}
export function sellGear(data, game, uid) {
  if (game.party.some(member => Object.values(member.equip ?? {}).some(gear => gear?.uid === uid))) {
    throw new Error('装備中は売却できません。');
  }
  const i = game.storage.gear.findIndex((g) => g.uid === uid);
  if (i < 0) throw new Error('所持品にない');
  const gear = game.storage.gear[i];
  validateGearEconomyGeneration(game,gear);
  if (gear.locked) throw new Error('保護された装備は売却できません。');
  if (game.storage.gear.filter(item => item.uid === uid).length !== 1) throw new Error('装備の識別情報が不正です。');
  const p = sellPrice(data, gear);
  const gold = game.gold + p;
  if (!Number.isSafeInteger(p) || p < 0 || !Number.isSafeInteger(gold)) throw new Error('売却金額が正しくない。');
  game.storage.gear.splice(i, 1);
  game.gold = gold;
  return p;
}
