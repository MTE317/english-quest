import { storagePage } from '../storage-list.js?v=equipment-ui2-1';
import { catalogPagination } from './catalog-pagination.js?v=step9-debug-cleanup-1';
import { facilityFilters, filterFacilityEntries, FACILITY_STATUSES } from './facility-catalog-filter.js';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';

export const goldText = (price) => `${price.toLocaleString('ja-JP')} G`;

function itemIcon(entry) {
  // 一覧と詳細で別々の要素を作り、選択時に画像が一覧から移動しないようにする。
  return el('span', { class: 'shop-item-icon', 'aria-hidden': 'true' },
    typeof entry.icon === 'function' ? entry.icon() : entry.icon);
}

function switcher(label, options, selected, choose) {
  return el('div', { class: 'district-switch shop-tabs', role: 'group', 'aria-label': label },
    options.map(({ id, label: title }) => el('button', {
      type: 'button', 'data-shop-option': id, 'aria-pressed': String(id === selected),
      onclick: () => choose(id),
    }, title)));
}

function confirmTrade(dialog, entry, action) {
  render(dialog,
    el('h2', { id: 'shop-confirm-title' }, action.title),
    el('p', { id: 'shop-confirm-summary' }, `${entry.name} ×${action.count} ／ 合計 ${goldText(action.total)}`),
    action.warning&&el('p',{class:'error',role:'alert'},action.warning),
    el('div', { class: 'shop-actions' },
      el('button', { type: 'button', autofocus: true, onclick: () => dialog.close() }, 'キャンセル'),
      el('button', { type: 'button', class: 'primary', onclick: () => {
        dialog.close();
        action.run();
        const next = document.querySelector('.shop-detail button:not([disabled])')
          ?? document.querySelector('.shop-slot[aria-pressed="true"]')
          ?? document.querySelector('.shop-tabs button[aria-pressed="true"]');
        next?.focus({ preventScroll: true });
      } }, '確定する')));
  dialog.showModal();
}

/** A catalog supplies the inventory and trade actions. The view owns navigation and confirmation. */
export function shopView(state, catalogs) {
  const content = el('div');
  const dialog = el('dialog', {
    class: 'shop-confirm', 'aria-labelledby': 'shop-confirm-title', 'aria-describedby': 'shop-confirm-summary',
  });

  const filteredByView = new Map(), categoryCache = new Map(), extraCache = new Map();
  function draw(focusOption, focusPage) {
    const catalog = catalogs.find(({ id }) => id === state.mode) ?? catalogs[0];
    const tabs = catalogs.length > 1 ? switcher('取引', catalogs, catalog.id, (id) => {
      Object.assign(state, { mode: id, category: 'all', item: undefined, page: 0, filter: {} });
      draw(id);
    }) : null;
    if (catalog.content) {
      render(content, tabs, catalog.content());
      if (focusOption) content.querySelector(`[data-shop-option="${focusOption}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (!categoryCache.has(catalog.id)) categoryCache.set(catalog.id, new Set(catalog.entries.map(entry => entry.category)));
    const usedCategories = categoryCache.get(catalog.id);
    const categories = [
      { id: 'all', label: 'すべて' },
      ...catalog.categories.filter(({ id }) => usedCategories.has(id)),
    ];
    const category = categories.find(({ id }) => id === state.category)?.id ?? 'all';
    const key = `${catalog.id}:${category}`;
    if (!filteredByView.has(key)) filteredByView.set(key, category === 'all' ? catalog.entries
      : catalog.entries.filter(entry => entry.category === category));
    const base = filteredByView.get(key);
    const filter = state.filter ?? {};
    const all = filterFacilityEntries(base, filter);
    const page = storagePage(all, state.page ?? 0);
    const entries = page.entries;
    const selected = entries.find(({ id }) => id === state.item) ?? entries[0];
    state.item = selected?.id;
    state.page = page.page;

    const detail = el('section', { class: 'shop-detail', 'aria-label': '商品詳細' });
    const grid = el('div', { class: 'shop-grid', role: 'group', 'aria-label': '商品一覧', tabindex: '0' });

    function select(entry) {
      state.item = entry.id;
      for (const button of grid.children) button.setAttribute('aria-pressed', String(button.dataset.item === entry.id));
      render(detail,
        el('header', {}, itemIcon(entry),
          el('h2', {}, entry.name)),
        el('p', { class: 'shop-description' }, entry.description),
        el('dl', { class: 'shop-facts' },
          el('div', {}, el('dt', {}, catalog.priceLabel), el('dd', {}, goldText(entry.price))),
          el('div', {}, el('dt', {}, '所持数'), el('dd', {}, `${entry.owned}個`))),
        entry.details?.(),
        entry.notice ? el('p', { class: 'small muted' }, entry.notice) : null,
        el('div', { class: 'shop-actions' }, entry.actions.map((action) => el('button', {
          type: 'button', class: 'primary', disabled: !action.count,
          onclick: () => confirmTrade(dialog, entry, action),
        }, action.label))));
    }

    render(grid, entries.map((entry) => el('button', {
      type: 'button', class: 'shop-slot', 'data-item': entry.id, 'data-rarity': entry.rarity, title: entry.rarityName,
      'aria-label': `${entry.name}${entry.rarityName ? '、'+entry.rarityName : ''}、所持${entry.owned}個${entry.equipped ? '、装備中あり' : ''}${entry.notice ? `、${entry.notice}` : ''}`,
      onclick: () => select(entry),
    }, itemIcon(entry),
    el('span', { class: 'shop-slot-name' }, entry.name),
    el('span', { class: 'shop-slot-count', 'aria-hidden': 'true' },
      `×${entry.owned}${entry.equipped ? ' ・ 装備中' : ''}${entry.notice ? ' ・ !' : ''}`))));

    if (selected) select(selected);
    if (!extraCache.has(catalog.id)) extraCache.set(catalog.id, catalog.extra?.());
    render(content,
      tabs,
      extraCache.get(catalog.id),
      categories.length > 1 ? switcher('商品カテゴリ', categories, category, (id) => {
        state.category = id;
        state.page = 0;
        state.filter = {};
        draw(id);
      }) : null,
      facilityFilters(base, filter, { label:'商品', statuses:FACILITY_STATUSES, onChange:(next,focus)=>{
        state.filter=next; state.page=0; state.item=undefined; draw();
        content.querySelector(focus)?.focus({preventScroll:true});
      }}),
      el('p', { class: 'small muted', 'aria-live': 'polite' },
        `全${base.length}件 ／ 該当${all.length}件${all.length?' ／ '+(page.start+1)+'〜'+page.end+'件':''}`),
      catalogPagination(page, '商品ページ', (n, focus) => { state.page = n; draw(null, focus); }),
      selected ? el('div', { class: 'shop-layout' }, grid, detail)
        : el('p', { class: 'shop-detail' }, base.length ? '条件に合う商品がありません。' : catalog.empty));
    if (focusOption) content.querySelector(`[data-shop-option="${focusOption}"]`)?.focus({ preventScroll: true });
    if (focusPage) (content.querySelector(`[data-catalog-page="${focusPage}"]:not([disabled])`) ?? grid).focus({ preventScroll: true });
  }

  draw();
  return el('section', { class: 'shop-view', 'aria-label': 'ショップ' }, content, dialog);
}

