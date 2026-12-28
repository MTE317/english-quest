// Archived V3 UI for explicitly historical comparison tests only.
import { affixV4Active, isAffixV4Gear } from '../../js/affix-design-v4.js';
import { journeyTargetStar, levelTargetStar } from '../../js/destination-star.js';
import { ALCHEMY_CATEGORIES, ALCHEMY_TIERS, alchemyCategory, alchemyRangeLabel } from '../../js/alchemy-v2.js?v=step9-save-1';
import { exchangeMixedEssences } from '../legacy-town/essence-exchange.js?v=essence-refresh-1';
import { rarityFirstGear } from '../../js/rarity-first.js?v=ultimate-rarity-2';
import { enchantView } from './enchant-view.js?v=step9-debug-cleanup-1';
import { itemIcon, materialIcon } from '../../js/ui/item-icons.js?v=step9-debug-cleanup-1';
import { definitionForInstance } from '../../js/individual-equipment.js?v=gear12-1';
import { AFFIX_V2, usesAffixV2, affixV2Material, commonAffixV2Preview } from '../../js/affix-rulebook-v2.js?v=alchemy-loot-1';
import { storagePage, STORAGE_PAGE_SIZE } from '../../js/storage-list.js?v=gear12-1';
import { catalogPagination } from '../../js/ui/catalog-pagination.js?v=step9-debug-cleanup-1';
import { essenceWeight } from '../../js/essences.js?v=gear12-1';
import { essenceExchangeLimit, exchangeEssences, essenceExchangeCost, canExchangeEssence } from '../legacy-town/essence-exchange.js?v=essence-refresh-1';
import { el, render } from '../../js/dom.js?v=step9-debug-cleanup-1';
import { sectionTabs } from '../../js/ui/section-tabs.js?v=step9-debug-cleanup-1';
import { gearRarity, gearRarityLabel } from '../../js/equipment-scaling.js?v=rarity-release-1';
import { equipmentBaseRows } from '../../js/equipment-picker-model.js?v=step9-debug-cleanup-1';
import { weaponHands } from '../../js/dual-wield.js?v=dual-wield-1';
import { gearAffixValue, gearFixedEffects, SLOTS, SLOT_LABEL } from '../../js/character.js?v=step9-debug-cleanup-1';
import { itemShopView } from '../../js/ui/town-shops.js?v=step9-debug-cleanup-1';
import { brew, brewMaterials, brewManaReserve, canBrew, enhance, enhanceQuote, dismantle, dismantleMany, bulkDismantleTargets, bulkDismantleYield, dismantleRewardLines, bulkDismantleText, reroll, enchant, enchantDefinition, enchantFamilies, availableAlchemyRecipes } from './workshop.js?v=step9-debug-cleanup-1';
import { effectDisplay, effectLabel, describeEffect } from '../../js/equipment-effects.js?v=rarity-release-1';
import { equipmentAffixRating, equipmentEffectLine, equipmentJobList, intrinsicEffectLines } from '../../js/ui/equipment-effect-display.js?v=step9-debug-cleanup-1';
import { availableStones, starStonePlan, stoneFragmentId, STONE_STAGES, ENCHANT_POWDER_ID, enchantPowderCost } from '../../js/workshop-materials.js?v=step9-debug-cleanup-1';
import { numericEffect, rerollBlockReason, enchantCost } from '../../js/enchantment-roll.js?v=alchemy-loot-1';
import { armorIcon, equipmentIcon } from '../../js/ui/equipment-icons.js?v=step9-debug-cleanup-1';
import { portraitIcon } from '../../js/ui/portrait.js?v=step9-debug-cleanup-1';
import { uiIcon } from '../../js/ui/pixel-icons.js?v=step9-debug-cleanup-1';

const heading = (text) => el('h2', {}, text);
const btn = (text, onclick, disabled = false) => el('button', { onclick, disabled }, text);
const panel = (title, ...body) => el('details', { class: 'panel small' }, el('summary', {}, title), body);
const option = (label, value) => el('option', { value }, label);
const materialPaymentText = (data, materials) => Object.entries(materials)
  .map(([id, count]) => `${data.materials.get(id).name} ×${count}`).join('、');

function select(label, choices, onChange, state, className = '') {
  return el('label', { class: `small ${className}`.trim() }, label,
    el('select', { class: 'select', onchange: (e) => onChange(e.target.value) },
      choices.map(([id, name]) => el('option', { value: id, selected: state === id }, name))));
}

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

