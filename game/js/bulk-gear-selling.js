import { fixedEquipmentRun } from './fixed-equipment-acquisition.js?v=loot-search-1';
import { isFixedEquipmentGear } from './fixed-equipment.js?v=fixed-equipment-v1';
import { gearRarity } from './equipment-scaling.js?v=rarity-release-1';
import { sellPrice } from './town.js?v=collection-xp-d-1';

/** 所持品のみ。★・レアリティの両方が一致し、装備中と保護対象を除く。 */
export function bulkSellTargets(data, game, { stars = [], rarities = [], qualities = [], includeEnhanced = false } = {}) {
  const starSet = new Set(stars.map(Number)), raritySet = new Set(rarities);
  const equipped = new Set((game.party ?? []).flatMap(member =>
    Object.values(member.equip ?? {}).filter(Boolean).map(gear => gear.uid)));
  const fixed=fixedEquipmentRun(game), qualitySet=new Set(qualities);
  return (game.storage?.gear ?? []).filter(gear => {
    if(fixed!==isFixedEquipmentGear(gear))return false;
    if(fixed){
      const def=data.fixedEquipmentCatalog?.get(gear.id);
      return def && !equipped.has(gear.uid)&&!gear.locked&&starSet.has(def.star)&&(data.craftingNoQualityV1===true?gear.quality===0:qualitySet.has(gear.quality));
    }
    const def = data.equipment.get(gear.id);
    return def && !equipped.has(gear.uid) && !gear.locked
      && starSet.has(Number(def.star)) && raritySet.has(gearRarity(gear))
      && (includeEnhanced || !(gear.enh > 0));
  });
}

/** 単品売却と同じ丸め済み単価を合計する。 */
export function bulkSellQuote(data, targets) {
  let total = 0;
  const uids = targets.map(gear => gear.uid);
  if (new Set(uids).size !== uids.length || uids.some(uid => uid == null))
    throw new Error('装備の識別情報が不正です。');
  for (const gear of targets) {
    const price = sellPrice(data, gear);
    if (!Number.isSafeInteger(price) || price < 0) throw new Error('売却金額が正しくない。');
    total += price;
  }
  if (!Number.isSafeInteger(total)) throw new Error('売却金額が正しくない。');
  return { count: targets.length, total, uids };
}

/** 確認時の対象と金額が変わっていれば一切処分しない。 */
export function sellGearMany(data, game, filter, expected) {
  const targets = bulkSellTargets(data, game, filter);
  const result = bulkSellQuote(data, targets);
  if (!result.count) throw new Error('条件に合う装備がありません。');
  const selected = new Set(result.uids);
  if(game.storage.gear.filter(gear=>selected.has(gear.uid)).length!==result.count)throw Error('装備の識別情報が不正です。');
  if (!expected || result.total !== expected.total || result.count !== expected.count
    || !Array.isArray(expected.uids) || expected.uids.length !== result.count
    || new Set(expected.uids).size !== result.count || expected.uids.some(uid => !selected.has(uid))) {
    throw new Error('売却対象または金額が変わりました。もう一度確認してください。');
  }
  const gold = game.gold + result.total;
  if (!Number.isSafeInteger(gold)) throw new Error('所持金が上限を超えます。');
  game.storage.gear = game.storage.gear.filter(gear => !selected.has(gear.uid));
  game.gold = gold;
  return result;
}
