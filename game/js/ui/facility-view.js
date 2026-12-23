import { jobSpecialtyView } from './job-specialties-view.js?v=affix-transfer-1';
import { MANA_RATIO, manaExchangeStars, exchangeMana } from '../mana.js?v=gear12-1';
import { manaMaterialId } from '../drop-refresh-materials.js?v=gear12-1';
import { ALCHEMY_CATEGORIES, alchemyCategory } from '../alchemy-v2.js?v=gear12-1';
import { exchangeMixedEssences } from '../essence-exchange.js?v=essence-refresh-1';
import { rarityFirstGear, RARITY_FIRST_IDS } from '../rarity-first.js?v=ultimate-rarity-2';
import { QUALITY_CRYSTALS, PROMOTION_CRYSTAL_ID, TRANSFER_CRYSTAL_ID, AFFIX_TRANSFER_GOLD } from '../rarity-items.js?v=affix-transfer-1';
import { facilityLevel, rankForFacilityLevel } from '../facilities.js';
import { availableJobs } from '../growth.js?v=gear12-1';
import { basicMaterialLabel, basicMaterialPayment } from '../basic-materials.js?v=rarity-release-1';
import { itemIcon } from './item-icons.js?v=affix-transfer-1';
import { armorAcquisitionDefinition, definitionForInstance, effectiveAlchemyRecipe, individualDefinition, usesIndividualEquipment } from '../individual-equipment.js?v=gear12-1';
import { AFFIX_V2, usesAffixV2, affixV2Material, focusCandidates, commonAffixV2Preview } from '../affix-rulebook-v2.js?v=enchant-b-1';
import { storagePage, STORAGE_PAGE_SIZE } from '../storage-list.js?v=gear12-1';
import { catalogPagination } from './catalog-pagination.js?v=inventory-transactions-1';
import { conversionPreview, convertMaterials, genericCraftNeed, essenceWeight } from '../essences.js?v=gear12-1';
import { essenceExchangeLimit, exchangeEssences, essenceExchangeCost, canExchangeEssence } from '../essence-exchange.js?v=essence-refresh-1';
import { parseMaterialNeed, matchesNeed } from '../town.js?v=gear12-1';
import { el, render } from '../dom.js?v=skill-growth-2';
import { sectionTabs } from './section-tabs.js?v=facility-tabs-1';
import { gearRarity, gearRarityLabel } from '../equipment-scaling.js?v=rarity-release-1';
import { knownCraftMaterialSources } from '../craft-material-sources.js?v=gear12-1';
import { isRecipeUnlocked } from '../recipe-unlocks.js?v=gear12-1';
import { equipmentBaseRows } from '../equipment-picker-model.js?v=gear12-1';
import { weaponHands } from '../dual-wield.js?v=dual-wield-1';
import { gearAffixValue, gearFixedEffects, makeGear, SLOTS, SLOT_LABEL } from '../character.js?v=gear12-1';
import { equipmentDetails, itemShopView } from './town-shops.js?v=gear12-1';
import { parseAmounts } from '../csv.js?v=skill-growth-2';
import { craft, brew, craftAccess, craftNeeds, craftGearStats, canCraft, canBrew, enhance, enhanceQuote, dismantle, dismantleMany, bulkDismantleTargets, bulkDismantleYield, bulkDismantleText, reroll, enchant, reforge, reforgeQuote, reenchantSlot, singleSlotOptions, enchantDefinition, enchantFamilies, availableAlchemyRecipes, qualityCrystalBlockReason, promotionQuote, promoteGearRarity, transferSourceBlockReason, transferableAffixKeys, affixTransferOptions, affixTransferQuote, transferAffix } from '../workshop.js?v=enchant-b-1';
import { goldJobCandidates, goldJobUnlockActive, goldJobUnlockFee, unlockJob, jobDiscoveryProgress, offeringRevealed, rankJobCandidates, rankJobOffering, rankJobOfferingQuote } from '../temple.js?v=town-recovery-1';
import { effectDisplay, effectLabel, describeEffect } from '../equipment-effects.js?v=rarity-release-1';
import { equipmentAffixRating, equipmentEffectLine, equipmentJobList, intrinsicEffectLines } from './equipment-effect-display.js?v=gear12-1';
import { availableStones, starStonePlan, stoneFragmentId, STONE_STAGES, ENCHANT_POWDER_ID, enchantPowderCost } from '../workshop-materials.js?v=gear12-1';
import { uniqueCandidates, numericEffect, rerollBlockReason, enchantCost, facilityValueMul } from '../enchantment-roll.js?v=enchant-b-1';
import { armorIcon, equipmentIcon } from './equipment-icons.js?v=affix-transfer-1';
import { portraitIcon } from './portrait.js?v=skill-growth-2';
import { uiIcon } from './pixel-icons.js?v=skill-growth-2';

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
    entries.map(entry => entry === null ? el('button', {
      type: 'button', class: 'shop-slot', disabled: true, 'aria-label': '未解放のレシピ',
    }, el('span', { class: 'shop-item-icon', 'aria-hidden': 'true' }, '？')) : el('button', {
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

function recipePagination(page, goto) {
  if (!page || page.pages <= 1) return null;
  const atStart = page.page === 0;
  const atEnd = page.page === page.pages - 1;
  const button = (id, icon, label, target, disabled) => el('button', {
    type: 'button', 'data-catalog-page': id, 'aria-label': label, title: label, disabled,
    onclick: () => goto(target, id),
  }, icon);
  return el('nav', { class: 'workshop-recipe-pagination', 'aria-label': '工房のレシピページ' },
    button('first', '⇤', '最初のページへ', 0, atStart),
    button('prev', '←', '前のページへ', page.page - 1, atStart),
    el('span', { 'aria-live': 'polite' }, `${page.page + 1} / ${page.pages}`),
    button('next', '→', '次のページへ', page.page + 1, atEnd),
    button('last', '⇥', '最後のページへ', page.pages - 1, atEnd));
}

function alchemyV2View(data,g,act,selection){
  const recipes=availableAlchemyRecipes(data,g);
  const categories=ALCHEMY_CATEGORIES;
  if(!categories.some(([id])=>id===selection.alchemyCategory))selection.alchemyCategory='buff';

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
    el('label',{class:'small brew-kind'},'分類 ',categorySelect),
    el('label',{class:'small brew-star'},'★ ',starSelect));
  const grid=el('div',{class:'shop-grid workshop-grid',role:'group','aria-label':'選択する一覧'});
  const detail=el('section',{class:'shop-detail workshop-detail','aria-label':'選択した内容の詳細'});
  const deck=el('section',{},controls,el('div',{class:'shop-layout workshop-layout'},grid,detail));
  let rows=[],tiles=new Map();

  function refreshStars(){
    rows=recipes.filter(r=>alchemyCategory(data.items.get(r.result))===selection.alchemyCategory);
    const stars=[...new Set(rows.map(r=>data.items.get(r.result).alchemyV2.star))].sort((a,b)=>a-b);
    if(!stars.includes(selection.alchemyStar))selection.alchemyStar=stars[0];
    render(starSelect,stars.map(s=>el('option',{value:String(s),selected:s===selection.alchemyStar},'★'+s)));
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
    // Only the details change on an item click. The grid, its scrollTop and
    // the clicked/focused button stay intact, including on narrow screens.
    render(detail,
      el('header',{},itemIcon(item),heading(item.name)),
      el('p',{class:'shop-description'},item.description),
      item.effect==='alchemy_attack'?el('p',{class:'small muted'},'基礎威力：'+item.value):null,
      ...parseMaterialNeed(data,recipe.materials).map(need=>{
        const stock=Object.entries(g.storage.materials).filter(([id])=>matchesNeed(data,id,need)).reduce((n,[,count])=>n+count,0);
        return el('p',{class:'small '+(stock<need.count?'error':'')},need.text+' ×'+need.count+'（所持 '+stock+'）');
      }),
      el('p',{class:'small'},'調合費：'+recipe.gold.toLocaleString()+' G（所持 '+g.gold.toLocaleString()+' G）'),
      el('p',{class:'small'},'完成 '+recipe.qty+'個 ／ 所持 '+(g.items[item.id]??0)+'個'),
      btn('調合する',()=>act(game=>brew(data,game,recipe)),!canBrew(data,g,recipe)));
  }

  function refreshList(){
    const filtered=rows.filter(r=>data.items.get(r.result).alchemyV2.star===selection.alchemyStar);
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

function alchemyView(data, g, act, selection) {
  if(data.balance?.alchemy_v2?.enabled)return alchemyV2View(data,g,act,selection);
  const allRecipes = availableAlchemyRecipes(data, g);
  const dropRefresh = data.balance?.loot_refresh?.active === true;
  const deck = el('section');
  const stars = dropRefresh ? [...new Set(allRecipes.flatMap(recipe => {
    const incense = data.items.get(recipe.result)?.dropIncense;
    return incense ? [incense.star] : [];
  }))].sort((a,b)=>a-b) : [];
  function draw() {
    const incenseOnly = stars.length && selection.brewKind === 'incense';
    const star = stars.includes(selection.brewStar) ? selection.brewStar : stars[0];
    const alchemy = dropRefresh ? allRecipes.filter(recipe => {
      const incense = data.items.get(recipe.result)?.dropIncense;
      return incenseOnly ? incense?.star === star : !incense;
    }) : allRecipes;
    const filters = stars.length ? el('div', { class:'row' },
      select('調合の種類 ', [['item', '道具'], ['incense', '探索香']], value => {
        selection.brewKind = value;
        draw();
        deck.querySelector('.brew-kind select')?.focus({preventScroll:true});
      }, incenseOnly ? 'incense' : 'item', 'brew-kind'),
      incenseOnly ? select('探索香の★ ', stars.map(value=>[String(value), '★'+value]), value => {
        selection.brewStar = Number(value);
        draw();
        deck.querySelector('.brew-star select')?.focus({preventScroll:true});
      }, String(star), 'brew-star') : null) : null;
    const recipe = effectiveAlchemyRecipe(data, alchemy.find(r => r.id === selection.brew) ?? alchemy[0]);
    selection.brew = recipe?.id;
    const item = recipe ? data.items.get(recipe.result) : null;
    render(deck, filters, workshopCatalog(alchemy.map(r => ({
      id: r.id, name: data.items.get(r.result)?.name ?? r.result,
      caption: `完成 ${r.qty}個`, icon: () => itemIcon(data.items.get(r.result)),
    })), recipe?.id, id => { selection.brew = id; draw(); focusSelectedRecipe(deck); }, recipe ? [
      el('header', {}, itemIcon(item), heading(item?.name ?? recipe.result)),
      item?.description ? el('p', { class: 'shop-description' }, item.description) : null,
      el('p', { class: 'small' }, `調合費：${recipe.gold} G（所持：${g.gold} G）`),
      ...parseMaterialNeed(data, recipe.materials).map(need => el('p', { class: 'small muted' },
        need.text + ' ×' + need.count + '（所持：' + Object.entries(g.storage.materials)
          .filter(([id]) => matchesNeed(data, id, need)).reduce((n, [, count]) => n + count, 0) + '）')),
      el('p', { class: 'small' }, `完成 ${recipe.qty}個 ／ 所持 ${g.items[recipe.result] ?? 0}個`),
      btn('調合する', () => act(game => brew(data, game, recipe)), !canBrew(data, g, recipe)),
    ] : [], '作れるレシピがありません。'));
  }
  draw();
  return deck;
}

function materialConversionView(data, g, act) {
  const groups = conversionPreview(data, g);
  const reserved = groups.flatMap(group => group.sources).filter(source => source.reserved > 0);
  const essences = [...(data.essenceDefs?.values() ?? [])];
  const owned = essences.filter(m => g.storage.materials[m.id] > 0);
  return el('section', {},
    data.monsterMaterialDrops ? null : el('section', {},
    heading('通常素材をエッセンスに変換'),
    el('p', { class: 'small' }, '同じ種類・段階に変わる通常素材を合算し、5個で1個に変換します。無料。端数は素材のまま残ります。'),
    el('p', { class: 'small muted' }, '通常素材を変換できます。レア・ボス素材は変換しません。'),
    reserved.length ? el('details', { class: 'small' },
      el('summary', {}, '装備の制作に使う素材を取り置きします'),
      el('ul', {}, reserved.map(source => el('li', {}, source.name + ' ×' + source.reserved)))) : null,
    btn('一括変換', () => act(game => convertMaterials(data, game, {})), !groups.some(row => row.output)),
    !groups.length ? el('p', { class: 'muted' }, '変換できる通常素材をまだ持っていません。冒険で素材を持ち帰ってください。') : null),
    data.balance?.alchemy_v2?.enabled ? mixedEssenceView(data,g,act,essences) : null,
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

function manaExchangeView(data, game, selection, act, stars) {
  const owned = star => game.storage.materials[manaMaterialId(star)] ?? 0;
  const star = stars.includes(selection.manaStar) ? selection.manaStar
    : stars.find(s => owned(s) >= MANA_RATIO) ?? stars[0];
  const max = Math.floor(owned(star) / MANA_RATIO);
  const field = el('input', { type:'number', inputmode:'numeric', min:1, max, step:1,
    value:max ? 1 : '', disabled:!max, class:'select' });
  const preview = el('p', { class:'small', 'aria-live':'polite' });
  const submit = btn('交換する', () => {
    const amount = Number(field.value);
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > max) return;
    if (!confirm(`★${star}の魔素${amount * MANA_RATIO}個を★${star+1}の魔素${amount}個に交換しますか？ 元には戻せません。`)) return;
    selection.manaStar = star;
    act(g => exchangeMana(data, g, star, amount));
  });
  function update() {
    const amount = Number(field.value);
    submit.disabled = !Number.isSafeInteger(amount) || amount < 1 || amount > max;
    render(preview, !max ? `交換には★${star}の魔素があと${MANA_RATIO - owned(star)}個必要です。`
      : submit.disabled ? `1〜${max}の整数を入力してください。`
      : `★${star}　${owned(star)} → ${owned(star) - amount * MANA_RATIO}個　／　★${star+1}　${owned(star+1)} → ${owned(star+1) + amount}個`);
  }
  field.addEventListener('input', update);
  update();
  const card = el('section', { class:'panel mana-exchange' });
  const change = value => {
    selection.manaStar = Number(value);
    const next = manaExchangeView(data, game, selection, act, stars);
    card.replaceWith(next);
    next.querySelector('select')?.focus({preventScroll:true});
  };
  render(card, heading('魔素交換'),
    el('p', {class:'small'}, `魔素${MANA_RATIO}個で1つ上の★の魔素1個に交換できます。無料・逆交換不可。`),
    select('交換元 ', stars.map(s => [s, `★${s} → ★${s+1}（所持${owned(s)}個）`]), change, star),
    el('div', {class:'row'}, el('label', {class:'small'}, `受け取る★${star+1}の個数 `, field),
      btn('最大', () => { field.value = String(max); update(); }, !max)),
    preview, submit);
  return card;
}

export function itemShopWithWorkbench(data, game, selection, act) {
  const tabs = [['shop','道具屋'], ['alchemy','調合台'],
    ['essence','エッセンス交換']];
  const stars = manaExchangeStars(data);
  if (stars.length) tabs.push(['mana','魔素交換']);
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
      : active === 'alchemy' ? alchemyView(data, game, act, selection)
      : active === 'mana' ? manaExchangeView(data, game, selection, act, stars)
      : materialConversionView(data, game, act);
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
  let lockedRecipes = 0;
  const craftEntries = dropRefresh ? [] : [...data.equipment.values()].flatMap(def => {
    const access = craftAccess(data, def);
    if (!access) return [];
    if (isRecipeUnlocked(data, g, def.id)) return [{ def, ...access }];
    lockedRecipes += 1;
    return [];
  });
  const gearEntries = () => [
    ...g.storage.gear.map(item => ({ item, location: '所持品' })),
    ...g.party.flatMap(member => Object.values(member.equip ?? {}).filter(Boolean)
      .map(item => ({ item, location: `${member.name}：装備中` }))),
  ];
  let gearList, bulkPanel;
  // 取引は別のセーブコピー上で行う。表示用の個体を直接変更しない。
  const currentGear = (game, uid) => {
    const equipped = (game.party ?? []).flatMap(member => Object.values(member.equip ?? {}));
    const matches = [...game.storage.gear.filter(item => item.uid === uid), ...equipped.filter(item => item?.uid === uid)];
    if (matches.length !== 1) throw new Error('対象の装備を特定できません。選び直してください。');
    return matches[0];
  };
  const deck = el('section', { class: 'workshop-view' });
  const gated = Boolean(data.recipeUnlocks);
  const armorSlots = ['head', 'body', 'arm'];
  const armorCategory = (slot, weight) => `${slot}:${weight}`;
  const categoryOf = (def) => armorSlots.includes(def.slot) ? 'armor' : def.slot;
  const craftCategories = [...(gated ? [['all', 'すべて']] : []),
    ['weapon', '武器'], ['armor', '防具'], ['shield', '盾'], ['cloak', 'マント'], ['accessory', 'アクセサリー']];
  const subcategories = {
    weapon: { label: '武器カテゴリ', choices: [...data.weaponTypes.values()].map(({ id, name }) => [id, name]),
      of: def => def.kind },
    armor: { label: '防具カテゴリ', choices: armorSlots.flatMap(slot => [...data.armorWeights.values()]
      .map(({ id, name }) => [armorCategory(slot, id), `${SLOT_LABEL[slot]}・${name}`])),
      of: def => armorCategory(def.slot, def.armorWeight) },
  };
  const iconCatalog = (entries, selectedId, choose, details, empty, pagination) => workshopCatalog(
    entries, selectedId, id => {
      choose(id);
      redraw();
      focusSelectedRecipe(deck);
      if (selection.tab === 'gear') deck.querySelector('.workshop-detail')?.scrollIntoView({ block: 'nearest' });
    }, details, empty, pagination);

  function resetCraftPage() {
    selection.recipe = null;
    selection.craftPage = 0;
  }

  // 他の窓口から移った場合も、選択した装備の個体を優先する。
  function enhancementPicker() {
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
      el('div', { class: 'enhance-sources', role: 'group', 'aria-label': '強化する装備の場所' },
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

  function equippedEnhancements({ member, state }) {
    const equip = member.equip ?? {};
    // サブ枠の両手武器は表示だけ共有し、強化は主武器の個体に対して一度だけ行う。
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

  function redraw(focusPage) {
    const tabs = [...(dropRefresh ? [] : [['craft', '制作']]), ['gear', '装備強化'], ['enchant', 'エンチャント'], ['dismantle', '分解']];
    if (!tabs.some(([id]) => id === selection.tab)) selection.tab = tabs[0][0];
    const switcher = el('div', { class: `district-switch workshop-tabs${dropRefresh ? '' : ' workshop-tabs-with-craft'}`, role: 'group', 'aria-label': '工房の窓口' },
      tabs.map(([id, title]) => el('button', { type: 'button', 'data-workshop-tab': id,
        'aria-pressed': String(selection.tab === id), onclick: () => {
          if (selection.tab !== id) selection.gearPage = null;
          selection.tab = id; redraw();
          deck.querySelector('.workshop-tabs [aria-pressed="true"]')?.focus({ preventScroll: true });
        },
      }, title)));
    if (selection.tab !== 'craft') {
      const picker = selection.tab === 'gear' ? enhancementPicker() : null;
      if (picker?.member) {
        render(deck, switcher, picker.controls, equippedEnhancements(picker));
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
      render(deck, switcher, picker?.controls, selection.tab === 'dismantle' ? bulkPanel : null,
        page.pages > 1 ? el('p', { class: 'small muted', 'aria-live': 'polite' },
          `全${entries.length}件 ／ ${page.start + 1}〜${page.end}件`) : null,
        catalogPagination(page, '工房の装備ページ', (n, focus) => { selection.gearPage = n; redraw(focus); }),
        iconCatalog(page.entries.map(({ item, location }) => {
          const def = definitionForInstance(data, item);
          const rarity = gearRarity(item);
          const rarityName = gearRarityLabel(data, rarity);
          const star = '★' + (def?.star ?? '?');
          const caption = picker ? `${star}・${rarityName}` : `${star} ／ ${location}`;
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
      return;
    }
    const mode = (usesIndividualEquipment(data)?'special':selection.craftMode) ?? 'special';
    const category = selection.craftCategory ?? (gated ? 'all' : 'weapon');
    const subcategoriesForType = subcategories[category];
    const subcategory = selection.craftSubcategories?.[category] ?? 'all';
    const star = selection.craftStar ?? 'all';
    const filtered = craftEntries.filter(({ def, recipe }) =>
      Boolean(recipe) === (mode === 'special')
      && (category === 'all' || categoryOf(def) === category)
      && (!subcategoriesForType || subcategory === 'all' || subcategoriesForType.of(def) === subcategory)
      && (star === 'all' || def.star === Number(star))
      && (!selection.craftableOnly || canCraft(data, g, def)))
      .sort((a, b) => a.def.star - b.def.star || a.def.name.localeCompare(b.def.name, 'ja'));
    // 未解放の枠に種別や★で絞り込める情報を持たせない。
    const showUnknown = category === 'all' && star === 'all' && !selection.craftableOnly;
    const entries = showUnknown ? [...filtered, ...Array(lockedRecipes).fill(null)] : filtered;
    const selectedIndex = filtered.findIndex(({ def }) => def.id === selection.recipe);
    const page = gated ? storagePage(entries, selection.craftPage ?? Math.floor(Math.max(selectedIndex, 0) / STORAGE_PAGE_SIZE)) : null;
    if (page) selection.craftPage = page.page;
    const listed = page?.entries ?? entries;
    const selected = listed.find(entry => entry?.def.id === selection.recipe) ?? listed.find(Boolean);
    const forCraft = def => armorAcquisitionDefinition(data, def.id) ?? (usesIndividualEquipment(data) ? individualDefinition(data, def.id) : def);
    const selectedDef = selected?.def && forCraft(selected.def);
    selection.recipe = selectedDef?.id;
    const recipe = selected?.recipe;
    const revisedNeeds = recipe?.materialCraftV2 ? craftNeeds(data, selectedDef, recipe) : null;
    const genericEssence = revisedNeeds?.find(row => row.exactStage);
    const essenceChoices = genericEssence ? Object.keys(g.storage.materials).filter(id =>
      g.storage.materials[id]>0 && matchesNeed(data,id,genericEssence)).sort() : [];
    const essenceId = essenceChoices.includes(selection.craftEssence) ? selection.craftEssence : undefined;
    const options = {essenceId};
    const needs = revisedNeeds ? revisedNeeds.map(need => ({id:need.id,name:need.text,count:need.count,
      have:Object.entries(g.storage.materials).filter(([id])=>matchesNeed(data,id,need) &&
        (!need.exactStage || !essenceId || id===essenceId)).reduce((sum,[,n])=>sum+n,0)}))
      : !selectedDef ? [] : recipe && !recipe.genericMaterials
      ? Object.entries(parseAmounts(recipe.materials).reduce((acc, { id, count }) => {
        acc[id] = (acc[id] ?? 0) + count;
        return acc;
      }, {})).map(([id, count]) => ({ id, name: data.materials.get(id)?.name ?? id, count, have: g.storage.materials[id] ?? 0 }))
      : [genericCraftNeed(data, selectedDef.star)].map(need => ({
        name: need.text, count: need.count,
        have: Object.entries(g.storage.materials).filter(([id]) => matchesNeed(data, id, need))
          .reduce((n, [, count]) => n + count, 0),
      }));
    const previewStats = selectedDef && craftGearStats(selectedDef, recipe);
    const preview = selectedDef ? { ...makeGear({}, selectedDef.id, {
      ...(recipe?.affixQuality || (recipe?.map1Crafting && usesAffixV2(data)) ? { effectSchema: AFFIX_V2 } : {}),
    }), ...previewStats } : null;
    const previewDef = preview && definitionForInstance(data, preview);
    const description = selectedDef?.recipeDescription && !recipe?.weaponCrafting ? selectedDef.recipeDescription
      : selectedDef?.slot === 'weapon' ? [
        data.weaponTypes.get(selectedDef.kind)?.name,
        weaponHands(data, selectedDef, g.equipmentRulesGeneration) === 2 ? '両手武器' : '片手武器',
      ].filter(Boolean).join(' ／ ') : '';
    const baseRows = preview ? equipmentBaseRows(data, g.party[0] ?? {}, preview) : [];
    const fixed = previewDef ? [
      previewDef.addedElement ? equipmentEffectLine(effectDisplay(data, 'ELEMENT:' + previewDef.addedElement), { fixed: true }) : null,
      ...intrinsicEffectLines(data, previewDef),
    ].filter(Boolean) : [];
    const price = selectedDef ? Number(recipe?.gold ?? data.economy.get(selectedDef.star).craft_gold) : 0;
    const canMake = canCraft(data, g, selectedDef, options);
    render(deck, switcher,
      el('div', { class: 'workshop-filters' },
        usesIndividualEquipment(data)?null:select('制作方法', [['special', '専用レシピ'], ['standard', '通常制作']],
          value => { selection.craftMode = value; selection.recipe = null; redraw(); }, mode),
        select('装備種別', craftCategories,
          value => { selection.craftCategory = value; resetCraftPage(); redraw(); }, category),
        subcategoriesForType ? select(subcategoriesForType.label, [['all', 'すべて'], ...subcategoriesForType.choices],
          value => {
            (selection.craftSubcategories ??= {})[category] = value;
            resetCraftPage();
            redraw();
            deck.querySelector('.workshop-subcategory select')?.focus({ preventScroll: true });
          }, subcategory, 'workshop-subcategory') : null,
        select('★', [['all', 'すべて'], ...Array.from({ length: 12 }, (_, i) => [String(i + 1), `★${i + 1}`])],
          value => { selection.craftStar = value; resetCraftPage(); redraw(); }, star)),
      el('div', { class: 'row', role: 'radiogroup', 'aria-label': '製作可能な装備の絞り込み' },
        [[false, 'すべて'], [true, '製作可能']].map(([only, label]) =>
          el('label', { class: 'bulk-chip' },
            el('input', { type: 'radio', name: 'craft-availability', value: only ? 'craftable' : 'all',
              checked: Boolean(selection.craftableOnly) === only,
              onchange: () => { selection.craftableOnly = only; resetCraftPage(); redraw(); },
            }), label))),
      el('p', { class: 'muted small' }, `条件に合う制作候補：${filtered.length}件`),
      iconCatalog(listed.map(entry => {
        if (!entry) return null;
        const { def } = entry;
        return { id: def.id, name: forCraft(def).name, caption: '★' + def.star,
          icon: () => equipmentIcon(forCraft(def), data) ?? uiIcon('gear') };
      }),
      selectedDef?.id, id => { selection.recipe = id; }, selectedDef ? [
        el('header', {}, equipmentIcon(selectedDef, data) ?? uiIcon('gear'), heading(selectedDef.name)),
        essenceChoices.length ? select('使うエッセンス',
          [['', 'おまかせ（所持数の多い順）'], ...essenceChoices.map(id => [id, data.materials.get(id).name])],
          id => { selection.craftEssence = id; redraw(); }, essenceId ?? '') : null,
        btn('制作する', () => act(game => craft(data, game, selectedDef, rng(), options)), !canMake),
        description ? el('p', { class: 'shop-description' }, description) : null,
        previewStats.crafted && !recipe?.affixQuality ? el('p', { class: 'small' }, `固有候補（この中から2〜4個）：${Object.entries(uniqueCandidates(data, selectedDef))
          .map(([key, value]) => describeEffect(data, key, Array.isArray(value)?(value[0]+value[1])/2:value)).join('、')}`) : null,
        !recipe?.affixQuality ? el('p', { class: 'small muted' }, '共通効果は0〜2個です。数値は制作時に抽選します。') : null,
        el('section', { class: 'workshop-craft-section' }, el('h3', {}, '必要素材'),
          needs.map(m => {
            const shortage = m.have < m.count;
            const balance = `${m.name} ×${m.count}（所持：${m.have}${shortage ? `／不足：${m.count - m.have}` : ''}）`;
            if (!shortage || !m.id || !data.worldRoutes?.nodes?.length) {
              return el('p', { class: 'small ' + (shortage ? 'error' : 'muted') }, balance);
            }
            const sources = knownCraftMaterialSources(data, g, m.id);
            return el('details', { class: 'small' },
              el('summary', { class: 'error' }, balance),
              sources.length ? el('ul', {}, sources.map(({ name, enemies, via, gathering }) => el('li', {}, name + ' ／ ' + (gathering ? '戦闘勝利時の採取' : enemies.join('・'))
                + (via ? `（${via}を変換）` : ''))))
                : el('p', { class: 'muted' }, '入手先は未判明です。'));
          }),
          el('p', { class: `small ${g.gold < price ? 'error' : ''}` },
            `制作費：${price} G（所持：${g.gold} G${g.gold < price ? `／不足：${price - g.gold} G` : ''}）`)),
        el('section', { class: 'workshop-craft-section' }, el('h3', {}, '基本性能'),
          baseRows.length || fixed.length
            ? el('div', { class: 'small' }, baseRows.map(({ label, value }) => equipmentEffectLine({ label, amount: String(value) })), fixed)
            : el('p', { class: 'small muted' }, 'なし')),
        equipmentDetails(data, g, previewDef, preview, { showWeaponFeature: false, showFixedEffects: false }),
      ] : [], 'この条件で作れる装備はありません。絞り込みを確認してください。',
      recipePagination(page, (n, focus) => { selection.craftPage = n; redraw(focus); })));
    if (focusPage) (deck.querySelector(`[data-catalog-page="${focusPage}"]:not([disabled])`)
      ?? deck.querySelector('.workshop-recipe-pagination :is([data-catalog-page="prev"], [data-catalog-page="next"]):not([disabled])'))
      ?.focus({ preventScroll: true });
  }

  function bulkDismantlePanel() {
    const stock = g.storage.gear;
    if (!stock.length) return null;
    const starOf = (item) => Number(data.equipment.get(item.id)?.star ?? 1);
    const stars = [...new Set(stock.map(starOf))].sort((a, b) => a - b);
    const rarityOrder = [...data.rarityTable.map(r => r.id), 'unique'];
    const rarities = [...new Set(stock.map(item => gearRarity(item)))]
      .sort((a, b) => rarityOrder.indexOf(a) - rarityOrder.indexOf(b));
    const filter = {
      stars: (selection.bulkStars ?? []).filter(star => stars.includes(star)),
      rarities: (selection.bulkRarities ?? []).filter(id => rarities.includes(id)),
      includeEnhanced: Boolean(selection.bulkEnhanced),
    };
    const targets = bulkDismantleTargets(data, g, filter);
    const result = bulkDismantleYield(data, targets);
    const expected = { ...result, uids: targets.map(item => item.uid) };
    const toggle = (key, value) => {
      const list = new Set(selection[key] ?? []);
      list.has(value) ? list.delete(value) : list.add(value);
      selection[key] = [...list]; bulkPanel = undefined; redraw();
    };
    const chip = (label, checked, onchange) => el('label', { class: 'bulk-chip' },
      el('input', { type: 'checkbox', checked, onchange }), label);
    const skippedEnhanced = filter.includeEnhanced ? 0
      : bulkDismantleTargets(data, g, { ...filter, includeEnhanced: true }).length - targets.length;
    const details = el('details', { class: 'panel small bulk-dismantle', open: Boolean(selection.bulkOpen),
      ontoggle: (e) => { selection.bulkOpen = e.target.open; } },
      el('summary', {}, 'まとめて分解'),
      el('p', { class: 'muted' }, '所持品の装備から★とレアリティを選んで、まとめて分解します。装備中のものは対象外です。'),
      el('fieldset', { class: 'bulk-group' }, el('legend', {}, '★'),
        stars.map(star => chip(`★${star}`, filter.stars.includes(star), () => toggle('bulkStars', star)))),
      el('fieldset', { class: 'bulk-group' }, el('legend', {}, 'レアリティ'),
        rarities.map(id => chip(gearRarityLabel(data, id), filter.rarities.includes(id), () => toggle('bulkRarities', id)))),
      chip('強化済み（+1以上）も含める', filter.includeEnhanced, (e) => { selection.bulkEnhanced = e.target.checked; bulkPanel = undefined; redraw(); }),
      el('p', {}, targets.length ? `対象 ${targets.length}個 → ${bulkDismantleText(result, data)}` : '★とレアリティを選ぶと対象が表示されます。'),
      skippedEnhanced > 0 ? el('p', { class: 'muted' }, `強化済みの${skippedEnhanced}個は除いています。`) : null,
      btn(`${targets.length}個をまとめて分解`, () => {
        if (confirm(`装備${targets.length}個を分解しますか？ ${bulkDismantleText(result, data)}を得ます。元には戻せません。`))
          act((game) => dismantleMany(data, game, filter, expected));
      }, !targets.length));
    return details;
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
    const hasNumber=key=>item.effectSchema===AFFIX_V2
      ? data.affixV2?.registry.get(key)?.numeric===true:numericEffect(key);
    const price = enchantCost(data, definition, 'value');
    const powder = enchantPowderCost(data, 'value');
    const affordable = g.gold >= price && (g.storage.materials[ENCHANT_POWDER_ID] ?? 0) >= powder;
    const upgrade = enhanceQuote(data, g, item);
    const baseRows = equipmentBaseRows(data, subject, item);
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
    const substitute = stonePlan && Object.keys(stonePlan.payment).some(id => id !== upgrade.stone.id);
    const mana = upgrade?.mana;
    const manaText = mana ? `★${mana.star}の魔素 ${mana.count}個` : '';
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
        const effect = effectDisplay(data, key, effectValue(key, raw));
        const original = effectDisplay(data, key, raw).amount;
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
          el('span', { class: 'muted' }, `所持 ${g.storage.materials[upgrade.stone.id] ?? 0}個`)),
        stonePlan.missing ? el('p', { class: 'error small' }, `強化石があと${stonePlan.missing}個分足りません。`) : null,
        substitute ? el('p', { class: 'small' }, `下位★で代用（3対1）　消費：${stonePlanText}`) : null,
      ] : upgrade?.stone ? el('p', { class: 'small muted' }, (() => {
        const stone = upgrade.stone;
        return `+${item.enh + 1}：${upgrade.price} G・成功率${Math.round(upgrade.odds * 100)}% ／ ${stone.name} ${availableStones(g, stone)}/${stone.count}個分（石${g.storage.materials[stone.id] ?? 0}個・欠片${g.storage.materials[stoneFragmentId(STONE_STAGES.findIndex(row => row.id === stone.id) + 1)] ?? 0}個、欠片3個＝石1個）`;
      })()) : el('p', { class: 'small muted' }, upgrade?.reason ?? '強化上限 +10'),
      mana ? el('p', { class: 'small enhance-material' }, manaText,
        el('span', { class: mana.missing ? 'error' : 'muted' },
          mana.missing ? `所持 ${mana.owned}個・あと${mana.missing}個必要です。` : `所持 ${mana.owned}個`)) : null,
      basicMaterials,
      upgrade?.stone && !upgrade.unlocked ? el('p', { class: 'small error' }, 'この工房での強化上限に達しています。')
        : upgrade?.stone && g.gold < upgrade.price ? el('p', { class: 'small error' }, `あと${upgrade.price - g.gold} G必要です。`) : null,
      btn('強化する', () => {
        if (substitute && !confirm(`下位★の強化石を含め、${[stonePlanText, manaText].filter(Boolean).join('、')}を消費しますか？`)) return;
        act((game) => enhance(data, game, currentGear(game, item.uid), rng(),
          { lowerBasicCount: basicPayment?.lowerCount, expectedStonePayment:stonePlan?.payment }));
      },
        !upgrade?.unlocked || g.gold < upgrade.price || availableStones(g, upgrade.stone) < upgrade.stone.count
        || Boolean(mana?.missing) || Boolean(basic && !basicPayment)),
      el('details', { class: 'small enhance-properties' }, el('summary', {}, `装備詳細　★${definition.star}・${rarityLabel}`), properties,
        stonePlan && upgrade.stone.star > 1 ? el('p', {}, '強化石は下位★3個で1個分を代用できます。') : null,
        mana ? el('p', {}, '使用した魔素は分解しても戻りません。') : null),
    ];
    return [
      icon ? el('p', { class: 'gear-with-icon' },
        icon, el('span', {}, `${definition.name}${item.enh > 0 ? ` +${item.enh}` : ''}`)) : null,
      el('p', { class: 'small muted' }, rarityLabel),
      ...properties,
      selection.tab === 'dismantle' ? (inStorage && item.locked ? el('p',{class:'small muted'},'保護中の装備は分解できません。パーティーの所持品で保護を解除できます。')
        : inStorage ? btn(`分解する（${salvage}）`, () => {
        if (confirm(`${definition.name}を分解しますか？ ${salvage}を得ます。`))
          act((game) => dismantle(data, game, currentGear(game, item.uid)));
      }) : el('p', { class: 'small muted' }, '装備中のアイテムは分解できません。分解する場合は装備を外してください。')) : null,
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
      rarityFirstGear(item) ? rarityCrystalForms(item, definition, stats.filter(([key])=>hasNumber(key)), effectValue, price, powder, affordable) : null,
      rarityFirstGear(item) && data.materials.has(TRANSFER_CRYSTAL_ID) ? affixTransferForm(item, definition) : null,
      rarityFirstGear(item) && !item.starterIssued ? singleForm(item, stats, effectValue) : null,
      rarityFirstGear(item) && !item.starterIssued ? reforgeForm(item, definition, stats, effectValue) : null,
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

  function reforgeForm(item, def, stats, effectValue) {
    const quote = reforgeQuote(data, item);
    if (quote.reason) return null;
    const { gold, powder, weights, up, same, down } = quote;
    const pct = n => Number(n.toFixed(1)) + '%';
    const chance = `昇格 ${pct(up)} ／ 維持 ${pct(same)} ／ 降格 ${pct(down)}`;
    const cost = `${gold} G・粉${powder}個`;
    const losses = stats.map(([key, value]) => describeEffect(data, key, effectValue(key, value))).join('、');
    const warning = `装備レアリティ・枠数・全枠の効果を引き直します。★・銘柄・強化値・固定効果は維持します。`;
    const lost = losses ? '失う効果　' + losses : '現在の抽選効果はありません。';
    const resolve = confirmedGear(item);
    return panel('⑦ 再鍛造',
      el('p', {class:'small'}, cost + '。' + warning),
      el('strong', {}, chance),
      el('ul', {class:'small'}, weights.map((weight, i) => weight ?
        el('li', {}, gearRarityLabel(data, RARITY_FIRST_IDS[i]) + '（' + i + '枠） ' + pct(weight)) : null)),
      el('p', {class:'small'}, lost),
      btn('再鍛造する', () => {
        if (confirm([`${def.name}（${gearRarityLabel(data, item.rarity)}・${stats.length}枠）`, warning, chance, lost,
          cost + 'で再鍛造しますか？'].join('\n'))) act(game => reforge(data, game, resolve(game), rng()));
      }, g.gold < gold || (g.storage.materials[ENCHANT_POWDER_ID] ?? 0) < powder));
  }

  function singleForm(item, stats, effectValue) {
    if (!stats.length) return null;
    const title = '⑥ 個別再付与';
    const choices = stats.filter(([key]) => !item.rerollAffixKey || item.rerollAffixKey === key);
    if (!choices.length) return null;
    const first = singleSlotOptions(data, item, choices[0][0]);
    if (first.reason) return panel(title, el('p', {class:'small muted'}, first.reason));
    const {gold, powder} = first;
    const cost = `${gold} G・粉${powder}個`;
    const slot = el('select', {class:'select','aria-label':'再付与する枠'},
      choices.map(([key, value]) => option(describeEffect(data, key, effectValue(key, value)), key)));
    const essence = el('select', {class:'select','aria-label':'個別再付与のエッセンス'});
    const update = () => {
      const {accepts} = singleSlotOptions(data, item, slot.value);
      render(essence, option('追加しない', ''), [...data.essenceDefs.values()]
        .filter(m => g.storage.materials[m.id] > 0 && accepts(m))
        .map(m => option(`${m.name}（所持${g.storage.materials[m.id]}個）`, m.id)));
    };
    slot.addEventListener('change', update);
    update();
    const resolve = confirmedGear(item);
    const warning = '全再付与か再鍛造をするまで、この枠だけが個別再付与の対象になります。';
    return panel(title,
      el('p', {class:'small'}, cost + '。選んだ枠の種類と数値を引き直します。他の枠と装備レアリティは維持します。'),
      el('label', {}, item.rerollAffixKey ? '固定中の枠' : '変更する枠', slot),
      el('label', {}, '追加エッセンス（任意・1個）', essence),
      el('p', {class:'small'}, warning),
      btn('この枠を再付与する', () => {
        const key = slot.value, id = essence.value;
        const payment = cost + (id ? '・' + data.materials.get(id).name + '1個' : '');
        if (confirm(warning + '\n' + payment + 'で「' + effectLabel(data, key) + '」を引き直しますか？'))
          act(game => reenchantSlot(data, game, resolve(game), key, id, rng()));
      }, g.gold < gold || (g.storage.materials[ENCHANT_POWDER_ID] ?? 0) < powder));
  }

  function rarityCrystalForms(item, definition, stats, effectValue, price, powder, affordable) {
    const choices = Object.entries(QUALITY_CRYSTALS).filter(([id])=>data.materials.has(id));
    if (!choices.length || !data.materials.has(PROMOTION_CRYSTAL_ID)) return null;
    const eligible = stats.filter(([key])=>!qualityCrystalBlockReason(data,item,key));
    const qualitySelect = el('select',{class:'select','aria-label':'使用する魔晶石'},
      choices.map(([id,rarity])=>el('option',{value:id,selected:id===(choices.find(([id])=>g.storage.materials[id]>0)?.[0]??choices[0][0])},
        `${data.materials.get(id).name}（${gearRarityLabel(data,rarity)}・所持${g.storage.materials[id]??0}個）`)));
    const effectSelect = el('select',{class:'select','aria-label':'品質を指定する効果'},
      eligible.map(([key,value])=>option(describeEffect(data,key,effectValue(key,value)),key)));
    const use = btn('指定品質で再抽選する',()=>{
      const id=qualitySelect.value, key=effectSelect.value;
      if (!confirm(`${data.materials.get(id).name}を1個消費し、${effectLabel(data,key)}の数値を${gearRarityLabel(data,QUALITY_CRYSTALS[id])}の範囲で引き直しますか？`)) return;
      act(game=>reroll(data,game,currentGear(game,item.uid),key,rng(),id));
    });
    const refresh = () => { use.disabled = !affordable || !eligible.length || !(g.storage.materials[qualitySelect.value]>0); };
    qualitySelect.addEventListener('change',refresh);
    refresh();
    const quote=promotionQuote(data,item), stock=g.storage.materials[PROMOTION_CRYSTAL_ID]??0;
    const current=gearRarityLabel(data,item.rarity), next=quote.rarity ? gearRarityLabel(data,quote.rarity) : '';
    const preview=quote.rarity ? `${current} → ${next} ／ エンチャント ${quote.previousSlots} → ${quote.slots}枠` : '';
    return [
      panel('③ エンチャント品質指定',
        el('p',{class:'small muted'},`魔晶石1個・${price} G・粉${powder}個。選択した1枠の数値のみを指定品質で再抽選します。`),
        eligible.length ? el('label',{},'対象効果',effectSelect) : el('p',{class:'small muted'},'品質指定できる数値効果がありません。'),
        el('label',{},'使用する魔晶石',qualitySelect), use),
      panel('④ 装備レアリティ昇格',
        el('p',{class:'small'},`創世の結晶 所持${stock}個（1個消費・成功率100%）`),
        quote.reason ? el('p',{class:'small muted'},quote.reason) : el('p',{},preview),
        el('p',{class:'small muted'},'強化値・★・既存効果はそのまま。新たに1枠追加し基礎性能が上昇します。'),
        btn('レアリティを1段階上げる',()=>{
          if (!confirm(`創世の結晶を1個消費して${definition.name}を昇格しますか？
${preview}`)) return;
          act(game=>promoteGearRarity(data,game,currentGear(game,item.uid),rng()));
        },Boolean(quote.reason)||stock<1)),
    ];
  }

  function affixTransferForm(source, sourceDef) {
    const stock = g.storage.materials[TRANSFER_CRYSTAL_ID] ?? 0;
    const gold = AFFIX_TRANSFER_GOLD.toLocaleString('ja-JP');
    const reason = transferSourceBlockReason(data, g, source);
    const keys = reason ? [] : transferableAffixKeys(data, source);
    const cost = el('p', {class:'small'}, `継承の結晶 1個（所持${stock}個）・${gold} G（成功率100%）`);
    const warning = el('p', {class:'small error'}, 'この装備が消滅します。選択した効果以外は失われ、強化石などの還元はありません。');
    if (!keys.length) return panel('⑤ エンチャント移植', cost,
      el('p', {class:'small muted'}, reason || '移植できる共通エンチャントがありません。'));
    const entries = gearEntries().filter(({item})=>item.uid !== source.uid);
    const ownerOf = gear => g.party.find(member => Object.values(member.equip ?? {}).includes(gear)) ?? g;
    const effectText = (gear, def, key, raw = gear.affixes[key]) => {
      const effect = effectDisplay(data, key, gearAffixValue(data, gear, def, ownerOf(gear), key, raw));
      return [effect.label, effect.amount].filter(Boolean).join(' ');
    };
    const sourceSelect = el('select', {class:'select','aria-label':'移植するエンチャント'},
      option('効果を選択', ''), keys.map(key=>{
        const quality = equipmentAffixRating(data, sourceDef, source, key);
        return option(effectText(source, sourceDef, key) + (quality ? `（${quality.label}）` : ''),key);
      }));
    const targetSelect = el('select', {class:'select','aria-label':'移植先の装備'});
    const slotSelect = el('select', {class:'select','aria-label':'上書きするエンチャント'});
    const preview = el('p', {class:'small','aria-live':'polite'});
    const use = btn('移植する', ()=>{
      const target = targetEntry()?.item;
      const quote = target && affixTransferQuote(data,g,source.uid,sourceSelect.value,target.uid,slotSelect.value);
      if (!quote || quote.reason) return;
      const targetDef = definitionForInstance(data,target);
      const before = effectText(target,targetDef,slotSelect.value);
      const after = effectText(target,targetDef,sourceSelect.value,quote.value);
      if (!confirm(`★${sourceDef.star} ${sourceDef.name} +${source.enh} は消滅します。\n★${targetDef.star} ${targetDef.name}：${before} → ${after}\n継承の結晶1個・${gold} Gを消費します。移植しますか？`)) return;
      act(game=>transferAffix(data,game,source.uid,sourceSelect.value,target.uid,slotSelect.value,quote));
    });
    let eligible = [];
    const targetEntry = () => eligible.find(({item})=>String(item.uid)===targetSelect.value);
    function updatePreview() {
      const target = targetEntry()?.item;
      const quote = target && slotSelect.value ? affixTransferQuote(data,g,source.uid,sourceSelect.value,target.uid,slotSelect.value) : null;
      const valid = quote && !quote.reason;
      use.disabled = !valid || stock < 1 || g.gold < AFFIX_TRANSFER_GOLD;
      let message = quote?.reason ?? '移植先と上書きする効果を選択してください。';
      if (valid) {
        const def = definitionForInstance(data,target);
        message = `${effectText(target,def,slotSelect.value)} → ${effectText(target,def,sourceSelect.value,quote.value)}`;
        if (quote.position !== undefined) message += '（品質維持）';
      }
      if (stock < 1 || g.gold < AFFIX_TRANSFER_GOLD) message += ' ／ 継承の結晶またはGが不足しています。';
      render(preview, document.createTextNode(message));
    }
    function updateSlots() {
      const entry = targetEntry();
      const target = entry?.item;
      const def = target && definitionForInstance(data,target);
      render(slotSelect, option('上書きする効果を選択', ''), ...(entry?.options ?? [])
        .map(({replaced})=>option(effectText(target,def,replaced),replaced)));
      slotSelect.disabled = !entry;
      updatePreview();
    }
    function updateTargets() {
      const key = sourceSelect.value;
      eligible = key ? entries.flatMap(entry=>{
        const options = affixTransferOptions(data,g,source,key,entry.item);
        return options.length ? [{...entry,options}] : [];
      }) : [];
      render(targetSelect, option(eligible.length ? '移植先を選択' : key ? '移植できる装備がありません' : '先に効果を選択', ''), ...eligible.map(({item,location})=>{
        const def = definitionForInstance(data,item);
        return option(`★${def.star} ${def.name}${item.enh ? ' +'+item.enh : ''} ／ ${gearRarityLabel(data,item.rarity)} ／ ${location} (#${item.uid})`,String(item.uid));
      }));
      targetSelect.disabled = !eligible.length;
      updateSlots();
    }
    sourceSelect.addEventListener('change',updateTargets);
    targetSelect.addEventListener('change',updateSlots);
    slotSelect.addEventListener('change',updatePreview);
    updateTargets();
    return panel('⑤ エンチャント移植', cost, warning,
      el('label',{class:'small'},'移植する効果',sourceSelect),
      el('label',{class:'small'},'移植先の装備',targetSelect),
      el('label',{class:'small'},'上書きする効果',slotSelect),
      preview, use);
  }

  function enchantForm(item, def) {
    const ranked=rarityFirstGear(item);
    const craftSlots = ranked ? RARITY_FIRST_IDS.indexOf(item.rarity) : item.craftRating ? Object.keys(item.affixes ?? {}).length : undefined;
    if (craftSlots === 0) return panel('① 全再付与', el('p', { class: 'small muted' }, 'エンチャントが0枠のため、全再付与できません。'));
    const modern=usesAffixV2(data);
    if(modern&&def.affixV2Unavailable)return panel('① 全再付与',el('p',{class:'small muted'},'旧装備の効果を保持するため、全再付与はできません。'));
    if(modern&&!ranked&&!item.craftRating&&(item.rarity==='unique'||item.crafted||def.unique||def.recipeId)&&!def.uniquePool)
      return panel('① 全再付与',el('p',{class:'small muted'},'この装備の固有候補は準備中です。既存効果は保持されます。'));
    const focus = ranked && item.dropRefresh && item.effectSchema === AFFIX_V2 && !item.starterIssued
      ? data.balance.equipment_economy.enchant.full : null;
    const mats = [...data.materials.values()].filter(m =>
      g.storage.materials[m.id] > 0 && (!dropRefresh || data.essenceDefs?.has(m.id)) &&
      (enchantFamilies(data, def, m).length || (focus && focusCandidates(data, def, m).length)));
    const materialSelect = el('select', { class: 'select' },
      option('追加しない（全候補から抽選）', ''), mats.map((m) => option(`${m.name}（所持${g.storage.materials[m.id]}個）`, m.id)));
    const price = enchantCost(data, def);
    const powder = enchantPowderCost(data);
    const preview = el('p', { class: 'small muted' });
    const target = el('select', {class:'select','aria-label':'全再付与の指定対象'});
    const resolve = confirmedGear(item);
    const insufficient = g.gold < price || (g.storage.materials[ENCHANT_POWDER_ID] ?? 0) < powder;
    const submit = btn('すべて再抽選する', () => {
      const id = materialSelect.value, focusId = target.value;
      if (item.rerollAffixKey && !confirm('全枠を引き直し、個別再付与の枠固定を解除しますか？')) return;
      act(game => enchant(data, game, resolve(game), id, rng(), focusId));
    }, insufficient);
    const showPreview = () => {
      const material = data.materials.get(materialSelect.value);
      const preferred = material ? enchantFamilies(data, def, material) : [];
      const focusId = target.value;
      const count = focusId ? focus.focusCount : 1;
      const shortage = material && (g.storage.materials[material.id] ?? 0) < count;
      submit.disabled = insufficient ||
        Boolean(shortage || (material && !preferred.length && !focusId));
      // Show the newly available proc and MND before the list truncates at five effects.
      // Display order is independent of the actual weighted roll.
      const preferredDisplay = [
        ...preferred.filter(id => id.startsWith('STATUS_ON_HIT:')),
        ...preferred.filter(id => id === 'MND'),
        ...preferred.filter(id => id !== 'MND' && !id.startsWith('STATUS_ON_HIT:')),
      ];
      const guide=modern?affixV2Material(data,def,material):null;
      const probabilities=modern&&(ranked||item.craftRating||!def.uniquePool&&!item.crafted)?commonAffixV2Preview(data,def,material,{focusId}):[];
      const relevant=probabilities.filter(row=>!material||row.preferred||row.id===focusId).sort((a,b)=>b.probability-a.probability).slice(0,5);
      const direction=guide?.priority?'最初の有効枠だけ65%で優先。残りは通常抽選'
        : `抽選重み${guide?.weight??essenceWeight(data, def, material)}倍・確定ではありません`;
      render(preview,
        `① 全再付与：${price} G・エンチャント粉 ${g.storage.materials[ENCHANT_POWDER_ID] ?? 0}/${powder}個。${ranked ? `現在の${craftSlots}枠を引き直します。装備レアリティは変わりません。` : item.craftRating ? `現在の${craftSlots}枠の効果をすべて引き直し、レアリティを再判定します。`
          : (modern ? '固定相性を除いた抽選効果' : '現在の効果') + 'は消え、個数も引き直します。'}`,
        material ? el('span', {}, ` ${material.name}を${count}個消費。${shortage ? '所持数が足りません。' : ''}`) : null,
        focusId ? el('span', {}, ` 1枠目で${effectLabel(data,focusId)}を${focus.focusChance*100}%で先行抽選。外れた場合も通常の重みで抽選します。`) : null,
        preferred.length ? el('span', {}, ` ${material.name}で出やすい効果：${preferredDisplay.slice(0, 5)
          .map((id) => effectLabel(data, id)).join('、')}${preferred.length > 5 ? ` ほか${preferred.length - 5}種` : ''}（${direction}）`) : null,
        relevant.length ? el('span', {}, ` 共通効果が1枠以上ある場合の初回：${relevant.map(row=>`${effectLabel(data,row.id)} ${(row.probability*100).toFixed(1)}%`).join('、')}`) : null);
    };
    const refreshTargets = () => {
      const ids = focus ? focusCandidates(data, def, data.materials.get(materialSelect.value)) : [];
      render(target, option('指定しない', ''), ids.map(id => option(effectLabel(data,id), id)));
      target.disabled = !ids.length;
      showPreview();
    };
    materialSelect.addEventListener('change', refreshTargets);
    target.addEventListener('change', showPreview);
    refreshTargets();
    return panel('① 全再付与',
      el('label', {}, dropRefresh ? '追加エッセンス（任意）' : '追加エッセンス／レア・ボス素材（任意・1個）', materialSelect),
      focus ? el('label', {}, `対象指定（同等級以上の対応エッセンス計${focus.focusCount}個）`, target) : null,
      preview, submit);
  }

  redraw();
  return deck;
}

export function templeExtras(data, g, act, selection = {}, jobIcon = () => uiIcon('temple')) {
  if (data.arenaJobProgression) return [
    heading('解放済み ' + availableJobs(data,g).length + ' / ' + data.jobs.filter(job=>job.skillsReady!==false).length),
    el('p',{class:'small muted'},'新しいジョブは闘技場の初回勝利で解放されます。'),
    el('a',{href:'challenge.html',class:'btn'},'闘技場へ'),
  ];
  if (goldJobUnlockActive(data)) {
    const opened = new Set(availableJobs(data, g).map(job => job.id));
    const jobs = goldJobCandidates(data);
    const selected = jobs.find(job => job.id === selection.job) ?? jobs[0];
    const detail = el('section', { class: 'shop-detail', 'aria-label': 'ジョブの解放条件' });
    const nodes = new Map();
    function choose(job) {
      selection.job = job.id;
      for (const [id, node] of nodes) node.setAttribute('aria-pressed', String(id === job.id));
      const fee = goldJobUnlockFee(data, job.id);
      const label = fee.toLocaleString('ja-JP') + ' G';
      render(detail, el('header', {}, jobIcon(job), heading(job.name)),
        el('p', { class: 'shop-description' }, job.role),
        jobSpecialtyView(data, job),
        el('p', {}, job.tier === 'legendary' ? '伝説職' : '追加職'),
        opened.has(job.id) ? el('p', {}, '解放済み') :
          btn('解放する（' + label + '）', () => act(game => unlockJob(data, game, job.id)), g.gold < fee),
        !opened.has(job.id) && g.gold < fee ? el('p', { class: 'error small' }, 'ゴールドが足りません。') : null);
    }
    const grid = el('div', { class: 'shop-grid temple-job-grid', role: 'group', 'aria-label': '解放するジョブ' },
      jobs.map(job => {
        const status = opened.has(job.id) ? '解放済み' : goldJobUnlockFee(data, job.id).toLocaleString('ja-JP') + ' G';
        const node = el('button', {type:'button', class:'shop-slot', 'aria-pressed':'false',
          'aria-label': job.name + '、' + status, onclick: () => choose(job)},
          el('span', {class:'shop-item-icon','aria-hidden':'true'}, jobIcon(job)),
          el('span', {class:'shop-slot-name'}, job.name),
          el('span', {class:'shop-slot-count'}, status));
        nodes.set(job.id, node);
        return node;
      }));
    if (selected) choose(selected);
    return [heading('ジョブ解放 ' + opened.size + ' / ' + data.jobs.filter(job => job.skillsReady !== false).length),
      el('p', {class:'small muted'}, '基本職は初期解放済み。追加職・伝説職はランクや素材に関係なく、ゴールドで1職ずつパーティー共通で解放できます。'),
      el('p', {}, '所持金：' + g.gold.toLocaleString('ja-JP') + ' G'),
      selected ? el('div', {class:'shop-layout'}, grid, detail) : null];
  }
  const rules = [...data.jobUnlocks.values()].filter(rule => {
    const job = data.jobsById.get(rule.job_id);
    return job && job.skillsReady !== false;
  });
  const openedJobs = new Set(availableJobs(data, g).map(job => job.id));
  const rankCandidates = new Set(rankJobCandidates(data, g).map(job => job.id));
  const requiredRank = rule => rankForFacilityLevel(data, Number(rule.temple_level))?.id;
  const advanced = rules.filter(rule => data.jobsById.get(rule.job_id)?.tier === 'legendary');
  const renderUnlock = (rule) => {
    const job = data.jobsById.get(rule.job_id);
    const name = job.name;
    if (openedJobs.has(rule.job_id)) return el('p', {}, `${name} ・ 解放済み`);
    if (rule.method === '討伐報告' || rule.method === '未定') return null; // 解放方法が決まるまで一覧に出さない
    if (rule.method === '初期') {
      const offering = rankJobOfferingQuote(data, g, job.id);
      if (!offering?.eligible) return el('p', {}, offering
        ? `冒険者ランク${requiredRank(rule)}から納品できます。` : `${name} ・ 冒険者ランク${requiredRank(rule)}で解放`);
      const { star, count, stock } = offering;
      const ready = stock.owned >= count;
      return el('div', {}, el('p', {}, `${basicMaterialLabel(data,star)}${data.balance?.loot_refresh?.active ? '' : '（種類不問）'}×${count} ／ 所持${stock.owned}個`),
        ready ? el('p', { class: 'small' }, materialPaymentText(data, basicMaterialPayment(stock, count))) : null,
        btn('素材を納品して解放', () => act(game => unlockJob(data, game, job.id)), !ready));
    }
    if (rule.method === '発見') {
      const progress = jobDiscoveryProgress(data, g, rule.job_id);
      const dungeon = data.dungeons.get(progress.dungeonId);
      return el('div', { class: 'panel small' }, el('strong', {}, name),
        el('p', {}, `発見先：${dungeon?.name ?? progress.dungeonId}`),
        el('p', {}, progress.guarantee == null
          ? `ボス撃破時に確率で発見・現在${progress.clears}回踏破`
          : `${progress.guarantee}回踏破までに発見・現在${progress.clears}回踏破`),
        progress.guarantee != null && progress.clears + 1 >= progress.guarantee
          ? el('p', { class: 'muted' }, '次の踏破で確定して発見します。') : null);
    }
    if (rule.method !== '素材') return el('p', {}, `${name} ・ ダンジョンで発見`);
    const concealed = job.tier === 'legendary';
    if (concealed && !offeringRevealed(data, g, rule)) return null;
    const requirements = parseAmounts(rule.materials);
    const materials = requirements.map(({ id, count }) => {
      const known = !concealed || g.discoveredMaterials?.[id] || g.storage.materials[id] > 0;
      return known ? `${data.materials.get(id)?.name ?? id} ×${count}` : '？？？';
    }).join('、');
    const ready = requirements.every(({ id, count }) => (g.storage.materials[id] ?? 0) >= count);
    return el('div', {}, el('p', {}, `${concealed ? '未知の儀式' : name} ・ ${materials}`),
      el('button', { disabled: !ready, onclick: () => act(game => unlockJob(data, game, rule.job_id)) }, '素材を捧げて解放'));
  };
  const offerings = advanced.map(renderUnlock).filter(Boolean);
  const midRules = rules.filter(rule => data.jobsById.get(rule.job_id)?.tier === 'additional');
  const selected = midRules.find(rule => rule.job_id === selection.job) ?? midRules[0];
  const detail = el('section', { class: 'shop-detail', 'aria-label': '追加ジョブの解放条件' });
  const nodes = new Map();
  function choose(rule) {
    selection.job = rule.job_id;
    const job = data.jobsById.get(rule.job_id);
    for (const [id, node] of nodes) node.setAttribute('aria-pressed', String(id === rule.job_id));
    render(detail,
      el('header', {}, jobIcon(job), heading(job.name)),
      el('p', { class: 'shop-description' }, job.role),
        jobSpecialtyView(data, job),
      renderUnlock(rule));
  }
  const grid = el('div', { class: 'shop-grid temple-job-grid', role: 'group', 'aria-label': '解放する追加ジョブ' },
    midRules.map(rule => {
      const job = data.jobsById.get(rule.job_id);
      const status = openedJobs.has(job.id) ? '解放済み' : rankCandidates.has(job.id) && rankJobOffering(data, job.id) ? '素材を納品'
        : rule.method === '初期' ? `ランク${requiredRank(rule)}`
          : rule.method === '素材' ? '素材で解放' : '冒険で発見';
      const node = el('button', {
        type: 'button', class: 'shop-slot', 'aria-pressed': 'false',
        'aria-label': `${job.name}、${status}`,
        onclick: () => choose(rule),
      }, el('span', { class: 'shop-item-icon', 'aria-hidden': 'true' }, jobIcon(job)),
      el('span', { class: 'shop-slot-name' }, job.name),
      el('span', { class: 'shop-slot-count' }, status));
      nodes.set(job.id, node);
      return node;
    }));
  if (selected) choose(selected);
  return [
    heading('追加ジョブの解放'),
    midRules.some(rule => rankJobOffering(data, rule.job_id))
      ? el('p', { class: 'small muted' }, '素材の納品は1職につきパーティーで1回です。解放した職へはジョブチェンジから転職できます。') : null,
    selected ? el('div', { class: 'shop-layout' }, grid, detail)
      : el('p', { class: 'muted small' }, '現在、解放できる追加ジョブはありません。'),
    offerings.length ? panel('神殿の儀式', offerings) : null,
  ];
}