function brewCostRows(data, quote) {
  return [
    ...quote.rows.map(need => el('p', { class: 'small ' + (need.missing ? 'error' : '') },
      need.text + ' ×' + need.count + (need.payment ? '（合算 ' + need.available + '個分）' : '（所持 ' + need.available + '）'),
      need.missing ? ' あと' + need.missing + '個分' : '')),
    !quote.missing && quote.rows.some(row => row.payment || row.bandKind)
      ? el('p', { class: 'small' }, '消費内訳　' + materialPaymentText(data, quote.payment)) : null,
  ];
}

function alchemyV2View(data,g,act,selection){
  const recipes=availableAlchemyRecipes(data,g);
  const categories=ALCHEMY_CATEGORIES;
  if(!categories.some(([id])=>id===selection.alchemyCategory))selection.alchemyCategory='combat';

  // Keep native selects mounted while their change event is dispatched. Replacing
  // and focusing the select can reopen the picker on mobile.
  const categorySelect=el('select',{class:'select',onchange:e=>{
    selection.alchemyCategory=e.target.value;
    refreshStars();
    refreshList();
  }},categories.map(([id,name])=>el('option',{value:id,selected:id===selection.alchemyCategory},name)));
  const starSelect=el('select',{class:'select',onchange:e=>{
    selection.alchemyStar=Number(e.target.value);
    refreshList();
  }});
  const controls=el('div',{class:'row'},
    el('label',{class:'small brew-kind'},'用途 ',categorySelect),
    el('label',{class:'small brew-star'},'等級 ',starSelect));
  const grid=el('div',{class:'shop-grid workshop-grid',role:'group','aria-label':'選択する一覧'});
  const detail=el('section',{class:'shop-detail workshop-detail','aria-label':'選択した内容の詳細'});
  const deck=el('section',{},controls,el('div',{class:'shop-layout workshop-layout'},grid,detail));
  let rows=[],tiles=new Map();

  function refreshStars(){
    rows=recipes.filter(r=>alchemyCategory(data.items.get(r.result))===selection.alchemyCategory);
    const stars=[...new Set(rows.map(r=>data.items.get(r.result).alchemyV2.grade))].sort((a,b)=>a-b);
    if(!stars.includes(selection.alchemyStar))selection.alchemyStar=stars[0];
    render(starSelect,stars.map(s=>el('option',{value:String(s),selected:s===selection.alchemyStar},ALCHEMY_TIERS.find(t=>t.grade===s)?.name+'（'+alchemyRangeLabel(ALCHEMY_TIERS.find(t=>t.grade===s))+'）')));
    starSelect.disabled=stars.length===0;
  }

  function showRecipe(recipe){
    selection.brew=recipe?.id;
    for(const [id,tile] of tiles)tile.setAttribute('aria-pressed',String(id===selection.brew));
    const item=recipe&&data.items.get(recipe.result);
    if(!item){
      render(detail,el('p',{class:'muted'},'作れるレシピがありません。'));
      return;
    }
    const quote = brewMaterials(data, g, recipe);
    const band = item.alchemyV2;
    const journeyStar = journeyTargetStar(data, g);
    const preferred = journeyStar != null && journeyStar >= band.minStar && journeyStar <= band.maxStar
      ? journeyStar : Math.max(band.minStar, Math.min(band.maxStar, levelTargetStar(g)));
    const target = selection.brewReserveStar >= band.minStar && selection.brewReserveStar <= band.maxStar
      ? selection.brewReserveStar : preferred;
    const reserve = brewManaReserve(data, g, recipe, target, quote);
    // Only the details change on an item click. The grid, its scrollTop and
    // the clicked/focused button stay intact, including on narrow screens.
    render(detail,
      el('header',{},itemIcon(item),heading(item.name)),
      el('p',{class:'shop-description'},item.description),
      el('p',{class:'small muted'},alchemyRangeLabel(item.alchemyV2)),
      ...brewCostRows(data, quote),
      select('強化用魔素を確認する★ ', Array.from({length:band.maxStar-band.minStar+1},(_,i) =>
        [String(band.minStar+i),'★'+(band.minStar+i)]), value => {
        selection.brewReserveStar=Number(value); showRecipe(recipe);
        detail.querySelector('.brew-reserve select')?.focus({preventScroll:true});
      }, String(target), 'brew-reserve'),
      reserve ? el('p',{class:reserve.low?'equipment-warning small':'small',role:'status'},
        `調合後の★${reserve.targetStar}魔素換算：${reserve.available}個（強化用の推奨予備 ${reserve.recommended}個）`,
        reserve.low ? '。強化用魔素が不足する可能性があります。調合は可能です。' : '') : null,
      el('p',{class:'small'},'調合費：' +recipe.gold.toLocaleString()+' G（所持 '+g.gold.toLocaleString()+' G）'),
      el('p',{class:'small'},'完成 '+recipe.qty+'個 ／ 所持 '+(g.items[item.id]??0)+'個'),
      btn('調合する',()=>act(game=>brew(data,game,recipe,quote.payment)),!canBrew(data,g,recipe)));
  }

  function refreshList(){
    const filtered=rows.filter(r=>data.items.get(r.result).alchemyV2.grade===selection.alchemyStar);
    const recipe=filtered.find(r=>r.id===selection.brew)??filtered[0];
    tiles=new Map(filtered.map(r=>{
      const item=data.items.get(r.result),caption='所持 '+(g.items[r.result]??0)+'個';
      return [r.id,el('button',{type:'button',class:'shop-slot','data-workshop-item':r.id,
        'aria-pressed':String(r.id===recipe?.id),'aria-label':item.name+'、'+caption,
        onclick:()=>showRecipe(r)},
        el('span',{class:'shop-item-icon','aria-hidden':'true'},itemIcon(item)),
        el('span',{class:'shop-slot-name'},item.name),
        el('span',{class:'shop-slot-count'},caption))];
    }));
    render(grid,[...tiles.values()]);
    showRecipe(recipe);
  }
  refreshStars();
  refreshList();
  return deck;
}

