import { knownWorldDungeons, worldNode } from './world-journey.js?v=current-battle-1';
import { isRecipeUnlocked } from './recipe-unlocks.js?v=gear12-1';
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

// 購入金額は新規購入時に固定。旧セーブには実支払額がないため改定後の販売額を基準にする。
function purchasePrices(game) {
  const prices = game.habitatPurchasePrices ?? {};
  if (typeof prices !== 'object' || Array.isArray(prices))
    throw Error('生息情報の購入金額記録が不正です。');
  return prices;
}

export function habitatRefundAmount(data, game, id) {
  if (!hasGuildHabitat(game, id)) return 0;
  const prices = purchasePrices(game);
  const fee = Object.hasOwn(prices, id) ? prices[id] : habitatPrice(data, id);
  if (!Number.isSafeInteger(fee) || fee <= 0)
    throw Error('生息情報の購入金額記録が不正です。');
  return Math.floor(fee / 2);
}

export function guildHabitatOffers(data, game) {
  return [...new Map(knownWorldDungeons(data, game).filter(Boolean).map(d => [d.id,d])).values()]
    .map(d => ({id:d.id, name:d.name, price:habitatPrice(data,d.id), purchased:hasGuildHabitat(game,d.id)}));
}

export function buyGuildHabitat(data, game, id) {
  const offer = guildHabitatOffers(data, game).find(offer => offer.id === id);
  if (!offer) throw new Error('まだ発見していないダンジョンです。');
  if (offer.purchased) return false;
  if (offer.price === null) throw new Error('このダンジョンの生息情報は販売準備中です。');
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
  const node = worldNode(data,dungeonId);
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
  const encountered = new Set(game.catalog?.monsters ?? []);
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
