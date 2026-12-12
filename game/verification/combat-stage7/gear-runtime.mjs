// Test-only equipment instances under synthetic IDs: no overwrite of live gear,
// optional quality/strength fixtures use current curves, not roll/loot/save changes.
import { canEquip, equipmentArmorStats, gearDef, makeGear, maxHp, maxMp, weaponPower } from '../../js/character.js';
import { memberCombatGeneration, DEX_COMBAT, stagedWeaponBalance } from '../../js/combat-rulebook.js';
import { weaponHands } from '../../js/dual-wield.js';
import { definitionWeight } from '../../js/equipment-weight.js';
import { RARITY_FIRST, RARITY_FIRST_IDS } from '../../js/rarity-first.js';
import { accessoryEnhancementProfile, equipmentTier } from '../../js/equipment-scaling.js';
import { AFFIX_V2, affixV2CommonBasis, affixV2Sample, commonAffixV2Candidates, isResistanceAffix } from '../../js/affix-rulebook-v2.js';
import { ARMOR_DEFINITION_V1 } from '../../js/individual-equipment.js';
import { STAGE7_GENERATION } from './runtime.mjs';

const designedArmorSlots=new Set(['head','body','arm','shield','cloak']);
const armorStats=new Set(['HP','MP','STR','DEX','MAG','DEF','RES','SPD','LUK']);
// Only stat and resistance IDs with existing concrete readers. Leave custom
// triggers, aliases, and bespoke rules out until each is implementation-audited.
const supportedPreparedAffix=new Set(['HP','MP','STR','DEX','MAG','DEF','RES','SPD','LUK','NORMAL_DMG']);
const supportedFixed=new Set(['HP','MP','STR','DEX','MAG','DEF','RES','SPD','LUK','CRT','EVA','HIT','NORMAL_DMG']);

// Neutral damage is deliberately excluded until its equipment route is verified.
function verifiedElementResistance(data, id) {
  if(typeof id!=='string'||!id.startsWith('ELEM_RES:')) return false;
  const element=id.slice('ELEM_RES:'.length), rule=data.affixV2?.registry.get(id);
  return element!=='none'&&data.elements.has(element)&&rule?.numeric===true&&rule.supported===true;
}

/** Effect-level allowlist only; slot, registry rule, build and budget checks still apply at equip time. */
export function stage7EffectFixtureSupport(data,id) {
  const elemental=verifiedElementResistance(data,id);
  return {fixed:supportedFixed.has(id)||elemental,prepared:supportedPreparedAffix.has(id)||elemental};
}

export function stage7EquipmentCoverage(data,row,member) {
  if(!row) return ['missing manifest row'];
  const reasons=[], live=data.equipment.get(row.id);
  if(!live || live.slot!==row.slot || live.star!==row.star) return ['no same-slot and same-star live definition'];
  const fixed=row.fixedEffects??[];
  if(fixed.some(x=>x.registryStatus!=='linked'||!stage7EffectFixtureSupport(data,x.id).fixed||!Number.isFinite(x.amount)))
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
    if(row.slot==='accessory') {
      const profile=accessoryEnhancementProfile(data,live);
      if(!profile||live.kind!==row.category) reasons.push('accessory class has no corresponding live curve');
      if(!profile||Object.keys(row.base).length!==1||!Number.isInteger(row.base[profile.stat.toUpperCase()])
        ||row.base[profile.stat.toUpperCase()]<=0)
        reasons.push('only native accessory primary stats are supported');
    } else if(!designedArmorSlots.has(row.slot)) reasons.push('unsupported armor/accessory slot');
    if(['head','body','arm'].includes(row.slot)&&live.armorWeight!==row.category) reasons.push('armor class mismatch');
    if(row.slot==='shield'&&live.kind!==row.category) reasons.push('shield class mismatch');
    if(!Object.keys(row.base).length||Object.entries(row.base).some(([stat,n])=>!armorStats.has(stat)||!Number.isFinite(n)||n<0))
      reasons.push('invalid armor stat definition');
    if (row.addedElement!=null) reasons.push('element needs a weapon instance');
  }
  return reasons;
}

export function equipStage7Common(session, member, slot, row) {
  return equipCandidate(session, member, slot, row);
}

/** Benchmark a prepared rarity/enhancement individual; no acquisition or affix-roll guarantee. */
export function equipStage7Progression(session, member, slot, row, {rarity = 'common', enhancement = 0, affixPositions = {}} = {}) {
  return equipCandidate(session, member, slot, row, {rarity, enhancement, affixPositions});
}

