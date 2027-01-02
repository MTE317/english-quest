import { worldEconomyActive } from './world-economy.js?v=loot-search-1';
import { roundGold } from './gold.js?v=skill-growth-2';

export const STACK_SELL_RULES = Object.freeze({
  itemRate: .5,
  materialRates: Object.freeze({ common: .01, rare: .03, season_rare: .03, boss: .1 }),
});

export function stackSellPrice(data, kind, id) {
  if (kind === 'item') {
    const item = data.items.get(id);
    if (!item) throw new Error('道具が見つからない');
    return Math.min(Math.floor(item.price * STACK_SELL_RULES.itemRate),
      roundGold(data, item.price * STACK_SELL_RULES.itemRate, 'floor'));
  }
  if (kind !== 'material') throw new Error('売却できない種類');
  const material = data.materials.get(id);
  if (!material) throw new Error('素材が見つからない');
  if(material.sellable===true&&Number.isSafeInteger(material.sellPrice)&&material.sellPrice>0)return material.sellPrice;
  if(material.sellable===false||id.startsWith('ms_catalyst_'))throw Error('魔石制作素材は売却できません。');
  if (material.kind === 'rarity_crystal') throw Error(material.stoneType?'冒険追加効果の素材は売却できません。':id.startsWith('star_luck_crystal_')?'星運の魔晶石は売却できません。':'魔晶石・創世の結晶・継承の結晶は売却できません。');
  if (worldEconomyActive(data)) {
    const sale = data.balance.world_economy.sale;
    const price = material.kind === 'mana' ? sale.manaByStar[material.rank-1]
      : material.essenceGradeVersion === 2 ? sale.essenceByGrade[material.essenceStage-1] : null;
    if (material.kind === 'mana' || material.essenceGradeVersion === 2) {
      if (!Number.isSafeInteger(price) || price <= 0) throw Error('公開素材の売価が未設定：'+id);
      return price;
    }
  }
  const sale = data.balance?.equipment_economy?.sale;
  const rates = sale?.workshopResale;
  if (rates && material.kind === 'workshop') {
    if (/^enhancement_stone_fragment_[1-5]$/.test(id)) return rates.fragment;
    if (/^enhancement_stone_star_(?:[1-9]|1[0-2])$/.test(id)) return rates.wholeStone;
    if (/^enhancement_stone_[1-5]$/.test(id)) return rates.wholeStone;
    if (id === 'enchant_powder') return rates.powder;
  }
  const rank = Math.min(data.economy.size, Math.max(1, material.rank));
  const kindForPrice = material.kind === 'season_rare' ? 'rare' : material.kind;
  const listedPrice = sale?.materialByStar?.[kindForPrice]?.[rank - 1];
  if (listedPrice != null) return listedPrice;
  const income = data.economy.get(rank)?.run_income ?? 0;
  return roundGold(data, income * (STACK_SELL_RULES.materialRates[material.kind] ?? STACK_SELL_RULES.materialRates.common));
}

/** 現在の所持数を検証してから、在庫と所持金を同時に更新する。 */
export function sellStack(data, game, kind, id, count = 1) {
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('売却数が正しくない');
  const price = stackSellPrice(data, kind, id);
  const stock = kind === 'item' ? game.items : game.storage.materials;
  const owned = stock?.[id] ?? 0;
  if (owned < count) throw new Error('売却する個数を持っていない');
  const total = price * count;
  if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(game.gold + total)) throw new Error('売却金額が正しくない');
  const left = owned - count;
  if(kind==='material'&&data.craftingRecipesV1===true)(game.discoveredMaterials??={})[id]=true;
  if (left) stock[id] = left;
  else delete stock[id];
  game.gold += total;
  return total;
}

/** 装備以外の売却対象。未所持や0個の項目は含めない。 */
export function stackSellStock(data, game) {
  return [
    ...Object.entries(game.storage.materials ?? {}).map(([id, count]) => ({ kind: 'material', id, count, def: data.materials.get(id) })),
    ...Object.entries(game.items ?? {}).map(([id, count]) => ({ kind: 'item', id, count, def: data.items.get(id) })),
  ].filter(entry => entry.count > 0 && entry.def && (entry.kind==='material'&&entry.def.sellable===true&&Number.isSafeInteger(entry.def.sellPrice)&&entry.def.sellPrice>0||entry.def.kind !== 'rarity_crystal' && entry.def.sellable!==false && !entry.id.startsWith('ms_catalyst_'))).map(entry => ({
    ...entry, price: stackSellPrice(data, entry.kind, entry.id),
  }));
}
