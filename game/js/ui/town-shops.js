import { weaponCategoryFeature } from '../individual-equipment.js?v=individual-weapon-rules-1';
import { el, render, stars } from '../dom.js?v=skill-growth-2';
import { aptitudeGrade, canEquip, computeStats, equipFromStorage, gearDef, SLOT_LABEL } from '../character.js?v=individual-weapon-rules-1';
import { LOOT_FORMULAS } from '../loot.js?v=individual-weapon-rules-1';
import { buyItem, itemShopStock, sellGear, sellPrice } from '../town.js?v=comprehensive-audit-1';
import { bulkSellTargets, bulkSellQuote, sellGearMany } from '../bulk-gear-selling.js?v=bulk-sell-1';
import { stackSellStock, sellStack } from '../shop-selling.js?v=seasonal-materials-1';
import { uiIcon } from './pixel-icons.js?v=skill-growth-2';
import { goldText, shopView } from './shop-view.js?v=rarity-card-1';
import { equipmentIcon } from './equipment-icons.js?v=skill-growth-2';
import { portraitIcon } from './portrait.js?v=skill-growth-2';

const itemCategories = [
  { id: 'hp', label: 'HP回復' }, { id: 'mp', label: 'MP回復' },
  { id: 'cure', label: '蘇生・治療' }, { id: 'other', label: 'その他' },
];
const itemIcons = { hp: '🧪', mp: '💧', cure: '🌿', other: '🌀' };
const gearCategories = [
  { id: 'weapon', label: '武器' }, { id: 'armor', label: '防具' }, { id: 'accessory', label: '装飾品' },
];
import { describeIntrinsicEffects } from '../equipment-effects.js?v=total-test-1';

const gearIcons = { accessory: '💍' };
const statLabels = {
  attack: '武器攻撃力', offhandAttack: 'サブ攻撃力', def: '防御力', res: '魔法防御力',
  hp: 'HP', mp: 'MP', str: 'STR', mag: 'MAG', spd: 'SPD', luk: 'LUK',
  crit: '会心率', evasion: '回避率', statusResist: '状態異常耐性',
};
const percentStats = ['crit', 'evasion', 'statusResist'];
const round = (value) => Math.round(value * 100) / 100;

function itemCategory(effect) {
  if (effect.startsWith('heal_hp')) return 'hp';
  if (effect.startsWith('heal_mp')) return 'mp';
  if (effect.startsWith('revive') || effect.startsWith('cure')) return 'cure';
  return 'other';
}

