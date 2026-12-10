import { facilityLevel } from './facilities.js';
import { roundGold, goldScale, roundEquipmentGold } from './gold.js?v=skill-growth-2';
// 町の基本：暦・冒険者ランク・各施設。
// data に数や式として書かれていないものは、シミュレーター（sim/world.py）と同じ値を TOWN_FORMULAS に置く（docs/requests.md で依頼済み）。
import { evaluate } from './expr.js?v=skill-growth-2';
import { maxHp, maxMp, gearDef } from './character.js?v=difficulty-equipment-1';
import { addItem } from './loot.js?v=difficulty-equipment-1';
import { currentRank } from './dungeon.js?v=difficulty-equipment-1';

export const TOWN_FORMULAS = Object.freeze({
  days_per_month: 30, // balance.json の calendar.days_per_month があればそちらを使う
  revive: '30 * Lv', // balance.json の temple.revive が文なので
  sell_price: 'run_income * 0.04 * (1 + 0.8 * rarity_index)',
});

// ---------------- 暦と月末 ----------------
export function daysPerMonth(data) {
  return data.balance.calendar?.days_per_month ?? TOWN_FORMULAS.days_per_month;
}
/** 今の季節（seasons.csv）と、何か月目か */
export function calendarOf(data, day) {
  const dpm = daysPerMonth(data);
  const monthIndex = Math.floor((day - 1) / dpm);
  const seasons = data.seasons ?? [];
  return {
    month: monthIndex + 1, dayOfMonth: ((day - 1) % dpm) + 1, daysLeft: dpm - ((day - 1) % dpm),
    season: seasons.length ? seasons[monthIndex % seasons.length] : null,
  };
}

/** 会費の段階：踏破したダンジョンのいちばん高い★（sim と同じ） */
export function feeTier(data, game) {
  const ranks = Object.keys(game.cleared ?? {}).map((id) => data.dungeons.get(id)?.rank ?? 1);
  return Math.max(1, ...ranks);
}
/** 次のランクに必要なのは累積名声ポイントだけ。旧試験・納品記録は参照しない。 */
export function nextRankStatus(data, game) {
  const idx = data.ranks.findIndex((r) => r.id === game.rank);
  const next = data.ranks[idx + 1];
  if (!next) return null;
  const needs = [];
  if ((game.rankPoints ?? 0) < next.pointsRequired) needs.push(`名声ポイント ${game.rankPoints ?? 0} / ${next.pointsRequired}`);
  return { next, needs };
}

/** 名声が足りるランクまで自動昇格。ポイントは消費せず、町の施設は新しいランクに従って解放される。 */
export function checkRankUp(data, game) {
  const lines = [];
  for (let st = nextRankStatus(data, game); st && st.needs.length === 0; st = nextRankStatus(data, game)) {
    game.rank = st.next.id;
    lines.push(`冒険者ランクが「${st.next.title}」に上がった！`);
  }
  return lines;
}

/** 遠征開始時よりランクが上がっていれば、町で未確認の通知として保存する。 */
export function queueRankUpNotice(data, game, previousRank) {
  const previous = data.ranks.findIndex(rank => rank.id === previousRank);
  const current = data.ranks.findIndex(rank => rank.id === game.rank);
  if (previous < 0 || current <= previous) return;
  if (!game.pendingRankUp || !game.pendingRankUpFrom) game.pendingRankUpFrom = previousRank;
  game.pendingRankUp = game.rank;
}

// ---------------- 宿屋 ----------------
/** 泊まる：倒れていない人の HP・MP が全回復。良い部屋は次の遠征のあいだ効果がある（inn_rooms.csv） */
export function stayInn(data, game, good) {
  const econ = data.economy.get(feeTier(data, game));
  const cost = good ? econ.inn_good : econ.inn_cheap;
  if (game.gold < cost) throw new Error('お金が足りない');
  game.gold -= cost;
  const fx = good ? data.innRooms.find((r) => r.innRank === (game.facilities?.inn ?? 1)) : null;
  for (const m of game.party) {
    m.room = fx ? { hp: fx.maxHpPct / 100, mp: fx.maxMpPct / 100, spd1: fx.firstBattleSpdPct / 100, sres: fx.statusResistPct / 100 } : null;
    if (m.hp > 0) { m.hp = maxHp(data, m); m.mp = maxMp(data, m); }
  }
  return cost;
}

// ---------------- 神殿（復活だけ。ほかはチェックリスト12番） ----------------
export function reviveCost(data, member) {
  return roundGold(data, goldScale(data) * evaluate(TOWN_FORMULAS.revive, { Lv: member.lv }));
}
export function revive(data, game, index) {
  const m = game.party[index];
  if (m.hp > 0) throw new Error('倒れていない');
  const cost = reviveCost(data, m);
  if (game.gold < cost) throw new Error('お金が足りない');
  game.gold -= cost;
  m.hp = maxHp(data, m);
  m.mp = maxMp(data, m);
  return cost;
}

// ---------------- 店 ----------------
export const discount = (data, game) => currentRank(data, game).shopDiscount;
const priceWith = (data, game, p) => roundGold(data, p * (1 - discount(data, game)));

