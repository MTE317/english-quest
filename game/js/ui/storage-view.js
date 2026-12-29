import { isAffixV4Gear } from '../affix-design-v4.js';
import { itemIcon, materialIcon } from './item-icons.js?v=material-detail-1';
import { gearRarityLabel } from '../equipment-scaling.js?v=rarity-release-1';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { equipmentIcon } from './equipment-icons.js?v=material-detail-1';
import { uiIcon } from './pixel-icons.js?v=step9-debug-cleanup-1';
import { effectDisplay } from '../equipment-effects.js?v=rarity-release-1';
import { gearAffixValue } from '../character.js?v=perf-step8-1';
import { equipmentAffixRating, equipmentEffectLine, equipmentJobList, intrinsicEffectLines } from './equipment-effect-display.js?v=perf-step8-1';
import { storageEntries, filterStorage, sortStorage, storagePage, STORAGE_SLOTS } from '../storage-list.js?v=equipment-ui2-1';

// 一覧は最大48個。フィルタ・並べ替え・ページ移動では保存処理を呼ばない。
export function storageView(data, game, state, { onProtect } = {}) {
  const rarityNames = new Map([...data.rarityTable.map(r => [r.id,r.name]), ['unique',gearRarityLabel(data, 'unique')]]);
  const modes = [{ id:'materials',label:'素材' },{ id:'gear',label:'装備' },{ id:'items',label:'道具' }];
  const root = el('section', { class:'storage-view', 'aria-label':'所持品' });
  state.sorts ??= {}; state.selected ??= {}; state.pages ??= {}; state.filters ??= {};
  const cache = new Map(), sortedCache = new Map();
  function entriesFor(mode) {
    if (!cache.has(mode)) cache.set(mode,storageEntries(data,game,mode));
    return cache.get(mode);
  }
  function sortedFor(mode,sort) {
    const key = mode+':'+sort;
    if (!sortedCache.has(key)) sortedCache.set(key,sortStorage(entriesFor(mode),sort));
    return sortedCache.get(key);
  }
  function drawMode(focusTab = false) {
    const mode = modes.some(m=>m.id===state.mode) ? state.mode : 'materials';
    state.mode = mode;
    const entries = entriesFor(mode);
    const filter = state.filters[mode] ??= {};
    const options = [
      ...(mode==='gear' ? [['rarity_desc','レアリティ：高い順'],['rarity_asc','レアリティ：低い順'],
        ['rank_desc','★：高い順'],['rank_asc','★：低い順'],['enh_desc','強化値：高い順'],['enh_asc','強化値：低い順'],['recent','所持品に追加された順（新しい順）']] : []),
      ...(mode==='materials' ? [['rank_desc','★ランク：高い順'],['rank_asc','★ランク：低い順']] : []),
      ['name','名前順'], ...(mode!=='gear' ? [['count','所持数：多い順']] : []),
    ];
    let sort = options.some(([id])=>id===state.sorts[mode]) ? state.sorts[mode] : options[0][0];
    state.sorts[mode]=sort;
    const results = el('div', { class:'storage-results' });
    const grid = el('div', { class:'shop-grid storage-grid', role:'group', 'aria-label':'所持品一覧', tabindex:'0' });
    const detail = el('section', { class:'shop-detail', 'aria-label':'所持品の詳細' });
    const summary = el('p',{class:'small muted storage-count','aria-live':'polite'});
    const nav = el('nav',{'aria-label':'所持品ページ','class':'storage-pagination'});
    const controls = el('div',{class:'storage-filters'});
    const buttons = new Map();
    let selectedId;
    const icon = entry => el('span',{class:'shop-item-icon','aria-hidden':'true'}, entry.gear
      ? equipmentIcon(entry.def, data) ?? uiIcon('gear') : (mode==='materials'?materialIcon(entry.def,entry.id):itemIcon(entry.def)));
    function select(entry) {
      const old=buttons.get(selectedId); if(old) old.setAttribute('aria-pressed','false');
      selectedId=entry.id; state.selected[mode]=entry.id;
      buttons.get(selectedId)?.setAttribute('aria-pressed','true');
      const effects = entry.gear ? [
        ...intrinsicEffectLines(data, entry.def, entry.gear, game),
        ...Object.entries(entry.gear.affixes ?? {}).map(([key, value]) =>
          equipmentEffectLine(effectDisplay(data, key, gearAffixValue(data, entry.gear, entry.def, game, key, value),{v4:isAffixV4Gear(entry.gear)}), {
            prefix: entry.gear.affixOrigins?.[key] === 'unique' ? '固有：' : '',
            rating: equipmentAffixRating(data, entry.def, entry.gear, key),
          })),
      ] : [];
      render(detail,
        el('header',{},icon(entry),el('h2',{},entry.name)),
        el('p',{class:'shop-description'},entry.description),
        el('p',{},'所持数：'+entry.owned+'個'),
        entry.gear?.locked ? el('p',{class:'small'},'保護中：売却・分解できません。') : null,
        entry.gear && onProtect ? el('button',{type:'button','data-gear-protection':'true',
          onclick:()=>onProtect(entry.gear.uid,!entry.gear.locked)},entry.gear.locked?'保護を解除する':'売却・分解から保護する') : null,
        effects.length ? el('div', { class: 'small' }, effects) : null,
        entry.gear && entry.def && data.balance?.loot_refresh?.active === true ? equipmentJobList(data,entry.def,game) : null,
        entry.gear && onProtect && data.balance?.job_change?.gold_unlock?.active === true
          ? el('a',{href:'index.html?facility=temple'},'神殿で転職') : null);
    }
    let filteredEntries = [];
    function drawPage(focusPage) {
      const p=storagePage(filteredEntries,state.pages[mode]??0);
      state.pages[mode]=p.page;
      buttons.clear(); selectedId=undefined;
      const selected = p.entries.find(e=>e.id===state.selected[mode]) ?? p.entries[0];
      render(grid,p.entries.map(entry=>{
        const button=el('button',{type:'button',class:'shop-slot','data-rarity':entry.rarity, title:entry.gear?(rarityNames.get(entry.rarity)??entry.rarity):null,
          'aria-pressed':'false','aria-label':entry.name+'、'+entry.description+'、所持'+entry.owned+'個',
          onclick:()=>select(entry)},icon(entry),el('span',{class:'shop-slot-name'},entry.name),
          el('span',{class:entry.gear?'shop-slot-count rarity-star':'shop-slot-count'},entry.gear ? '★'+entry.rank+(entry.gear.locked?'・保護中':'')
            : mode==='materials'?(entry.def?.kind==='rarity_crystal'?(entry.id.startsWith('star_luck_crystal_')?'★'+entry.def.minStar+'〜'+entry.def.maxStar:'★共通'):'★'+entry.rank):''),
          entry.gear?null:el('span',{class:'shop-slot-count'},'×'+entry.owned));
        buttons.set(entry.id,button);return button;
      }));
      grid.scrollTop=0;
      if(selected) select(selected); else { delete state.selected[mode]; render(detail); }
      const unit=mode==='gear'?'個':'種類';
      render(summary,'全'+entries.length+unit+' ／ 該当'+filteredEntries.length+unit+
        (filteredEntries.length?' ／ '+(p.start+1)+'～'+p.end+'を表示':''));
      const goto = (page,focus) => { state.pages[mode]=page; drawPage(focus); };
      render(nav,
        el('button',{type:'button','data-storage-page':'first',disabled:p.page===0,onclick:()=>goto(0,'first')},'最初'),
        el('button',{type:'button','data-storage-page':'prev',disabled:p.page===0,onclick:()=>goto(p.page-1,'prev')},'前へ'),
        el('span',{},(p.page+1)+' / '+p.pages),
        el('button',{type:'button','data-storage-page':'next',disabled:p.page>=p.pages-1,onclick:()=>goto(p.page+1,'next')},'次へ'),
        el('button',{type:'button','data-storage-page':'last',disabled:p.page>=p.pages-1,onclick:()=>goto(p.pages-1,'last')},'最後'));
      render(results,summary,filteredEntries.length ? nav : null,
        selected ? el('div',{class:'shop-layout'},grid,detail)
          : el('p',{class:'shop-detail muted'},entries.length?'条件に合う所持品がありません。':'この種類の所持品はありません。'));
      if(focusPage) (nav.querySelector?.('[data-storage-page="'+focusPage+'"]:not([disabled])') ?? grid).focus?.({preventScroll:true});
    }
    function refresh(resetPage=true) {
      if(resetPage){state.pages[mode]=0; delete state.selected[mode];}
      filteredEntries=filterStorage(sortedFor(mode,sort),filter);
      drawPage();
    }
    const option = (id,title,current) => el('option',{value:id,selected:String(id)===String(current)},title);
    const selectControl=(label,key,choices,change) => el('label',{class:'storage-filter'},label,
      el('select',{class:'select','aria-label':label,onchange:e=>{filter[key]=e.target.value;change?.();refresh();}},
        choices.map(([id,title])=>option(id,title,filter[key]??''))));
    const subtypeHost=el('div',{class:'storage-subtype'});
    function drawSubtype() {
      const byType=new Map(entries.filter(e=>e.slot===filter.slot&&e.subtype).map(e=>[e.subtype,e.typeName]));
      if(!byType.has(filter.subtype)) filter.subtype='';
      render(subtypeHost,byType.size?selectControl('装備種別','subtype',[['','すべて'],...byType]):null);
    }
    function drawControls() {
      const stars=[...new Set(entries.filter(e=>e.rank>0 || (e.gear && e.def)).map(e=>e.rank))].sort((a,b)=>a-b);
      const rarities=[...rarityNames].filter(([id])=>entries.some(e=>e.rarity===id));
      const slots=STORAGE_SLOTS.filter(([id])=>entries.some(e=>e.slot===id));
      if(mode==='gear') {
        // 所持品が変わって以前の絞り込み候補が消えた場合、表示と条件を一致させる。
        if(!stars.some(n=>String(n)===String(filter.star))) filter.star='';
        if(!rarities.some(([id])=>id===filter.rarity)) filter.rarity='';
        if(!slots.some(([id])=>id===filter.slot)) filter.slot='';
        drawSubtype();
      }
      render(controls,
        el('label',{class:'storage-filter storage-search'},'名前検索',
          el('input',{type:'search',value:filter.query??'',placeholder:'名前の一部を入力','aria-label':'名前検索',
            oninput:e=>{filter.query=e.target.value;refresh();}})),
        mode==='gear'?[
          selectControl('★','star',[['','すべて'],...stars.map(n=>[String(n),'★'+n])]),
          selectControl('レアリティ','rarity',[['','すべて'],...rarities]),
          selectControl('装備部位','slot',[['','すべて'],...slots],()=>{filter.subtype='';drawSubtype();}),
          subtypeHost,
          selectControl('保護状態','protection',[['','すべて'],['locked','保護中'],['unlocked','未保護']]),
        ]:null,
        el('label',{class:'storage-filter'},'並べ替え',
          el('select',{class:'select','aria-label':'所持品の並べ替え',onchange:e=>{state.sorts[mode]=sort=e.target.value;refresh();}},
            options.map(([id,title])=>option(id,title,sort)))),
        el('button',{type:'button',class:'storage-reset',onclick:()=>{
          for(const key of Object.keys(filter)) delete filter[key];drawControls();refresh();
        }},'絞り込み解除'));
    }
    const tabs=el('div',{class:'district-switch storage-tabs',role:'group','aria-label':'所持品の種類'},
      modes.map(m=>el('button',{type:'button','data-storage-tab':m.id,'aria-pressed':String(mode===m.id),
        onclick:()=>{state.mode=m.id;drawMode(true);}},m.label)));
    drawControls(); refresh(false); render(root,tabs,controls,results);
    if(focusTab) tabs.querySelector?.('[aria-pressed="true"]')?.focus?.({preventScroll:true});
  }
  drawMode();return root;
}
