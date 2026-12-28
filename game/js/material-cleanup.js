// Current-format public material economy. All historical recipes and fixture
// tables are assembled before this cutover; none are exposed as live stock.
import { stoneV3Active, STONE_MATERIALS } from './adventure-stones-v3.js';
export const materialCleanupActive = data => data?.materialCleanupVersion===1;
const currentIds = new Set([
  ...Array.from({length:12},(_,i)=>'mana_star_'+(i+1)),
  ...Array.from({length:12},(_,i)=>'enhancement_stone_star_'+(i+1)),
  ...STONE_MATERIALS.map(x=>x.id),
]);
// Partial compensation for lost essence resale income, without changing prices
// or bounty prizes. Baseline all-clear assessment: 738 expeditions.
export const CLEANUP_GOLD_BY_STAR=Object.freeze([1.14,1.04,1.08,1.04,1.06,1.04,1.06,1.04,1.07,1.05,1.03,1.02]);
export const currentMaterialId = id => currentIds.has(id);
export function installMaterialCleanup(data) {
  if(!data.currentBattleOnly||!stoneV3Active(data)||data.balance.loot_refresh.materialCleanupV1!==true)return data;
  for(const id of currentIds)if(!data.materials.has(id))throw Error('現行素材が未登録：'+id);
  data.materials=new Map([...data.materials].filter(([id])=>currentMaterialId(id)));
  data.essenceDefs=new Map();
  delete data.essences;
  // Old fixed pools included a now-useless drop modifier. Replace only that
  // effect, retaining the numeric value/range and each item's other effects.
  const replacements={cr1_ring:'SPD',cr1_charm:'MND',cr2_ring:'SPD',
    cr2_charm_summer:'MND',cr3_charm_boss:'MP',craft_resist_elem_res_fire:'MND'};
  for(const registry of [data.equipment,data.individualEquipment?.definitions,data.armorEquipment?.definitions]){
    for(const def of registry?.values()??[])for(const field of ['fixedEffects','intrinsicEffects','uniquePool']){
      const effects=def[field];
      if(!effects||!Object.hasOwn(effects,'DROP'))continue;
      const key=replacements[def.id];
      if(!key||Object.hasOwn(effects,key))throw Error('廃止素材補正の代替が未設定：'+def.id);
      const {DROP,...rest}=effects;def[field]={...rest,[key]:DROP};
    }
  }
  // Keep the historical source tables for explicit comparison fixtures;
  // disable old public acquisition and payment rules after installation.
  data.balance={...data.balance,loot_refresh:{...data.balance.loot_refresh,essenceRefresh:{enabled:false}}};
  data.materialCleanupVersion=1;
  return data;
}
