import { materialASite,jewelId } from '../material-economy-a.js?v=magic-stone-economy-2';
import { magicCoreId,magicSiteImprints } from '../magic-stone-economy.js?v=magic-stone-economy-2';
import { catalystSources } from '../fixed-equipment-economy.js?v=loot-search-1';
import { MAGIC_STONE_UNIQUE_MATERIALS } from '../magic-stone-unique-data.js';
import { monsterUniqueDropHint, craftingMonsterDropsAtSite } from './unique-material-hints.js?v=level-relative-playtest-5-star1-1';
import { revealedUniqueMaterialSites, magicMaterialPresentation } from './magic-material-disclosure.js?v=level-relative-playtest-5-star1-1';
import { fixedEquipmentRun } from '../fixed-equipment-acquisition.js?v=loot-search-1';
import { el,render } from '../dom.js?v=step9-debug-cleanup-1';
import { storagePage } from '../storage-list.js?v=equipment-ui2-1';
import { catalogPagination } from './catalog-pagination.js?v=step9-debug-cleanup-1';
import { catalogMonster,monsterUnlocks } from '../monster-catalog.js?v=enemy-category-icons-1';
import { catalogSites,knownHabitatSites } from '../monster-catalog-details.js?v=level-relative-playtest-5-star1-1';
import { dropRefreshMonsterInfo } from './drop-refresh-catalog.js?v=collection-xp-d-1';
import { materialIcon } from './item-icons.js?v=unique-crystals-extra-1';
import { guildHabitatOffers,hasGuildHabitat } from '../guild-habitat.js?v=loot-search-1';