/** 道具屋の品ぞろえ（items.csv の shop_rank が道具屋のランク以下で、店で売るもの） */
export function itemShopStock(data, game) {
  const rank = facilityLevel(data, game, 'item_shop');
  return [...data.items.values()].filter((it) => it.source === '店' && it.price > 0 && it.shopRank <= rank
    && (data.worldRoutes?.version !== 2 || it.effect !== 'return_town'))
    .map((it) => ({ item: it, price: priceWith(data, game, it.price) }));
}
export function buyItem(data, game, itemId, count = 1) {
  const e = itemShopStock(data, game).find((x) => x.item.id === itemId);
  if (!e) throw new Error('売っていない');
  const room = Math.min(count, Math.floor(game.gold / e.price));
  if (room <= 0) throw new Error('お金が足りない');
  const left = addItem(game, itemId, room);
  const bought = room - left;
  if (bought <= 0) throw new Error('これ以上持てない');
  game.gold -= bought * e.price;
  return bought;
}

/** 所持装備を売る値段 */
export function sellPrice(data, gear) {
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
  if (gear.locked) throw new Error('保護された装備は売却できません。');
  if (game.storage.gear.filter(item => item.uid === uid).length !== 1) throw new Error('装備の識別情報が不正です。');
  const p = sellPrice(data, gear);
  const gold = game.gold + p;
  if (!Number.isSafeInteger(p) || p < 0 || !Number.isSafeInteger(gold)) throw new Error('売却金額が正しくない。');
  game.storage.gear.splice(i, 1);
  game.gold = gold;
  return p;
}

// ---------------- バックパックを広げる（道具屋） ----------------
/** backpack.csv の素材の条件「★1以上の通常素材（獣・人型）:5」を読む */
export function parseMaterialNeed(data, text) {
  const kinds = { 通常: 'common', まれな: 'rare', ボス: 'boss' };
  return String(text ?? '').split('|').filter(Boolean).map((part) => {
    const exact = /^([a-z0-9_]+):(\d+)$/.exec(part);
    if (exact) {
      const count = Number(exact[2]);
      if (count < 1 || !Number.isSafeInteger(count)) throw new Error('素材数が不正です。');
      const anyBasic = /^basic_any_([1-7])$/.exec(exact[1]);
      if (anyBasic) return { text: '★' + anyBasic[1] + 'の基本素材（種類不問）', kind: 'common',
        exactBasicStar: Number(anyBasic[1]), count };
      const any = /^essence_any_([1-4])$/.exec(exact[1]);
      if (any) return { text: '第' + any[1] + '段階のエッセンス（種類不問）', kind: 'essence', exactStage: Number(any[1]), count };
      const material = data.materials.get(exact[1]);
      if (!material) throw new Error('素材が見つかりません：' + exact[1]);
      return { id: exact[1], count, text: material.name };
    }
    const m = /^★(\d+)以上の(通常|まれな|ボス)素材(?:（(.+?)）)?:(\d+)$/.exec(part);
    const element = /^★(\d+)以上の(.+?)属性の素材:(\d+)$/.exec(part);
    const status = /^★(\d+)以上の、「(.+?)」系の状態異常を使うモンスターの素材:(\d+)$/.exec(part);
    if (!m && !element && !status) throw new Error(`素材の条件が読めない：${part}`);
    if (element) {
      const id = [...data.elements.values()].find((entry) => entry.name === element[2])?.id;
      if (!id) throw new Error(`属性が見つからない：${part}`);
      return { text: part.split(':')[0], minRank: Number(element[1]), element: id, count: Number(element[3]) };
    }
    if (status) {
      if (![...data.statusEffects.values()].some((entry) => entry.group === status[2])) throw new Error(`状態異常の系統が見つからない：${part}`);
      return { text: part.split(':')[0], minRank: Number(status[1]), statusGroup: status[2], count: Number(status[3]) };
    }
    const typeNames = m[3] ? m[3].split('・') : null;
    const types = typeNames ? [...data.monsterTypes.values()].filter((t) => typeNames.includes(t.name)).map((t) => t.id) : null;
    return { text: part.split(':')[0], minRank: Number(m[1]), kind: kinds[m[2]], types, count: Number(m[4]) };
  });
}
export function matchesNeed(data, matId, need) {
  const mat = data.materials.get(matId);
  if (need.id) return Boolean(mat && matId === need.id);
  if (need.exactBasicStar) return Boolean(mat?.monsterMaterialV2 && mat.kind === 'common' && mat.rank === need.exactBasicStar);
  if (need.exactStage) return Boolean(mat?.kind === 'essence' && mat.essenceStage === need.exactStage);
  if (!mat || mat.kind === 'essence' || mat.rank < need.minRank || (need.kind && mat.kind !== need.kind && !(need.kind === 'rare' && mat.kind === 'season_rare'))) return false;
  if (need.element) return mat.element?.split('|').includes(need.element) ?? false;
  if (need.statusGroup) {
    const monster = data.monsters.get(mat.sourceMonster);
    return Boolean(monster?.status?.split('|').some((id) => data.statusEffects.get(id)?.group === need.statusGroup));
  }
  if (!need.types) return true;
  return need.types.some((t) => data.monsters.get(mat.sourceMonster)?.types.includes(t));
}
