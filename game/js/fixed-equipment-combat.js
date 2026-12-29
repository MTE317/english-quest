// Combat-stat adapter for the explicitly staged fixed equipment generation.
// Public saves and acquisition are not switched by loading this module.
import {FIXED_EQUIPMENT_SCHEMA,isFixedEquipmentGear,fixedEquipmentPerformance} from './fixed-equipment.js?v=fixed-equipment-v1';

export function usesFixedEquipment(member) {
  return member?.equipmentSchema===FIXED_EQUIPMENT_SCHEMA ||
    Object.values(member?.equip??{}).some(isFixedEquipmentGear);
}
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const slots={weapon:'weapon',offhand:'offhand',head:'head',body:'body',arm:'arm',cloak:'cloak',accessory1:'accessory',accessory2:'accessory'};
const sumMap=(into,from={})=>{for(const [k,v] of Object.entries(from))into[k]=(into[k]??0)+v;};

export function fixedGearDefinition(data,gear) {
  const p=fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear);
  return {id:p.id,name:p.name,star:p.star,slot:p.slot,kind:p.subtype,
    ...(p.category==='armor'?{armorWeight:p.subtype}:{}),
    equipmentSchema:FIXED_EQUIPMENT_SCHEMA,fixedTraits:p.fixed,series:p.series,
    intrinsicEffects:{},requiredLevel:p.requiredLevel};
}

export function fixedLoadout(data,member) {
  const rows={}, base={}, element={}, status={}, penalty={};
  let weight=0,spd=0,eva=0,hit=0,crit=0;
  const specials=[], access=new Set(), seen=new Set();
  for(const [slot,gear] of Object.entries(member.equip??{})){
    if(!gear)continue;
    if(!isFixedEquipmentGear(gear))throw Error('新旧装備の混在は未対応です');
    const p=fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear);
    if(!slots[slot] || (slot==='offhand'?!['weapon','shield'].includes(p.slot):p.slot!==slots[slot]))
      throw Error('装備枠が不正です：'+slot);
    if(seen.has(gear.uid))throw Error('装備UID重複');
    seen.add(gear.uid);
    if(p.category==='accessory'){
      if(access.has(p.series))throw Error('同じアクセサリー系列は重複装着できません');
      access.add(p.series);
    }
    rows[slot]=p;
    const t=p.fixed;
    weight+=t.weight;
    // Main weapon only: offhand is its own attack, not a second passive-stat source.
    if(slot==='offhand'&&p.category==='weapon')continue;
    spd+=t.spd_pct??0;eva+=t.eva_pp??0;hit+=t.hit_pp??0;crit+=t.crit_pp??0;
    for(const [k,v] of Object.entries(p.base))
      if(!['weapon','spell','scytheSpell'].includes(k))base[k]=(base[k]??0)+v;
    sumMap(element,t.element_resist_pp);sumMap(status,t.status_resist_pp);sumMap(penalty,t.stat_penalty_pct);
    if(Object.keys(t.special??{}).length)specials.push({slot,series:p.series,...t.special});
  }
  if(rows.offhand && (!rows.weapon || rows.weapon.fixed.hands!==1 ||
    rows.offhand.category==='weapon' && (rows.offhand.fixed.hands!==1 || !rows.weapon.fixed.dual_eligible || !rows.offhand.fixed.dual_eligible)))
    throw Error('主武器とサブ装備の持ち方が不正です');
  for(const k of Object.keys(element))element[k]=clamp(element[k],-40,60);
  for(const k of Object.keys(status))status[k]=clamp(status[k],0,75);
  for(const k of Object.keys(penalty))penalty[k]=clamp(penalty[k],-30,0);
  return {rows,base,element,status,penalty,weight,spd,eva,hit,crit,specials};
}

export function fixedResistance(loadout,key) {
  const [family,target]=key.split(':');
  if(family==='ELEM_RES')return loadout.element[target]??0;
  if(family==='STATUS_RES')return loadout.status[target]??0;
  if(family==='HIT')return loadout.hit;
  return 0; // All legacy random effects (including global RES, HP, MND, and extra attacks) are absent.
}

export function buildFixedHpMpTable(raw) {
  if(raw?.schema!=='fixed-equipment-hpmp-v1'||Object.keys(raw.jobs??{}).length!==50)throw Error('ジョブHPMP表が不正です');
  const jobs=Object.fromEntries(Object.entries(raw.jobs).map(([id,a])=>{
    if(!Array.isArray(a)||a.length!==12||a.some(x=>!Array.isArray(x)||x.length!==2||x.some(v=>!Number.isSafeInteger(v)||v<0)))throw Error('ジョブHPMPアンカーが不正です：'+id);
    return [id,Object.freeze(a.map(x=>Object.freeze([...x])))];
  }));
  return Object.freeze(jobs);
}

export function fixedHpMpBonus(table,job,level) {
  const a=table?.[job];
  if(!a||!Number.isSafeInteger(level)||level<1)throw Error('新装備用ジョブHPMPが未設定です：'+job);
  const lv=Math.min(110,level);
  if(lv===110)return {hp:a[11][0],mp:a[11][1]};
  const i=lv<10?0:Math.floor(lv/10);
  const start=Math.max(1,i*10), end=(i+1)*10;
  const value=k=>Math.round(a[i][k]+(a[i+1][k]-a[i][k])*(lv-start)/(end-start));
  return {hp:value(0),mp:value(1)};
}

export function fixedPenalty(value,pct,min=1) {
  return Math.max(min,Math.round(value*(1+clamp(pct??0,-30,0)/100)));
}

export function fixedWeaponAbility(stats,profile) {
  if(!profile)return stats.str;
  const t=profile.fixed;
  return stats.str*t.str_ref+stats.dex*t.dex_ref+stats.mag*t.mag_ref;
}