function essenceServicesView(data, g, act) {
  const essences = [...(data.essenceDefs?.values() ?? [])];
  const owned = essences.filter(m => g.storage.materials[m.id] > 0);
  return el('section', {},
    mixedEssenceView(data,g,act,essences),
    essences.length && data.essences.exchangeCost ? essenceExchangeView(data, g, act, essences, owned) : null,
    heading('エッセンスの所持数'),
    ...owned.map(m => el('p', { class: 'small' }, m.name + ' ×' + g.storage.materials[m.id])),
    !owned.length ? el('p', { class: 'muted' }, 'まだエッセンスを持っていません。') : null);
}

function mixedEssenceView(data,g,act,essences){
  const deck=el('section',{class:'panel'});
  const available=essences.filter(m=>m.essenceGradeVersion===2);
  let grade=1,target='',payment={};
  function draw(){
    const candidates=available.filter(m=>m.essenceStage===grade);
    const sources=candidates.filter(m=>m.id!==target&&(g.storage.materials[m.id]??0)>0);
    const total=Object.values(payment).reduce((n,v)=>n+v,0);
    render(deck,heading('同等級の混合交換'),
      select('等級 ',[1,2,3,4,5].map(n=>[String(n),['Ⅰ','Ⅱ','Ⅲ','Ⅳ','Ⅴ'][n-1]]),v=>{grade=Number(v);target='';payment={};draw();},String(grade)),
      select('交換先 ',[['','選択'],...candidates.map(m=>[m.id,m.name])],v=>{target=v;payment={};draw();},target),
      target?el('div',{},sources.map(m=>el('div',{class:'row'},el('span',{},m.name+'（所持 '+g.storage.materials[m.id]+'）'),btn('−',()=>{payment[m.id]--;draw();},!(payment[m.id]>0)),el('span',{},String(payment[m.id]??0)),btn('+',()=>{payment[m.id]=(payment[m.id]??0)+1;draw();},total>=3||(payment[m.id]??0)>=g.storage.materials[m.id])))):null,
      el('p',{class:'small','aria-live':'polite'},'消費 '+total+' / 3 個'),
      btn('1個交換する',()=>act(game=>exchangeMixedEssences(data,game,{targetId:target,sources:Object.entries(payment).filter(([,count])=>count>0).map(([id,count])=>({id,count}))})),!target||total!==3));
  }
  draw();return deck;
}
function essenceExchangeView(data, g, act, essences, owned) {
  const cost = essenceExchangeCost(data);
  const sources = owned.filter(m => essenceExchangeLimit(data, g, m.id) > 0);
  const fields = el('div');
  const section = el('section', { class: 'panel' }, heading('エッセンス交換'),
    el('p', { class: 'small' }, data.balance?.loot_refresh?.active && data.balance.loot_refresh.essenceRefresh?.enabled ? `同じ種類のエッセンス${cost}個を、同じ段階の別系統、または新等級の同系統1段上のエッセンス1個に交換できます（旧等級は同段階のみ）。無料。` : `同じ種類のエッセンス${cost}個を、同じ段階の別のエッセンス1個に交換できます。無料。`),
    fields);
  if (!sources.length) {
    render(fields, el('p', { class: 'small muted' }, `同じ種類のエッセンスが${cost}個以上必要です。`));
    return section;
  }

  const sourceChoices = sources.map(m => [m.id, `${m.name}（所持 ${g.storage.materials[m.id]}個）`]);
  function draw(sourceId, focusSource = false) {
    const source = data.essenceDefs.get(sourceId);
    const max = essenceExchangeLimit(data, g, sourceId);
    const targets = essences.filter(m => canExchangeEssence(data,source,m));
    const targetChoices = [['', '選んでください'], ...targets.map(m =>
      [m.id, `${m.name}（所持 ${g.storage.materials[m.id] ?? 0}個）`])];
    const preview = el('p', { class: 'small', 'aria-live': 'polite' });
    let targetId = '', count = 1;
    const exchange = btn('交換する', () => {
      if (confirm(`${preview.textContent}。この内容で交換しますか？`)) {
        act(game => exchangeEssences(data, game, { sourceId, targetId, count }));
      }
    }, true);

    function updatePreview() {
      const target = data.essenceDefs.get(targetId);
      const validCount = Number.isSafeInteger(count) && count >= 1 && count <= max;
      exchange.disabled = !target || !validCount;
      render(preview, !target ? '交換先を選んでください。'
        : !validCount ? `獲得数は1〜${max}個で入力してください。`
          : `消費 ${source.name} ×${count * cost} ／ 獲得 ${target.name} ×${count}`);
    }

    const sourceField = select('交換元', sourceChoices, id => draw(id, true), sourceId);
    render(fields, sourceField,
      select('交換先', targetChoices, id => { targetId = id; updatePreview(); }, targetId),
      el('label', { class: 'small' }, `獲得数（最大 ${max}個）`,
        el('input', { class: 'select', type: 'number', min: 1, max, step: 1, value: 1,
          oninput: e => { count = Number(e.target.value); updatePreview(); } })),
      preview, exchange);
    updatePreview();
    if (focusSource) sourceField.querySelector('select')?.focus({ preventScroll: true });
  }

  draw(sources[0].id);
  return section;
}

