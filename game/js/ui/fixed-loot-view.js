import { materialIcon } from './item-icons.js?v=unique-materials-1';
import { catalystSources } from '../fixed-equipment-economy.js';
import { magicCoreId,magicSiteImprints } from '../magic-stone-economy.js';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { materialASite, jewelId } from '../material-economy-a.js';
import { siteDropLabel } from '../fixed-drop-sites.js';
import { fixedDropDistribution } from '../fixed-equipment-drops.js?v=fixed-equipment-v1';
import { guildHabitatOffers } from '../guild-habitat.js?v=enemy-redesign-runtime-3';
const label={weapon:'武器',armor:'防具',shield:'盾',cloak:'マント',accessory:'アクセサリー'};
const note=text=>el('p',{class:'small muted'},text);
export function fixedSiteLootView(data,id){
  const node=data.worldRoutes.nodes.find(n=>n.id===id),site=materialASite(id);if(!node||!site)return null;
  const catalog=data.fixedEquipmentCatalog;
  const rates={weapon:0,armor:0,shield:0,cloak:0,accessory:0};
  for (const row of fixedDropDistribution(catalog,node.rank,node.rank,{siteId:id}))
    rates[catalog.get(row.id).category] += row.probability;
  const percent=rate=>Number((rate*100).toFixed(1))+'%';
  const catalysts=new Set((node.habitat??[]).flatMap(h=>catalystSources(data.monsters.get(h.id)?.types)));
  const sources=[...catalysts,magicCoreId(node.rank),jewelId(site.jewel),
    ...magicSiteImprints(id)];
  return el('section',{class:'panel'},el('h4',{},'装備・素材の傾向'),note('★'+node.rank+' ／ '+siteDropLabel(id)),
    note('武器 '+percent(rates.weapon)+' ・ 防具 '+percent(rates.armor)+' ・ 装具 '+percent(rates.shield+rates.cloak+rates.accessory)),
    note('装具の内訳（全体比） '+['shield','cloak','accessory'].map(k=>label[k]+' '+percent(rates[k])).join(' ・ ')),
    note(node.rank<12?'装備品質 +0〜+3。10%で次の★の装備（+0）':'装備品質 +0〜+3'),el('h4',{},'入手機会のある素材'),
    sources.filter(mid=>data.materials.has(mid)).map(mid=>el('div',{class:'ms-owned-row'},materialIcon(data.materials.get(mid),mid),note(data.materials.get(mid).name))));
}
export function fixedLootCatalogView(data,game,state,onHabitat){
  const offers=guildHabitatOffers(data,game).filter(o=>o.purchased);
  return el('section',{class:'panel'},el('h3',{},'戦利品図鑑'),offers.length?offers.map(o=>el('details',{},el('summary',{},o.name),fixedSiteLootView(data,o.id),onHabitat?el('button',{onclick:()=>onHabitat(o.id)},'ダンジョン情報へ'):null)):note('購入済みのダンジョン情報がありません。'));
}
