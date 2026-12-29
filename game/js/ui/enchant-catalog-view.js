import { catalogNameMatches,catalogSearch } from './catalog-search.js';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { ENCHANT_CATALOG_SLOTS, ENCHANT_CATALOG_THEMES, enchantCatalogRows, enchantCatalogRanges,
  enchantCatalogNotes, enchantCatalogMaterials, enchantCatalogSites } from '../enchant-catalog.js?v=perf-step8-1';
import { materialIcon } from './item-icons.js?v=material-detail-1';
import { lootCatalogRows } from './loot-catalog-view.js?v=equipment-ui4-1';

const note = text=>el('p',{class:'small muted catalog-note'},text);
const section = (title,...children)=>el('section',{class:'catalog-section'},el('h3',{},title),children);
function choice(label,value,options,change) {
  return el('label',{class:'enchant-catalog-choice'},label,el('select',{class:'select','aria-label':label,onchange:e=>change(e.target.value)},
    options.map(o=>el('option',{value:o.value,selected:String(o.value)===String(value)},o.label))));
}

export function enchantCatalogView(data, game, state, onHabitat) {
  const rows=enchantCatalogRows(data), sites=lootCatalogRows(data,game);
  if(!ENCHANT_CATALOG_THEMES.some(t=>t.id===state.theme))state.theme=ENCHANT_CATALOG_THEMES[0].id;
  if(!Number.isInteger(state.star)||state.star<1||state.star>12)state.star=1;
  const tabs=el('div',{class:'gear-categories enchant-catalog-themes',role:'group','aria-label':'エンチャントの分類'});
  const familyControl=el('div',{class:'enchant-catalog-family'});
  const list=el('div',{class:'enchant-catalog-list',role:'group','aria-label':'エンチャント一覧'});
  const detail=el('section',{class:'shop-detail enchant-catalog-detail','aria-label':'エンチャントの詳細','aria-live':'polite'});
  const count=el('p',{class:'small muted enchant-catalog-count','aria-live':'polite'});
  function show(entry) {
    state.selected=entry.id;
    for(const button of list.children)button.setAttribute('aria-pressed',String(button.getAttribute('data-enchant')===entry.id));
    const materials=enchantCatalogMaterials(data,entry);
    const matching=enchantCatalogSites(sites,entry,state.star);
    const drawStar=value=>{state.star=Number(value);show(entry);detail.querySelector?.('select')?.focus({preventScroll:true});};
    render(detail,
      el('div',{class:'enchant-catalog-title'},materials[0]?materialIcon(materials[0]):null,el('h2',{},entry.label)),
      note(entry.description),
      section('付与対象',el('div',{class:'enchant-catalog-slots'},entry.slots.map(slot=>el('span',{},ENCHANT_CATALOG_SLOTS[slot])))),
      section('効果範囲',
        choice('装備の★',state.star,Array.from({length:12},(_,i)=>({value:i+1,label:'★'+(i+1)})),drawStar),
        el('dl',{class:'catalog-pairs enchant-catalog-ranges'},enchantCatalogRanges(data,entry,state.star).map(row=>
          el('div',{},el('dt',{'data-rarity':row.rarity},row.label),
            el('dd',{},row.values.map(v=>el('span',{class:'enchant-catalog-amount'},v.label?v.label+'：':'',v.amount)))))),
        enchantCatalogNotes(data,entry).map(note)),
      section('対応する刻印石',materials.map(m=>el('div',{class:'enchant-catalog-material'},materialIcon(m),el('span',{},m.name)))),
      section('同系統のダンジョン（★'+state.star+'）',
        matching.length?note('購入済みの情報から、同系統の付与傾向を持つ地点を表示。'):note('該当する購入済みダンジョン情報はありません。'),
        matching.map(site=>onHabitat?el('button',{type:'button',class:'ghost enchant-catalog-site',onclick:()=>onHabitat(site.id)},site.name):el('p',{},site.name))));
  }
  function draw(focusId) {
    const themed=rows.filter(row=>row.theme===state.theme);
    const families=[...new Map(themed.map(row=>[row.family,row.familyLabel]))];
    if(!families.some(([id])=>id===state.family))state.family='all';
    for(const button of tabs.children)button.setAttribute('aria-pressed',String(button.getAttribute('data-theme')===state.theme));
    render(familyControl,choice('系統',state.family,[{value:'all',label:'すべて'},...families.map(([value,label])=>({value,label}))],
      value=>{state.family=value;state.selected=null;draw('family');}));
    const visible=themed.filter(row=>(state.family==='all'||row.family===state.family)&&catalogNameMatches(row.label,state.query));
    count.textContent=visible.length+' / '+rows.length+' 種類';
    const entry=visible.find(row=>row.id===state.selected)??visible[0];
    render(list,visible.map(row=>el('button',{type:'button',class:'enchant-catalog-item','data-enchant':row.id,
      'aria-pressed':String(row===entry),onclick:()=>show(row)},
      row.stones[0]?materialIcon(row.stones[0]):null,el('span',{},row.label))));
    list.scrollTop=0;
    if(entry)show(entry);
    else render(detail,note('該当するエンチャントはありません。'));
    if(focusId==='family')familyControl.querySelector?.('select')?.focus({preventScroll:true});
  }
  for(const theme of ENCHANT_CATALOG_THEMES)tabs.append(el('button',{type:'button','data-theme':theme.id,
    onclick:()=>{state.theme=theme.id;state.family='all';state.selected=null;draw();}},
    theme.label,el('small',{},rows.filter(row=>row.theme===theme.id).length+'種類')));
  draw();
  return el('section',{class:'gear-catalog enchant-catalog','aria-label':'エンチャント図鑑'},tabs,catalogSearch('エンチャント図鑑の名前検索',state,()=>{state.selected=null;draw();}),familyControl,count,
    el('div',{class:'enchant-catalog-layout'},list,detail));
}
