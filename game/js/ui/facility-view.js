import { isAffixV4Gear } from '../affix-design-v4.js';
import { rarityFirstGear } from '../rarity-first.js?v=ultimate-rarity-2';
import { materialIcon } from './item-icons.js?v=unique-materials-1';
import { definitionForInstance } from '../individual-equipment.js?v=gear12-1';
import { storagePage, STORAGE_PAGE_SIZE } from '../storage-list.js?v=equipment-ui2-1';
import { catalogPagination } from './catalog-pagination.js?v=step9-debug-cleanup-1';
import { facilityFilters, filterFacilityEntries, FACILITY_STATUSES } from './facility-catalog-filter.js';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { gearRarity, gearRarityLabel } from '../equipment-scaling.js?v=rarity-release-1';
import { equipmentBaseRows } from '../equipment-picker-model.js?v=enemy-redesign-runtime-2';
import { weaponHands } from '../dual-wield.js?v=dual-wield-1';
import { gearAffixValue, gearFixedEffects, SLOTS, SLOT_LABEL } from '../character.js?v=enemy-redesign-runtime-2';
import { itemShopView } from './town-shops.js?v=enemy-redesign-runtime-2';
import { enhance, enhanceQuote, dismantle, dismantleMany, bulkDismantleTargets, bulkDismantleYield, dismantleRewardLines, bulkDismantleText } from '../workshop.js?v=enemy-redesign-runtime-2';
import { effectDisplay, effectLabel } from '../equipment-effects.js?v=rarity-release-1';
import { equipmentAffixRating, equipmentEffectLine, equipmentJobList, intrinsicEffectLines } from './equipment-effect-display.js?v=enemy-redesign-runtime-2';
import { starStoneActive, starStonePlan } from '../workshop-materials.js?v=step9-debug-cleanup-1';
import { MATERIAL_PRIORITIES, materialPriority } from '../material-payment.js?v=step9-debug-cleanup-1';
import { loadSettings, saveSettings } from '../storage.js?v=step9-debug-cleanup-1';
import { armorIcon, equipmentIcon } from './equipment-icons.js?v=material-detail-1';
import { portraitIcon } from './portrait.js?v=step9-debug-cleanup-1';
import { uiIcon } from './pixel-icons.js?v=step9-debug-cleanup-1';

const btn = (text, onclick, disabled = false) => el('button', { onclick, disabled }, text);
const materialPaymentText = (data, materials) => Object.entries(materials)
  .map(([id, count]) => `${data.materials.get(id).name} ×${count}`).join('、');

function focusSelectedRecipe(deck) {
  deck.querySelector('.workshop-grid [aria-pressed="true"]')?.focus({ preventScroll: true });
}

function workshopCatalog(entries, selectedId, choose, details, empty, pagination) {
  if (!entries.length) return el('p', { class: 'shop-detail muted' }, empty);
  const grid = el('div', { class: 'shop-grid workshop-grid', role: 'group', 'aria-label': '選択する一覧' },
    entries.map(entry => el('button', {
      type: 'button', class: 'shop-slot', 'data-workshop-item': entry.id,
      'data-rarity': entry.rarity, title: entry.rarityName,
      'aria-pressed': String(entry.id === selectedId),
      'aria-label': [entry.name, entry.rarityName, entry.caption].filter(Boolean).join('、'),
      onclick: () => choose(entry.id),
    }, el('span', { class: 'shop-item-icon', 'aria-hidden': 'true' }, entry.icon()),
    el('span', { class: 'shop-slot-name' }, entry.name),
    el('span', { class: 'shop-slot-count' }, entry.caption))));
  return el('div', { class: 'shop-layout workshop-layout' },
    pagination ? el('div', {}, grid, pagination) : grid,
    el('section', { class: 'shop-detail workshop-detail', 'aria-label': '選択した内容の詳細' }, details));
}

