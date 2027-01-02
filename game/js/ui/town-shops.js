import { targetMaterialConflicts } from '../crafting-recipes-v1.js';
import { fixedEquipmentRun } from '../fixed-equipment-acquisition.js?v=loot-search-1';
import { fixedDisposalView } from './new-equipment-view.js?v=level-relative-playtest-5-star1-1';
import { usesEquipmentWeight } from '../equipment-weight.js?v=gear12-1';
import { itemIcon, materialIcon } from './item-icons.js?v=unique-crystals-extra-1';
import { gearRarity, gearRarityLabel } from '../equipment-scaling.js?v=rarity-release-1';
import { weaponCategoryFeature } from '../individual-equipment.js?v=gear12-1';
import { el, render, stars } from '../dom.js?v=step9-debug-cleanup-1';
import { aptitudeGrade, canEquip, computeStats, equipFromStorage, gearDef, SLOT_LABEL } from '../character.js?v=collection-xp-d-1';
import { LOOT_FORMULAS } from '../loot.js?v=collection-xp-d-1';
import { buyItem, itemShopStock, sellGear, sellPrice, unlimitedShopItem } from '../town.js?v=collection-xp-d-1';
import { bulkSellTargets, bulkSellQuote, sellGearMany } from '../bulk-gear-selling.js?v=collection-xp-d-1';
import { stackSellStock, sellStack } from '../shop-selling.js?v=loot-search-1';
import { uiIcon } from './pixel-icons.js?v=step9-debug-cleanup-1';
import { goldText, shopView } from './shop-view.js?v=step9-debug-cleanup-1';
import { equipmentIcon } from './equipment-icons.js?v=material-detail-1';
import { portraitIcon } from './portrait.js?v=step9-debug-cleanup-1';

import { itemShopCategory, sortItemShopStock } from './item-shop-order.js';

const itemCategories = [
  { id: 'hp', label: 'HP回復' }, { id: 'mp', label: 'MP回復' },
  { id: 'cure', label: '状態異常回復' }, { id: 'revive', label: '復活' }, { id: 'other', label: '道具' },
];
const gearCategories = [
  { id: 'weapon', label: '武器' }, { id: 'armor', label: '防具' }, { id: 'accessory', label: '装飾品' },
];
import { equipmentJobList, intrinsicEffectLines } from './equipment-effect-display.js?v=collection-xp-d-1';
import { equipmentPercentDisplay } from '../equipment-effects.js?v=rarity-release-1';

const statLabels = {
  attack: '武器攻撃力', offhandAttack: 'サブ攻撃力', def: '防御力', res: '魔法防御力',
  hp: 'HP', mp: 'MP', str: 'STR', dex: 'DEX', mag: 'MAG', mnd: 'MND', spd: 'SPD', luk: 'LUK',
  crit: '会心率', evasion: '回避率', statusResist: '状態異常耐性',
};
const percentStats = ['crit', 'evasion', 'statusResist'];


export function itemShopView(data, game, state, act, serviceTabs = []) {
  const entries = sortItemShopStock(data, itemShopStock(data, game)).map(({ item, price }) => {
    const owned = game.items[item.id] ?? 0;
    const category = itemShopCategory(item);
    const room = Math.max(0, (unlimitedShopItem(data,item.id)?Number.MAX_SAFE_INTEGER:LOOT_FORMULAS.item_max) - owned);
    const affordable = Math.floor(game.gold / price);
    return {
      id: item.id, name: item.name, description: item.description, owned, price, category, icon: () => itemIcon(item),
      notice: !room ? '所持上限' : !affordable ? '所持金不足' : null,
      actions: [1, 5].map((requested) => {
        const count = Math.min(requested, room, affordable);
        return {
          title: '購入を確認', count, total: count * price,
          label: count && count < requested ? `${count}個買う（最大5個）` : `${requested}個買う`,
          run: () => act((g) => `${item.name}を${buyItem(data, g, item.id, requested)}個買った`),
        };
      }),
    };
  });
  return shopView(state, [
    { id: 'buy', label: '買う', entries, categories: itemCategories, priceLabel: '単価', empty: '販売中の道具はありません。' },
    sellingCatalog(data, game, act, state),
    ...serviceTabs,
  ]);
}

function statChanges(before, after, slot) {
  return Object.entries(statLabels).flatMap(([key, label]) => {
    if (before[key] == null || after[key] == null) return [];
    const percent = percentStats.includes(key);
    const suffix = percent ? '%' : '';
    const from = percent ? equipmentPercentDisplay(before[key] * 100) : before[key];
    const to = percent ? equipmentPercentDisplay(after[key] * 100) : after[key];
    const delta = percent ? equipmentPercentDisplay(to - from) : to - from;
    const mainStat = slot === 'weapon' ? key === 'attack' : slot === 'offhand' ? key === 'offhandAttack'
      : ['head', 'body', 'arm', 'cloak', 'shield'].includes(slot) && ['def', 'res'].includes(key);
    if (!delta && !mainStat) return [];
    return [el('li', {}, `${label} ${from}${suffix} → ${to}${suffix} `,
      el('strong', { class: delta > 0 ? 'shop-gain' : delta < 0 ? 'error' : 'muted' },
        `(${delta > 0 ? '+' : ''}${delta}${suffix})`))];
  });
}

