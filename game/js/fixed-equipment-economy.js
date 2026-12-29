// A6-2d: fixed equipment economy. No random salvage, no enhancement refunds.
import { fixedEquipmentPerformance, isFixedEquipmentGear } from './fixed-equipment.js?v=fixed-equipment-v1';
import { fixedEquipmentRun } from './fixed-equipment-acquisition.js';

// B3/B5 contract: one catalyst per surplus weapon, irrespective of star,
// quality or hands. The mapping is also checked against the magic-stone master.
const groups = Object.freeze({
  blade: ['刀剣系', ['sword','greatsword','katana','dagger']],
  assault: ['強襲系', ['axe','hammer','fist']],
  reach: ['間合い系', ['spear','scythe','whip']],
  ranged: ['射撃系', ['bow','gun']],
  focus: ['術具系', ['staff','tome','instrument','fan']],
});
export const FIXED_CATALYST_MATERIALS = Object.freeze(Object.entries(groups).map(([group,[name]]) =>
  Object.freeze({id:'ms_catalyst_'+group,name:name+'の触媒',kind:'magic_stone_material',rank:1,
    sellable:false,description:'武器分解で1個入手。魔石制作に使用（売却不可）'})));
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
export function fixedDismantleQuote(data,gears){
  const catalysts={};
  for(const gear of gears){
    const def=fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear);
    if(def.category!=='weapon')throw Error('武器以外は分解できません。売却してください。');
    const id=fixedCatalystId(def.subtype);
    if(!data.materials.has(id))throw Error('魔石触媒が未登録です。');
    catalysts[id]=(catalysts[id]??0)+1;
  }
  return {count:gears.length,fragments:{},powder:0,catalysts};
}
export function fixedDismantle(data,game,gears){
  if(!fixedEquipmentRun(game))throw Error('固定装備専用セーブが必要です。');
  const selected=new Set(gears), uids=new Set(gears.map(g=>g.uid));
  if(!gears.length||selected.size!==gears.length||uids.size!==gears.length||
      [...uids].some(id=>!Number.isSafeInteger(id)||id<1))throw Error('装備の識別情報が不正です。');
  const equipped=new Set((game.party??[]).flatMap(m=>Object.values(m.equip??{}).filter(Boolean).map(g=>g.uid)));
  const retained=[];
  for(const gear of game.storage.gear){
    if(!uids.has(gear.uid)){retained.push(gear);continue;}
    if(!selected.delete(gear)||equipped.has(gear.uid)||gear.locked)throw Error('分解できる武器を所持品に入れてください。');
  }
  if(selected.size)throw Error('分解できる武器を所持品に入れてください。');
  const quote=fixedDismantleQuote(data,gears);
  const materials={...game.storage.materials};
  for(const [id,n] of Object.entries(quote.catalysts)){
    const prev=materials[id]??0;
    if(!Number.isSafeInteger(prev)||prev<0||!Number.isSafeInteger(prev+n))throw Error('素材の所持数が不正です。');
    materials[id]=prev+n;
  }
  game.storage.gear=retained;
  game.storage.materials=materials;
  return quote;
}
