import { PUBLIC_GEAR_SALE_BY_STAR, PUBLIC_CATALYST_SALE } from './public-gold-economy.js';
import { fixedEquipmentPerformance, isFixedEquipmentGear } from './fixed-equipment.js?v=fixed-equipment-v1';
import { fixedEquipmentRun } from './fixed-equipment-acquisition.js?v=loot-search-1';
import { WEAPON_GROUPS as groups, weaponGroup } from './fixed-equipment-groups.js';

// Every catalyst is shared across all equipment stars. Recipe IDs stay unchanged.
const species={
  blade:['humanoid','undead','amorphous','demon'],
  assault:['beast','giant','golem'],
  reach:['plant','aquatic','dragon'],
  ranged:['bird','insect','machine'],
  focus:['spirit','ghost','fairy'],
};
const sourceNames={blade:'人型・アンデッド・不定形・悪魔',assault:'獣・巨人・ゴーレム',
  reach:'植物・水棲・竜',ranged:'鳥・虫・機械',focus:'精霊・幽霊・妖精'};
export const CATALYST_CHANCE=Object.freeze({normal:.12,strong:.20,midboss:.30,boss:.45,bounty:.60});

export function catalystSources(types=[]) {
  if(types.includes('divine_beast')||types.includes('aberration'))return [];
  return Object.keys(species).filter(key=>species[key].some(t=>types.includes(t)))
    .map(key=>'ms_catalyst_'+key);
}

// New expeditions roll each eligible group once per enemy; older expeditions
// roll once per represented group, using the highest eligible enemy role.
export function rollCatalysts(defeated,rng,{perEnemy=false}={}) {
  const chances=new Map(), rewards={};
  for(const {types,role} of defeated){
    if(!types?.length)continue;
    if(!Object.hasOwn(CATALYST_CHANCE,role))throw Error('触媒の敵区分が不正です。');
    for(const id of catalystSources(types)){
      if(perEnemy){
        if(rng()<CATALYST_CHANCE[role])rewards[id]=(rewards[id]??0)+1;
      }else chances.set(id,Math.max(chances.get(id)??0,CATALYST_CHANCE[role]));
    }
  }
  for(const id of [...chances.keys()].sort())if(rng()<chances.get(id))rewards[id]=1;
  return rewards;
}

export const FIXED_CATALYST_MATERIALS = Object.freeze(Object.entries(groups).map(([group,[name]]) =>
  Object.freeze({id:'ms_catalyst_'+group,name:name+'の触媒',kind:'magic_stone_material',rank:1,
    sellable:true,sellPrice:PUBLIC_CATALYST_SALE,description:sourceNames[group]+'の討伐で入手。全★共通'})));
export const fixedCatalystId = kind => {
  const group=weaponGroup(kind);
  if(!group)throw Error('武器の触媒グループが不正です。');
  return 'ms_catalyst_'+group;
};
export const FIXED_QUALITY_SALE_MULTIPLIERS=Object.freeze([1,1.10,1.25,1.45]);
export function fixedGearSaleRaw(data,gear){
  const {star,quality}=fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear);
  const base=PUBLIC_GEAR_SALE_BY_STAR[star-1];
  if(!Number.isSafeInteger(base)||base<=0)throw Error('固定装備売価が未設定です。');
  return base*FIXED_QUALITY_SALE_MULTIPLIERS[quality];
}
export function validateGearEconomyGeneration(game,gear){
  if(fixedEquipmentRun(game)!==isFixedEquipmentGear(gear))throw Error('新旧装備を混在して処分できません。');
}