// The public shop only buys and sells. Historical exchange UI lives under
// verification/legacy-adventure-v3, never in the town module graph.
export function itemShopWithWorkbench(data, game, selection, act) {
  const trade = selection.trade ??= {};
  if (!['buy','sell'].includes(trade.mode)) trade.mode = ['buy','sell'].includes(selection.mode) ? selection.mode : 'buy';
  return el('section', {class:'shop-view item-shop-services','aria-label':'道具屋の施設'}, itemShopView(data, game, trade, act));
}

export function workshopView(data, g, act, rng, selection) {
  const dropRefresh = data.balance?.loot_refresh?.active === true;
  const gearEntries = () => [
    ...g.storage.gear.map(item => ({ item, location: '所持品' })),
    ...g.party.flatMap(member => Object.values(member.equip ?? {}).filter(Boolean)
      .map(item => ({ item, location: `${member.name}：装備中` }))),
  ];
  let gearList, bulkPanel;
  const dialog = el('dialog', { class: 'ec-modal dismantle-modal', 'aria-labelledby': 'dismantle-title' });
  // 取引は別のセーブコピー上で行う。表示用の個体を直接変更しない。
  const currentGear = (game, uid) => {
    const equipped = (game.party ?? []).flatMap(member => Object.values(member.equip ?? {}));
    const matches = [...game.storage.gear.filter(item => item.uid === uid), ...equipped.filter(item => item?.uid === uid)];
    if (matches.length !== 1) throw new Error('対象の装備を特定できません。選び直してください。');
    return matches[0];
  };
  const deck = el('section', { class: 'workshop-view' });
  const usesPicker = () => selection.tab === 'gear';
  const iconCatalog = (entries, selectedId, choose, details, empty, pagination) => workshopCatalog(
    entries, selectedId, id => {
      choose(id);
      redraw();
      focusSelectedRecipe(deck);
      if (usesPicker()) deck.querySelector('.workshop-detail')?.scrollIntoView({ block: 'nearest' });
    }, details, empty, pagination);

  // 他の窓口から移った場合も、選択した装備の個体を優先する。
  function gearPicker() {
    const state = selection.enhance ??= { member: 0, storage: false, equipped: [] };
    if (selection.gear != null && selection.gearPage == null) {
      const owner = g.party.findIndex(m => Object.values(m.equip ?? {}).some(item => item?.uid === selection.gear));
      if (owner >= 0) {
        state.member = owner;
        state.storage = false;
      } else if (g.storage.gear.some(item => item.uid === selection.gear)) state.storage = true;
    }
    if (!g.party[state.member]) state.member = 0;
    const member = state.storage ? null : g.party[state.member];
    function choose(storage, index, selector) {
      state.storage = storage;
      state.member = index;
      selection.gear = storage ? state.stored : state.equipped[index];
      selection.gearPage = null;
      redraw();
      deck.querySelector(selector + ' [aria-pressed="true"]')?.focus({ preventScroll: true });
    }

    const controls = el('div', { class: 'enhance-picker' },
      el('div', { class: 'enhance-sources', role: 'group', 'aria-label': '装備の場所' },
        ['装備中', '所持品'].map((label, i) => el('button', {
          type: 'button', 'aria-pressed': String(state.storage === Boolean(i)),
          onclick: () => choose(Boolean(i), state.member, '.enhance-sources'),
        }, label))),
      state.storage ? null : el('div', { class: 'enhance-members', role: 'group', 'aria-label': '装備を確認する仲間' },
        g.party.map((m, i) => el('button', {
          type: 'button', 'aria-pressed': String(i === state.member), 'aria-label': `${i + 1}人目・${m.name}`,
          onclick: () => choose(false, i, '.enhance-members'),
        }, portraitIcon(m.icon, { small: true }), el('span', {}, m.name)))),
      member ? el('div', { class: 'enhance-owner small' }, `${member.name}：装備中`,
        el('span', { class: 'muted' }, `${data.jobsById.get(member.job)?.name ?? member.job}　Lv ${member.lv}`)) : null);
    return { member, controls, state };
  }

  function equippedGearView({ member, state }) {
    const equip = member.equip ?? {};
    // サブ枠の両手武器は表示だけ共有し、操作対象は主武器の個体だけにする。
    const shared = !equip.offhand && equip.weapon &&
      weaponHands(data, definitionForInstance(data, equip.weapon), member.equipmentRulesGeneration) === 2;
    const source = slot => shared && slot === 'offhand' ? 'weapon' : slot;
    const equipped = SLOTS.filter(slot => equip[slot]);
    const selected = equipped.find(slot => equip[slot].uid === selection.gear) ?? equipped[0];
    const gear = equip[selected];
    selection.gear = gear?.uid;
    state.equipped[state.member] = selection.gear;
    const slots = el('ul', { class: 'equipment-slots', 'aria-label': member.name + 'の装備' }, SLOTS.map(slot => {
      const item = equip[source(slot)];
      const def = item && definitionForInstance(data, item);
      const rarity = item && gearRarity(item);
      const label = item && gearRarityLabel(data, rarity);
      const name = item ? (def?.name ?? item.id).replace(/（初期装備）$/, '') + (item.enh ? ' +' + item.enh : '') : '未装備';
      const mirror = slot !== source(slot);
      return el('li', {}, el('button', {
        type: 'button', disabled: !item, 'data-slot': slot, 'data-rarity': rarity, title: label,
        'data-workshop-item': mirror ? null : item?.uid, 'aria-controls': 'enhance-detail',
        'aria-pressed': String(Boolean(item) && source(slot) === selected),
        onclick: () => {
          if (!item) return;
          selection.gear = item.uid;
          redraw();
          deck.querySelector(`[data-slot="${slot}"]`)?.focus({ preventScroll: true });
          deck.querySelector('#enhance-detail')?.scrollIntoView({ block: 'nearest' });
        },
      }, el('span', { class: 'equipment-slot-label' }, equipmentIcon(def, data) ?? armorIcon(slot),
        SLOT_LABEL[slot], mirror ? '（両手持ち）' : null),
      el('span', { class: 'equipment-slot-name' }, name),
      item ? el('span', { class: 'enhance-rarity' }, `★${def?.star ?? '?'}　${label}`) : null));
    }));
    return el('div', { class: 'shop-layout workshop-layout' }, slots,
      el('section', { class: 'shop-detail workshop-detail', id: 'enhance-detail', 'aria-label': '強化内容' },
        gear ? gearOptions(gear) : '対象の装備がありません。'));
  }

  // The setting belongs to the current star-stone enhancement engine only.
  // Reading the control does not save anything; changing it refreshes the quote.
  function stonePriorityControl() {
    const status = el('p', { class:'small error', role:'status' });
    const select = el('select', {
      class:'select', 'aria-label':'強化石の消費優先順位',
      onchange:event => {
        const value = event.target.value;
        if (!MATERIAL_PRIORITIES.some(([id]) => id === value)) return;
        const before = materialPriority('stonePriority');
        if (value === before) return;
        saveSettings({ ...loadSettings(), stonePriority:value });
        if (materialPriority('stonePriority') !== value) {
          event.target.value = before;
          status.textContent = '設定を保存できませんでした。';
          return;
        }
        selection.stoneSettingsOpen = true;
        redraw();
        deck.querySelector('[aria-label="強化石の消費優先順位"]')?.focus({preventScroll:true});
      },
    }, MATERIAL_PRIORITIES.map(([id,label]) => el('option', {
      value:id, selected:materialPriority('stonePriority') === id,
    },label)));
    return el('details', {class:'panel small', open:selection.stoneSettingsOpen === true,
      ontoggle:event => { selection.stoneSettingsOpen = event.target.open; }},
      el('summary', {}, '強化石の消費設定'),
      el('label', {class:'small'}, '消費優先順位', select),
      el('p', {class:'muted small'}, '下級優先は低い★から、同級優先は必要な★から使用。同級のみでは下級素材を使いません。上級素材は自動消費しません。'),
      status);
  }

  function redraw(focusPage) {
    const tabs = [ ['gear', '装備強化'], ['dismantle', '分解']];
    if (!tabs.some(([id]) => id === selection.tab)) selection.tab = tabs[0][0];
    const switcher = el('div', { class: 'district-switch workshop-tabs', role: 'group', 'aria-label': '工房の窓口' },
      tabs.map(([id, title]) => el('button', { type: 'button', 'data-workshop-tab': id,
        'aria-pressed': String(selection.tab === id), onclick: () => {
          if (selection.tab !== id) {
            selection.gearPage = null;
            if (id === 'dismantle' && !g.storage.gear.some(item => item.uid === selection.gear)) selection.gear = null;
          }
          selection.tab = id; redraw();
          deck.querySelector('.workshop-tabs [aria-pressed="true"]')?.focus({ preventScroll: true });
        },
      }, title)));
    const picker = usesPicker() ? gearPicker() : null;
    const payment = picker && starStoneActive(data) ? stonePriorityControl() : null;
    if (picker?.member) {
      render(deck, switcher, picker.controls, payment, equippedGearView(picker));
      return;
    }
    const source = picker ? g.storage.gear.map(item => ({ item, location:'所持品' })) : (gearList ??= gearEntries());
    const base = source.map(row => {
      const def = definitionForInstance(data,row.item);
      return {...row, name:(def?.name??row.item.id)+(row.item.enh>0?' +'+row.item.enh:''),
        star:Number(def?.star), status:row.location==='所持品'?(row.item.locked?'locked':'stored'):'equipped'};
    });
    const filters = selection.catalogFilters ??= {};
    const filter = filters[selection.tab] ?? {};
    const entries = filterFacilityEntries(base, filter);
    if (selection.gearPage == null && selection.gear != null) {
      // 最初に詳細から来た場合、指定した個体があるページを開く。
      const index = entries.findIndex(({item}) => item.uid === selection.gear);
      if (index >= 0) selection.gearPage = Math.floor(index / STORAGE_PAGE_SIZE);
    }
    const page = storagePage(entries, selection.gearPage ?? 0);
    selection.gearPage = page.page;
    const gear = page.entries.find(({ item }) => item.uid === selection.gear)?.item ?? page.entries[0]?.item;
    selection.gear = gear?.uid;
    if (selection.tab === 'dismantle' && bulkPanel === undefined) bulkPanel = bulkDismantlePanel();
    if (picker) picker.state.stored = gear?.uid;
    render(deck, switcher, picker?.controls, payment, selection.tab === 'dismantle' ? [bulkPanel, dialog] : null,
      facilityFilters(base, filter, { label:'工房の装備', statuses:FACILITY_STATUSES, onChange:(next,focus)=>{
        filters[selection.tab]=next; selection.gearPage=0; selection.gear=undefined; redraw();
        deck.querySelector(focus)?.focus({preventScroll:true});
      }}),
      el('p', { class: 'small muted', 'aria-live': 'polite' },
        `全${base.length}件 ／ 該当${entries.length}件${entries.length?' ／ '+(page.start+1)+'〜'+page.end+'件':''}`),
      catalogPagination(page, '工房の装備ページ', (n, focus) => { selection.gearPage = n; redraw(focus); }),
      iconCatalog(page.entries.map(({ item, location }) => {
        const def = definitionForInstance(data, item);
        const rarity = gearRarity(item);
        const rarityName = gearRarityLabel(data, rarity);
        const star = '★' + (def?.star ?? '?');
        const caption = picker ? `${star}・${rarityName}` : `${star} ／ ${item.locked && location === '所持品' ? '保護中' : location}`;
        const name = def?.name ?? item.id;
        const title = picker ? name.replace(/（初期装備）$/, '') : name;
        return { id: String(item.uid), name: `${title}${item.enh > 0 ? ' +' + item.enh : ''}`,
          rarity, rarityName, caption, icon: () => equipmentIcon(def, data) ?? uiIcon('gear') };
      }), gear ? String(gear.uid) : '', id => { selection.gear = page.entries.find(({ item }) => String(item.uid) === id)?.item.uid; },
      gear ? gearOptions(gear) : [], base.length?'条件に合う装備がありません。':'対象の装備がありません。'));
    if (picker) {
      const grid = deck.querySelector('.workshop-grid');
      const selected = grid?.querySelector('[aria-pressed="true"]');
      if (selected && selected.offsetTop + selected.offsetHeight > grid.offsetTop + grid.clientHeight) {
        grid.scrollTop = selected.offsetTop - grid.offsetTop - grid.clientHeight / 2;
      }
    }
    if (focusPage) (deck.querySelector(`[data-catalog-page="${focusPage}"]:not([disabled])`)
      ?? deck.querySelector('.workshop-grid [aria-pressed="true"]'))?.focus({ preventScroll: true });
  }

  function dialogContent(title, body, actions) {
    render(dialog,
      el('div', { class: 'ec-head' }, el('h2', { id: 'dismantle-title' }, title)),
      el('div', { class: 'ec-body' }, body),
      el('div', { class: 'ec-foot' }, actions));
  }

  function confirmDismantle(targets, filter) {
    const count = targets.length;
    const quote = bulkDismantleYield(data, targets);
    const { rewards: guaranteed, preview } = dismantleRewardLines(quote, data);
    const expected = { ...quote, uids: targets.map(item => item.uid) };
    const resolve = filter ? null : confirmedGear(targets[0]);
    const enhanced = targets.filter(item => item.enh > 0).length;
    const counts = new Map();
    for (const gear of targets) {
      const id = gearRarity(gear);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const order = data.rarityTable.map(r => r.id);
    const breakdown = [...counts].sort(([a], [b]) => order.indexOf(b) - order.indexOf(a));
    const first = targets[0];
    const subject = filter ? (filter.all ? '未装備をすべて分解' : '条件に合う装備を分解')
      : definitionForInstance(data, first).name + (first.enh ? ' +' + first.enh : '');
    function submit() {
      if (!dialog.open) return;
      dialog.close();
      let rewards;
      act(game => {
        // 既に所持している素材も、今回の分解で増えた数だけ表示する。
        const before = { ...game.storage.materials };
        if (filter) dismantleMany(data, game, filter, expected);
        else dismantle(data, game, resolve(game));
        rewards = Object.entries(game.storage.materials)
          .map(([id, qty]) => [id, qty - (before[id] ?? 0)]).filter(([, qty]) => qty > 0);
      }, () => { selection.dismantled = { count, rewards }; });
    }
    dialogContent('分解の確認', [
      el('strong', {}, subject),
      el('div', { class: 'dismantle-counts' }, breakdown.map(([id, qty]) =>
        el('span', { class: 'ec-quality', 'data-rarity': id }, gearRarityLabel(data, id) + ' ×' + qty))),
      filter ? el('p', { class: 'ec-hint' }, '装備中・保護中は除外しています。') : null,
      el('p', { class: 'ec-warning' }, enhanced ? '強化済み' + enhanced + '個を含みます。' : '', '分解すると元に戻せません。'),
      el('strong', {}, '入手予定'),
      el('div', { class: 'dismantle-preview' }, guaranteed.length ? guaranteed.map(line => el('span', {}, line)) : 'なし'),
      preview.length ? [el('strong', {}, '追加抽選'),
        el('div', { class: 'dismantle-rolls' }, preview.map(line => el('span', {}, line)))] : null,
    ], el('div', { class: 'row' },
      btn('キャンセル', () => dialog.close()),
      el('button', { class: 'ec-danger', onclick: submit }, count + '個を分解する')));
    dialog.showModal();
  }

  function showDismantleResult({ count, rewards }) {
    // 魔晶石は当選した分だけ先頭に。強化石は★順でまとめる。
    const crystal = id => id.startsWith('rarity_crystal_')||id.startsWith('star_luck_')||id.startsWith('equipment_stone_')||id.startsWith('imprint_stone_');
    rewards.sort(([a], [b]) => Number(crystal(b)) - Number(crystal(a)) || a.localeCompare(b, 'ja', { numeric: true }));
    dialogContent('分解完了', [
      el('p', { class: 'dismantle-total' }, '装備', el('strong', {}, count), '個を分解しました'),
      el('strong', {}, '入手アイテム'),
      rewards.length ? el('ul', { class: 'dismantle-rewards' }, rewards.map(([id, qty]) => {
        const material = data.materials.get(id);
        return el('li', { class: crystal(id) ? 'dismantle-crystal' : '', 'data-material': id },
          materialIcon(material, id), el('span', {}, material?.name ?? id), el('b', {}, '+' + qty.toLocaleString('ja-JP')));
      })) : el('p', { class: 'ec-hint' }, '入手したアイテムはありません。'),
    ], el('button', { class: 'primary', onclick: () => dialog.close() }, '閉じる'));
    dialog.addEventListener('close', () => {
      deck.querySelector('[data-workshop-tab="dismantle"]')?.focus({ preventScroll: true });
    }, { once: true });
    queueMicrotask(() => { if (dialog.isConnected) dialog.showModal(); });
  }

  function bulkDismantlePanel() {
    const all = bulkDismantleTargets(data, g, { all: true });
    const starOf = (item) => Number(data.equipment.get(item.id)?.star ?? 1);
    const stars = [...new Set(all.map(starOf))].sort((a, b) => a - b);
    const rarityOrder = [...data.rarityTable.map(r => r.id), 'unique'];
    const rarities = [...new Set(all.map(item => gearRarity(item)))]
      .sort((a, b) => rarityOrder.indexOf(a) - rarityOrder.indexOf(b));
    const filter = {
      stars: (selection.bulkStars ?? []).filter(star => stars.includes(star)),
      rarities: (selection.bulkRarities ?? []).filter(id => rarities.includes(id)),
      includeEnhanced: Boolean(selection.bulkEnhanced),
    };
    const targets = bulkDismantleTargets(data, g, filter);
    const toggle = (key, value) => {
      const list = new Set(selection[key] ?? []);
      list.has(value) ? list.delete(value) : list.add(value);
      selection[key] = [...list]; bulkPanel = undefined; redraw();
    };
    const chip = (label, checked, onchange) => el('label', { class: 'bulk-chip' },
      el('input', { type: 'checkbox', checked, onchange }), label);
    const skippedEnhanced = filter.includeEnhanced ? 0
      : bulkDismantleTargets(data, g, { ...filter, includeEnhanced: true }).length - targets.length;
    const details = el('details', { class: 'bulk-dismantle', open: Boolean(selection.bulkOpen),
      ontoggle: (e) => { selection.bulkOpen = e.target.open; } },
      el('summary', {}, '条件を指定して分解'),
      el('fieldset', { class: 'bulk-group' }, el('legend', {}, '★'),
        stars.map(star => chip(`★${star}`, filter.stars.includes(star), () => toggle('bulkStars', star)))),
      el('fieldset', { class: 'bulk-group' }, el('legend', {}, 'レアリティ'),
        rarities.map(id => chip(gearRarityLabel(data, id), filter.rarities.includes(id), () => toggle('bulkRarities', id)))),
      chip('強化済み（+1以上）も含める', filter.includeEnhanced, (e) => { selection.bulkEnhanced = e.target.checked; bulkPanel = undefined; redraw(); }),
      el('p', {}, filter.stars.length && filter.rarities.length ? `対象 ${targets.length}個` : '★とレアリティを選んでください。'),
      skippedEnhanced > 0 ? el('p', { class: 'muted' }, `強化済みの${skippedEnhanced}個は除いています。`) : null,
      el('button', { disabled: !targets.length, 'aria-haspopup': 'dialog', onclick: () => confirmDismantle(targets, filter) },
        `${targets.length}個をまとめて分解`));
    return el('section', { class: 'panel small dismantle-panel' },
      el('strong', {}, 'まとめて分解'),
      el('p', { class: 'muted' }, '装備中・保護中の装備は残ります。一覧の絞り込み条件とは別に指定します。'),
      el('button', { class: 'dismantle-all', 'aria-haspopup': 'dialog', disabled: !all.length,
        onclick: () => confirmDismantle(all, { all: true }) }, `すべて分解（${all.length}個）`),
      all.length ? el('p', { class: 'small' }, '全ページ・全レアリティ（強化済みを含む）') : el('p', {}, '分解できる装備はありません。'),
      all.length ? details : null);
  }

  function gearOptions(item) {
    const inStorage = g.storage.gear.includes(item);
    const definition = definitionForInstance(data,item);
    const icon = equipmentIcon(definition, data);
    const salvage = inStorage ? bulkDismantleText(bulkDismantleYield(data, [item]), data) : null;
    const stats = Object.entries(item.affixes ?? {});
    const owner=g.party.find(m=>Object.values(m.equip??{}).some(gear=>gear?.uid===item.uid));
    const subject = owner ?? g;
    const fixedEffects = intrinsicEffectLines(data, definition, item, subject);
    const effectValue = (key, raw) => gearAffixValue(data, item, definition, owner ?? g, key, raw);
    const baseRows = equipmentBaseRows(data, subject, item);
    const upgrade = enhanceQuote(data, g, item);
    const resolveUpgrade = confirmedGear(item);
    const fixed = gearFixedEffects(data, item, definition, subject);
    const visibleGains = level => {
      const next = { ...item, enh:level };
      const nextBase = new Map(equipmentBaseRows(data, subject, next).map(row => [row.id, row.value]));
      const nextFixed = gearFixedEffects(data, next, definitionForInstance(data, next), subject);
      return [
        ...baseRows.filter(row => nextBase.get(row.id) > row.value)
          .map(row => `${row.label} ${row.value} → ${nextBase.get(row.id)}`),
        ...Object.entries(fixed).filter(([key, value]) => nextFixed[key] > value)
          .map(([key, value]) => `${effectLabel(data, key)} ${effectDisplay(data, key, value).amount} → ${effectDisplay(data, key, nextFixed[key]).amount}`),
      ];
    };
    const gains = upgrade?.row ? visibleGains(Number(upgrade.row.to_level)) : [];
    let laterGain;
    if(rarityFirstGear(item)&&upgrade?.row&&!gains.length){
      for(const {to_level} of data.enhanceRates){
        const level=Number(to_level);
        if(level<=Number(upgrade.row.to_level))continue;
        const changes=visibleGains(level);
        if(changes.length){laterGain={level,changes};break;}
      }
    }
    const stonePlan=upgrade?.stone?.star ? starStonePlan(g,upgrade.stone) : null;
    const stonePlanText=stonePlan ? materialPaymentText(data,stonePlan.payment) : '';
    const breakdown = stonePlanText;
    const substitute = stonePlan && Object.keys(stonePlan.payment).some(id => id !== upgrade.stone.id);
    const rarity = gearRarity(item);
    const rarityLabel = gearRarityLabel(data, rarity);
    const properties = [
      baseRows.length ? el('ul', { class: 'small' }, baseRows.map(row => el('li', {}, `${row.label} ${row.value}`))) : null,
      fixedEffects.length ? el('div', { class: 'small' }, fixedEffects) : null,
      el('p', { class: 'small' }, `エンチャント ${stats.length}個`, stats.length ? null : '：なし'),
      stats.length ? el('div', { class: 'small' }, stats.map(([key, raw]) => {
        const effect = effectDisplay(data, key, effectValue(key, raw), {v4:isAffixV4Gear(item)});
        const original = effectDisplay(data, key, raw, {v4:isAffixV4Gear(item)}).amount;
        const origin = item.affixOrigins?.[key];
        const prefix = item.craftRating || origin === 'common' ? '' : origin === 'unique' ? '固有 ' : '旧方式 ';
        return equipmentEffectLine(effect, {
          prefix, original: original !== effect.amount ? original : undefined,
          rating: equipmentAffixRating(data, definition, item, key),
        });
      })) : null,
      dropRefresh ? equipmentJobList(data,definition,g) : null,
    ];
    if (selection.tab === 'gear') return [
      el('header', { class: 'enhance-title' }, icon, el('strong', {}, definition.name),
        el('span', {}, `+${item.enh}${upgrade?.row ? ' → +' + upgrade.row.to_level : ''}`)),
      gains.length ? el('p', { class: 'small shop-gain' }, `次の強化　${gains.join(' ／ ')}`)
        : rarityFirstGear(item) && upgrade?.stone ? el('p',{class:'small muted'},laterGain
          ? `次に数値が上がる段階：+${laterGain.level}（${laterGain.changes.join(' ／ ')}）`
          : '強化上限までに表示値は上がりません。') : null,
      stonePlan ? [
        el('p', { class: 'small enhance-cost' }, el('strong', {}, `費用　${upgrade.price.toLocaleString('ja-JP')} G`),
          el('span', { class: 'muted' }, '成功率 100%')),
        el('p', { class: 'small enhance-material' }, el('span',{class:'gear-with-icon'}, materialIcon(data.materials.get(upgrade.stone.id),upgrade.stone.id), `${upgrade.stone.name} ×${upgrade.stone.count}`),
          el('span', { class: 'muted' }, `合算 ${stonePlan.available}個分`)),
        stonePlan.missing ? el('p', { class: 'error small' }, `強化石があと${stonePlan.missing}個分足りません。`) : null,
      ] : el('p', { class: 'small muted' }, upgrade?.reason ?? '強化上限 +10'),
      stonePlan && !stonePlan.missing
        ? el('p', { class: 'small' }, '消費内訳　' + breakdown) : null,
      stonePlan && upgrade.stone.star > 1
        ? el('a', { class: 'small', href: 'records.html?tab=settings' }, '素材の消費優先順位を設定') : null,
      upgrade?.stone && !upgrade.unlocked ? el('p', { class: 'small error' }, 'この工房での強化上限に達しています。')
        : upgrade?.stone && g.gold < upgrade.price ? el('p', { class: 'small error' }, `あと${upgrade.price - g.gold} G必要です。`) : null,
      btn('強化する', () => {
        if (substitute && !confirm(`下級素材を含め、${breakdown}を消費しますか？`)) return;
        act((game) => enhance(data, game, resolveUpgrade(game), rng(),
          { expectedStonePayment: stonePlan?.payment }));
      },
        !upgrade?.unlocked || !stonePlan || g.gold < upgrade.price || Boolean(stonePlan.missing)),
      el('details', { class: 'small enhance-properties' }, el('summary', {}, `装備詳細　★${definition.star}・${rarityLabel}`), properties,
        stonePlan && upgrade.stone.star > 1 ? el('p', {}, '強化石は3個で1つ上の★の1個分です。') : null),
    ];
    return [
      icon ? el('p', { class: 'gear-with-icon' },
        icon, el('span', {}, `${definition.name}${item.enh > 0 ? ` +${item.enh}` : ''}`)) : null,
      el('p', { class: 'small muted' }, rarityLabel),
      ...properties,
      selection.tab === 'dismantle' ? (inStorage && item.locked ? el('p',{class:'small muted'},'保護中の装備は分解できません。パーティーの所持品で保護を解除できます。')
        : inStorage ? [el('p', { class: 'small muted' }, '入手予定　', salvage || 'なし'),
          el('button', { 'aria-haspopup': 'dialog', onclick: () => confirmDismantle([item]) }, '分解する')] : el('p', { class: 'small muted' }, '装備中のアイテムは分解できません。分解する場合は装備を外してください。')) : null,
    ];
  }

  function confirmedGear(item) {
    const snapshot = JSON.stringify(item);
    return game => {
      const gear = currentGear(game, item.uid);
      if (JSON.stringify(gear) !== snapshot) throw Error('装備が変わりました。もう一度確認してください。');
      return gear;
    };
  }

  redraw();
  if (selection.dismantled) {
    showDismantleResult(selection.dismantled);
    delete selection.dismantled;
  }
  return deck;
}
