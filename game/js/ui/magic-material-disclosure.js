import { hasGuildHabitat } from '../guild-habitat.js?v=town-step5-1';
import { MAGIC_STONE_UNIQUE_MATERIALS } from '../magic-stone-unique-data.js';
import { magicUniqueSource } from '../magic-stone-economy.js';
import { catalogMonster, monsterUnlocks } from '../monster-catalog.js?v=job-arena-1';
import { knownHabitatSites } from '../monster-catalog-details.js?v=perf-step8-1';
const uniqueById=new Map(MAGIC_STONE_UNIQUE_MATERIALS.map(row=>[row.id,row]));
export function revealedUniqueMaterialSites(data,game,id){
  const row=uniqueById.get(id);
  if(!row||!(game.catalog?.monsters??[]).includes(row.enemyId))return [];
  const monster=catalogMonster(data,row.enemyId);
  if(!monster||!monsterUnlocks(monster,game.catalog?.defeats?.[row.enemyId]??0).drops)return [];
  return knownHabitatSites(data,game,monster).filter(site=>(site.observed||hasGuildHabitat(game,site.id))&&row.sites.includes(site.id)&&magicUniqueSource(row.enemyId,site.star)?.id===id)
    .map(site=>({...site,enemyId:monster.id,enemyName:monster.name}));
}
export function magicMaterialLabel(data,game,id){
  if(uniqueById.has(id)&&!game.discoveredMaterials?.[id]&&!(game.storage?.materials?.[id]>0)&&!revealedUniqueMaterialSites(data,game,id).length)
    return '未確認の固有素材';
  return data.materials.get(id)?.name??'未確認の素材';
}
