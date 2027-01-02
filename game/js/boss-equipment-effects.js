// Boss effects reuse the active battle's existing damage, resistance, MP and
// survival categories. Only fixed gear instances in the opted-in catalog qualify.
import {isFixedEquipmentGear} from './fixed-equipment.js?v=fixed-equipment-v1';
export function bossEffect(data,gear){
  return data.bossCraftingV1===true&&isFixedEquipmentGear(gear)?data.fixedEquipmentCatalog.get(gear.id)?.fixed.bossEffect:undefined;
}
export function bossPassiveEffects(data,member){
  if(data.bossCraftingV1!==true)return [];
  const seen=new Set(),out=[];
  for(const [slot,gear] of Object.entries(member.equip??{})){
    if(!gear||seen.has(gear.id)||slot==='weapon'||(slot==='offhand'&&data.fixedEquipmentCatalog?.get(gear.id)?.category==='weapon'))continue;
    const effect=bossEffect(data,gear);if(effect){seen.add(gear.id);out.push(effect);}
  }
  return out;
}
export function snapshotBossTarget(e){
  return {hp:e.hp,maxHp:e.maxHp,types:[...(e.types??[])],statuses:Object.keys(e.statuses??{}),buffed:Object.values(e.buffs??{}).some(a=>Array.isArray(a)?a[0]>0:!!a),debuffed:Object.keys(e.debuffs??{}).length>0||Object.keys(e.masterDebuffs??{}).length>0};
}
export function bossAttackBonus(effects,{target,normal,weapon,magic,single,guardCharge=false}){
  let damage=0,crit=0,pierce=0,resIgnore=0;
  for(const e of effects){if(!e)continue;const n=(e.value??0)/100;
    switch(e.kind){
      case 'normal_attack_def_ignore_pct':if(normal)pierce+=n;break;
      case 'species_normal_damage_add_pct':if(normal&&target.types.includes(e.species))damage+=n;break;
      case 'target_status_direct_damage_add_pct':if(target.statuses.includes(e.status))damage+=n;break;
      case 'species_crit_pp':if(weapon&&target.types.includes(e.species))crit+=n;break;
      case 'debuffed_or_ailment_target_attack_magic_damage_add_pct':if(magic&&(target.debuffed||target.statuses.length))damage+=n;break;
      case 'buffed_target_normal_damage_add_pct':if(normal&&target.buffed)damage+=n;break;
      case 'target_low_hp_normal_damage_add_pct':if(normal&&target.hp*100<target.maxHp*e.threshold_hp_below_pct)damage+=n;break;
      case 'species_direct_weapon_damage_add_pct':if(weapon&&target.types.includes(e.species))damage+=n;break;
      case 'element_direct_attack_magic_res_ignore_pct':if(magic)resIgnore+=n;break;
      case 'single_target_weapon_attack_crit_pp':if(weapon&&single)crit+=n;break;
      case 'after_guard_next_normal_damage_add_pct':if(normal&&guardCharge)damage+=n;break;
    }
  }
  return {damage,crit,pierce,resIgnore};
}
export function bossIncomingCut(effects,{magic,elements,single,guarding,covering,hp,maxHp}){
  return effects.reduce((sum,e)=>{
    const hit=e.kind==='incoming_single_target_direct_physical_damage_reduction_pct'&&!magic&&single
      ||e.kind==='guarding_direct_damage_reduction_pct'&&guarding
      ||e.kind==='incoming_multi_target_direct_damage_reduction_pct'&&!single
      ||e.kind==='own_low_hp_direct_damage_reduction_pct'&&hp*100<=maxHp*e.threshold_hp_lte_pct
      ||e.kind==='incoming_element_direct_magic_damage_reduction_pct'&&magic&&elements.includes(e.element)
      ||e.kind==='covering_direct_damage_reduction_pct'&&covering;
    return sum+(hit?e.value/100:0);
  },0);
}
export const bossMpSave=(effects,elements)=>effects.reduce((s,e)=>s+(e?.kind==='element_direct_magic_mp_cost_reduction_pct'&&elements.some(el=>e.elements.includes(el))?e.value/100:0),0);
export const bossHealingBonus=(effects,hp,maxHp)=>hp>0?effects.reduce((s,e)=>s+(e.kind==='low_hp_recipient_heal_add_pct'&&hp*100<maxHp*e.threshold_hp_below_pct?e.value/100:0),0):0;
