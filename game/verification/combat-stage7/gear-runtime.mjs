// Test-only equipment instances under synthetic IDs: no overwrite of live gear,
// no change to random roll, quality, enhancement, drop, or save data.
import { canEquip, gearDef, makeGear, maxHp, maxMp, weaponPower } from '../../js/character.js';
import { memberCombatGeneration, DEX_COMBAT, stagedWeaponBalance } from '../../js/combat-rulebook.js';
import { weaponHands } from '../../js/dual-wield.js';
import { definitionWeight } from '../../js/equipment-weight.js';
import { AFFIX_V2 } from '../../js/affix-rulebook-v2.js';
import { ARMOR_DEFINITION_V1 } from '../../js/individual-equipment.js';
import { STAGE7_GENERATION } from './runtime.mjs';

const designedArmorSlots=new Set(['head','body','arm','shield','cloak']); // accessory fixed scale is separate
const armorStats=new Set(['HP','MP','STR','DEX','MAG','DEF','RES','SPD','LUK']);
// Only stat and resistance IDs with existing concrete readers. Leave custom
// triggers, aliases, and bespoke rules out until each is implementation-audited.
const supportedFixed=new Set(['HP','MP','STR','DEX','MAG','DEF','RES','SPD','LUK','CRT','EVA','HIT']);

export function stage7EquipmentCoverage(data,row,member) {
  if(!row) return ['missing manifest row'];
  const reasons=[], live=data.equipment.get(row.id);
  if(!live || live.slot!==row.slot || live.star!==row.star) return ['no same-slot and same-star live definition'];
  const fixed=row.fixedEffects??[];
  if(fixed.some(x=>x.registryStatus!=='linked'||!supportedFixed.has(x.id)||!Number.isFinite(x.amount)))
    reasons.push('fixed effect absent from verified pass-through allowlist');
  if(new Set(fixed.map(x=>x.id)).size!==fixed.length) reasons.push('duplicate fixed effect');
  if(row.addedElement!=null&&!data.elements.has(row.addedElement)) reasons.push('unknown element');
  if(definitionWeight(data,live)!==row.weight) reasons.push('per-item weight differs from current weight mechanism');
  if(row.slot==='weapon') {
    if(live.kind!==row.category || weaponHands(data,live,member?.equipmentRulesGeneration)!==row.hands)
      reasons.push('weapon kind/hand shape does not match live');
    if(row.spellSupport!=null||row.scytheSupport!=null) reasons.push('per-item magic/scythe support not implemented');
    if(Object.keys(row.base).length!==1||!Number.isFinite(row.base.weaponPower)||row.base.weaponPower<=0)
      reasons.push('unusable weapon power definition');
  } else {
    if(!designedArmorSlots.has(row.slot)) reasons.push('unsupported armor/accessory slot');
    if(['head','body','arm'].includes(row.slot)&&live.armorWeight!==row.category) reasons.push('armor class mismatch');
    if(row.slot==='shield'&&live.kind!==row.category) reasons.push('shield class mismatch');
    if(!Object.keys(row.base).length||Object.entries(row.base).some(([stat,n])=>!armorStats.has(stat)||!Number.isFinite(n)||n<0))
      reasons.push('invalid armor stat definition');
    if (row.addedElement!=null) reasons.push('element needs a weapon instance');
  }
  return reasons;
}

export function equipStage7Common(session, member, slot, row) {
  if(session.generation!==STAGE7_GENERATION||!session.game.party.includes(member)||memberCombatGeneration(session.data,member)!==DEX_COMBAT)
    throw new Error('Only an explicit Stage 7 verification member may equip a candidate');
  const errors=stage7EquipmentCoverage(session.data,row,member);
  if(errors.length) throw new Error(`${row?.id??'gear'}: ${errors.join('; ')}`);
  const {data,game}=session, original=data.equipment.get(row.id);
  const syntheticId='__stage7_common_' + row.id;
  const fixed=Object.fromEntries((row.fixedEffects??[]).map(e=>[e.id,e.amount]));
  const def={...original,id:syntheticId,name:row.name,recipeId:undefined,addedElement:row.addedElement??undefined,
    intrinsicEffects:fixed,armorBaseStatsV1:row.slot==='weapon'?undefined:{...row.base}};
  const working={...data,equipment:new Map(data.equipment),armorEquipment:{...data.armorEquipment,
    definitions:new Map(data.armorEquipment?.definitions)}};
  working.equipment.set(syntheticId,def);
  if(row.slot!=='weapon') working.armorEquipment.definitions.set(syntheticId,def);
  working.equipmentRules={...data.equipmentRules,handsGenerations:{...data.equipmentRules?.handsGenerations}};
  const generation=member.equipmentRulesGeneration ?? 0;
  if(row.slot==='weapon') {
    working.equipmentRules.handsGenerations[generation]={...data.equipmentRules?.handsGenerations?.[generation],
      [syntheticId]:row.hands};
  }
  const tempSequence={nextUid:game.nextUid};
  const instance=makeGear(tempSequence,syntheticId,{effectSchema:AFFIX_V2,
    armorRulesGeneration:row.slot==='weapon'?0:ARMOR_DEFINITION_V1});
  // Intentional neutral base scale: the proposal is already the final
  // common/+0 integer weapon power (#514), not a pre-weapon-kind multiplier.
  instance.dropRefresh=true;
  instance.dropBaseMultiplier=1;
  if(row.slot==='weapon') {
    const type=working.weaponTypes.get(def.kind);
    const staged=stagedWeaponBalance(working,def.kind,DEX_COMBAT);
    const hands=row.hands===2?working.combatRulebook.weaponBalance.twoHandBase:1;
    instance.craftWeaponBase=row.base.weaponPower/((staged?.power??type.powerMul)*hands);
    if(weaponPower(working,member,instance)!==row.base.weaponPower)
      throw new Error('Authored weapon power was not preserved by engine');
  }
  const check=canEquip(working,member,slot,instance);
  if(!check.ok||check.returned) throw new Error(check.reason||'Equip would require changing another slot');
  // canEquip may indicate a plan with other slots to remove; do not mutate any
  // gear before testing the final hand/weight arrangement again.
  const target={...member,equip:{...member.equip,[slot]:instance}};
  for(const [testSlot,gear] of Object.entries(target.equip)) if(gear&&!canEquip(working,target,testSlot,gear).ok)
    throw new Error(`Candidate leaves ${testSlot} ineligible`);
  const replaced=member.equip[slot];
  if(replaced) game.storage.gear.push(replaced);
  member.equip[slot]=instance;
  game.nextUid=tempSequence.nextUid;
  Object.assign(data,{equipment:working.equipment,armorEquipment:working.armorEquipment,equipmentRules:working.equipmentRules});
  member.hp=Math.min(member.hp,maxHp(data,member));member.mp=Math.min(member.mp,maxMp(data,member));
  return {gear:instance,def:gearDef(data,instance),replaced};
}
