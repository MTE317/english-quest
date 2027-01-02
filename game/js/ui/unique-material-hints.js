import { CRAFT_DROP_ROWS } from '../crafting-loot-v1-data.js';
import { catalogMonster } from '../monster-catalog.js?v=enemy-category-icons-1';
import { knownHabitatSites } from '../monster-catalog-details.js?v=level-relative-playtest-5-star1-1';
import { hasGuildHabitat } from '../guild-habitat.js?v=loot-search-1';
// Public, read-only material hints. Never expose totals or unknown drops.
// Only already disclosed, never-acquired sources are eligible.
import { MAGIC_STONE_UNIQUE_MATERIALS } from '../magic-stone-unique-data.js';
import { fixedEquipmentRun } from '../fixed-equipment-acquisition.js?v=loot-search-1';
import { monsterUnlocks } from '../monster-catalog.js?v=enemy-category-icons-1';
import { magicUniqueSource } from '../magic-stone-economy.js?v=magic-stone-economy-2';
import { revealedUniqueMaterialSites } from './magic-material-disclosure.js?v=level-relative-playtest-5-star1-1';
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
  if(data.craftingRecipesV1===true){
    const row=CRAFT_DROP_ROWS.find(r=>r[0]===monster.id);
    return row?{status:'material',id:row[3],name:data.materials.get(row[3]).name,chance:row[5]}:{status:'none'};
  }
  const row=magicUniqueSource(monster.id);
  return row?{status:'material',id:row.id,name:row.name,chance:row.chance}:{status:'none'};
}

// Known enemy and confirmed location must both be present before exposing
// the star-dependent common material and exact source.
export function craftingMonsterDropsAtSite(data,game,monster,siteId){
  if(data.craftingRecipesV1!==true||monsterUniqueDropHint(data,game,monster)?.status!=='material')return [];
  const site=knownHabitatSites(data,game,monster).find(s=>s.id===siteId&&(s.observed||hasGuildHabitat(game,s.id)));
  if(!site)return [];
  const row=CRAFT_DROP_ROWS.find(r=>r[0]===monster.id&&r[1]===site.star);
  if(!row)return [];
  return [[row[2],row[4]],[row[3],row[5]]].map(([id,chance])=>({id,name:data.materials.get(id).name,chance}));
}
export function siteUncollectedMaterials(data,game,siteId){
  if(!active(data,game))return [];
  const node=data.worldRoutes?.nodes?.find(n=>n.id===siteId&&!n.pending);
  if(!node||!game.worldJourney?.seen?.includes(node.key))return [];
  const uncollected=[];
  if(data.craftingRecipesV1===true){
    const byId=new Map();
    for(const enemyId of game.catalog?.monsters??[]){
      const monster=catalogMonster(data,enemyId);
      for(const row of craftingMonsterDropsAtSite(data,game,monster,siteId))
        if(!game.discoveredMaterials?.[row.id]&&!(game.storage?.materials?.[row.id]>0)&&!byId.has(row.id))
          byId.set(row.id,{...row,enemyName:monster.name});
    }
    return [...byId.values()].sort((a,b)=>a.name.localeCompare(b.name,'ja'));
  }
  for(const row of sourcesBySite.get(siteId)??[]){
    // Acquisition history, not current stock: crafting and sale must never
    // revive a hint. Positive stock also covers an older, not yet recorded save.
    if(game.discoveredMaterials?.[row.id]===true||game.storage?.materials?.[row.id]>0)continue;
    // Use the existing five-defeat and observed/purchased habitat disclosure.
    const site=revealedUniqueMaterialSites(data,game,row.id).find(s=>s.id===siteId);
    if(!site)continue;
    uncollected.push({id:row.id,name:row.name,enemyName:site.enemyName,chance:row.chance});
  }
  return uncollected.sort((a,b)=>a.name.localeCompare(b.name,'ja'));
}

const pct=chance=>Math.round(chance*100)+'%';
export function siteUniqueMaterialSummary(data,game,siteId){
  if(!siteUncollectedMaterials(data,game,siteId).length)return null;
  return el('span',{class:'journey-discovery-status unique-source-summary'},'未入手素材');
}

export function siteUniqueMaterialPanel(data,game,siteId){
  const rows=siteUncollectedMaterials(data,game,siteId);
  if(!rows.length)return null;
  return el('details',{class:'unique-source-panel'},
    el('summary',{},'未入手素材'),
    el('ul',{class:'unique-source-list'},rows.map(row=>
      el('li',{},materialIcon(row.id),el('div',{},el('strong',{},row.name),
        el('small',{},row.enemyName)),el('strong',{},pct(row.chance))))),
    el('p',{class:'small muted'},data.craftingRecipesV1===true?'通常・レア素材の基礎ドロップ率（敵1体あたり）。':'固有素材の基礎ドロップ率（敵1体あたり）。'));
}

export function monsterUniqueDropBadge(data,game,monster){
  const hint=monsterUniqueDropHint(data,game,monster);
  if(!hint||hint.status==='unknown')return null;
  return el('small',{class:'unique-drop-badge'+(hint.status==='material'?' has-material':'')},
    hint.status==='material'?materialIcon(hint.id):null,hint.status==='material'?'固有素材あり':'固有素材なし');
}
