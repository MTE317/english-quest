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

// A6-2b: a per-instance, rather than per-kind, weapon view. Existing names and
// skill proficiency identities stay intact; legacy automatic traits do not.
export function runtimeEquipmentDefinition(data,gear) {
  return isFixedEquipmentGear(gear)?fixedGearDefinition(data,gear):data.equipment?.get(gear?.id);
}
export function fixedBattleWeaponType(data,gear,legacyType=null) {
  if(!isFixedEquipmentGear(gear))return legacyType;
  const p=fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear);
  if(p.category!=='weapon')return null;
  const t=p.fixed, kind=data.weaponTypes.get(p.subtype);
  if(!kind)throw Error('武器種が不正です：'+p.subtype);
  return {...kind,attackStat:t.mag_ref>0?'mag':'str',elements:t.native_element.split('|'),
    hands:t.hands,dualWield:t.dual_eligible,traits:{},hits:[1],defPierce:0,
    fixedReference:{str:t.str_ref,dex:t.dex_ref,mag:t.mag_ref}};
}
export const FIXED_BATTLE_WEAPON_RULES=Object.freeze({pierce:0,accuracy:0,crit:0,hits:Object.freeze([1]),normalAll:0});
export function fixedCommonWeaponPower(data,gear) {
  const p=fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear);
  // Shared reference is the standard one-handed sword of the same star and
  // quality. Never double-scale a two-handed weapon or use its physical power.
  const basis=data.fixedEquipmentCatalog.get('weapon_sword_1h_s'+p.star);
  if(!basis)throw Error('共通威力基準が未設定です');
  return basis.qualityBase[p.quality].weapon;
}
// Explicit personal magical attack IDs from the approved witch/necromancer
// designs. Familiar commands, summons, status-only skills and healing excluded.
const SCYTHE_MAGIC=new Set([
  'V2-witch-A01','V2-witch-A03','V2-witch-A06','V2-witch-A08','V2-witch-A09','V2-witch-A91',
  'V2-necromancer-A01','V2-necromancer-A03','V2-necromancer-A04','V2-necromancer-A05','V2-necromancer-A09','V2-necromancer-U01',
]);
export const FIXED_SCYTHE_MAGIC_IDS=Object.freeze([...SCYTHE_MAGIC]);
export function fixedScytheSpellEligible(skill) {
  const e=skill?.effect,r=e?.rules??{};
  return skill?.kind==='attack'&&e?.base==='mag'&&
    !r.nature_snapshot&&!r.nature_beast&&!r.proxy_attack&&!r.refresh_familiar_command&&
    !r.companion_attack&&!(e.tags??[]).some(t=>['reaction','trap','followup'].includes(t))&&
    SCYTHE_MAGIC.has(skill.id);
}

// B4 ledger: 13 explicit indirect skills, including attack-shaped commands
// with no proxy flag. Astrology releases are also excluded.
export const FIXED_INDIRECT_ATTACK_IDS=Object.freeze([
  'V2-beastmaster-A03','V2-beastmaster-A04','V2-beastmaster-A09','V2-hunter-A07',
  'V2-jester-A08','V2-machinist-A02','V2-machinist-A06','V2-machinist-A09','V2-machinist-U01',
  'V2-puppeteer-A02','V2-puppeteer-A06','V2-strategist-A04','V2-witch-A05',
  'V2-astrologer-A01','V2-astrologer-A09','V2-astrologer-U01']);
const INDIRECT_ATTACKS=new Set(FIXED_INDIRECT_ATTACK_IDS);
// Accessory specials use the same fixed loadout and never read legacy affixes.
export function isFixedPersonalDirect(skill,{voluntary=false,reaction=false,selectedNormal=false}={}) {
  if(!voluntary||reaction)return false;
  if(!skill)return selectedNormal;
  const e=skill.effect??{},r=e.rules??{};
  return skill.kind==='attack'&&!INDIRECT_ATTACKS.has(skill.id)&&!(e.tags??[]).some(t=>['reaction','trap','followup'].includes(t))
    && !['proxy_attack','companion_attack','nature_beast','nature_snapshot','nature_forecast',
      'refresh_familiar_command','horizon_pet_strike','horizon_release'].some(k=>r[k]);
}
export function fixedDirectDamageBonus(specials,hp,maximum) {
  if(!(maximum>0))return 0;
  return Math.min(.35,specials.reduce((sum,s)=>sum+(
    s.hp_lte_pct==null||hp*100<=maximum*s.hp_lte_pct?(s.direct_damage_add_pct??0)/100:0),0));
}
export function fixedIncomingDamageMultiplier(specials,direct) {
  return direct?1+specials.reduce((sum,s)=>sum+(s.incoming_direct_damage_pct??0)/100,0):1;
}
export function fixedRoundRestoration(specials,round,maximum) {
  if(!Number.isSafeInteger(round)||round<1)return {hp:0,mp:0};
  return specials.reduce((a,s)=>round<=s.max_round_pulses_per_battle?
    {hp:a.hp+Math.floor(maximum*(s.end_round_hp_pct??0)/100),mp:a.mp+(s.end_round_mp_flat??0)}:a,{hp:0,mp:0});
}
// Caller invokes only for numerical damage after other survival effects failed.
// The same ledger is snapshotted inside battle and committed back to the run.
export function spendFixedPhoenix(specials,ledger,memberId) {
  if(!ledger||typeof memberId!=='string'||!memberId||Object.hasOwn(ledger,memberId)||
    !specials.some(s=>s.lethal_survival_hp===1&&s.max_per_expedition_per_member===1&&s.exclude_instant_death))return false;
  Object.defineProperty(ledger,memberId,{value:true,enumerable:true,writable:true,configurable:true});
  return true;
}
