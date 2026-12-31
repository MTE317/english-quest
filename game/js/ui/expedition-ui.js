import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { maxHp, maxMp } from '../character.js?v=enemy-redesign-runtime-3';
import { fieldItemChange, FIELD_ITEM_EFFECTS, useItemOutsideBattle } from '../dungeon.js?v=inheritance-gates-2-escape-reroll-1';
import { itemIcon } from './item-icons.js?v=unique-trophies-1';
import { portraitIcon } from './portrait.js?v=step9-debug-cleanup-1';
import { uiIcon } from './pixel-icons.js?v=step9-debug-cleanup-1';

export const button = (text, onclick, attrs = {}) => el('button', { type: 'button', onclick, ...attrs }, text);
export const note = text => el('small', { class: 'ex-note' }, text);

export function openSheet(title, onClose) {
  const dialog = el('dialog', { class: 'ex-sheet', 'aria-label': title });
  const close = () => dialog.close();
  const body = el('div', { class: 'ex-stack' });
  const footer = el('footer');
  dialog.append(el('header', {}, el('h2', {}, title), button('×', close, { 'aria-label': '閉じる' })), body, footer);
  dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  return {
    close,
    show(content, action = button('もどる', close)) {
      render(body, content);
      render(footer, action);
      dialog.scrollTop = 0;
    },
  };
}

export function sharedExperience(growth) {
  return growth?.length && growth.every(member => member.xp === growth[0].xp) ? growth[0].xp : null;
}

function meter(label, value, max) {
  const pct = max ? Math.min(100, Math.max(0, value / max * 100)) : 0;
  const color = label === 'MP' ? 'blue' : pct < 30 ? 'red' : pct < 60 ? 'gold' : 'green';
  return el('div', { class: 'ex-meter ' + color, 'aria-label': `${label} ${value} / ${max}` },
    label, el('span', {}, el('i', { style: `width:${pct}%` })), el('b', {}, value));
}

export function partyStatus(data, party, details, { growth, preparing = false } = {}) {
  const shared = sharedExperience(growth);
  return el('section', { class: 'ex-box' },
    el('div', { class: 'ex-title' }, el('h3', {}, uiIcon('party'), '仲間の状態',
      shared != null ? el('small', { class: 'ex-exp' }, `全員 ＋${shared} EXP`) : null),
    button('詳細 ›', () => openSheet('仲間の状態').show(details()), { class: 'ex-link' })),
    el('div', { class: preparing ? 'ex-faces' : 'ex-team' }, party.map((m, i) => {
      const conditions = (m.persist ?? []).map(id => data.statusEffects.get(id)?.name ?? id);
      if (m.hp <= 0) conditions.unshift('戦闘不能');
      const gain = growth?.[i];
      return el('div', { class: 'ex-member' }, portraitIcon(m.icon, { small: true }),
        el('div', { class: 'ex-info' },
          el('div', { class: 'ex-name' }, el('strong', { title: m.name }, m.name),
            gain?.levels > 0 ? el('small', { class: 'ex-exp' }, `Lv${m.lv}↑`) : null),
          !preparing ? [meter('HP', m.hp, maxHp(data, m)), meter('MP', m.mp, maxMp(data, m))] : null,
          gain && shared == null ? el('small', { class: 'ex-exp' }, `＋${gain.xp} EXP`) : null,
          conditions.length ? el('small', { class: 'ex-condition' }, conditions.join('・')) : null));
    })));
}

const categories = ['すべて', 'HP', 'MP', '治療', '蘇生'];
function category(it) {
  if (it.effect.startsWith('heal_hp')) return 'HP';
  if (it.effect.startsWith('heal_mp')) return 'MP';
  return it.effect === 'cure_status' ? '治療' : '蘇生';
}

export function supplySummary(data, items) {
  const groups = [
    ['HP回復','potion', it => it.effect.startsWith('heal_hp')],
    ['MP回復','ether', it => it.effect.startsWith('heal_mp')],
    ['状態異常治療','panacea', it => it.effect === 'cure_status'],
    ['蘇生','revive_salts', it => it.effect.startsWith('revive')],
    ['帰還の羽','return_feather', it => it.id === 'return_feather'],
  ];
  return groups.map(([label,id,accept]) => ({label, icon:data.items.get(id),
    count:Object.entries(items).reduce((sum,[key,n]) => {
      const item=data.items.get(key);
      return sum+(n>0 && item && accept(item)?n:0);
    },0)}));
}

