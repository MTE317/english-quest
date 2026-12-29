import { fixedEquipmentPerformance, isFixedEquipmentGear } from './fixed-equipment.js?v=fixed-equipment-v1';
import { fixedEquipmentRun } from './fixed-equipment-acquisition.js';

const groups = Object.freeze({
  blade: ['刀剣系', ['sword','greatsword','katana','dagger']],
  assault: ['強襲系', ['axe','hammer','fist']],
  reach: ['間合い系', ['spear','scythe','whip']],
  ranged: ['射撃系', ['bow','gun']],
  focus: ['術具系', ['staff','tome','instrument','fan']],
});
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

// Roll once per represented group. An unrelated boss cannot raise another group's chance.
export function rollCatalysts(defeated,rng) {
  const chances=new Map(), rewards={};
  for(const {types,role} of defeated){
    if(!types?.length)continue;
    if(!Object.hasOwn(CATALYST_CHANCE,role))throw Error('触媒の敵区分が不正です。');
    for(const id of catalystSources(types))
      chances.set(id,Math.max(chances.get(id)??0,CATALYST_CHANCE[role]));
  }
  for(const id of [...chances.keys()].sort())if(rng()<chances.get(id))rewards[id]=1;
  return rewards;
}

export const FIXED_CATALYST_MATERIALS = Object.freeze(Object.entries(groups).map(([group,[name]]) =>
  Object.freeze({id:'ms_catalyst_'+group,name:name+'の触媒',kind:'magic_stone_material',rank:1,
    sellable:false,description:sourceNames[group]+'の討伐で入手。全★共通・売却不可'})));
export const fixedCatalystId = kind => {
  const group=Object.keys(groups).find(g=>groups[g][1].includes(kind));
  if(!group)throw Error('武器の触媒グループが不正です。');
  return 'ms_catalyst_'+group;
};
export const FIXED_QUALITY_SALE_MULTIPLIERS=Object.freeze([1,1.10,1.25,1.45]);
export function fixedGearSaleRaw(data,gear){
  const {star,quality}=fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear);
  const base=data.balance?.equipment_economy?.sale?.baseByStar?.[star-1];
  if(!Number.isSafeInteger(base)||base<=0)throw Error('固定装備売価が未設定です。');
  return base*FIXED_QUALITY_SALE_MULTIPLIERS[quality];
}
export function validateGearEconomyGeneration(game,gear){
  if(fixedEquipmentRun(game)!==isFixedEquipmentGear(gear))throw Error('新旧装備を混在して処分できません。');
}
