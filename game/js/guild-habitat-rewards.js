import { guildHabitatInfo, habitatRefundAmount } from './guild-habitat.js?v=habitat-economy-1';
import { catalogMonster, monsterUnlocks } from './monster-catalog.js?v=job-arena-1';
import { RARITY_CRYSTAL_IDS, PROMOTION_CRYSTAL_ID, TRANSFER_CRYSTAL_ID } from './rarity-items.js?v=affix-transfer-1';

export const EXPLORATION_REWARD = 'site:map1_old_road:observe';
export const EXPLORATION_RATE = 0.05;
export const EXPLORATION_TEXT = `探索の心得（パーティー永続） 戦闘でのエッセンス基礎抽選率を相対で${EXPLORATION_RATE * 100}%上げる。装備・魔素・粉は対象外。`;

// 受取済みの記録そのものを参照し、旧セーブでも素材の再請求なしで有効化する。
export function explorationBonus(game) {
  return Array.isArray(game.habitatRewardClaims) && game.habitatRewardClaims.includes(EXPLORATION_REWARD)
    ? EXPLORATION_RATE : 0;
}

const EPIC = 'rarity_crystal_epic';
const GOLD = 'rarity_crystal_legendary';
const RED = 'rarity_crystal_artifact';
const RAINBOW = 'rarity_crystal_origin';
const TRANSFER = TRANSFER_CRYSTAL_ID;
const ORIGINAL_REGIONS = [1, 2, 3, 4, 5];
const REGION_IDS = [...ORIGINAL_REGIONS, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const BOOK_REWARDS = Object.freeze({
  1: { [EPIC]: 4 },
  2: { [EPIC]: 4, [GOLD]: 1 },
  3: { [EPIC]: 3, [GOLD]: 2 },
  4: { [GOLD]: 3, [TRANSFER]: 2 },
  5: { [GOLD]: 3, [RED]: 1, [TRANSFER]: 2 },
  6: { [GOLD]: 3, [RED]: 2, [TRANSFER]: 2 },
  7: { [RED]: 3, [RAINBOW]: 1, [TRANSFER]: 2 },
  8: { [RED]: 3, [RAINBOW]: 1, [TRANSFER]: 2 },
  9: { [RED]: 3, [RAINBOW]: 2, [TRANSFER]: 2 },
  10: { [RED]: 3, [RAINBOW]: 2, [TRANSFER]: 2 },
  11: { [RED]: 3, [RAINBOW]: 3, [TRANSFER]: 2 },
  12: { [RED]: 3, [RAINBOW]: 3, [TRANSFER]: 2 },
});
const LABELS = { observe: '全モンスター観測', boss: 'ボス初討伐', complete: '全図鑑完成' };
const MAP_LABELS = { observe: '全観測', boss: '全ボス討伐', complete: '全図鑑完成' };

export function habitatRewardsActive(data) {
  return data.seasonCalendarRetired === true && data.balance?.loot_refresh?.active === true
    && data.worldRoutes?.version === 2
    && RARITY_CRYSTAL_IDS.every(id => data.materials?.has(id));
}

// Only an actual final fixed boss counts; mid-bosses and roaming bounties
// are included in the habitat book but do not get separate boss-clear rewards.
function hasFinalBoss(node) {
  return Boolean(node.fixedBattles ? node.fixedBattles[node.battles]?.boss : node.bossId);
}

function row(claimed, key, label, current, total, materials) {
  return { key, label, current, total, materials, complete: total > 0 && current >= total,
    claimed: claimed.has(key) };
}

// Use precisely the existing purchased habitat list and shared monster
// unlock function. No new encounter/defeat counters, and no hidden IDs in UI.
export function habitatRewardState(data, game) {
  const result = { sites: new Map(), regions: new Map(), world: null, worldAll: null, rows: [] };
  if (!habitatRewardsActive(data)) return result;
  const claimed = new Set(Array.isArray(game.habitatRewardClaims) ? game.habitatRewardClaims : []);
  const nodes = data.worldRoutes.nodes.filter(n => !n.pending && REGION_IDS.includes(Number(n.region ?? 1))
    && Object.hasOwn(BOOK_REWARDS, n.rank));
  const metrics = new Map();
  for (const node of nodes) {
    const info = guildHabitatInfo(data, game, node.id);
    const hasBoss = hasFinalBoss(node);
    if (!info || !info.slots.length) {
      metrics.set(node.id, { observe: false, boss: false, complete: false, hasBoss });
      continue;
    }
    const seen = info.slots.filter(slot => slot.encounteredId);
    const complete = seen.filter(slot => {
      const id = slot.encounteredId;
      return monsterUnlocks(catalogMonster(data,id), game.catalog?.defeats?.[id] ?? 0).drops;
    }).length;
    const n = info.slots.length;
    // The final fixed boss is defeated only upon clearing this particular site.
    // Global monster defeats alone are not proof of this site's boss victory.
    const boss = hasBoss && (game.cleared?.[node.id] ?? 0) > 0;
    metrics.set(node.id, { observe: seen.length === n, boss, complete: complete === n, hasBoss });
    const prefix = 'site:' + node.id + ':';
    const refundKey = prefix + 'refund';
    const refundGold = habitatRefundAmount(data, game, node.id);
    const book = row(claimed, prefix + 'complete', LABELS.complete, complete, n, BOOK_REWARDS[node.rank]);
    // 新規完成は素材と還元を一緒に受領。旧受取済みは素材を再配布せず、還元だけを一度請求できる。
    if ((!book.claimed || claimed.has(refundKey)) && refundGold > 0) {
      book.gold = refundGold;
      book.refundKey = refundKey;
    }
    const rows = [
      row(claimed, prefix + 'observe', LABELS.observe, seen.length, n, node.rank <= 6 ? { [EPIC]: 2 } : { [GOLD]: 1 }),
      ...(hasBoss ? [row(claimed, prefix + 'boss', LABELS.boss, Number(boss), 1,
        node.rank <= 6 ? { [GOLD]: node.rank <= 3 ? 1 : 2 } : { [RED]: node.rank <= 9 ? 1 : 2 })] : []),
      book,
      ...(book.claimed && !claimed.has(refundKey) && refundGold > 0
        ? [{ ...row(claimed, refundKey, '調査費還元（受取済みの図鑑）', 1, 1, {}), gold: refundGold, refundKey }] : []),
    ];
    result.sites.set(node.id, rows);
    result.rows.push(...rows);
  }
  const regionComplete = [], allRegionComplete = [];
  for (const region of REGION_IDS) {
    const sites = nodes.filter(n => Number(n.region ?? 1) === region);
    if (!sites.length) continue;
    const bosses = sites.filter(n => metrics.get(n.id).hasBoss);
    const count = (list, kind) => list.filter(n => metrics.get(n.id)[kind]).length;
    const prefix = 'map:' + region + ':';
    const rows = [
      row(claimed, prefix + 'observe', MAP_LABELS.observe, count(sites, 'observe'), sites.length, { [TRANSFER]: 3 }),
      ...(bosses.length ? [row(claimed, prefix + 'boss', MAP_LABELS.boss, count(bosses, 'boss'), bosses.length, { [GOLD]: 3 })] : []),
      row(claimed, prefix + 'complete', MAP_LABELS.complete, count(sites, 'complete'), sites.length,
        { [region <= 3 ? RED : RAINBOW]: 3 }),
    ];
    result.regions.set(region, rows);
    result.rows.push(...rows);
    allRegionComplete.push(rows.at(-1).complete);
    if (ORIGINAL_REGIONS.includes(region)) regionComplete.push(rows.at(-1).complete);
  }
  if (regionComplete.length === ORIGINAL_REGIONS.length) {
    result.world = row(claimed, 'world:map1-5:complete', '最初の5地域の図鑑完成',
      regionComplete.filter(Boolean).length, ORIGINAL_REGIONS.length, { [PROMOTION_CRYSTAL_ID]: 1 });
    result.rows.push(result.world);
  }
  if (allRegionComplete.length === REGION_IDS.length) {
    result.worldAll = row(claimed, 'world:map1-20:complete', '全20地域の図鑑完成',
      allRegionComplete.filter(Boolean).length, REGION_IDS.length, { [PROMOTION_CRYSTAL_ID]: 3 });
    result.rows.push(result.worldAll);
  }
  return result;
}

/** Called exclusively inside the existing atomic town transaction. */
export function claimHabitatReward(data, game, key) {
  if (game.habitatRewardClaims != null && !Array.isArray(game.habitatRewardClaims))
    throw new Error('調査報酬の受取記録が不正です。');
  const reward = habitatRewardState(data, game).rows.find(r => r.key === key);
  if (!reward) throw new Error('受け取れる調査報酬ではありません。');
  if (reward.claimed) throw new Error('この調査報酬は受取済みです。');
  if (!reward.complete) throw new Error('調査条件を達成していません。');
  const stock = game.storage?.materials;
  if (!stock || typeof stock !== 'object' || Array.isArray(stock))
    throw new Error('素材の所持情報が不正です。');
  const additions = Object.entries(reward.materials).map(([id, count]) => {
    const material = data.materials.get(id);
    const before = stock[id] ?? 0;
    if (!material || !RARITY_CRYSTAL_IDS.includes(id) || !Number.isSafeInteger(count) || count <= 0
      || !Number.isSafeInteger(before) || before < 0 || !Number.isSafeInteger(before + count))
      throw new Error('調査報酬の素材設定または所持数が不正です。');
    return { id, name: material.name, count };
  });
  const gold = reward.gold ?? 0;
  const refund = gold > 0 && !game.habitatRewardClaims?.includes(reward.refundKey);
  if (refund && (!Number.isSafeInteger(game.gold) || game.gold < 0 || !Number.isSafeInteger(game.gold + gold)))
    throw Error('所持金または調査費還元額が不正です。');
  for (const { id, count } of additions) stock[id] = (stock[id] ?? 0) + count;
  if (refund) {
    game.gold += gold;
    additions.push({ id: 'gold', name: 'ゴールド', count: gold });
  }
  game.habitatRewardClaims = [...(game.habitatRewardClaims ?? []), key,
    ...(refund && reward.refundKey !== key ? [reward.refundKey] : [])];
  return additions;
}