export function itemShopView(data, game, state, act) {
  const entries = itemShopStock(data, game).map(({ item, price }) => {
    const owned = game.items[item.id] ?? 0;
    const category = itemCategory(item.effect);
    const room = Math.max(0, LOOT_FORMULAS.item_max - owned);
    const affordable = Math.floor(game.gold / price);
    return {
      id: item.id, name: item.name, description: item.description, owned, price, category, icon: itemIcons[category],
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
  ]);
}

function statChanges(before, after, slot) {
  return Object.entries(statLabels).flatMap(([key, label]) => {
    const scale = percentStats.includes(key) ? 100 : 1;
    const suffix = scale === 100 ? '%' : '';
    const from = round(before[key] * scale);
    const to = round(after[key] * scale);
    const delta = round(to - from);
    const mainStat = slot === 'weapon' ? key === 'attack' : slot === 'offhand' ? key === 'offhandAttack'
      : ['head', 'body', 'arm', 'cloak', 'shield'].includes(slot) && ['def', 'res'].includes(key);
    if (!delta && !mainStat) return [];
    return [el('li', {}, `${label} ${from}${suffix} → ${to}${suffix} `,
      el('strong', { class: delta > 0 ? 'shop-gain' : delta < 0 ? 'error' : 'muted' },
        `(${delta > 0 ? '+' : ''}${delta}${suffix})`))];
  });
}

export function equipmentDetails(data, game, def, gear) {
  const slots = { weapon: ['weapon', 'offhand'], shield: ['offhand'], accessory: ['accessory1', 'accessory2'] }[def.slot] ?? [def.slot];
  const affinity = describeIntrinsicEffects(data, def);
  return el('section', { class: 'shop-comparison' }, el('h3', {}, '装備条件・性能比較'),
    affinity ? el('p', { class: 'small' }, `固定相性：${affinity}`) : null,
    def.slot === 'weapon' ? el('p', { class: 'muted small' },
      `武器特性：${weaponCategoryFeature(data, data.weaponTypes.get(def.kind), game)}`) : null,
    game.party.map((member) => {
      const checks = slots.map((slot) => ({ slot, ...canEquip(data, member, slot, gear) }));
      const allowed = checks.filter(({ ok }) => ok);
      const grade = aptitudeGrade(data, member.job, def);
      const heading = el('span', { class: 'shop-member-heading' }, portraitIcon(member.icon, { small: true }),
        ` ${member.name}${grade ? `（適正 ${grade}）` : ''}`);
      if (!allowed.length) return el('p', { class: 'shop-member muted' }, heading, ` — ${checks[0].reason}`);
      return el('details', { class: 'shop-member' },
        el('summary', {}, heading, '　装備可'),
        allowed.map(({ slot }) => {
          const projected = { ...member, equip: { ...member.equip } };
          equipFromStorage(data, { storage: { gear: [gear] } }, projected, slot, gear.uid);
          const current = member.equip[slot];
          const changes = statChanges(computeStats(data, member), computeStats(data, projected), def.slot === 'shield' ? 'shield' : slot);
          return el('div', { class: 'shop-stat-block' },
            el('strong', {}, `${SLOT_LABEL[slot]} ／ 現在 ${current ? gearName(gearDef(data, current), current) : 'なし'}`),
            changes.length ? el('ul', {}, changes) : el('div', {}, '能力値の変化なし'),
            member.equip.offhand && !projected.equip.offhand ? el('div', {}, 'サブ装備が外れます') : null);
        }));
    }));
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
      const rarityId = def.unique || gear.crafted ? 'unique' : gear.rarity ?? 'common';
      const rarity = rarityId === 'unique' ? 'ユニーク' : data.rarityTable.find((r) => r.id === rarityId)?.name ?? rarityId;
      return {
        id, price, rarity: rarityId, rarityName: rarity, name: gearName(def, gear), owned: owned.get(def.id) ?? 0,
        icon: () => equipmentIcon(def) ?? gearIcons[def.slot],
        category: def.slot === 'weapon' || def.slot === 'accessory' ? def.slot : 'armor',
        description: [stars(star), kind, rarity].filter(Boolean).join(' ／ '),
        details: () => equipmentDetails(data, game, def, gear),
        equipped: false,
      };
    }

    const selling = game.storage.gear.map((gear) => {
      const def = gearDef(data, gear);
      const price = sellPrice(data, gear);
      return {
        ...entry(def, gear, String(gear.uid), price, def.star),
        actions: [{
          title: '売却を確認', count: 1, total: price, label: '売却する',
          run: () => act((g) => `${gearName(def, gear)}を売った（+${goldText(sellGear(data, g, gear.uid))}）`),
        }],
      };
    });
    const sellingStacks = stackSellStock(data, game).map(({ kind, id, count: owned, def, price }) => {
      const material = kind === 'material';
      const materialKind = { common: '通常素材', rare: 'まれな素材', season_rare: '季節限定レア素材', boss: 'ボス素材', essence: 'エッセンス' }[def.kind] ?? '素材';
      return {
        id: `${kind}:${id}`, name: def.name, owned, price,
        category: material ? 'materials' : 'items',
        icon: () => uiIcon(material ? 'storage' : 'items'),
        description: material ? `${stars(def.rank)} ／ ${materialKind}` : def.description,
        actions: [...new Set([1, ...(owned >= 5 ? [5] : []), owned])].map(count => ({
          title: '売却を確認', count, total: price * count,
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
    extra: () => bulkSellingPanel(data, game, state, act),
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
  const rarities = order.filter(id => stock.some(gear => (gear.rarity ?? 'common') === id));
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
    el('p', { class: 'muted' }, '所持品の装備から★とレアリティを選んでまとめて売却します。装備中は対象外です。'),
    el('fieldset', { class: 'bulk-group' }, el('legend', {}, '★'),
      stars.map(star => chip('★' + star, filter.stars.includes(star), e => select('stars', 'bulkSellStars', star, e.target.checked)))),
    el('fieldset', { class: 'bulk-group' }, el('legend', {}, 'レアリティ'),
      rarities.map(id => chip(id === 'unique' ? 'ユニーク' : data.rarityTable.find(r => r.id === id)?.name ?? id,
        filter.rarities.includes(id), e => select('rarities', 'bulkSellRarities', id, e.target.checked)))),
    chip('強化済み（+1以上）も含める', filter.includeEnhanced, e => {
      state.bulkSellEnhanced = filter.includeEnhanced = e.target.checked;
      updatePreview();
    }), preview);
  updatePreview();
  return details;
}
