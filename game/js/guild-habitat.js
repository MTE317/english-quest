import { knownWorldDungeons, worldNode } from './world-journey.js?v=enemy-redesign-runtime-3';
import { isRecipeUnlocked } from './recipe-unlocks.js?v=loot-search-1';
import { rareHabitatId } from './rare-species.js';

const discovery = game => Array.isArray(game.habitatPurchases) ? game.habitatPurchases : [];

export function hasGuildHabitat(game, dungeonId) {
  return discovery(game).includes(dungeonId);
}

export function habitatPrice(data, id) {
  const fees = data.balance?.guild_habitat?.fees ?? {};
  const fee = Object.hasOwn(fees, id) ? fees[id] : null;
  return Number.isSafeInteger(fee) && fee > 0 ? fee : null;
}

// 購入金額は新規購入時に固定。購入金額の記録がない場合は現在の販売額を基準にする。
function purchasePrices(game) {
  const prices = game.habitatPurchasePrices ?? {};
  if (typeof prices !== 'object' || Array.isArray(prices))
    throw Error('ダンジョン情報の購入金額記録が不正です。');
  return prices;
}

export function habitatPaidPrice(data, game, id) {
  if (!hasGuildHabitat(game, id)) return 0;
  const prices = purchasePrices(game);
  const fee = Object.hasOwn(prices, id) ? prices[id] : habitatPrice(data, id);
  if (!Number.isSafeInteger(fee) || fee <= 0)
    throw Error('ダンジョン情報の購入金額記録が不正です。');
  return fee;
}

export function guildHabitatOffers(data, game) {
  return [...new Map(knownWorldDungeons(data, game).filter(Boolean).map(d => [d.id,d])).values()]
    .map(d => ({id:d.id, name:d.name, price:habitatPrice(data,d.id), purchased:hasGuildHabitat(game,d.id)}));
}

export function buyGuildHabitat(data, game, id) {
  const offer = guildHabitatOffers(data, game).find(offer => offer.id === id);
  if (!offer) throw new Error('まだ発見していないダンジョンです。');
  if (offer.purchased) return false;
  if (offer.price === null) throw new Error('このダンジョンの情報は販売準備中です。');
  if (!Number.isSafeInteger(game.gold) || game.gold < offer.price) throw new Error('所持金が足りません。');
  const prices = purchasePrices(game);
  game.habitatPurchasePrices = { ...prices, [id]: offer.price };
  game.gold -= offer.price;
  game.habitatPurchases = [...discovery(game), id];
  return true;
}

// 候補順には役割も名称も使わない。遭遇後・季節が変わった後も同じ枠を保つ。
function slotOrder(value) {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.codePointAt(0),16777619);
  return hash >>> 0;
}

export function guildHabitatInfo(data, game, dungeonId, currentSeason) {
  if (!guildHabitatOffers(data,game).some(offer => offer.id === dungeonId && offer.purchased)) return null;
  return buildHabitatInfo(data,game,dungeonId,new Set(game.catalog?.monsters ?? []),currentSeason);
}

// 一括集計は購入・発見の照合と遭遇済み集合の生成を一度で済ませる。
export function guildHabitatInfos(data,game,currentSeason) {
  const encountered = new Set(game.catalog?.monsters ?? []);
  return new Map(guildHabitatOffers(data,game).filter(o=>o.purchased)
    .map(o=>[o.id,buildHabitatInfo(data,game,o.id,encountered,currentSeason)]));
}

function buildHabitatInfo(data,game,dungeonId,encountered,currentSeason) {
  const node = worldNode(data,dungeonId);
  if (data.materialCleanupVersion === 2 && data.currentWorldOnly && data.seasonCalendarRetired) {
    const ids = new Set((node.habitat ?? []).map(row=>row.id).filter(id=>data.monsters.has(id)));
    const rareId = !node.pending && rareHabitatId(data,dungeonId);
    if (rareId) ids.add(rareId);
    const slots = [...ids].sort((a,b)=>slotOrder(dungeonId+':'+a)-slotOrder(dungeonId+':'+b)||a.localeCompare(b))
      .map(id=>({seasonNames:'通年',inSeason:true,encounteredId:encountered.has(id)?id:null,hasLockedRecipe:false}));
    return {floors:node.battles,recipes:{unlocked:0,total:0},slots};
  }
  const source = node.habitat ?? [...(node.sections ? node.sections.flatMap(section=>section.pool) : node.pool ?? []), node.bossId]
    .filter(id=>id && data.monsters.has(id)).map(id=>({id,season:data.monsters.get(id).season || 'all'}));
  const available = new Map();
  const seasons = data.seasons ?? [];
  for (const {id,season} of source) {
    if (!data.monsters.has(id)) continue;
    const set = available.get(id) ?? new Set();
    if (season === 'all' || seasons.some(s => s.id === season)) set.add(season);
    if (set.size) available.set(id,set);
  }
  const rareId = !node.pending && rareHabitatId(data,dungeonId);
  if (rareId) available.set(rareId, new Set(['all']));
  const recipes = { unlocked: 0, total: 0 };
  const lockedRecipeMonsters = new Set();
  for (const [equipmentId, rule] of (data.balance?.loot_refresh?.active ? [] : data.recipeUnlocks?.requirements ?? [])) {
    if (!available.has(rule.monster)) continue;
    recipes.total += 1;
    if (isRecipeUnlocked(data, game, equipmentId)) recipes.unlocked += 1;
    else lockedRecipeMonsters.add(rule.monster);
  }
  const slots = [...available].sort(([a],[b]) => slotOrder(dungeonId + ':' + a) - slotOrder(dungeonId + ':' + b) || a.localeCompare(b))
    .map(([id,seasonSet]) => {
      const all = seasonSet.has('all') || (seasons.length > 0 && seasons.every(s=>seasonSet.has(s.id)));
      const seasonNames = all ? '通年' : seasons.filter(s=>seasonSet.has(s.id)).map(s=>s.name).join('・');
      const inSeason = all || seasonSet.has(currentSeason);
      return { seasonNames, inSeason, encounteredId: encountered.has(id) ? id : null,
        hasLockedRecipe: lockedRecipeMonsters.has(id) };
    });
  return { floors: node.battles, recipes, slots };
}