export function equipmentDetails(data, game, def, gear, { showWeaponFeature = true, showFixedEffects = true } = {}) {
  const slots = { weapon: ['weapon', 'offhand'], shield: ['offhand'], accessory: ['accessory1', 'accessory2'] }[def.slot] ?? [def.slot];
  const fixed = showFixedEffects ? intrinsicEffectLines(data, def, gear, game) : [];
  return el('section', { class: 'shop-comparison' }, el('h3', {}, '装備条件・性能比較'),
    fixed.length ? el('div', { class: 'small' }, fixed) : null,
    showWeaponFeature && def.slot === 'weapon' ? el('p', { class: 'muted small' },
      `武器特性：${weaponCategoryFeature(data, data.weaponTypes.get(def.kind), game)}`) : null,
    game.party.map((member) => {
      const checks = slots.map((slot) => ({ slot, ...canEquip(data, member, slot, gear) }));
      const allowed = checks.filter(({ ok }) => ok);
      const grade = usesEquipmentWeight(member) ? null : aptitudeGrade(data, member.job, def);
      const heading = el('span', { class: 'shop-member-heading' }, portraitIcon(member.icon, { small: true }),
        ` ${member.name}${grade ? `（適正 ${grade}）` : ''}`);
      if (!allowed.length) return el('p', { class: 'shop-member muted' }, heading, ` — ${checks[0].reason}`);
      return el('details', { class: 'shop-member' },
        el('summary', {}, heading, '　装備可'),
        allowed.map(({ slot }) => {
          const projected = structuredClone(member);
          equipFromStorage(data, { storage: { gear: [gear] } }, projected, slot, gear.uid);
          const current = member.equip[slot];
          const changes = statChanges(computeStats(data, member), computeStats(data, projected), def.slot === 'shield' ? 'shield' : slot);
          return el('div', { class: 'shop-stat-block' },
            el('strong', {}, `${SLOT_LABEL[slot]} ／ 現在 ${current ? gearName(gearDef(data, current), current) : 'なし'}`),
            changes.length ? el('ul', {}, changes) : el('div', {}, '能力値の変化なし'),
            member.equip.offhand && !projected.equip.offhand ? el('div', {}, 'サブ装備が外れます') : null);
        }));
    }),
    data.balance?.loot_refresh?.active === true ? equipmentJobList(data,def,game) : null);
}

function gearName(def, gear) {
  return gear.enh > 0 ? `${def.name} +${gear.enh}` : def.name;
}

function sellingCatalog(data, game, act, state) {
  let entries;
  function getEntries() {
    if (entries) return entries;
    const equipped = game.party.flatMap((member) => Object.values(member.equip).filter(Boolean));
    const owned = new Map();
    for (const source of [game.storage.gear, equipped]) for (const {id} of source) owned.set(id, (owned.get(id) ?? 0) + 1);

    function entry(def, gear, id, price, star) {
      const kind = data.weaponTypes.get(def.kind)?.name ?? data.armorWeights.get(def.armorWeight)?.name
        ?? data.shieldTypes?.get(def.kind)?.name ?? SLOT_LABEL[def.slot] ?? '装飾品';
      const rarityId = gearRarity(gear);
      const rarity = gearRarityLabel(data, rarityId);
      return {
        id, price, star:Number(star), status:gear.locked?'locked':'stored', rarity: rarityId, rarityName: rarity, name: gearName(def, gear), owned: owned.get(def.id) ?? 0,
        icon: () => equipmentIcon(def, data) ?? uiIcon('gear'),
        category: def.slot === 'weapon' || def.slot === 'accessory' ? def.slot : 'armor',
        description: [stars(star), kind, rarity, gear.locked?'保護中':null].filter(Boolean).join(' ／ '),
        details: () => equipmentDetails(data, game, def, gear),
        equipped: false,
      };
    }

    const selling = (fixedEquipmentRun(game)?[]:game.storage.gear).map((gear) => {
      const def = gearDef(data, gear);
      const price = sellPrice(data, gear);
      return {
        ...entry(def, gear, String(gear.uid), price, def.star),
        actions: gear.locked ? [] : [{
          title: '売却を確認', count: 1, total: price, label: '売却する',
          run: () => act((g) => `${gearName(def, gear)}を売った（+${goldText(sellGear(data, g, gear.uid))}）`),
        }],
      };
    });
    const sellingStacks = stackSellStock(data, game).map(({ kind, id, count: owned, def, price }) => {
      const material = kind === 'material';
      const materialKind = { common: '通常素材', rare: 'まれな素材', season_rare: 'まれな素材', boss: 'ボス素材', essence: 'エッセンス' }[def.kind] ?? '素材';
      return {
        id: `${kind}:${id}`, name: def.name, owned, price, star:material?Number(def.rank):undefined,
        category: material ? 'materials' : 'items',
        icon: () => material ? materialIcon(def, id) : itemIcon(def),
        description: material ? `${stars(def.rank)} ／ ${materialKind}` : def.description,
        actions: [...new Set([1, ...(owned >= 5 ? [5] : []), owned])].map(count => ({
          title: '売却を確認', count, total: price * count,
          warning: data.craftingRecipesV1===true&&material&&targetMaterialConflicts(data,game,{[id]:count}).length?'制作目標に必要な素材が不足します。':null,
          label: count === owned && count > 1 ? `全部売る（${count}個）` : `${count}個売る`,
          run: () => act(g => `${def.name}を${count}個売った（+${goldText(sellStack(data, g, kind, id, count))}）`),
        })),
      };
    });
    entries = [...selling, ...sellingStacks];
    return entries;
  }
  return {
    id: 'sell', label: '売る', get entries() { return getEntries(); },
    extra: () => fixedEquipmentRun(game)?fixedDisposalView(data,game,state.fixedSale??={},act):bulkSellingPanel(data, game, state, act),
    categories: [...gearCategories, { id: 'materials', label: '素材' }, { id: 'items', label: '道具' }],
    priceLabel: '売却単価', empty: '売却できる装備・素材・道具がありません。',
  };
}

