import { hasGuildHabitat } from '../guild-habitat.js?v=enemy-redesign-runtime-3';
import { MAGIC_STONE_UNIQUE_MATERIALS } from '../magic-stone-unique-data.js';
import { magicUniqueSource } from '../magic-stone-economy.js';
import { catalogMonster, monsterUnlocks } from '../monster-catalog.js?v=job-arena-1';
import { knownHabitatSites } from '../monster-catalog-details.js?v=enemy-redesign-runtime-3';
const uniqueById=new Map(MAGIC_STONE_UNIQUE_MATERIALS.map(row=>[row.id,row]));
export function revealedUniqueMaterialSites(data,game,id){
  const row=uniqueById.get(id);
  if(!row||!(game.catalog?.monsters??[]).includes(row.enemyId))return [];
  const monster=catalogMonster(data,row.enemyId);
  if(!monster||!monsterUnlocks(monster,game.catalog?.defeats?.[row.enemyId]??0).drops)return [];
  return knownHabitatSites(data,game,monster).filter(site=>(site.observed||hasGuildHabitat(game,site.id))&&row.sites.includes(site.id)&&magicUniqueSource(row.enemyId,site.star)?.id===id)
    .map(site=>({...site,enemyId:monster.id,enemyName:monster.name}));
}
// Do not expose site or enemy identity in the regional hint.
function uniqueMaterialRegions(data,game,row){
  const ids=new Set((data.worldRoutes?.nodes??[]).filter(n=>!n.pending&&row.sites.includes(n.id)).map(n=>n.region??1));
  const open=new Set(game.worldJourney?.stones??[]);
  const unlocked=new Set((data.worldRoutes?.stones??[]).filter(s=>open.has(s.id)).map(s=>s.region??1));
  return [...ids].sort((a,b)=>a-b).map(id=>({
    id,name:data.worldRoutes?.regions?.[id]?.name??'MAP '+id,unlocked:unlocked.has(id),
  }));
}
// 工房と魔石図鑑は、名称・絵柄・等級の公開条件をすべて共有する。
export function magicMaterialPresentation(data,game,id){
  const unique=uniqueById.get(id);
  if(unique&&data.fixedEquipmentPublicRelease===true){
    const regions=uniqueMaterialRegions(data,game,unique);
    const acquired=game.discoveredMaterials?.[id]===true||game.storage?.materials?.[id]>0;
    if(!acquired)return {label:'？？？（未発見素材）',iconId:'material',sites:[],regions};
    return {label:data.materials.get(id)?.name??unique.name,iconId:id,sites:revealedUniqueMaterialSites(data,game,id),regions};
  }
  const sites=revealedUniqueMaterialSites(data,game,id);
  if(uniqueById.has(id)&&!game.discoveredMaterials?.[id]&&!(game.storage?.materials?.[id]>0)&&!sites.length)
    return {label:'未確認の固有素材',iconId:'material',sites};
  return {label:data.materials.get(id)?.name??'未確認の素材',iconId:id,sites};
}
export function magicMaterialLabel(data,game,id){
  return magicMaterialPresentation(data,game,id).label;
}
