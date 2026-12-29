import { catalogNameMatches,catalogSearch } from './catalog-search.js';
import { el, render } from '../dom.js?v=step9-debug-cleanup-1';
import { DUNGEON_LOOT_CATEGORIES } from '../dungeon-loot-profile.js';
import { guildHabitatOffers } from '../guild-habitat.js?v=town-step5-1';
import { regionName, worldNode } from '../world-journey.js?v=d-route-1';
import { dropRefreshSiteInfo, showSiteDropRates, lootCategoryIcon, lootThemeChip } from './drop-refresh-catalog.js?v=perf-step8-1';

const ALL = 'all';
const fmtRate = n => (Math.round(n*1000)/10)+'%';
const themeOrder = ['family','element','status','species','role'];
const themeGroupNames = {family:'エンチャント系統',element:'属性',status:'状態異常',species:'種族',role:'その他の効果'};

// This is also the disclosure boundary: even filter options are derived only
// from purchased, discovered, published sites, never from the master list.
export function lootCatalogRows(data, game) {
  return guildHabitatOffers(data,game).filter(o=>o.purchased).flatMap(offer=>{
    const info=dropRefreshSiteInfo(data,offer.id);
    const node=worldNode(data,offer.id);
    if (!info?.tendency || !node || node.pending) return [];
    return [{ id:offer.id, name:offer.name, region:node.region??1, regionName:regionName(data,node.region??1), info }];
  }).sort((a,b)=>a.info.star-b.info.star||a.region-b.region);
}

export function lootCatalogThemeOptions(rows) {
  const themes = new Map();
  for (const {info:{tendency:t}} of rows) {
    themes.set(t.primaryKey,t.primary); if(t.secondaryKey)themes.set(t.secondaryKey,t.secondary);
  }
  return themeOrder.map(group=>({
    label:themeGroupNames[group],
    options:[...themes].filter(([key])=>key.startsWith(group+':')).sort((a,b)=>a[1].localeCompare(b[1],'ja'))
      .map(([value,label])=>({value,label})),
  })).filter(group=>group.options.length);
}

export function filterLootCatalogRows(rows, {star=ALL,category=ALL,theme=ALL,query='',region=ALL}={}) {
  return rows.filter(({info,name,region:regionId})=>catalogNameMatches(name,query)&&(region===ALL||String(regionId)===String(region))&&(star===ALL||String(info.star)===String(star))
    && (category===ALL||(category==='none'?!info.tendency.categoryKey:info.tendency.categoryKey===category))
    && (theme===ALL||info.tendency.primaryKey===theme||info.tendency.secondaryKey===theme))
    .sort((a,b)=>theme===ALL?0:Number(b.info.tendency.primaryKey===theme)-Number(a.info.tendency.primaryKey===theme));
}

function choice(label,value,options,onChange) {
  return el('label',{},label,el('select',{class:'select','aria-label':label,onchange:e=>onChange(e.target.value)},
    options.map(option=>option.options
      ? el('optgroup',{label:option.label},option.options.map(o=>el('option',{value:o.value,selected:o.value===value},o.label)))
      : el('option',{value:option.value,selected:option.value===value},option.label))));
}
const allOption={value:ALL,label:'すべて'};

export function lootCatalogView(data,game,state,onHabitat) {
  const rows=lootCatalogRows(data,game);
  if(!rows.length) return el('section',{class:'loot-catalog','aria-label':'戦利品図鑑'},
    el('h3',{},'戦利品図鑑'),
    el('p',{class:'muted'},'購入済みのダンジョン情報がありません。ダンジョン情報を購入すると、装備やエンチャントの傾向を検索できます。'),
    onHabitat ? el('button',{type:'button',class:'primary',onclick:()=>onHabitat()},'ダンジョン情報へ') : null);
  const stars=[...new Set(rows.map(row=>row.info.star))].sort((a,b)=>a-b).map(star=>({value:String(star),label:'★'+star}));
  const categories=Object.entries(DUNGEON_LOOT_CATEGORIES).map(([value,label])=>({value,label}));
  const themes=lootCatalogThemeOptions(rows);
  const regions=[...new Map(rows.map(row=>[String(row.region),{value:String(row.region),label:row.regionName}])).values()];
  const exists=(value,options)=>options.some(o=>o.value===value);
  if(!exists(state.star,stars)) state.star=ALL;
  if(!exists(state.category,[...categories,{value:'none'}])) state.category=ALL;
  if(!exists(state.theme,themes.flatMap(group=>group.options))) state.theme=ALL;
  if(!exists(state.region,regions))state.region=ALL;
  const count=el('p',{class:'loot-catalog-count small muted','aria-live':'polite'});
  const list=el('div',{class:'loot-catalog-results','aria-label':'検索結果'});
  const update=(key,value)=>{state[key]=value;draw();};
  function draw(focusId) {
    const visible=filterLootCatalogRows(rows,state);
    if(!visible.some(row=>row.id===state.selected))state.selected=null;
    count.textContent=visible.length+' / '+rows.length+' 地点';
    const buttons=new Map();
    render(list,visible.length ? visible.map(row=>{
      const {id,name,regionName,info}=row,t=info.tendency;
      const category=t.categoryKey;
      const rate=info.categories.find(r=>r.key===category)?.rate;
      const open=state.selected===id, detailId='loot-catalog-site-'+id;
      const button=el('button',{type:'button',class:'loot-catalog-result-button','aria-expanded':String(open),
        'aria-controls':detailId,onclick:()=>{state.selected=open?null:id;draw(id);}},
        el('div',{class:'loot-catalog-result-heading'},
          el('strong',{},name),el('span',{class:'site-loot-star'},'★'+info.star)),
        el('small',{class:'muted'},regionName+' ／ 全'+info.floors+'階'),
        el('div',{class:'loot-catalog-result-tags'},
          el('span',{class:'loot-catalog-category-chip'+(category?' is-favored':'')},
            category?lootCategoryIcon(category):null,category?t.category+' '+fmtRate(rate):'部位補正なし'),
          lootThemeChip(t.primaryKey,t.primary,t.v4?null:'主'),
          t.v4?null:lootThemeChip(t.secondaryKey,t.secondary,'副')),
        el('span',{class:'loot-catalog-expand small'},open?'閉じる ▴':'詳細 ▾'));
      buttons.set(id,button);
      return el('article',{class:'loot-catalog-result'+(open?' is-open':'')},button,
        el('div',{id:detailId,class:'loot-catalog-result-detail',hidden:!open},
          open ? [showSiteDropRates(info,data),
            onHabitat ? el('button',{type:'button',class:'ghost loot-catalog-habitat-link',onclick:()=>onHabitat(id)},'この地点のダンジョン情報を見る') : null] : null));
    }) : el('p',{class:'muted loot-catalog-empty'},'条件に一致する購入済み地点はありません。'));
    if(focusId) buttons.get(focusId)?.focus({preventScroll:true});
  }
  const filters=el('div',{class:'loot-catalog-filters'},
    choice('地域',state.region,[allOption,...regions],v=>update('region',v)),
    choice('装備の★',state.star,[allOption,...stars],v=>update('star',v)),
    choice('装備傾向',state.category,[allOption,...categories,{value:'none',label:'部位補正なし'}],v=>update('category',v)),
    choice('エンチャント傾向',state.theme,[allOption,...themes],v=>update('theme',v)));
  draw();
  return el('section',{class:'loot-catalog','aria-label':'戦利品図鑑'},
    el('h3',{},'装備厳選先を探す'),catalogSearch('戦利品図鑑のダンジョン名検索',state,draw),filters,count,list);
}