export function itemShopWithWorkbench(data, game, selection, act) {
  const tabs = [['shop','道具屋'], ...(!affixV4Active(data)?[['alchemy','調合台']]:[]),
    ['essence','エッセンス交換']];
  const deck = el('section', { class: 'shop-view item-shop-services', 'aria-label': '道具屋の施設' });
  const isTrade = mode => mode === 'buy' || mode === 'sell';
  // Keep the previous trade mode, selected item, category and page when visiting another service.
  const trade = selection.trade ??= {};
  if (!isTrade(trade.mode) && isTrade(selection.mode)) trade.mode = selection.mode;
  trade.mode = isTrade(trade.mode) ? trade.mode : 'buy';
  const current = () => tabs.some(([id]) => id === selection.mode) ? selection.mode : 'shop';
  function draw(focus = false) {
    const active = current();
    const choose = id => {
      selection.mode = id === 'shop' ? trade.mode : id;
      draw(true);
    };
    const content = active === 'shop' ? itemShopView(data, game, trade, act)
      : active === 'alchemy' ? alchemyV2View(data, game, act, selection)
      : essenceServicesView(data, game, act);
      render(deck, sectionTabs({ id:'item-shop-tab', label:'道具屋の施設', tabs, active,
      panelId:'item-shop-content', onSelect:choose }),
      el('section', { id:'item-shop-content', role:'tabpanel', 'aria-labelledby':'item-shop-tab-'+active,
        class:'item-shop-service-content' }, content));
    if (focus) deck.querySelector('#item-shop-tab-'+active)?.focus({preventScroll:true});
  }
  draw();
  return deck;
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
  const usesPicker = () => ['gear', 'enchant'].includes(selection.tab);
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
      el('section', { class: 'shop-detail workshop-detail', id: 'enhance-detail', 'aria-label': selection.tab === 'gear' ? '強化内容' : 'エンチャント内容' },
        gear ? gearOptions(gear) : '対象の装備がありません。'));
  }

  function redraw(focusPage) {
    const tabs = [ ['gear', '装備強化'], ...(!affixV4Active(data)?[['enchant', 'エンチャント']]:[]), ['dismantle', '分解']];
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
    if (picker?.member) {
      render(deck, switcher, picker.controls, equippedGearView(picker));
      return;
    }
    const entries = picker ? g.storage.gear.map(item => ({ item })) : (gearList ??= gearEntries());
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
    render(deck, switcher, picker?.controls, selection.tab === 'dismantle' ? [bulkPanel, dialog] : null,
      page.pages > 1 ? el('p', { class: 'small muted', 'aria-live': 'polite' },
        `全${entries.length}件 ／ ${page.start + 1}〜${page.end}件`) : null,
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
      gear ? gearOptions(gear) : [], '対象の装備がありません。'));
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
    const crystal = id => id.startsWith('rarity_crystal_')||id.startsWith('star_luck_crystal_');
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
      el('p', { class: 'muted' }, '装備中・保護中の装備は残ります。'),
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
    if (selection.tab === 'enchant' && rarityFirstGear(item)) {
      return enchantView({ data, game: g, item, act, rng, selection, resolve: confirmedGear(item), gearEntries,
        details: el('details', { class: 'small enhance-properties' }, el('summary', {}, '装備詳細'),
          baseRows.map(row => el('p', {}, row.label + ' ' + row.value)), fixedEffects, equipmentJobList(data, definition, g)) });
    }
    const upgrade = enhanceQuote(data, g, item);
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
    const mana = upgrade?.mana;
    const manaText = mana ? materialPaymentText(data, mana.payment) : '';
    const breakdown = [stonePlanText, manaText].filter(Boolean).join('、');
    const substitute = (stonePlan && Object.keys(stonePlan.payment).some(id => id !== upgrade.stone.id))
      || (mana && Object.keys(mana.payment).some(id => id !== mana.id));
    const basic = upgrade?.basicMaterials;
    let basicPayment = basic?.options[0];
    const paymentText = el('p', { class: 'small' }, basicPayment
      ? `成功時に消費：${materialPaymentText(data, basicPayment.materials)}` : null);
    const basicMaterialName = dropRefresh ? '魔素' : '基本素材';
    const basicMaterials = basic ? el('div', { class: 'small' },
      el('p', {}, `★${basic.star}の${basicMaterialName} ${basic.count}個（所持${basic.owned}個）`,
        basic.star > 1 ? ` ／ ★${basic.star - 1}の${basicMaterialName}2個で1個分を代用（所持${basic.lowerOwned}個）` : null),
      basic.options.length > 1 ? el('label', {}, '使う' + basicMaterialName + ' ',
        el('select', { onchange: event => {
          basicPayment = basic.options[Number(event.target.value)];
          render(paymentText, `成功時に消費：${materialPaymentText(data, basicPayment.materials)}`);
        } }, basic.options.map(({ sameCount, lowerCount }, i) => option([
          sameCount ? `★${basic.star} ×${sameCount}` : null,
          lowerCount ? `★${basic.star - 1} ×${lowerCount}` : null,
        ].filter(Boolean).join(' ＋ '), i)))) : null,
      basicPayment ? paymentText : el('p', { class: 'error' }, `強化に必要な${basicMaterialName}が足りません。`)) : null;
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
        el('p', { class: 'small enhance-material' }, `${upgrade.stone.name} ×${upgrade.stone.count}`,
          el('span', { class: 'muted' }, `合算 ${stonePlan.available}個分`)),
        stonePlan.missing ? el('p', { class: 'error small' }, `強化石があと${stonePlan.missing}個分足りません。`) : null,
      ] : upgrade?.stone ? el('p', { class: 'small muted' }, (() => {
        const stone = upgrade.stone;
        return `+${item.enh + 1}：${upgrade.price} G・成功率${Math.round(upgrade.odds * 100)}% ／ ${stone.name} ${availableStones(g, stone)}/${stone.count}個分（石${g.storage.materials[stone.id] ?? 0}個・欠片${g.storage.materials[stoneFragmentId(STONE_STAGES.findIndex(row => row.id === stone.id) + 1)] ?? 0}個、欠片3個＝石1個）`;
      })()) : el('p', { class: 'small muted' }, upgrade?.reason ?? '強化上限 +10'),
      mana ? el('p', { class: 'small enhance-material' }, `魔素 ★${mana.star} ×${mana.count}`,
        el('span', { class: mana.missing ? 'error' : 'muted' },
          `合算 ${mana.available}個分` + (mana.missing ? `・あと${mana.missing}個分` : ''))) : null,
      stonePlan && !stonePlan.missing && !mana?.missing
        ? el('p', { class: 'small' }, '消費内訳　' + breakdown) : null,
      stonePlan && upgrade.stone.star > 1
        ? el('a', { class: 'small', href: 'records.html?tab=settings' }, '素材の消費優先順位を設定') : null,
      basicMaterials,
      upgrade?.stone && !upgrade.unlocked ? el('p', { class: 'small error' }, 'この工房での強化上限に達しています。')
        : upgrade?.stone && g.gold < upgrade.price ? el('p', { class: 'small error' }, `あと${upgrade.price - g.gold} G必要です。`) : null,
      btn('強化する', () => {
        if (substitute && !confirm(`下級素材を含め、${breakdown}を消費しますか？`)) return;
        act((game) => enhance(data, game, currentGear(game, item.uid), rng(),
          { lowerBasicCount: basicPayment?.lowerCount, expectedStonePayment: stonePlan?.payment, expectedManaPayment: mana?.payment }));
      },
        !upgrade?.unlocked || g.gold < upgrade.price || (stonePlan?.available ?? availableStones(g, upgrade.stone)) < upgrade.stone.count
        || Boolean(mana?.missing) || Boolean(basic && !basicPayment)),
      el('details', { class: 'small enhance-properties' }, el('summary', {}, `装備詳細　★${definition.star}・${rarityLabel}`), properties,
        stonePlan && upgrade.stone.star > 1 ? el('p', {}, '強化石は3個、魔素は5個で1つ上の★の1個分です。') : null,
        mana ? el('p', {}, '使用した魔素は分解しても戻りません。') : null),
    ];
    const hasNumber=key=>item.effectSchema===AFFIX_V2
      ? data.affixV2?.registry.get(key)?.numeric===true:numericEffect(key);
    const price = enchantCost(data, definition, 'value');
    const powder = enchantPowderCost(data, 'value');
    const affordable = g.gold >= price && (g.storage.materials[ENCHANT_POWDER_ID] ?? 0) >= powder;
    return [
      icon ? el('p', { class: 'gear-with-icon' },
        icon, el('span', {}, `${definition.name}${item.enh > 0 ? ` +${item.enh}` : ''}`)) : null,
      el('p', { class: 'small muted' }, rarityLabel),
      ...properties,
      selection.tab === 'dismantle' ? (inStorage && item.locked ? el('p',{class:'small muted'},'保護中の装備は分解できません。パーティーの所持品で保護を解除できます。')
        : inStorage ? [el('p', { class: 'small muted' }, '入手予定　', salvage || 'なし'),
          el('button', { 'aria-haspopup': 'dialog', onclick: () => confirmDismantle([item]) }, '分解する')] : el('p', { class: 'small muted' }, '装備中のアイテムは分解できません。分解する場合は装備を外してください。')) : null,
      ...(selection.tab === 'enchant' ? [
      enchantForm(item, enchantDefinition(data, item) ?? definition),
      stats.some(([key]) => hasNumber(key)) ? panel('② 数値だけ再抽選',
        el('p', { class: 'small muted' }, `選んだ効果の種類は変わりません。${price} G・粉${powder}個。数値が下がることもあります。`),
        stats.filter(([key]) => hasNumber(key)).map(([key, value]) => {
          const reason = rerollBlockReason(data, definition, item, key);
          const effective = describeEffect(data, key, effectValue(key, value));
          const original = effectDisplay(data, key, value).amount;
          const description = effective + (effective !== describeEffect(data, key, value) ? `（元の数値 ${original}）` : '');
          return el('div', {},
            btn(`${description} の数値を引き直す`,
              () => act(game => reroll(data, game, currentGear(game, item.uid), key, rng())), !affordable || Boolean(reason)),
            reason ? el('p', { class: 'small muted' }, reason) : null);
        })) : null,
      ] : []),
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

  // 旧セーブの制作・旧抽選方式の装備には当時の候補と再評価のルールを残す。
  function enchantForm(item, def) {
    const craftSlots = item.craftRating ? Object.keys(item.affixes ?? {}).length : undefined;
    if (craftSlots === 0) return panel('① 全再付与', el('p', { class: 'small muted' }, 'エンチャントが0枠のため、全再付与できません。'));
    const modern=usesAffixV2(data);
    if(modern&&def.affixV2Unavailable)return panel('① 全再付与',el('p',{class:'small muted'},'旧装備の効果を保持するため、全再付与はできません。'));
    if(modern&&!item.craftRating&&(item.rarity==='unique'||item.crafted||def.unique||def.recipeId)&&!def.uniquePool)
      return panel('① 全再付与',el('p',{class:'small muted'},'この装備の固有候補は準備中です。既存効果は保持されます。'));
    const mats = [...data.materials.values()].filter(m =>
      g.storage.materials[m.id] > 0 && (!dropRefresh || data.essenceDefs?.has(m.id)) &&
      enchantFamilies(data, def, m).length);
    const materialSelect = el('select', { class: 'select' },
      option('追加しない（全候補から抽選）', ''), mats.map((m) => option(`${m.name}（所持${g.storage.materials[m.id]}個）`, m.id)));
    const price = enchantCost(data, def);
    const powder = enchantPowderCost(data);
    const preview = el('p', { class: 'small muted' });
    const resolve = confirmedGear(item);
    const insufficient = g.gold < price || (g.storage.materials[ENCHANT_POWDER_ID] ?? 0) < powder;
    const submit = btn('すべて再抽選する', () => {
      const id = materialSelect.value;
      act(game => enchant(data, game, resolve(game), id, rng()));
    }, insufficient);
    const showPreview = () => {
      const material = data.materials.get(materialSelect.value);
      const preferred = material ? enchantFamilies(data, def, material) : [];
      const count = 1;
      const shortage = material && (g.storage.materials[material.id] ?? 0) < count;
      submit.disabled = insufficient ||
        Boolean(shortage || (material && !preferred.length));
      // Show the newly available proc and MND before the list truncates at five effects.
      // Display order is independent of the actual weighted roll.
      const preferredDisplay = [
        ...preferred.filter(id => id.startsWith('STATUS_ON_HIT:')),
        ...preferred.filter(id => id === 'MND'),
        ...preferred.filter(id => id !== 'MND' && !id.startsWith('STATUS_ON_HIT:')),
      ];
      const guide=modern?affixV2Material(data,def,material):null;
      const probabilities=modern&&(item.craftRating||!def.uniquePool&&!item.crafted)?commonAffixV2Preview(data,def,material):[];
      const relevant=probabilities.filter(row=>!material||row.preferred).sort((a,b)=>b.probability-a.probability).slice(0,5);
      const direction=guide?.priority?'最初の有効枠だけ65%で優先。残りは通常抽選'
        : `抽選重み${guide?.weight??essenceWeight(data, def, material)}倍・確定ではありません`;
      render(preview,
        `① 全再付与：${price} G・エンチャント粉 ${g.storage.materials[ENCHANT_POWDER_ID] ?? 0}/${powder}個。${item.craftRating ? `現在の${craftSlots}枠の効果をすべて引き直し、レアリティを再判定します。`
          : (modern ? '固定相性を除いた抽選効果' : '現在の効果') + 'は消え、個数も引き直します。'}`,
        material ? el('span', {}, ` ${material.name}を${count}個消費。${shortage ? '所持数が足りません。' : ''}`) : null,
        preferred.length ? el('span', {}, ` ${material.name}で出やすい効果：${preferredDisplay.slice(0, 5)
          .map((id) => effectLabel(data, id)).join('、')}${preferred.length > 5 ? ` ほか${preferred.length - 5}種` : ''}（${direction}）`) : null,
        relevant.length ? el('span', {}, ` 共通効果が1枠以上ある場合の初回：${relevant.map(row=>`${effectLabel(data,row.id)} ${(row.probability*100).toFixed(1)}%`).join('、')}`) : null);
    };
    materialSelect.addEventListener('change', showPreview);
    showPreview();
    return panel('① 全再付与',
      el('label', {}, dropRefresh ? '追加エッセンス（任意）' : '追加エッセンス／レア・ボス素材（任意・1個）', materialSelect),
      preview, submit);
  }

  redraw();
  if (selection.dismantled) {
    showDismantleResult(selection.dismantled);
    delete selection.dismantled;
  }
  return deck;
}
