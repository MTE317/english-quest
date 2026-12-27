import { affixV4Active } from './affix-design-v4.js';
import { roundGold, roundEquipmentGold } from './gold.js?v=skill-growth-2';
// 町の基本：暦・各施設・取引。
// data に数や式として書かれていないものは、シミュレーター（sim/world.py）と同じ値を TOWN_FORMULAS に置く（docs/requests.md で依頼済み）。
import { evaluate } from './expr.js?v=skill-growth-2';
import { gearDef } from './character.js?v=step9-debug-cleanup-1';
import { addItem } from './loot.js?v=step9-debug-cleanup-1';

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
  const room = Math.min(count, Math.floor(game.gold / e.price));
  if (room <= 0) throw new Error('お金が足りない');
  const left = unlimitedShopItem(data,itemId) ? 0 : addItem(game, itemId, room);
  if(unlimitedShopItem(data,itemId)){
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
      const band = /^(mana|essence)_band_(\d+)_(\d+)$/.exec(exact[1]);
      if (band) {
        const [,kind,min,max]=band, lo=Number(min),hi=Number(max);
        if(lo<1||hi<lo||hi>(kind==='mana'?12:5))throw Error('素材の等級が不正です。');
        const label=kind==='mana'?'魔素 ★'+lo+'〜'+hi:'エッセンス 等級'+lo+'〜'+hi;
        return { text:label+'（種類不問）',bandKind:kind,bandMin:lo,bandMax:hi,count };
      }
      const anyBasic = /^basic_any_([1-7])$/.exec(exact[1]);
      if (anyBasic) return { text: '★' + anyBasic[1] + 'の基本素材（種類不問）', kind: 'common',
        exactBasicStar: Number(anyBasic[1]), count };
      const anyV2 = /^essence_v2_any_([1-5])$/.exec(exact[1]);
      if (anyV2) return { text: 'エッセンス等級'+anyV2[1]+'（種類不問）', exactGradeV2: Number(anyV2[1]), count };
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
  if (need.bandKind) {
    const grade=need.bandKind==='mana'?mat?.rank:mat?.essenceStage;
    return mat?.kind===need.bandKind&&(need.bandKind==='mana'||mat.essenceGradeVersion===2)
      &&grade>=need.bandMin&&grade<=need.bandMax;
  }
  if (need.exactBasicStar) return Boolean(mat?.monsterMaterialV2 && mat.kind === 'common' && mat.rank === need.exactBasicStar);
  if (need.exactGradeV2) return Boolean(mat?.kind === 'essence' && mat.essenceGradeVersion === 2 && mat.essenceStage === need.exactGradeV2);
  if (need.exactStage) return Boolean(mat?.kind === 'essence' && mat.essenceStage === need.exactStage);
  if (!mat || mat.kind === 'essence' || mat.kind === 'rarity_crystal' || mat.rank < need.minRank || (need.kind && mat.kind !== need.kind && !(need.kind === 'rare' && mat.kind === 'season_rare'))) return false;
  if (need.element) return mat.element?.split('|').includes(need.element) ?? false;
  if (need.statusGroup) {
    const monster = data.monsters.get(mat.sourceMonster);
    return Boolean(monster?.status?.split('|').some((id) => data.statusEffects.get(id)?.group === need.statusGroup));
  }
  if (!need.types) return true;
  return need.types.some((t) => data.monsters.get(mat.sourceMonster)?.types.includes(t));
}