function equipCandidate(session, member, slot, row, progression) {
  if(session.generation!==STAGE7_GENERATION||!session.game.party.includes(member)||memberCombatGeneration(session.data,member)!==DEX_COMBAT)
    throw new Error('Only an explicit Stage 7 verification member may equip a candidate');
  const errors=stage7EquipmentCoverage(session.data,row,member);
  if(errors.length) throw new Error(`${row?.id??'gear'}: ${errors.join('; ')}`);
  const {data,game}=session, original=data.equipment.get(row.id);
  let stats;
  if(progression){
    const {rarity,enhancement}=progression, rank=RARITY_FIRST_IDS.indexOf(rarity);
    if(rank<0||!Number.isSafeInteger(enhancement)||enhancement<0||enhancement>10)
      throw new Error('Invalid Stage 7 fixture rarity or enhancement');
    const settings=data.balance.loot_refresh?.rarityFirst;
    if(!settings||![settings.gapFill?.[rank],settings.enhanceGapPerLevel,settings.starOneWeaponBase].every(Number.isFinite))
      throw new Error('Missing rarity-first performance curves');
    stats={rarity,rank,enhancement,fill:settings.gapFill[rank],step:settings.enhanceGapPerLevel,starOne:settings.starOneWeaponBase};
  }
  const syntheticId=(progression?'__stage7_progression_':'__stage7_common_') + row.id;
  const fixed=Object.fromEntries((row.fixedEffects??[]).map(e=>[e.id,e.amount]));
  const stable=obj=>Object.entries(obj).sort(([a],[b])=>a.localeCompare(b));
  const signature=JSON.stringify([row.name,row.weight,row.hands,row.addedElement??null,stable(row.base),stable(fixed)]);
  const previous=data.equipment.get(syntheticId);
  if(previous&&previous.stage7FixtureSignature!==signature)
    throw new Error('Conflicting definitions for one Stage 7 fixture ID');
  const def={...original,id:syntheticId,name:row.name,recipeId:undefined,addedElement:row.addedElement??undefined,
    // Never bias the live reference cohorts with these synthetic items.
    armorStatus:'stage7-fixture',stage7FixtureSignature:signature,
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
  const prepared={};
  const positions=progression?.affixPositions;
  if(positions!=null) {
    if(Object.getPrototypeOf(positions)!==Object.prototype||Object.keys(positions).length>stats.rank)
      throw new Error('Invalid Stage 7 fixture affix slot count');
    if(Object.keys(positions).length) {
      const multiplier=data.balance.loot_refresh?.affixMultiplier;
      if(!data.affixV2||!Number.isFinite(multiplier)||multiplier<=0)
        throw new Error('Missing current affix generation settings');
      const eligible=new Map(commonAffixV2Candidates(working,def).map(rule=>[rule.id,rule]));
      for(const [id,position] of Object.entries(positions)){
        const rule=eligible.get(id);
        if(!stage7EffectFixtureSupport(data,id).prepared||!rule?.numeric||!Number.isFinite(position)||position<0||position>1)
          throw new Error('Unsupported Stage 7 fixture affix: '+id);
        prepared[id]=affixV2Sample(affixV2CommonBasis(working,def,rule,'common'),()=>position,multiplier);
      }
    }
  }
  const tempSequence={nextUid:game.nextUid};
  const instance=makeGear(tempSequence,syntheticId,{effectSchema:AFFIX_V2,
    ...(stats&&{rarity:stats.rarity,enh:stats.enhancement}),
    ...(Object.keys(prepared).length&&{affixes:prepared,affixOrigins:Object.fromEntries(Object.keys(prepared).map(id=>[id,'common'])),
      affixGeneration:AFFIX_V2,affixContext:{source:'drop',workshopMultiplier:data.balance.loot_refresh.affixMultiplier,
        rawIncludes:['star','rarity','workshop']}}),
    armorRulesGeneration:row.slot==='weapon'?0:ARMOR_DEFINITION_V1});
  // Intentional neutral base scale: the proposal is already the final
  // common/+0 integer weapon power (#514), not a pre-weapon-kind multiplier.
  instance.dropRefresh=true;
  instance.dropBaseMultiplier=1;
  if(stats)Object.assign(instance,{dropRarityGeneration:RARITY_FIRST,dropRarityFill:stats.fill,
    dropRarityEnhance:stats.step,dropRarityStarOneBase:stats.starOne});
  if(row.slot==='accessory') {
    const profile=accessoryEnhancementProfile(working,def);
    const authored=row.base[profile.stat.toUpperCase()];
    if(stats) {
      // Native rarity-first applies resistance's primary-stat reduction first.
      // The authored specialist value already includes the trade-off.
      const resistant=Object.entries(fixed).some(([id,value])=>value>0&&isResistanceAffix(id));
      const reference=resistant?Math.max(1,Math.floor(profile.base*profile.rule.resistanceStatMultiplier)):profile.base;
      instance.dropLineupAccessoryMultiplier=authored/reference;
    }
    const zero={...instance,enh:0,dropRarityFill:0};
    if(equipmentArmorStats(working,member,zero)[profile.stat]!==authored)
      throw new Error('Authored accessory base was not preserved by engine');
  }
  if(row.slot==='weapon') {
    const type=working.weaponTypes.get(def.kind);
    const staged=stagedWeaponBalance(working,def.kind,DEX_COMBAT);
    const hands=row.hands===2?working.combatRulebook.weaponBalance.twoHandBase:1;
    const factor=(staged?.power??type.powerMul)*hands;
    if(stats){
      const nativeBase=equipmentTier(data,row.star).weaponBase;
      const curveBase=row.star===1?stats.starOne:nativeBase;
      // Raw effective common +0 is already authored; only the existing rarity
      // gap is applied by the reader. Keeping the native authored tier here
      // avoids adding the existing ★1 rebase as a second baseline bonus.
      instance.craftWeaponBase=nativeBase;
      instance.dropBaseMultiplier=row.base.weaponPower/(curveBase*factor);
    }else instance.craftWeaponBase=row.base.weaponPower/factor;
    const neutral=stats?{...instance,enh:0,dropRarityFill:0}:instance;
    if(weaponPower(working,member,neutral)!==row.base.weaponPower)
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
