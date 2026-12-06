import { maxHp, maxMp } from '../character.js?v=individual-weapon-rules-1';
import { expeditionScene } from './scenery.js?v=map2-battle-backgrounds-1';
import { el } from '../dom.js?v=skill-growth-2';
import { portraitIcon } from './portrait.js?v=skill-growth-2';
import { equipmentIcon } from './equipment-icons.js?v=skill-growth-2';
import { uiIcon } from './pixel-icons.js?v=skill-growth-2';

function resource(label, value, max) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return el('div', { class: `victory-resource ${label.toLowerCase()}` },
    el('span', {}, label),
    el('span', {}, `${value}/${max}`),
    el('span', { class: 'victory-meter', 'aria-hidden': 'true' },
      el('span', { style: `width:${percent}%` })));
}

function memberCard(data, member, growth) {
  const levelUp = growth.levels > 0;
  const conditions = (member.persist ?? []).map((id) => data.statusEffects.get(id)?.name ?? id);
  if (member.hp <= 0) conditions.unshift('戦闘不能');

  return el('li', { class: levelUp ? 'victory-member leveled' : 'victory-member' },
    el('div', { class: 'victory-member-head' },
      el('span', { class: 'victory-avatar', 'aria-hidden': 'true' }, portraitIcon(member.icon, { small: true })),
      el('div', {},
        el('h4', {}, member.name),
        el('span', { class: 'victory-level' }, levelUp ? `Lv. ${member.lv - growth.levels} → ${member.lv}` : `Lv. ${member.lv}`)),
      levelUp ? el('span', { class: 'victory-level-up' }, 'レベルアップ') : null),
    el('div', { class: 'victory-gains' },
      el('span', {}, '経験値 ', el('b', {}, `+${growth.xp}`)),
      el('span', {}, 'AP ', el('b', {}, `+${growth.ap}`))),
    resource('HP', member.hp, maxHp(data, member)),
    resource('MP', member.mp, maxMp(data, member)),
    conditions.length ? el('div', { class: 'victory-conditions' }, conditions.join('・')) : null);
}

const QUALITY_ORDER = ['unique','origin','artifact','legendary','epic','rare','uncommon','common'];
const LOW_QUALITY = new Set(['common','uncommon','rare']);
export function lootGearGroups(gear = []) {
  const groups = new Map();
  for (const item of gear) {
    const rarity = QUALITY_ORDER.includes(item.rarity) ? item.rarity : 'common';
    if (!groups.has(rarity)) groups.set(rarity, []);
    groups.get(rarity).push(item);
  }
  return QUALITY_ORDER.filter(rarity => groups.has(rarity)).map(rarity => ({
    rarity, items: groups.get(rarity), collapsed: LOW_QUALITY.has(rarity),
  }));
}
function rarityName(data, rarity) {
  return rarity === 'unique' ? 'ユニーク' : data.rarityTable?.find(row => row.id === rarity)?.name ?? rarity;
}
function iconGrid(entries, label) {
  return el('ul', { class: 'result-icon-grid', 'aria-label': label },
    entries.map(entry => el('li', { class: 'result-icon-tile', 'data-rarity': entry.rarity ?? 'common' },
      el('span', { class: 'result-item-icon', 'aria-hidden': 'true' }, entry.icon()),
      el('span', { class: 'result-item-name' }, entry.name),
      el('span', { class: 'result-item-count' }, entry.countLabel ?? ('×' + entry.count)))));
}
export function createLootIcons(data, loot, gearName) {
  const gear = loot.gear ?? [], materials = loot.materials ?? [];
  if (!gear.length && !materials.length) return el('p', { class: 'victory-empty' }, 'なし');
  const makeGearGrid = (items, rarity) => iconGrid(items.map(item => ({
    name: gearName(item), count: 1, rarity,
    countLabel: '★' + (data.equipment.get(item.id)?.star ?? '?'),
    icon: () => equipmentIcon(data.equipment.get(item.id)) ?? uiIcon('gear'),
  })), rarityName(data, rarity) + '装備');
  const groups = lootGearGroups(gear);
  return el('div', { class: 'victory-loot-groups' },
    gear.length ? el('p', { class: 'victory-loot-total' }, '装備 ' + gear.length + '個') : null,
    groups.map(({ rarity, items, collapsed }) => {
      const label = rarityName(data, rarity) + ' ' + items.length + '個';
      if (!collapsed) return el('section', { class: 'victory-loot-group', 'data-rarity': rarity },
        el('h4', {}, label), makeGearGrid(items, rarity));
      // 大量の低レア品は最初からDOMを生成せず、開いた時だけ一覧を描画する。
      const content = el('div');
      const details = el('details', { class: 'victory-loot-group', 'data-rarity': rarity,
        ontoggle: e => {
          if (e.target.open && !content.firstChild) content.append(makeGearGrid(items, rarity));
        } }, el('summary', {}, label), content);
      return details;
    }),
    materials.length ? el('section', { class: 'victory-loot-group' },
      el('h4', {}, '素材・道具 ' + materials.reduce((sum,row) => sum + row.count, 0) + '個'),
      iconGrid(materials.map(({ id, count }) => ({
        name: data.materials.get(id)?.name ?? id, count, icon: () => uiIcon('storage'),
      })), '獲得素材一覧')) : null);
}

/**
 * 勝利画面。次の行動（次の戦闘へ・道具を使う・おまかせ回復）は報酬とパーティーの成長の間に置き、
 * 探索の知らせや地図など補足は最後に置く。
 */
export function createVictoryView({ data, dungeon, party, result, backpack, totalGold, gearName, actions, primaryActions = [], extras = [] }) {
  const { loot, growth, floor, battleNumber, battleCount } = result;


  return el('div', { class: `victory-screen scene-${expeditionScene(dungeon.id)}` },
    el('header', { class: 'victory-header' },
      el('p', {}, `${dungeon.name} ・ ${floor} / ${dungeon.floors}階 ・ ${battleNumber} / ${battleCount}戦目`),
      el('h2', { tabindex: '-1' }, '勝利！')),
    primaryActions.length ? el('div', { class: 'victory-primary-actions' }, primaryActions) : null,
    el('section', { class: 'victory-rewards', 'aria-labelledby': 'victory-rewards-title' },
      el('div', { class: 'victory-rewards-head' },
        el('h3', { id: 'victory-rewards-title' }, '戦闘報酬'),
        el('div', { class: 'victory-gold' }, el('span', {}, 'ゴールド'), el('strong', {}, `+${loot.gold}`))),
      el('div', { class: 'victory-drops-title' }, 'ドロップ品'),
      createLootIcons(data, loot, gearName)),
    el('div', { class: 'victory-actions' }, actions),
    el('section', { 'aria-labelledby': 'victory-party-title' },
      el('h3', { id: 'victory-party-title' }, 'パーティーの成長'),
      el('ul', { class: 'victory-party' }, party.map((member, index) =>
        memberCard(data, member, growth[index])))),
    el('div', { class: 'victory-expedition' },
      el('span', {}, `拾った物 ${backpack}`),
      el('span', {}, `遠征合計 ${totalGold} G`)),
    extras.some(Boolean) ? el('div', { class: 'victory-actions victory-extras' }, extras) : null);
}

