import { craftingMonsterDropsAtSite } from './unique-material-hints.js?v=level-relative-playtest-5-star1-1';
import { revealedUniqueMaterialSites } from './magic-material-disclosure.js?v=level-relative-playtest-5-star1-1';
import { catalogMonster } from '../monster-catalog.js?v=enemy-category-icons-1';
import { materialIcon, spriteIcon } from './item-icons.js?v=unique-crystals-extra-1';
import { catalystSources } from '../fixed-equipment-economy.js?v=loot-search-1';
import { magicCoreId,magicSiteImprints } from '../magic-stone-economy.js?v=magic-stone-economy-2';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { materialASite, jewelId } from '../material-economy-a.js?v=magic-stone-economy-2';
import { siteDropLabel } from '../fixed-drop-sites.js';
import { fixedDropDistribution } from '../fixed-equipment-drops.js?v=loot-search-1';
import { guildHabitatOffers } from '../guild-habitat.js?v=loot-search-1';
const label={weapon:'武器',armor:'防具',gear:'装具',shield:'盾',cloak:'マント',accessory:'アクセサリー'};
const sprites={weapon:'sword',armor:'medium-body',gear:'accessory',shield:'shield',cloak:'cloak',accessory:'accessory'};
const percent=rate=>Number((rate*100).toFixed(1))+'%';
const note=text=>el('p',{class:'small muted'},text);

function rateCard(key,rate){
  const value=percent(rate);
  return el('li',{class:'fixed-loot-rate','data-category':key},
    el('span',{class:'fixed-loot-rate-label'},spriteIcon(sprites[key]),label[key]),
    el('strong',{class:'fixed-loot-rate-value'},value),
    el('progress',{max:100,value:rate*100,'aria-label':label[key]+' '+value}));
}

function materialGroup(data,title,ids){
  const available=[...new Set(ids)].filter(id=>data.materials.has(id));
  if(!available.length)return null;
  return el('section',{class:'fixed-loot-material-group','aria-label':title},
    el('h6',{},title),
    el('ul',{class:'fixed-loot-material-grid'},available.map(id=>{
      const material=data.materials.get(id);
      return el('li',{class:'fixed-loot-material','data-material-id':id},
        materialIcon(material,id),el('span',{},material.name));
    })));
}

export function fixedSiteLootView(data,id,game){
  const node=data.worldRoutes.nodes.find(n=>n.id===id),site=materialASite(id);if(!node||!site)return null;
  const catalysts=new Set((node.habitat??[]).flatMap(h=>catalystSources(data.monsters.get(h.id)?.types)));
  if(data.craftingNoQualityV1===true){
    // No old quality/equipment distributions in the creation profile.
    // Do not expose a material or its source merely because a site was purchased.
    const common=new Set(),rare=new Set(),legend=new Set();
    if(game){
      for(const enemyId of game.catalog?.monsters??[]){
        const monster=catalogMonster(data,enemyId);
        for(const row of craftingMonsterDropsAtSite(data,game,monster,id))
          (row.id.startsWith('craft_common_')?common:rare).add(row.id);
      }
      for(const materialId of new Set([...Object.keys(game.discoveredMaterials??{}),...Object.keys(game.storage?.materials??{})])){
        if(data.legendSource?.(materialId)&&revealedUniqueMaterialSites(data,game,materialId).some(site=>site.id===id))legend.add(materialId);
      }
    }
    return el('section',{class:'panel fixed-loot-panel'},
      el('h4',{},'素材の傾向'),el('span',{class:'fixed-loot-star'},'★'+node.rank),
      note('装備は工房で制作します。通常素材とレア素材は独立抽選です。'),
      el('section',{class:'fixed-loot-section','aria-label':'判明した制作素材'},
        el('h5',{},'判明した制作素材'),
        common.size||rare.size||legend.size?[materialGroup(data,'通常素材',[...common]),materialGroup(data,'レア素材',[...rare]),materialGroup(data,'レジェンド素材',[...legend])]:note('討伐・入手により情報が解放されます。')),
      el('section',{class:'fixed-loot-section','aria-label':'入手機会のある素材'},
        el('h5',{},'入手機会のある素材'),
        materialGroup(data,'触媒',[...catalysts]),
        materialGroup(data,'魔石原石・宝珠',[magicCoreId(node.rank),jewelId(site.jewel)]),
        materialGroup(data,'刻印石',magicSiteImprints(id))));
  }
  const catalog=data.fixedEquipmentCatalog;
  const rates={weapon:0,armor:0,shield:0,cloak:0,accessory:0};
  for (const row of fixedDropDistribution(catalog,node.rank,node.rank,{siteId:id}))
    rates[catalog.get(row.id).category] += row.probability;
  const gearRate=rates.shield+rates.cloak+rates.accessory;
  const favored=siteDropLabel(id);
  return el('section',{class:'panel fixed-loot-panel'},
    el('h4',{},'装備・素材の傾向'),
    el('div',{class:'fixed-loot-facts'},
      el('span',{class:'fixed-loot-star'},'★'+node.rank),
      el('div',{class:'fixed-loot-favored'},el('small',{},'装備優遇'),el('strong',{},favored==='優遇なし'?'なし':favored))),
    el('section',{class:'fixed-loot-section','aria-label':'同★装備の種類別割合'},
      el('h5',{},'同★装備の種類別割合'),
      el('ul',{class:'fixed-loot-rates'},[
        rateCard('weapon',rates.weapon),rateCard('armor',rates.armor),rateCard('gear',gearRate)]),
      el('div',{class:'fixed-loot-breakdown'},
        el('h6',{},'装具の内訳（全体比）'),
        el('ul',{class:'fixed-loot-rates fixed-loot-subrates'},
          ['shield','cloak','accessory'].map(key=>rateCard(key,rates[key]))))),
    el('section',{class:'fixed-loot-section','aria-label':'入手機会のある素材'},
      el('h5',{},'入手機会のある素材'),
      materialGroup(data,'触媒',[...catalysts]),
      materialGroup(data,'魔石原石・宝珠',[magicCoreId(node.rank),jewelId(site.jewel)]),
      materialGroup(data,'刻印石',magicSiteImprints(id))));
}
export function fixedLootCatalogView(data,game,state,onHabitat){
  const offers=guildHabitatOffers(data,game).filter(o=>o.purchased);
  return el('section',{class:'panel'},el('h3',{},'戦利品図鑑'),offers.length?offers.map(o=>el('details',{},el('summary',{},o.name),fixedSiteLootView(data,o.id,game),onHabitat?el('button',{onclick:()=>onHabitat(o.id)},'ダンジョン情報へ'):null)):note('購入済みのダンジョン情報がありません。'));
}
