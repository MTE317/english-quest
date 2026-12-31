import { materialIcon, spriteIcon } from './item-icons.js?v=unique-trophies-1';
import { catalystSources } from '../fixed-equipment-economy.js';
import { magicCoreId,magicSiteImprints } from '../magic-stone-economy.js';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { materialASite, jewelId } from '../material-economy-a.js';
import { siteDropLabel } from '../fixed-drop-sites.js';
import { fixedDropDistribution, FIXED_UPPER_STAR_CHANCE } from '../fixed-equipment-drops.js?v=fixed-equipment-v1';
import { guildHabitatOffers } from '../guild-habitat.js?v=enemy-redesign-runtime-3';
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

export function fixedSiteLootView(data,id){
  const node=data.worldRoutes.nodes.find(n=>n.id===id),site=materialASite(id);if(!node||!site)return null;
  const catalog=data.fixedEquipmentCatalog;
  const rates={weapon:0,armor:0,shield:0,cloak:0,accessory:0};
  for (const row of fixedDropDistribution(catalog,node.rank,node.rank,{siteId:id}))
    rates[catalog.get(row.id).category] += row.probability;
  const gearRate=rates.shield+rates.cloak+rates.accessory;
  const catalysts=new Set((node.habitat??[]).flatMap(h=>catalystSources(data.monsters.get(h.id)?.types)));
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
          ['shield','cloak','accessory'].map(key=>rateCard(key,rates[key])))),
      el('div',{class:'fixed-loot-quality'},
        el('div',{},el('small',{},'装備品質'),el('strong',{},'+0〜+3')),
        node.rank<12?el('div',{},el('small',{},'次の★の装備（+0）'),el('strong',{},percent(FIXED_UPPER_STAR_CHANCE))):null)),
    el('section',{class:'fixed-loot-section','aria-label':'入手機会のある素材'},
      el('h5',{},'入手機会のある素材'),
      materialGroup(data,'触媒',[...catalysts]),
      materialGroup(data,'魔石原石・宝珠',[magicCoreId(node.rank),jewelId(site.jewel)]),
      materialGroup(data,'刻印石',magicSiteImprints(id))));
}
export function fixedLootCatalogView(data,game,state,onHabitat){
  const offers=guildHabitatOffers(data,game).filter(o=>o.purchased);
  return el('section',{class:'panel'},el('h3',{},'戦利品図鑑'),offers.length?offers.map(o=>el('details',{},el('summary',{},o.name),fixedSiteLootView(data,o.id),onHabitat?el('button',{onclick:()=>onHabitat(o.id)},'ダンジョン情報へ'):null)):note('購入済みのダンジョン情報がありません。'));
}