const kindName={jewel:'宝珠',common:'通常素材',rare:'希少素材',season_rare:'希少素材',boss:'ボス素材',legend:'レジェンド素材',rarity_crystal:'魔晶石',essence:'エッセンス',material:'素材',magic_core:'魔石原石',magic_imprint:'刻印石',magic_unique:'敵固有素材',magic_catalyst:'武器触媒'};
const materialKind=def=>kindName[def.stoneType]??(def.id?.startsWith('ms_catalyst_')?'武器触媒':kindName[def.kind])??'その他の素材';
// The existing acquisition history and already unlocked bestiary drop rows are
// the only disclosure boundaries. Never enumerate undiscovered master names.
export function materialCatalogRows(data,game) {
  const owned=game.storage?.materials??{}, known=game.discoveredMaterials??{}, rows=new Map();
  const ensure=id=>{
    const def=data.materials.get(id); if(!def)return null;
    const fixedMagic=/^ms_(?:core|imprint|unique|catalyst)_/.test(id);
    const band=/^ms_(?:core|unique)_(low|mid|high)(?:_|$)/.exec(id)?.[1];
    if(!rows.has(id))rows.set(id,{id,name:def.name,kind:materialKind(def),rank:fixedMagic?0:Number(def.rank)||0,
      grade:band?{low:'下級',mid:'中級',high:'上級'}[band]:null,owned:owned[id]??0,
      collected:known[id]===true||(owned[id]??0)>0,def,sources:[]});
    return rows.get(id);
  };
  for(const id of new Set([...Object.keys(known).filter(id=>known[id]===true),...Object.keys(owned).filter(id=>owned[id]>0)]))ensure(id);
  const sitesFor=fixedEquipmentRun(game)?knownHabitatSites:catalogSites;
  for(const id of new Set(game.catalog?.monsters??[])) {
    const monster=catalogMonster(data,id);
    if(!monster||monster.isRare||monster.arenaOnly||!monsterUnlocks(monster,game.catalog?.defeats?.[id]??0).drops)continue;
    for(const site of sitesFor(data,game,monster)) {
      if(fixedEquipmentRun(game)&&!site.observed&&!hasGuildHabitat(game,site.id))continue;
      const drops=fixedEquipmentRun(game)?[...catalystSources(monster.types).map(id=>({id})),...craftingMonsterDropsAtSite(data,game,monster,site.id)]:dropRefreshMonsterInfo(data,game,monster,site.id)?.rewards?.find(r=>r.star===site.star)?.materials??[];
      for(const drop of drops) {
        const row=ensure(drop.id);if(!row)continue;
        if(!row.sources.some(s=>s.siteId===site.id&&s.monsterId===id))row.sources.push({siteId:site.id,siteName:site.name,star:site.star,monsterId:id,monsterName:monster.name});
      }
    }
  }
  if(fixedEquipmentRun(game))for(const {id,enemyId} of MAGIC_STONE_UNIQUE_MATERIALS){
    const sites=revealedUniqueMaterialSites(data,game,id);
    const monster=catalogMonster(data,enemyId);
    const hint=monsterUniqueDropHint(data,game,monster);
    // Five defeats reveal the material even if an old save has no site history.
    // The exact site still needs an observed or purchased location.
    const row=sites.length||hint?.status==='material'?ensure(id):rows.get(id);
    if(!row)continue;
    if(data.fixedEquipmentPublicRelease===true){
      row.regions=magicMaterialPresentation(data,game,id).regions??[];
      if(hint?.status==='material')row.dropMonster={id:monster.id,name:monster.name,chance:hint.chance};
    }
    for(const site of sites)if(!row.sources.some(s=>s.siteId===site.id&&s.monsterId===site.enemyId))row.sources.push({siteId:site.id,siteName:site.name,star:site.star,monsterId:site.enemyId,monsterName:site.enemyName});
  }
  if(data.craftingRecipesV1===true&&fixedEquipmentRun(game))for(const enemyId of game.catalog?.monsters??[]){
    const monster=catalogMonster(data,enemyId),hint=monsterUniqueDropHint(data,game,monster);
    if(hint?.status!=='material'||!hint.id.startsWith('craft_rare_'))continue;
    const row=ensure(hint.id);
    if(!row)continue;
    row.regions=magicMaterialPresentation(data,game,hint.id).regions??[];
    row.dropMonster={id:monster.id,name:monster.name,chance:hint.chance};
  }
  if(data.craftingNoQualityV1===true)for(const row of rows.values()){
    if(!row.collected||!data.legendSource?.(row.id))continue;
    for(const site of revealedUniqueMaterialSites(data,game,row.id))
      if(!row.sources.some(s=>s.siteId===site.id&&s.monsterId===site.enemyId))row.sources.push({siteId:site.id,siteName:site.name,star:site.star,monsterId:site.enemyId,monsterName:site.enemyName});
  }
  // A purchased site explains its independent site rewards without exposing
  // any hidden encounter. Known/owned material names alone do not reveal sites.
  if(fixedEquipmentRun(game))for(const offer of guildHabitatOffers(data,game).filter(o=>o.purchased)){
    const site=data.worldRoutes.nodes.find(n=>n.id===offer.id);
    if(!site)continue;
    const jewel=materialASite(site.id)?.jewel;
    for(const id of [magicCoreId(site.rank),...magicSiteImprints(site.id),...(jewel?[jewelId(jewel)]:[])]){
      const row=ensure(id);if(!row)continue;
      if(!row.sources.some(s=>s.siteId===site.id))row.sources.push({siteId:site.id,siteName:offer.name,star:site.rank,monsterName:'地点報酬'});
    }
  }
  return [...rows.values()].sort((a,b)=>Number(b.collected)-Number(a.collected)||a.rank-b.rank||a.name.localeCompare(b.name,'ja'));
}
export function filterMaterialCatalog(rows,state={}) {
  const query=String(state.query??'').normalize('NFKC').trim().toLocaleLowerCase('ja');
  return rows.filter(row=>(!state.rank||String(row.rank)===String(state.rank))
    &&(!state.kind||row.kind===state.kind)&&(!state.collectedOnly||row.collected)
    &&(!query||[row.name,row.dropMonster?.name,...row.sources.flatMap(s=>[s.monsterName,s.siteName]),...(row.regions??[]).map(r=>r.name)]
      .some(value=>String(value??'').normalize('NFKC').toLocaleLowerCase('ja').includes(query))));
}
export function materialCatalogView(data,game,state,onHabitat,onMonster) {
  const rows=materialCatalogRows(data,game);
  const roots=new Set(guildHabitatOffers(data,game).map(o=>o.id));
  const ranks=[...new Set(rows.map(r=>r.rank).filter(n=>n>0))].sort((a,b)=>a-b);
  const kinds=[...new Set(rows.map(r=>r.kind))].sort((a,b)=>a.localeCompare(b,'ja'));
  if(!ranks.includes(Number(state.rank)))state.rank='';
  if(!kinds.includes(state.kind))state.kind='';
  const list=el('div',{class:'shop-grid',role:'group','aria-label':'素材一覧'}), detail=el('section',{class:'shop-detail','aria-label':'素材の詳細'}),
    pages=el('div'),count=el('p',{class:'small muted','aria-live':'polite'});
  const filter=(key,value)=>{state[key]=value;state.page=0;draw();};
  const choice=(label,key,opts)=>el('label',{},label,el('select',{'aria-label':label,onchange:e=>filter(key,e.target.value)},
    [['','すべて'],...opts].map(([value,name])=>el('option',{value,selected:value===(state[key]??'')},name))));
  function draw(){
    const matched=filterMaterialCatalog(rows,state),page=storagePage(matched,state.page??0);state.page=page.page;
    const selected=page.entries.find(row=>row.id===state.selected)??page.entries[0];
    state.selected=selected?.id??null;
    count.textContent='判明 '+rows.length+'種 ／ 入手済み '+rows.filter(r=>r.collected).length+'種 ／ 該当 '+matched.length+'種';
    render(pages,catalogPagination(page,'素材図鑑のページ',n=>{state.page=n;draw();}));
    render(list,page.entries.map(row=>el('button',{type:'button',class:'shop-slot','aria-pressed':String(row===selected),onclick:()=>{state.selected=row.id;draw();}},
      materialIcon(row.def,row.id),el('span',{class:'shop-slot-name'},row.name),el('small',{},row.collected?'所持 '+row.owned:'未入手'))));
    if(!selected){render(detail,el('p',{class:'muted'},rows.length?'条件に合う素材がありません。':'素材を入手するか、モンスター図鑑のドロップ情報を解放すると表示されます。'));return;}
    render(detail,el('header',{},materialIcon(selected.def,selected.id),el('h2',{},selected.name)),
      el('p',{class:'small muted'},[selected.grade??(selected.rank?'★'+selected.rank:''),selected.kind,selected.collected?'入手済み':selected.sources.length?'入手先判明':'情報判明'].filter(Boolean).join(' ／ ')),
      selected.id.startsWith('ms_catalyst_')?el('p',{},selected.def.description):null,
      el('p',{},'所持 '+selected.owned+'個'),
      selected.dropMonster?el('div',{},el('p',{},'ドロップ：'+selected.dropMonster.name+' ／ '+Math.round(selected.dropMonster.chance*100)+'%（1体あたり）'),
        onMonster?el('button',{type:'button',class:'ghost',onclick:()=>onMonster(selected.dropMonster.id)},'モンスター図鑑で見る'):null):null,
      selected.regions?.length?el('p',{class:'small muted'},'入手地域：'+selected.regions.map(r=>r.name+(r.unlocked?'':'（未解放地域）')).join('・')):null,
      el('h3',{},'判明した入手先'),
      selected.sources.length?el('ul',{class:'catalog-action-list'},selected.sources.map(source=>el('li',{},
        el('strong',{},source.monsterName),onHabitat&&roots.has(source.siteId)?
          el('button',{type:'button',class:'ghost',onclick:()=>onHabitat(source.siteId)},'★'+source.star+' '+source.siteName):el('span',{},'★'+source.star+' '+source.siteName)))):
        el('p',{class:'small muted'},selected.dropMonster?'地点の確認には、その地点で遭遇するかダンジョン情報の購入が必要です。':'確認済みの入手先はありません。'));
  }
  const publicSearch=data.fixedEquipmentPublicRelease===true&&fixedEquipmentRun(game);
  if(!publicSearch)state.query='';
  const controls=el('div',{class:'catalog-filters material-catalog-filters'},
    publicSearch?el('label',{class:'material-search'},'素材・敵・入手先で検索',
      el('input',{type:'search','aria-label':'素材・敵・入手先で検索',value:state.query??'',placeholder:'素材名・モンスター名など',oninput:e=>filter('query',e.target.value)})):null,
    ranks.length?choice('素材の★','rank',ranks.map(n=>[String(n),'★'+n])):null,
    kinds.length?choice('素材の種類','kind',kinds.map(k=>[k,k])):null,
    el('label',{},el('input',{type:'checkbox',checked:state.collectedOnly,onchange:e=>filter('collectedOnly',e.target.checked)}),'入手済みのみ'));
  draw();
  return el('section',{class:'gear-catalog material-catalog','aria-label':'素材図鑑'},
    controls,count,pages,el('div',{class:'shop-layout'},list,detail));
}