/** 工房のまとめて分解と同じ条件選択。変更時は一覧を再描画せず、見積もりだけ更新する。 */
function bulkSellingPanel(data, game, state, act) {
  const stock = game.storage.gear;
  if (!stock.length) return null;
  const stars = [...new Set(stock.map(gear => Number(data.equipment.get(gear.id)?.star)).filter(Number.isFinite))].sort((a,b) => a-b);
  const order = [...data.rarityTable.map(r => r.id), 'unique'];
  const rarities = order.filter(id => stock.some(gear => gearRarity(gear) === id));
  const filter = {
    stars: (state.bulkSellStars ?? []).filter(star => stars.includes(star)),
    rarities: (state.bulkSellRarities ?? []).filter(id => rarities.includes(id)),
    includeEnhanced: Boolean(state.bulkSellEnhanced),
  };
  const preview = el('div', { 'aria-live': 'polite' });
  const chip = (label, checked, onchange) => el('label', { class: 'bulk-chip' },
    el('input', { type: 'checkbox', checked, onchange }), label);
  const select = (key, stateKey, value, checked) => {
    const next = new Set(filter[key]);
    checked ? next.add(value) : next.delete(value);
    filter[key] = [...next];
    state[stateKey] = filter[key];
    updatePreview();
  };
  function updatePreview() {
    const result = bulkSellQuote(data, bulkSellTargets(data, game, filter));
    const excluded = filter.includeEnhanced ? 0 :
      bulkSellTargets(data, game, { ...filter, includeEnhanced: true }).length - result.count;
    render(preview,
      el('p', {}, result.count ? '対象 ' + result.count + '個 ／ 合計 ' + goldText(result.total)
        : '★とレアリティを選択してください（該当装備がない場合は0個）。'),
      excluded ? el('p', { class: 'muted' }, '強化済みの' + excluded + '個は除いています。') : null,
      el('button', { type: 'button', class: 'primary', disabled: !result.count, onclick: () => {
        const snapshot = { stars: [...filter.stars], rarities: [...filter.rarities], includeEnhanced: filter.includeEnhanced };
        if (confirm('装備' + result.count + '個をまとめて売却しますか？ 合計 ' + goldText(result.total) + '。元には戻せません。')) {
          act(g => {
            const sold = sellGearMany(data, g, snapshot, result);
            return '装備' + sold.count + '個を売った（+' + goldText(sold.total) + '）';
          });
        }
      } }, result.count + '個をまとめて売却'));
  }
  const details = el('details', { class: 'panel small bulk-dismantle', open: Boolean(state.bulkSellOpen),
    ontoggle: e => { state.bulkSellOpen = e.target.open; } },
    el('summary', {}, 'まとめて売却'),
    el('p', { class: 'muted' }, '所持品の装備から★とレアリティを選んでまとめて売却します。装備中・保護中は対象外です。一覧の絞り込み条件とは別に指定します。'),
    el('fieldset', { class: 'bulk-group' }, el('legend', {}, '★'),
      stars.map(star => chip('★' + star, filter.stars.includes(star), e => select('stars', 'bulkSellStars', star, e.target.checked)))),
    el('fieldset', { class: 'bulk-group' }, el('legend', {}, 'レアリティ'),
      rarities.map(id => chip(gearRarityLabel(data, id),
        filter.rarities.includes(id), e => select('rarities', 'bulkSellRarities', id, e.target.checked)))),
    chip('強化済み（+1以上）も含める', filter.includeEnhanced, e => {
      state.bulkSellEnhanced = filter.includeEnhanced = e.target.checked;
      updatePreview();
    }), preview);
  updatePreview();
  return details;
}
