import { materialIcon } from './item-icons.js?v=magic-stone-b6-1';
import { catalystSources } from '../fixed-equipment-economy.js';
import { magicCoreId,magicSiteImprints } from '../magic-stone-economy.js';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { materialASite, jewelId } from '../material-economy-a.js';
import { dungeonProfileV4 } from '../affix-design-v4.js';
import { FIXED_DROP_CATEGORIES,FIXED_SITE_MULTIPLIERS } from '../fixed-equipment-drops.js?v=fixed-equipment-v1';
import { fixedExplorationId, fixedQualityMaterialId } from '../fixed-equipment-acquisition.js';
import { guildHabitatOffers } from '../guild-habitat.js?v=town-step5-1';
const label={weapon:'武器',armor:'防具',shield:'盾',cloak:'マント',accessory:'アクセサリー'};
const note=text=>el('p',{class:'small muted'},text);
export function fixedSiteLootView(data,id){
  const node=data.worldRoutes.nodes.find(n=>n.id===id),site=materialASite(id);if(!node||!site)return null;
  const favored=dungeonProfileV4(id)?.category;
  const weight=Object.entries(FIXED_DROP_CATEGORIES).map(([k,v])=>[k,v*(k===favored?FIXED_SITE_MULTIPLIERS[k]:1)]);
  const sum=weight.reduce((n,[,v])=>n+v,0);
  const catalysts=new Set((node.habitat??[]).flatMap(h=>catalystSources(data.monsters.get(h.id)?.types)));
  const sources=[...catalysts,fixedExplorationId(node.rank),fixedQualityMaterialId(node.rank),magicCoreId(node.rank),jewelId(site.jewel),
    ...magicSiteImprints(id)];
  return el('section',{class:'panel'},el('h4',{},'装備・素材の傾向'),note('★'+node.rank+' ／ '+ (favored?label[favored]+'が出やすい':'共通比率')),
    weight.map(([k,v])=>note(label[k]+' '+Math.round(v/sum*100)+'%')),
    note(node.rank<12?'装備品質 +0〜+3。10%で次の★の装備（+0）':'装備品質 +0〜+3'),el('h4',{},'入手機会のある素材'),
    sources.filter(mid=>data.materials.has(mid)).map(mid=>el('div',{class:'ms-owned-row'},materialIcon(data.materials.get(mid),mid),note(data.materials.get(mid).name))));
}
export function fixedLootCatalogView(data,game,state,onHabitat){
  const offers=guildHabitatOffers(data,game).filter(o=>o.purchased);
  return el('section',{class:'panel'},el('h3',{},'戦利品図鑑'),offers.length?offers.map(o=>el('details',{},el('summary',{},o.name),fixedSiteLootView(data,o.id),onHabitat?el('button',{onclick:()=>onHabitat(o.id)},'ダンジョン情報へ'):null)):note('購入済みのダンジョン情報がありません。'));
}
