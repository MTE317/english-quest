// Public, read-only material hints. A discovered dungeon may reveal its total
// number of unique drops, but never links a hidden drop to a specific enemy.
import { MAGIC_STONE_UNIQUE_MATERIALS } from '../magic-stone-unique-data.js';
import { fixedEquipmentRun } from '../fixed-equipment-acquisition.js?v=loot-search-1';
import { monsterUnlocks } from '../monster-catalog.js?v=enemy-category-icons-1';
import { magicUniqueSource } from '../magic-stone-economy.js?v=loot-search-1';
import { revealedUniqueMaterialSites } from './magic-material-disclosure.js?v=loot-search-1';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { materialIcon } from './item-icons.js?v=unique-crystals-extra-1';

const sourcesBySite=new Map();
for(const row of MAGIC_STONE_UNIQUE_MATERIALS)for(const siteId of row.sites){
  if(!sourcesBySite.has(siteId))sourcesBySite.set(siteId,[]);
  sourcesBySite.get(siteId).push(row);
}
const active=(data,game)=>data.fixedEquipmentPublicRelease===true&&fixedEquipmentRun(game);

// The unknown result has no ID, material name, rate, or presence flag.
export function monsterUniqueDropHint(data,game,monster){
  if(!active(data,game)||!monster||monster.arenaOnly||monster.isRare)return null;
  if(!game.catalog?.monsters?.includes(monster.id)||
     !monsterUnlocks(monster,game.catalog?.defeats?.[monster.id]??0,game.catalog?.affinities?.[monster.id]).drops)
    return {status:'unknown'};
  const row=magicUniqueSource(monster.id);
  return row?{status:'material',id:row.id,name:row.name,chance:row.chance}:{status:'none'};
}

export function siteUniqueMaterialHint(data,game,siteId){
  if(!active(data,game))return null;
  const node=data.worldRoutes?.nodes?.find(n=>n.id===siteId&&!n.pending);
  if(!node||!game.worldJourney?.seen?.includes(node.key))return null;
  const rows=sourcesBySite.get(siteId)??[];
  const known=[];
  for(const row of rows){
    // Reuse the exact location-disclosure rule (five defeats and observed or
    // purchased site), even if already owning the material.
    const site=revealedUniqueMaterialSites(data,game,row.id).find(s=>s.id===siteId);
    if(!site)continue;
    known.push({id:row.id,name:row.name,enemyName:site.enemyName,chance:row.chance,owned:game.storage?.materials?.[row.id]??0});
  }
  known.sort((a,b)=>a.name.localeCompare(b.name,'ja'));
  return {total:rows.length,unknown:rows.length-known.length,known};
}

const pct=chance=>Math.round(chance*100)+'%';
export function siteUniqueMaterialSummary(data,game,siteId){
  const hint=siteUniqueMaterialHint(data,game,siteId);
  if(!hint)return null;
  return el('span',{class:'unique-source-summary'},hint.total?'固有素材 '+hint.known.length+'/'+hint.total+'種判明':'固有素材 なし');
}

export function siteUniqueMaterialPanel(data,game,siteId){
  const hint=siteUniqueMaterialHint(data,game,siteId);
  if(!hint)return null;
  return el('details',{class:'unique-source-panel'},
    el('summary',{},hint.total?'固有素材 '+hint.known.length+'/'+hint.total+'種判明':'固有素材 なし'),
    hint.known.length?el('ul',{class:'unique-source-list'},hint.known.map(row=>
      el('li',{},materialIcon(row.id),el('div',{},el('strong',{},row.name),
        el('small',{},row.enemyName+' ／ 所持 '+row.owned+'個')),el('strong',{},pct(row.chance))))):null,
    hint.unknown?el('p',{class:'small muted'},'未確認 '+hint.unknown+'種。対象の敵を5体討伐し、この地点で遭遇するかダンジョン情報を購入すると入手先が判明します。'):null,
    hint.total?el('p',{class:'small muted'},'固有素材の基礎ドロップ率（敵1体あたり）。'):null);
}

export function monsterUniqueDropBadge(data,game,monster){
  const hint=monsterUniqueDropHint(data,game,monster);
  if(!hint||hint.status==='unknown')return null;
  return el('small',{class:'unique-drop-badge'+(hint.status==='material'?' has-material':'')},
    hint.status==='material'?materialIcon(hint.id):null,hint.status==='material'?'固有素材あり':'固有素材なし');
}