export function supplies(data, session) {
  const game = session.game;
  const entries = Object.keys(game.items).filter(id => game.items[id] > 0 && data.items.has(id));
  return el('section', { class: 'ex-box' },
    el('div', { class: 'ex-title' }, el('h3', {}, uiIcon('storage'), '所持品'),
      button('一覧を見る ›', () => openSheet('所持品一覧').show(entries.length ? entries.map(id => {
        const item = data.items.get(id);
        return el('div', { class: 'ex-line' }, itemIcon(item), el('div', {}, item.name, note(item.description)), '×' + game.items[id]);
      }) : '道具を持っていません。'), { class: 'ex-link' })),
    el('div', { class: 'ex-stock' }, supplySummary(data, game.items).map(({label,icon,count}) =>
      el('span', {}, icon ? itemIcon(icon) : null, label, ' ×' + count))));
}

function preview(data, member, change) {
  if (!change) return '対象外';
  if (change.persist) return member.persist.filter(id => !change.persist.includes(id))
    .map(id => data.statusEffects.get(id)?.name ?? id).join('・') + 'を治療';
  const key = 'hp' in change ? 'hp' : 'mp';
  return `${key.toUpperCase()} ${member[key]} → ${change[key]}`;
}

export function showFieldItems(data, session, refresh) {
  let game = session.game;
  let run = session.run;
  let changed = false;
  const sheet = openSheet('道具を使う', () => { if (changed && run === session.run) refresh(); });
  const usable = () => session.run === run && !run.battle && !session.readOnly;
  function list(tab = 'すべて') {
    const owned = Object.keys(game.items).map(id => data.items.get(id)).filter(it =>
      game.items[it?.id] > 0 && FIELD_ITEM_EFFECTS.includes(it?.effect) && (tab === 'すべて' || tab === category(it)));
    sheet.show([
      el('div', { class: 'ex-tabs' }, categories.map(name =>
        button(name, () => list(name), { 'aria-pressed': String(name === tab) }))),
      owned.length ? owned.map(it => {
        const enabled = usable() && game.party.some(m => fieldItemChange(data, it, m));
        return button([itemIcon(it), el('div', {}, it.name + ' ×' + game.items[it.id], note(it.description)),
          enabled ? '›' : '対象なし'], () => targets(it, tab), { class: 'ex-line', disabled: !enabled });
      }) : note('この種類の道具を持っていません。'),
    ]);
  }
  function targets(it, tab, message) {
    const all = it.effect.startsWith('heal_hp_all');
    const count = game.items[it.id] ?? 0;
    function use(index) {
      if (!usable() || !(game.items[it.id] > 0)) return;
      try {
        session.updateRun((_, g) => useItemOutsideBattle(data, g, it.id, index));
        game = session.game;
        run = session.run;
        changed = true;
        targets(it, tab, (all ? '全員' : game.party[index].name) + 'に' + it.name + 'を使いました。');
      } catch (error) { targets(it, tab, error.message); }
    }
    const rows = game.party.map((m, i) => ({ m, i, change: fieldItemChange(data, it, m) }))
      .sort((a, b) => Number(!!b.change) - Number(!!a.change));
    sheet.show([
      el('div', { class: 'ex-line' }, itemIcon(it), el('div', {}, it.name, note(it.description)), '×' + count),
      message ? el('div', { role: 'status' }, message) : null,
      rows.map(({ m, i, change }) => {
        const row = [portraitIcon(m.icon, { small: true }), m.name, note(preview(data, m, change))];
        return all ? el('div', { class: 'ex-line' }, row)
          : button(row, () => use(i), { class: 'ex-line', disabled: !count || !change || !usable() });
      }),
      all ? button('全員に使う（1個）', () => use(0), { class: 'primary',
        disabled: !count || !rows.some(r => r.change) || !usable() }) : null,
    ], button('道具一覧へ', () => list(tab)));
  }
  list();
}
