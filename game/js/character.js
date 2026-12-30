import { recommendAutoLoadout } from './auto-loadout.js?v=enemy-redesign-runtime-1';
import { equipmentTargetStar } from './destination-star.js?v=gear-only-1';
import {isFixedEquipmentGear,fixedEquipmentPerformance} from './fixed-equipment.js?v=fixed-equipment-v1';
import {usesFixedEquipment,fixedLoadout,fixedResistance,fixedHpMpBonus,fixedPenalty,fixedWeaponAbility,fixedCommonWeaponPower,fixedBattleWeaponType,FIXED_BATTLE_WEAPON_RULES,fixedScytheSpellEligible} from './fixed-equipment-combat.js?v=fixed-equipment-combat-v1';
import { equippedUltimateIds } from './ultimate-slots.js?v=ultimate-rarity-2';
import {introArmor} from './intro-equipment-trial.js?v=gear12-1';
import { skillRefreshJobGrades, skillRefreshVersion } from './skill-refresh.js';
import { definitionWeight, equipmentWeight, usesEquipmentWeight } from './equipment-weight.js?v=gear12-1';
import { rarityFirstGear, RARITY_FIRST_IDS } from './rarity-first.js?v=ultimate-rarity-2';
import { ARMOR_DEFINITION_V1, armorDefinitionActive, definitionForInstance, individualWeaponRules, weaponCategoryTraits } from './individual-equipment.js?v=gear12-1';
import { AFFIX_V4_STACK_LIMITS, isAffixV4Gear, groupAffixForStatusV4 } from './affix-design-v4.js';
import { AFFIX_V2, derivedAffixV2Value, isResistanceAffix, randomMndCandidate } from './affix-rulebook-v2.js?v=alchemy-loot-1';
import { DEX_COMBAT, LEGACY_STATS, activeHealingGeneration, memberCombatGeneration, playerStatKeys, stagedWeaponBalance, weaponAbilityContribution } from './combat-rulebook.js?v=mnd-healing-1';
import { design, equippedProficiency } from './f2.js';
import { roleScore, skillProfile, fixedRecommendationBonus } from './recommendation-roles.js';
import { shieldRecommendationBonus, skillEquipmentBlock } from './skill-equipment.js?v=shield-skills-1';
// パーティのキャラ：能力値・装備8枠・レベル。
// 式は data/balance.json から読む。balance.json に式として書かれていないもの（説明の文だけのもの）は、
// シミュレーター（sim/core.py）と同じ式を下の SIM_FORMULAS に置いて使う。docs/requests.md で balance.json への追加を依頼済み。
import { evaluate, isFormula } from './expr.js?v=skill-growth-2';
import { accessoryEnhancementProfile, ceilEquipmentValue, enhancedEquipmentValues, equipmentTier, equipmentBaseMultiplier,
  equipmentEffectValue, isFlatEquipmentEffect } from './equipment-scaling.js?v=rarity-release-1';
import { memberMods, ensureLoadout, effectiveSkill, skillWeaponBlock, jobSkills } from './growth.js?v=enemy-redesign-runtime-1';
import { dualWieldCheck, weaponHands } from './dual-wield.js?v=dual-wield-1';

export const STATS = LEGACY_STATS;
export const STAT_LABEL = { hp: 'HP', mp: 'MP', str: 'STR', dex: 'DEX', mag: 'MAG', mnd: 'MND', def: 'DEF', res: 'RES', spd: 'SPD', luk: 'LUK' };

/** 装備の8枠（サブ装備は武器か盾） */
export const SLOTS = ['weapon', 'offhand', 'head', 'body', 'arm', 'cloak', 'accessory1', 'accessory2'];
export const SLOT_LABEL = {
  weapon: '武器', offhand: 'サブ装備', head: '頭', body: '体', arm: '腕', cloak: 'マント', accessory1: 'アクセサリー1', accessory2: 'アクセサリー2',
};
/** 枠 → equipment.csv の slot */
const SLOT_KIND = {
  weapon: 'weapon', offhand: 'weapon', head: 'head', body: 'body', arm: 'arm', cloak: 'cloak', accessory1: 'accessory', accessory2: 'accessory',
};
const ARMOR_SLOTS = ['head', 'body', 'arm'];

/** balance.json にまだ式がないもの（sim/core.py と同じ） */
export const SIM_FORMULAS = Object.freeze({
  crit: '0.03 + 0.15 * LUK / (20 + 6*Lv) + crit_bonus',
  evasion: 'min(0.45, 0.02 + 0.08 * SPD / (20 + 6*Lv) + armor_evasion)',
  // LUK alone never reaches the 25% threshold for ○; equipment and skills can.
  status_resist: 'min(0.2, 0.10 * LUK / (20 + 6*Lv))',
});

function formula(data, key) {
  const fromBalance = key === 'weapon_power' ? data.balance.weapon_power : null;
  if (fromBalance && isFormula(fromBalance)) return fromBalance;
  return SIM_FORMULAS[key];
}

// ---------------- 装備の実体 ----------------

/** 装備を1つ作る（所持品や装備枠に入るもの） */
export function makeGear(game, equipId, opts = {}) {
  game.nextUid = (game.nextUid ?? 1);
  const gear = {
    uid: game.nextUid++, id: equipId, enh: opts.enh ?? 0,
    rarity: opts.rarity ?? 'common', affixes: opts.affixes ?? {},
    affixOrigins: opts.affixOrigins ?? {},
  };
  if (opts.armorRulesGeneration === ARMOR_DEFINITION_V1) gear.armorRulesGeneration = ARMOR_DEFINITION_V1;
  if (opts.affixGeneration != null) gear.affixGeneration = opts.affixGeneration;
  if (opts.effectSchema === AFFIX_V2) {
    gear.effectSchema = AFFIX_V2;
    if (opts.affixContext != null) gear.affixContext = opts.affixContext;
  }
  return gear;
}

export function gearDef(data, gear) {
  const def = definitionForInstance(data,gear);
  if (!def) throw new Error(`equipment.csv に ${gear.id} がない`);
  return def;
}

// ---------------- 適正 ----------------

/** 武器は全職で装備可能。表にない武器の適性もDとして扱う。 */
export function aptitudeGrade(data, jobId, def) {
  if (def.slot === 'weapon') {
    const value = data.jobWeaponApt.get(jobId)?.[def.kind];
    return value && value !== '×' ? value : 'D';
  }
  if (def.slot === 'shield') return data.jobShieldApt?.get(jobId)?.[def.kind] ?? 'D';
  if (def.armorWeight) return data.jobArmorApt.get(jobId)?.[def.armorWeight] || '×';
  return null; // マント・アクセサリーは適正なし
}
export function aptitudeMul(data, jobId, def) {
  const g = aptitudeGrade(data, jobId, def);
  if (g == null) return 1;
  return data.aptitude.get(g) ?? (g === 'D' ? 0.55 : null);
}

/** スロットの種類だけを照合する。手の組み合わせは canEquip で判定。 */
export function slotAcceptsGear(slot, def) {
  return SLOT_KIND[slot] === def.slot || (slot === 'offhand' && def.slot === 'shield');
}

/** Only legacy gear uses star-based level requirements. */
export function equipmentRequiredLevel(def, data) {
  return def.fixedTraits || data?.balance?.equipment_level_requirements === false ? 1 : Math.max(1, (def.star - 1) * 10);
}

/** 適性と主・サブの手の占有を含む装備判定。 */
export function canUseSlot(data, member, slot, gear, existing = member.equip) {
  const def = gearDef(data, gear);
  if(isFixedEquipmentGear(gear)){
    if(Object.entries(existing??{}).some(([s,g])=>s!==slot&&g&&!isFixedEquipmentGear(g)))return {ok:false,reason:'新旧装備は混在できません'};
    if(def.slot==='accessory'&&Object.entries(member.equip??{}).some(([s,g])=>s!==slot&&isFixedEquipmentGear(g)&&gearDef(data,g).series===def.series))return {ok:false,reason:'同じアクセサリー系列は重複装着できません'};
  }else if(usesFixedEquipment(member))return {ok:false,reason:'新装備世代には旧装備を装着できません'};
  if (!slotAcceptsGear(slot, def)) return { ok: false, reason: `${SLOT_LABEL[slot]}の枠にはつけられない` };
  const required = equipmentRequiredLevel(def, data);
  // Existing saved equipment keeps working in the same member's slot.
  if (member.lv < required && !(gear.uid != null && existing?.[slot]?.uid === gear.uid))
    return { ok: false, reason: `必要Lv${required}（現在Lv${member.lv}）` };
  if (!usesEquipmentWeight(member) && aptitudeMul(data, member.job, def) == null) return { ok: false, reason: 'このジョブでは装備できない（適正×）' };
  if (slot === 'offhand') {
    const main = isFixedEquipmentGear(member.equip?.weapon)?gearDef(data,member.equip.weapon):data.equipment.get(member.equip?.weapon?.id);
    const wt = main?.slot === 'weapon' && data.weaponTypes.get(main.kind);
    if (!wt) return { ok: false, reason: '先に武器の枠に装備する' };
    if (def.slot === 'shield' && weaponHands(data, main, member.equipmentRulesGeneration) !== 1) return { ok: false, reason: '盾は片手武器とだけ併用できる' };
    if (def.slot === 'weapon') return dualWieldCheck(data, member, main, def);
  }
  return { ok: true, reason: '' };
}

// Side-effect-free preview of the exact layout that an equipment transaction commits.
export function equipPlan(data, member, slot, gear) {
  const check = canUseSlot(data, member, slot, gear);
  if (!check.ok || !usesEquipmentWeight(member)) return check;
  const equip = { ...member.equip, [slot]: gear };
  const probe = { ...member, equip };
  const returned = slot === 'weapon' && equip.offhand
    && !canUseSlot(data, probe, 'offhand', equip.offhand).ok ? equip.offhand : null;
  if (returned) equip.offhand = null;
  const weight = equipmentWeight(data, member, equip);
  return { ...check, ...weight, weight, returned };
}

export function canEquip(data, member, slot, gear) {
  return equipPlan(data, member, slot, gear);
}

export function offhandWeapon(data, member) {
  const gear = member.equip?.offhand;
  return gear && (isFixedEquipmentGear(gear)?gearDef(data,gear):data.equipment.get(gear.id))?.slot === 'weapon' && canUseSlot(data, member, 'offhand', gear).ok ? gear : null;
}

export function reconcileOffhand(data, game, member) {
  const gear = member.equip?.offhand;
  if (!gear || (!isFixedEquipmentGear(gear)&&!data.equipment.has(gear.id)) || canUseSlot(data, member, 'offhand', gear).ok) return false;
  unequip(data, game, member, 'offhand');
  return true;
}

// ---------------- 能力値 ----------------

function grade(data, member, stat, generation) {
  const job = data.jobsById.get(member.job);
  const grades = generation === DEX_COMBAT ? data.combatRulebook.jobGrades.get(job.id) : job.grades;
  const letter = skillRefreshJobGrades(data, member)?.[stat]
    ?? (stat === 'mnd' ? data.combatRulebook.healing.jobGrades.get(job.id) : grades[stat] ?? (stat === 'mp' ? job.grades.mag : undefined));
  const g = data.balance.player.grade_points[letter];
  if (g == null) throw new Error(`${member.job} の ${stat} の段階「${letter}」が grade_points にない`);
  return g;
}

export function gearAffixValue(data, gear, def, member, key, raw) {
  if(isAffixV4Gear(gear)){
    // V4 values are already scaled at mint, never by the V2 rarity or
    // workshop multipliers. f2.weaponProfile applies the same 8/12% in combat.
    if(key.startsWith('ELEMENT:')&&data&&def?.slot==='weapon'&&weaponHands(data,def,member?.equipmentRulesGeneration)===2)return 12;
    return key==='MND'?ceilEquipmentValue(raw):equipmentEffectValue(key,raw);
  }
  const value = gear.effectSchema === AFFIX_V2 && data?.affixV2
    ? derivedAffixV2Value(data, gear.affixContext?.onHitAffixGeneration && key.startsWith('STATUS_ON_HIT:')
      ? {...def,onHitAffixGeneration:gear.affixContext.onHitAffixGeneration} : def, member, key, raw)
    : raw;
  return key === 'MND' ? ceilEquipmentValue(value) : equipmentEffectValue(key, value);
}

export function legacyEnchantTotals(gear) {
  const totals = {};
  for (const { stat, value } of gear.enchants ?? []) totals[stat] = (totals[stat] ?? 0) + value;
  return totals;
}

export function gearEffects(gear, def = null, data = null, member = null) {
  if(isFixedEquipmentGear(gear))return {}; // fixed traits are read exactly once through the new loadout
  const out = {};
  const modern = gear.effectSchema === AFFIX_V2 && data?.affixV2;
  for (const [key, value] of Object.entries(gear.affixes ?? {})) {
    // Keep the old runtime key as a read alias; the stored key stays canonical.
    const runtimeKey=modern && key==='ALL_STATUS_RES' ? 'STATUS_RES' : key;
    out[runtimeKey] = (out[runtimeKey] ?? 0) + gearAffixValue(data, gear, def, member, key, value);
  }
  for (const source of [legacyEnchantTotals(gear), gearFixedEffects(data, gear, def, member)]) {
    for (const [key, value] of Object.entries(source)) {
      // The reviewed fixed identities use the canonical ID; combat still reads
      // aggregate status resistance through its runtime alias. Legacy gear is unchanged.
      const runtimeKey=gear.namedBalanceGeneration===1 && key==='ALL_STATUS_RES' ? 'STATUS_RES' : key;
      out[runtimeKey] = (out[runtimeKey] ?? 0) + equipmentEffectValue(key, value);
    }
  }
  return out;
}

function resolveGearEffects(data, member, gear, includeFixed) {
  const def = data ? definitionForInstance(data, gear) : null;
  return gearEffects(gear, includeFixed || gear.effectSchema===AFFIX_V2 ? def : null, data, member);
}
function statusAffixValue(gear, effects, key, family, target) {
  return isAffixV4Gear(gear)&&target&&['STATUS_RES','VS_STATUS'].includes(family)
    ? groupAffixForStatusV4(effects,family,target) : effects[key]??0;
}
function cappedAffixTotal(v, hasV4, family, target) {
  if (!hasV4) return v;
  const cap = family==='STATUS_RES'&&!target ? AFFIX_V4_STACK_LIMITS.ALL_STATUS_RES : AFFIX_V4_STACK_LIMITS[family];
  return cap===undefined ? v : Math.min(v,cap);
}
// Reuse resolved effects only within a synchronous stats calculation. Equipment,
// enhancement, job and master mutations must be visible on the very next call.
function affixReader(member, data) {
  if(usesFixedEquipment(member)){const loadout=fixedLoadout(data,member);return key=>fixedResistance(loadout,key);}
  const gear = Object.values(member.equip ?? {}).filter(Boolean);
  const hasV4 = gear.some(isAffixV4Gear);
  const byFixed = new Map();
  return (key, {includeFixed=true}={}) => {
    if (!byFixed.has(includeFixed)) byFixed.set(includeFixed, gear.map(g => [g, resolveGearEffects(data, member, g, includeFixed)]));
    const [family,target] = key.split(':');
    let v = 0;
    for (const [g,effects] of byFixed.get(includeFixed)) v += statusAffixValue(g,effects,key,family,target);
    return cappedAffixTotal(v,hasV4,family,target);
  };
}

export function affixSum(member, key, data, {includeFixed=true}={}) {
  if(usesFixedEquipment(member))return fixedResistance(fixedLoadout(data,member),key);
  const [family,target] = key.split(':');
  let v = 0, hasV4 = false;
  for (const gear of Object.values(member.equip ?? {})) if (gear) {
    hasV4 ||= isAffixV4Gear(gear);
    v += statusAffixValue(gear,resolveGearEffects(data,member,gear,includeFixed),key,family,target);
  }
  return cappedAffixTotal(v,hasV4,family,target);
}

/** レベルとジョブだけで決まる能力値（装備なし） */
export function baseStat(data, member, stat, generation = memberCombatGeneration(data, member)) {
  const p = data.balance.player;
  const g = grade(data, member, stat, generation);
  if (stat === 'mnd') {
    const { base, gradeBase, gradePerLevel } = data.combatRulebook.healing;
    return Math.round(base + gradeBase * g + (member.lv - 1) * gradePerLevel * g);
  }
  if (stat === 'dex') {
    const { base, gradeBase, gradePerLevel } = data.combatRulebook.dexGrowth;
    return base + gradeBase * g + (member.lv - 1) * (gradePerLevel * g);
  }
  if (stat === 'mp') return evaluate(p.mp, { g, gMP: g, gMAG: g, Lv: member.lv });
  return evaluate(stat === 'hp' ? p.hp : p.other_stats, { g, Lv: member.lv });
}

/** 戦闘のあとも残る状態異常（衰弱など maxhp_down）による最大HPの割合 */
export function memberCanAct(member, petrified = member.persist?.includes('petrify')) {
  return member.hp > 0 && !petrified;
}

export function partyCanAct(game) {
  return game.party.some((member) => memberCanAct(member));
}

function persistHpFactor(data, member) {
  let f = 1;
  for (const id of member.persist ?? []) {
    const st = data.statusEffects?.get(id);
    if (st?.kind === 'maxhp_down') f -= st.value;
  }
  return Math.max(0.1, f);
}

function hpWith(data, member, generation, armor, mods, affix) {
  return Math.max(1, Math.round((baseStat(data, member, 'hp', generation) + (armor.hp ?? 0) + affix('HP', {includeFixed:false})) * persistHpFactor(data, member) * (1 + (mods.hp ?? 0))));
}
function mpWith(data, member, generation, armor, mods, affix) {
  const gear = member.equip?.weapon;
  const rules = stagedWeaponBalance(data, data.equipment.get(gear?.id)?.kind, generation, individualWeaponRules(data,member));
  const bonus = rules?.mpFromSpell ? spellPower(data, member, gear, generation) * rules.mpFromSpell : 0;
  return Math.max(0, Math.round((baseStat(data, member, 'mp', generation) + (armor.mp ?? 0) + affix('MP', {includeFixed:false}) + bonus) * (1 + (mods.mp ?? 0))));
}
export function maxHp(data, member, generation = memberCombatGeneration(data, member)) {
  if(usesFixedEquipment(member))return computeFixedStats(data,member,generation).hp;
  const affix = affixReader(member, data);
  return hpWith(data, member, generation, memberArmorStats(data, member), memberMods(data, member, affix), affix);
}
export function maxMp(data, member, generation = memberCombatGeneration(data, member)) {
  if(usesFixedEquipment(member))return computeFixedStats(data,member,generation).mp;
  const affix = affixReader(member, data);
  return mpWith(data, member, generation, memberArmorStats(data, member), memberMods(data, member, affix), affix);
}

function accessoryBase(data, gear, def) {
  if (gear.armorRulesGeneration === ARMOR_DEFINITION_V1) return def.armorBaseStatsV1;
  // 旧個体にも能力表を適用する。固定効果と個体の世代は保存された定義から取る。
  if (armorDefinitionActive(data) && accessoryEnhancementProfile(data, def)) {
    return data.armorEquipment.definitions.get(def.id)?.armorBaseStatsV1;
  }
}

function rawEquipmentBase(data, member, gear, def, generation, includeAptitude) {
  const aptitude = includeAptitude && member?.job && !usesEquipmentWeight(member) ? aptitudeMul(data, member.job, def) ?? 0 : 1;
  const scale = equipmentBaseMultiplier(data, def, gear) * aptitude;
  const tier = equipmentTier(data, def.star);
  if(def.introEquipmentDefinition){
    const base=Object.fromEntries(Object.entries(def.introEquipmentDefinition.base).map(([k,v])=>[k,v*aptitude]));
    return base;
  }
  if (def.slot === 'weapon') {
    const type = data.weaponTypes.get(def.kind);
    const staged = stagedWeaponBalance(data, def.kind, generation);
    const hands = generation === DEX_COMBAT && weaponHands(data, def, member?.equipmentRulesGeneration) === 2
      ? data.combatRulebook.weaponBalance.twoHandBase : 1;
    const stats = { weapon: (def.weaponBase ?? tier.weaponBase) * (staged?.power ?? type.powerMul) * hands * scale };
    const rules = data.basicJobRules?.spell_equipment ?? {};
    const spell = ((rules.base ?? 3) + (rules.per_level ?? 1.8) * tier.spellLevelBase) * scale;
    if ((rules.types ?? ['staff', 'tome', 'instrument', 'fan']).includes(def.kind)) stats.spell = spell * (staged?.spell ?? 1) * hands;
    if (def.kind === 'scythe') stats.scytheSpell = spell;
    return stats;
  }
  const authored = def.slot === 'accessory' ? accessoryBase(data, gear, def)
    : gear.armorRulesGeneration === ARMOR_DEFINITION_V1 ? def.armorBaseStatsV1 : null;
  if (authored) return Object.fromEntries(Object.entries(authored).map(([key, value]) => [key.toLowerCase(), value * scale]));
  if (ARMOR_SLOTS.includes(def.slot)) {
    const value = tier.armorBase * data.armorWeights.get(def.armorWeight).defResMul * scale * 1.6 / ARMOR_SLOTS.length;
    return { def: value, res: value };
  }
  if (def.slot === 'cloak') return { res: tier.armorBase * 0.3 * scale };
  if (def.slot === 'shield') {
    const shield = data.shieldTypes.get(def.kind);
    const staged = generation === DEX_COMBAT ? data.combatRulebook.weaponBalance.shields[
      { small_shield: 'small', shield: 'standard', great_shield: 'large' }[def.kind]] : null;
    return { def: tier.armorBase * 1.6 / 3 * (staged?.defFactor ?? shield.defFactor) * scale };
  }
  return {};
}

// 既存装備の個別差を残し、同系列の次★との差だけで補正する。
const rarityCohorts = new WeakMap();
function armorCohort(data, def, stat, star) {
  if(!rarityCohorts.has(data))rarityCohorts.set(data,new Map());
  const cache=rarityCohorts.get(data);
  const group=def.slot==='shield'?def.kind:def.armorWeight??'';
  const key=[def.slot,group,stat,star].join(':');
  if(!cache.has(key)){
    const values=[...(data.armorEquipment?.definitions?.values()??[])].filter(d=>
      d.star===star && d.slot===def.slot && (d.slot==='shield'?d.kind:d.armorWeight??'')===group &&
      !d.unique && (d.armorStatus==='public' || (data.currentEquipmentOnly&&data.dropRefreshLineupAdditions?.has(d.id))))
      .map(d=>data.currentEquipmentOnly
        ? data.introEquipmentTrial?.rows.get(d.id)?.base[stat]
        : d.armorBaseStatsV1?.[stat] ?? d.armorBaseStatsV1?.[stat.toUpperCase()]).filter(x=>x>0).sort((a,b)=>a-b);
    cache.set(key,values.length ? (values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2 : 0);
  }
  return cache.get(key);
}

function rarityFirstPerformance(data,gear,def,base,fixed) {
  const star=def.star;
  const tier=equipmentTier(data,star);
  // ★12の強化には直前の増分を継続。装備・必要Lvには存在しない★を作らない。
  const last=star===12;
  const adjacent=equipmentTier(data,last?star-1:star+1);
  const target=(from,other)=>last ? from+Math.max(0,from-other) : other;
  const config=data.balance.loot_refresh.rarityFirst;
  const rule=(key,fallback)=>Number.isFinite(gear[key])?gear[key]:fallback;
  const fill=rule('dropRarityFill',0);
  const rate=rule('dropRarityEnhance',config?.enhanceGapPerLevel??0);
  const level=gear.enh??0;
  const accessory=accessoryEnhancementProfile(data,def);
  const resistant=Object.entries(fixed).some(([key,value])=>value>0&&isResistanceAffix(key));
  const spell=(t)=>(data.basicJobRules?.spell_equipment?.base??3)+(data.basicJobRules?.spell_equipment?.per_level??1.8)*t.spellLevelBase;
  const curves=Object.entries(base).map(([key,value])=>{
    let from,to;
    if(key==='weapon'){
      const ref=star===1?rule('dropRarityStarOneBase',config?.starOneWeaponBase??tier.weaponBase):tier.weaponBase;
      const authored=def.weaponBase??tier.weaponBase;
      if(!def.introEquipmentDefinition)value*= (authored+ref-tier.weaponBase)/authored;
      from=ref;to=target(from,adjacent.weaponBase);
    } else if(key==='spell'||key==='scytheSpell'){
      from=spell(tier);to=target(from,spell(adjacent));
    } else if(accessory&&(accessory.stat===key||def.introEquipmentDefinition?.decor)){
      from=accessory.base;
      const profile=data.balance.accessory_enhancement[def.kind];
      to=target(from,profile.base[last?star-2:star]);
      if(!to&&!data.currentEquipmentOnly&&star===7)to=from+Math.max(0,from-(profile.base[star-2]??from));
      if(!def.introEquipmentDefinition?.decor) value=resistant?Math.max(1,Math.floor(from*accessory.rule.resistanceStatMultiplier)):from;
      // 旧個体は従来どおり。第2世代の装飾だけ、個体に保存された銘柄係数を使う。
      if(!def.introEquipmentDefinition?.decor) value *= rule('dropLineupAccessoryMultiplier',1);
    } else if(def.slot==='shield'||def.introEquipmentDefinition?.decor||(!data.currentEquipmentOnly&&!def.armorBaseStatsV1)){
      from=tier.armorBase;to=target(from,adjacent.armorBase);
    } else {
      // 公開版は★1〜12の現行個別表の同部位・重量区分の中央値を比較する。
      // ★7で外挿するのは上位表がなかった履歴検証データだけ。
      from=armorCohort(data,def,key,star);
      if(last||(!data.currentEquipmentOnly&&star===7)){
        const previous=armorCohort(data,def,key,star-1)||from;
        to=from+Math.max(0,from-previous);
      }else to=armorCohort(data,def,key,star+1);
    }
    let gap=from>0&&to>from ? value*(to-from)/from : 0;
    const armorStat=def.slot!=='weapon' && value>0;
    const sharedGap=()=>value * Math.max(0,target(tier.armorBase,adjacent.armorBase)-tier.armorBase)/tier.armorBase;
    // 正の副能力も等級補正の対象。次★の中央値が同値・未定義なら共通防具★差で補完し、
    // 最低→最高等級で整数化後も最低1上昇させる。基礎0は維持する。
    if(data.currentEquipmentOnly&&armorStat){
      if(!(gap>0))gap=sharedGap();
      const minFill=def.unique?config?.gapFill?.[RARITY_FIRST_IDS.indexOf(config.namedMinimum)]??0:0;
      const fillSpan=config?.gapFill?.at(-1)-minFill;
      if(fillSpan>0)gap=Math.max(gap,1/fillSpan);
    }
    let enhanceGap=gap;
    if(armorStat && rate>0){
      if(!(gap>0))enhanceGap=sharedGap();
      enhanceGap=Math.max(enhanceGap,1/(10*rate));
    }
    return {key,value,gap,enhanceGap};
  });
  const at=(n,rarityFill=fill)=>Object.fromEntries(curves.map(({key,value,gap,enhanceGap})=>
    [key,ceilEquipmentValue(value+gap*(rarityFill+rate*n)+(enhanceGap-gap)*rate*n)]));
  let values=at(level);
  const preferred=accessory?.stat ?? (def.slot==='weapon'?'weapon':def.slot==='cloak'||def.armorWeight==='light'?'res':'def');
  const primary=curves.find(c=>c.key===preferred&&c.value>0)?.key ?? curves.find(c=>c.value>0)?.key;
  // Only one guaranteed point per tier, and only if no displayed base stat
  // increases. Keep the point through later upgrades; fixed/rolled effects
  // are not increased. A slope >=1 already guarantees a visible gain.
  if(primary && level>0 && !curves.some(c=>c.enhanceGap*rate>=1)){
    // Promotion must not lower a stat because its rounding boundaries differ.
    // Evaluate the lower rarity floors first, then carry them into this rarity.
    let lower=[];
    const fills=[...(config?.gapFill??[]).filter(f=>f<fill),fill];
    for(const f of fills){
      const stages=[at(0,f)];
      for(let n=1;n<=level;n++){
        const previous=stages[n-1], next=at(n,f);
        for(const {key} of curves)next[key]=Math.max(previous[key],next[key],lower[n]?.[key]??-Infinity);
        if(curves.every(({key})=>next[key]===previous[key]))next[primary]++;
        stages.push(next);
      }
      lower=stages;
    }
    values=lower[level];
  }
  return {base:values,fixed:{...fixed,...Object.fromEntries(Object.entries(fixed).filter(([key])=>isFlatEquipmentEffect(key)).map(([key,value])=>[key,ceilEquipmentValue(value)]))},canEnhance:Object.values(base).some(v=>v>0)};
}

/** 基礎値と固定効果を一緒に評価し、同じ装備に最低上昇を重ねない。 */
export function equipmentPerformance(data, member, gear, generation = memberCombatGeneration(data, member),
  { includeAptitude = true, def = gearDef(data, gear) } = {}) {
  if(isFixedEquipmentGear(gear))return fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear);
  const base = rawEquipmentBase(data, member, gear, def, generation, includeAptitude);
  const fixed = def.intrinsicEffects ?? {};
  if(rarityFirstGear(gear)) return rarityFirstPerformance(data,gear,def,base,fixed);
  const flat = Object.entries(fixed).filter(([key]) => isFlatEquipmentEffect(key));
  const raw = { ...base, ...Object.fromEntries(flat) };
  const profile = accessoryEnhancementProfile(data, def);
  const accessory = profile && base[profile.stat] > 0 ? {
    ...profile, resistant: Object.entries(fixed).some(([key, value]) => value > 0 && isResistanceAffix(key)),
  } : null;
  const main = def.slot === 'weapon' ? 'weapon' : def.slot === 'cloak' || def.armorWeight === 'light' ? 'res' : 'def';
  const primary = accessory?.stat ?? (raw[main] > 0 ? main : Object.keys(raw).find(key => raw[key] > 0));
  const values = enhancedEquipmentValues(data, raw, gear.enh ?? 0, primary, accessory);
  return {
    base: Object.fromEntries(Object.keys(base).map(key => [key, values[key]])),
    fixed: { ...fixed, ...Object.fromEntries(flat.map(([key]) => [key, values[key]])) },
    canEnhance: Boolean(primary),
  };
}

export function gearFixedEffects(data, gear, def, member = null) {
  if(isFixedEquipmentGear(gear))return {};
  const fixed = def?.intrinsicEffects ?? {};
  if (!data || !gear.enh || !Object.keys(fixed).some(isFlatEquipmentEffect)) return fixed;
  return equipmentPerformance(data, member, gear, undefined, { def }).fixed;
}

/** 個別防具とアクセサリーをキャラクターの能力に足す。 */
export function individualArmorBaseStats(data, gear, member = null) {
  if (!gear) return null;
  if(isFixedEquipmentGear(gear))return fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear).base;
  const authored = gear.armorRulesGeneration === ARMOR_DEFINITION_V1 || introArmor(gear,gearDef(data,gear));
  if (!authored && data.equipment.get(gear.id)?.slot !== 'accessory') return null;
  const def = gearDef(data, gear);
  if (!authored && !accessoryBase(data, gear, def)) return null;
  return equipmentPerformance(data, member, gear, undefined, { def }).base;
}

function memberArmorStats(data, member) {
  const total = {};
  for (const gear of Object.values(member.equip ?? {})) {
    const values = individualArmorBaseStats(data, gear, member);
    if (values) for (const [key, value] of Object.entries(values)) total[key] = (total[key] ?? 0) + value;
  }
  return total;
}

/** 防具（頭・体・腕）1つぶんの物理防御。検証スクリプトからも使う。 */
export function armorPieceValue(data, member, gear, options) {
  return equipmentArmorStats(data, member, gear, undefined, options).def;
}

export function equipmentArmorStats(data, member, gear, generation = memberCombatGeneration(data, member), { includeAptitude = true } = {}) {
  const def = gearDef(data, gear);
  return def.slot === 'weapon' ? {} : equipmentPerformance(data, member, gear, generation, { includeAptitude, def }).base;
}

export function weaponPower(data, member, gear, generation = memberCombatGeneration(data, member), { includeAptitude = true } = {}) {
  if (!gear) return 0;
  const def = gearDef(data, gear);
  return def.slot === 'weapon' ? equipmentPerformance(data, member, gear, generation, { includeAptitude, def }).base.weapon : 0;
}

/** Prototype: same ★/quality/enhancement path; excludes weapon-type/hand/aptitude multipliers.
 *  Eligibility, not scaling: C/D aptitude and empty hand give no borrowed equipment power. */
export function commonWeaponSupport(data, member, gear, {discipline} = {}) {
  if (!gear) return 0;
  const def = gearDef(data, gear);
  if (def.slot !== 'weapon' || (!usesEquipmentWeight(member) && !['S','A','B'].includes(aptitudeGrade(data, member.job, def)))) return 0;
  if (discipline === 'qigong' && !['fist','staff','spear','hammer','whip'].includes(def.kind)) return 0;
  if(isFixedEquipmentGear(gear))return fixedCommonWeaponPower(data,gear);
  const tier = equipmentTier(data, def.star);
  if (def.star < 1) return 0;
  const base = { weapon: tier.weaponBase * equipmentBaseMultiplier(data, def, gear) };
  const normalized = { ...def, weaponBase: tier.weaponBase };
  return (rarityFirstGear(gear) ? rarityFirstPerformance(data, gear, normalized, base, {}).base
    : enhancedEquipmentValues(data, base, gear.enh ?? 0, 'weapon')).weapon;
}

export function dexWeaponReference(data, member, gear, stats, { magicMultiplier = 1, hybridMagRate = 0, mods } = {}) {
  const def = gear ? gearDef(data, gear) : null;
  const type = def?.slot === 'weapon' ? fixedBattleWeaponType(data,gear,data.weaponTypes.get(def.kind)) : null;
  mods ??= memberMods(data, member);
  const magic = type?.attackStat === 'mag';
  return {
    ability: (isFixedEquipmentGear(gear)?fixedWeaponAbility(stats,fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear)):weaponAbilityContribution(data, stats, type)) * (magic ? magicMultiplier : 1)
      + (magic ? 0 : stats.mag * ((mods.mag2phys ?? 0) + hybridMagRate)),
    power: weaponPower(data, member, gear, DEX_COMBAT) + stats.mag * (mods.mag_to_atk ?? 0),
  };
}

/** 魔法用装備の補助値。物理武器威力や銃の倍率を魔法・回復へ転用しない。 */
export function spellPower(data, member, gear = member.equip?.weapon, generation = memberCombatGeneration(data, member), { includeAptitude = true } = {}) {
  if (!gear) return 0;
  const def = gearDef(data, gear);
  if (!(data.basicJobRules?.spell_equipment?.types ?? ['staff', 'tome', 'instrument', 'fan']).includes(def.kind)) return 0;
  return equipmentPerformance(data, member, gear, generation, { includeAptitude, def }).base.spell ?? 0;
}
/** Skill-aware spell support. Old explicit scythe flags remain unchanged. */
export function attackSpellPower(data, member, skill, generation = memberCombatGeneration(data, member)) {
  const weapon=member.equip?.weapon;
  const scythe=isFixedEquipmentGear(weapon)?fixedScytheSpellEligible(skill):skill?.effect?.rules?.scythe_spell;
  return spellPower(data,member,weapon,generation)+(scythe?scytheSpellPower(data,member):0);
}
/** MNDは現在のジョブとLvから算出。回復補助には主武器だけを使う。 */
export function mndHealingBase(data, mnd, weaponBonus) {
  const { weaponShare, weaponCap } = data.combatRulebook.healing;
  return mnd + Math.min(weaponBonus * weaponShare, mnd * weaponCap);
}

export function equipmentHealingBonus(data, member, modern) {
  const value = affixSum(member, 'HEAL_POWER', data, { includeFixed: false }) / 100;
  if (!modern) return value;
  const cap = data.affixV2?.registry.get('HEAL_POWER')?.cap;
  return Math.max(0, Math.min(value, cap == null ? Infinity : cap / 100));
}

/** ランダムMNDだけを現在の職・Lvの基礎MNDで制限する。固定杖は既存の別口。 */
export function equippedRandomMnd(data, member, baseMnd) {
  const ceiling = Math.floor(baseMnd * (data.affixV2?.randomMnd?.maximumBaseShare ?? 0));
  let amount = 0, v4Amount=0;
  for (const gear of Object.values(member.equip ?? {})) {
    if (gear?.effectSchema !== AFFIX_V2 || gear.affixOrigins?.MND !== 'common'
        || !Number.isFinite(gear.affixes?.MND) || gear.affixes.MND <= 0) continue;
    const def = definitionForInstance(data, gear);
    if(isAffixV4Gear(gear))v4Amount+=gearAffixValue(data,gear,def,member,'MND',gear.affixes.MND);
    else if (randomMndCandidate(data, def)) amount += gearAffixValue(data, gear, def, member, 'MND', gear.affixes.MND);
  }
  return Math.min(ceiling, amount)+v4Amount;
}

/** 鎌術だけに使う術装備補助。通常の鎌の物理威力は加算しない。 */
export function scytheSpellPower(data, member) {
  const gear = member.equip?.weapon;
  if (!gear || gearDef(data, gear).kind !== 'scythe') return 0;
  return equipmentPerformance(data, member, gear).base.scytheSpell;
}

/** Fixed generation: one calculation for field and battle, with no legacy multipliers. */
function computeFixedStats(data,member,generation,excludeSeriesCrit) {
  const loadout=fixedLoadout(data,member);
  const {base,rows,penalty}=loadout;
  const transfer=fixedHpMpBonus(data.fixedEquipmentHpMp,member.job,member.lv);
  const mods=memberMods(data,member,key=>fixedResistance(loadout,key));
  const stats=playerStatKeys(generation,Boolean(activeHealingGeneration(data)));
  const out={};
  const speed=data.combatRulebook.weaponBalance.speed;
  for(const key of stats){
    const underlying=baseStat(data,member,key,generation)+(base[key]??0)+(transfer[key]??0);
    const rate=key==='spd'?Math.max(speed.equipmentFloor,Math.min(speed.equipmentCeiling,1+loadout.spd/100)):1;
    const persist=key==='hp'?persistHpFactor(data,member):1;
    out[key]=fixedPenalty(Math.round(underlying*rate*persist*(1+(mods[key]??0))),penalty[key],key==='mp'?0:1);
  }
  out.attack=rows.weapon?.base.weapon??0;
  out.offhandAttack=rows.offhand?.category==='weapon'?(rows.offhand.base.weapon??0):0;
  const env={LUK:out.luk,SPD:out.spd,Lv:member.lv,crit_bonus:0,armor_evasion:0};
  const caps=data.balance.battle_formulas??{};
  const clampRate=(n,max)=>Math.max(0,Math.min(max,n));
  out.crit=clampRate(evaluate(formula(data,'crit'),env)+(loadout.crit-(excludeSeriesCrit ? rows.weapon?.fixed.crit_bonus_pp??0 : 0))/100+(mods.crt??0),caps.crit_cap??.85);
  out.evasion=clampRate(evaluate(formula(data,'evasion'),env)+loadout.eva/100+(mods.eva??0),caps.evasion_cap??.6);
  out.statusResist=clampRate(evaluate(formula(data,'status_resist'),env)+(mods.sres??0),caps.status_resist_cap??1);
  return out;
}

/** 装備・ジョブ・レベルを合わせた能力値と、派生の値 */
export function computeStats(data, member, generation = memberCombatGeneration(data, member), excludeSeriesCrit = false) {
  if(usesFixedEquipment(member))return computeFixedStats(data,member,generation,excludeSeriesCrit);
  const out = {};
  const stats = playerStatKeys(generation, Boolean(activeHealingGeneration(data)));
  const armorBase = memberArmorStats(data, member);
  const affix = affixReader(member, data);
  const mods = memberMods(data, member, affix);
  const mainDef = member.equip.weapon ? gearDef(data, member.equip.weapon) : null;
  for (const s of stats) {
    const base = baseStat(data, member, s, generation);
    const equipmentBonus = s === 'mnd' ? (mainDef?.intrinsicEffects?.MND ?? 0) + equippedRandomMnd(data, member, base)
      : affix(s.toUpperCase(), { includeFixed:s==='dex' });
    out[s] = base + (armorBase[s] ?? 0) + equipmentBonus;
  }
  out.hp = hpWith(data, member, generation, armorBase, mods, affix);

  const balance = generation === DEX_COMBAT ? data.combatRulebook.weaponBalance : null;
  let armorSpd = 0;
  let armorEva = 0;
  for (const slot of ARMOR_SLOTS) {
    const gear = member.equip[slot];
    if (!gear) continue;
    if (gear.armorRulesGeneration !== ARMOR_DEFINITION_V1 && !introArmor(gear,gearDef(data,gear))) {
      const protection = equipmentArmorStats(data, member, gear, generation);
      out.def += protection.def;
      out.res += protection.res;
    }
    const weight = gearDef(data, gear).armorWeight;
    const w = data.armorWeights.get(weight);
    armorSpd += balance ? balance.speed.armorRates[weight] ?? 0 : w.spdMod;
    armorEva += w.evasionBonus;
  }
  const sub = member.equip.offhand;
  const subDef = sub && gearDef(data,sub);
  const shield = subDef?.slot === 'shield' && canUseSlot(data, member, 'offhand', sub).ok
    ? data.shieldTypes?.get(subDef.kind) : null;
  const shieldBalance = shield && balance ? balance.shields[{ small_shield: 'small', shield: 'standard', great_shield: 'large' }[subDef.kind]] : null;
  if (shield) {
    if (sub.armorRulesGeneration !== ARMOR_DEFINITION_V1 && !introArmor(sub,subDef)) out.def += equipmentArmorStats(data, member, sub, generation).def;
    if (!balance) out.spd += shield.spd;
  }
  if (member.equip.cloak && member.equip.cloak.armorRulesGeneration !== ARMOR_DEFINITION_V1 && !introArmor(member.equip.cloak,gearDef(data,member.equip.cloak))) {
    out.res += equipmentArmorStats(data, member, member.equip.cloak, generation).res;
  }
  const wt = mainDef ? data.weaponTypes.get(mainDef.kind) : null;
  const stagedWeapon = stagedWeaponBalance(data, wt?.id, generation, individualWeaponRules(data,member));
  if (balance) {
    const speed = balance.speed;
    const equipmentRate = 1 + armorSpd / speed.armorDivisor + (mainDef?.introEquipmentDefinition?.spd ?? stagedWeapon?.spd ?? 0) + (shield ? subDef?.introEquipmentDefinition?.spd ?? shieldBalance?.spd ?? 0 : 0);
    out.spd *= Math.max(speed.equipmentFloor, Math.min(speed.equipmentCeiling, equipmentRate));
    if (stagedWeapon?.resFromSpell) out.res += spellPower(data, member, member.equip.weapon, generation) * stagedWeapon.resFromSpell;
  } else out.spd += armorSpd / ARMOR_SLOTS.length + (wt?.spdMod ?? 0);

  // パッシブ・共通ツリー・ジョブを極めたボーナス（%）
  for (const s of stats) if (s !== 'hp' && s !== 'mp') out[s] = Math.round(out[s] * (1 + (mods[s] ?? 0)));
  out.mp = mpWith(data, member, generation, armorBase, mods, affix);
  out.attack = weaponPower(data, member, member.equip.weapon, generation);
  out.offhandAttack = weaponPower(data, member, offhandWeapon(data, member), generation);
  const env = { LUK: out.luk, SPD: out.spd, Lv: member.lv, crit_bonus: balance || individualWeaponRules(data,member) ? 0 : wt?.critBonus ?? 0, armor_evasion: armorEva / ARMOR_SLOTS.length };
  // 装備の効果（CRT・EVA・STATUS_RES は % の値）
  out.crit = evaluate(formula(data, 'crit'), env) + affix('CRT', { includeFixed:false }) / 100 + (mods.crt ?? 0);
  out.evasion = evaluate(formula(data, 'evasion'), env) + affix('EVA', { includeFixed:false }) / 100 + (mods.eva ?? 0);
  out.statusResist = evaluate(formula(data, 'status_resist'), env) + affix('STATUS_RES', { includeFixed:false }) / 100 + (mods.sres ?? 0);
  const caps = data.balance.battle_formulas ?? {};
  out.crit = Math.max(0, Math.min(caps.crit_cap ?? 0.85, out.crit));
  out.evasion = Math.max(0, Math.min(caps.evasion_cap ?? 0.6, out.evasion));
  out.statusResist = Math.max(0, Math.min(caps.status_resist_cap ?? 1, out.statusResist));
  return out;
}

// ---------------- レベル ----------------

export function levelCap(data) { return data.balance.player.level_cap; }
export function xpToNext(data, lv) {
  const {xp_to_next: formula, xp_to_next_overrides: overrides} = data.balance.player;
  return overrides?.values[lv - overrides.first_level] ?? Math.round(evaluate(formula, { Lv: lv }));
}

/**
 * 経験値を足す（レベルが上がれば、上がった分だけ HP・MP も増える）
 * @returns 上がったレベルの数
 */
export function gainXp(data, member, amount) {
  const cap = levelCap(data);
  if (member.lv >= cap) { member.xp = 0; return 0; }
  member.xp += amount;
  let ups = 0;
  while (member.lv < cap && member.xp >= xpToNext(data, member.lv)) {
    member.xp -= xpToNext(data, member.lv);
    const oh = maxHp(data, member);
    const om = maxMp(data, member);
    member.lv += 1;
    ups += 1;
    if (member.hp > 0) member.hp += maxHp(data, member) - oh;
    member.mp += maxMp(data, member) - om;
  }
  if (member.lv >= cap) member.xp = 0;
  return ups;
}

// ---------------- 装備の付け外し（所持品とのやりとり） ----------------

/** 所持品（game.storage.gear）から装備をつける。前についていたものは所持品へ戻す */
export function equipFromStorage(data, game, member, slot, uid) {
  const idx = game.storage.gear.findIndex((g) => g.uid === uid);
  if (idx < 0) throw new Error('所持品にその装備がない');
  const gear = game.storage.gear[idx];
  const check = canEquip(data, member, slot, gear);
  if (!check.ok) throw new Error(check.reason);
  const previous = member.equip[slot];
  game.storage.gear.splice(idx, 1);
  member.equip[slot] = gear;
  if (previous) game.storage.gear.push(previous);
  if (slot === 'weapon') reconcileOffhand(data, game, member);
  clampHpMp(data, member);
}

/** 外して所持品へ */
export function unequip(data, game, member, slot) {
  const gear = member.equip[slot];
  if (!gear) return;
  member.equip[slot] = null;
  game.storage.gear.push(gear);
  if (slot === 'weapon' && member.equip.offhand) unequip(data, game, member, 'offhand');
  clampHpMp(data, member);
}

/** 汎用おすすめの評価。敵の弱点や特定の状態耐性への対策は固定枠で指定する。 */
function recommendationProfile(data, member, skills) {
  const job = data.jobsById.get(member.job);
  const ref = job.statReference ?? '';
  let physical = /STR/.test(ref) ? 2 : 0;
  let magical = /MAG/.test(ref) ? 2 : 0;
  if (!physical && !magical) {
    const magicalStart = data.weaponTypes.get(job.startWeapon)?.attackStat === 'mag';
    physical = magicalStart ? 0 : 2;
    magical = magicalStart ? 2 : 0;
  }
  let healing = /回復/.test(job.role ?? '') ? 2 : 0;
  for (const skill of skills) {
    if (skill.effect?.base === 'mag') magical++;
    if (['weapon', 'def', 'str', 'spd', 'luk'].includes(skill.effect?.base)) physical++;
    if (skill.kind === 'heal') { magical++; healing++; }
  }
  return { magic: magical / (physical + magical), healing: healing > 0,
    scythe: skills.some(skill => usesFixedEquipment(member)?fixedScytheSpellEligible(skill):skill.effect?.rules?.scythe_spell),
    tank: /護衛|防御|かばう/.test(job.role ?? '') };
}

/**
 * Shared baseline for comparison. The UI labels these as reference values, not
 * predicted damage against a given target. Target effects/crit RNG are excluded.
 */
export function equipmentAttackPreview(data, member, stats = computeStats(data, member)) {
  if (memberCombatGeneration(data, member) !== DEX_COMBAT) return {};
  const weapon = member.equip.weapon;
  const gearType = weapon && fixedBattleWeaponType(data,weapon,data.weaponTypes.get(gearDef(data, weapon).kind));
  const mods = memberMods(data, member);
  const ref = (gear, hybridMagRate = 0) => {
    const row = dexWeaponReference(data, member, gear, stats, { hybridMagRate, mods });
    return row.ability + row.power;
  };
  const weaponBase = ref(weapon);
  const sub = offhandWeapon(data, member);
  const staged = isFixedEquipmentGear(weapon)?FIXED_BATTLE_WEAPON_RULES:stagedWeaponBalance(data, gearType?.id, DEX_COMBAT, individualWeaponRules(data,member));
  const normalHits = gearType?.id === 'fist' && mods.fist ? mods.fist * 2
    : (staged?.hits ?? [1]).reduce((sum, hit) => sum + hit, 0);
  const normal = weaponBase * normalHits * (mods.normal_damage == null ? 1 : 1 + mods.normal_damage);
  const subNormal = sub ? ref(sub) * data.combatRulebook.weaponBalance.secondHand : 0;
  const spell = stats.mag + spellPower(data, member);
  const modernHealing = Boolean(activeHealingGeneration(data));
  const healBase = modernHealing ? mndHealingBase(data, stats.mnd, spellPower(data, member))
    : spell * (weaponCategoryTraits(data, gearType, member).heal_mul ?? 1);
  const heal = healBase * (1 + (mods.healp ?? 0) + equipmentHealingBonus(data, member, modernHealing));
  return { normal, subNormal, weaponBase, spell, heal, ref };
}

// Reuse only within one recommendation. Skill conditions and shield bonuses
// depend on the hands. A rolled effect's value depends on the item and wearer.
function makeRoleEvaluator(data, member, skills, targetStar) {
  const hands = new Map(), gearValues = new Map(), gearStars = new Map();
  return () => {
    const {weapon,offhand} = member.equip;
    const key = (weapon?.uid ?? '') + '/' + (offhand?.uid ?? '');
    if (!hands.has(key)) {
      const ready = skills.map(s=>effectiveSkill(data,member,s)).filter(s=>!skillEquipmentBlock(data,member,s));
      const kind = isFixedEquipmentGear(weapon)?gearDef(data,weapon).kind:data.equipment.get(weapon?.id)?.kind;
      hands.set(key, {
        targetStar,
        starForGear: gear => {
          if (!gear) return 1;
          if (!gearStars.has(gear)) gearStars.set(gear, gearDef(data,gear).star);
          return gearStars.get(gear);
        },
        profile: skillProfile(ready, kind ?? 'none', data.weaponTypes.get(kind)?.name),
        shield: shieldRecommendationBonus(data,member,ready),
        weapon: fixedBattleWeaponType(data,weapon,data.weaponTypes.get(kind)),
        element: weapon && gearDef(data,weapon).addedElement,
        scythe: ready.some(s=>usesFixedEquipment(member)?fixedScytheSpellEligible(s):s.effect.rules?.scythe_spell),
      });
    }
    const context = hands.get(key);
    const effects = Object.create(null);
    const fixed = usesFixedEquipment(member) ? fixedLoadout(data,member) : null;
    if (fixed) {
      for (const [id,v] of Object.entries(fixed.element)) effects['ELEM_RES:'+id]=v;
      for (const [id,v] of Object.entries(fixed.status)) effects['STATUS_RES:'+id]=v;
      context.mainTraits = fixed.rows.weapon?.fixed;
      context.subTraits = fixed.rows.offhand?.category === 'weapon' ? fixed.rows.offhand.fixed : null;
    }
    for (const gear of Object.values(member.equip)) {
      if (!gear) continue;
      if (!gearValues.has(gear)) gearValues.set(gear,Object.entries(gearEffects(gear,gearDef(data,gear),data,member)));
      for (const [id,value] of gearValues.get(gear)) {
        if (Number.isFinite(value)) effects[id] = (effects[id] ?? 0) + value;
      }
    }
    const st = computeStats(data,member);
    return context.shield + (fixed ? fixedRecommendationBonus(member,st,fixed) : 0) + roleScore(data,member,st,equipmentAttackPreview(data,member,st),
      context,effects,context.scythe ? scytheSpellPower(data,member) : 0,
      qigong=>commonWeaponSupport(data,member,weapon,{discipline:qigong?'qigong':null}));
  };
}

function legacyRecommendationScore(data, member, profile) {
  const st = computeStats(data, member);
  const wt = member.equip.weapon && data.weaponTypes.get(gearDef(data, member.equip.weapon).kind);
  const traits = weaponCategoryTraits(data,wt,member);
  const rate = key => Math.max(0, Math.min(100, affixSum(member, key, data, {includeFixed:false}))) / 100;
  const physical = (st.str * (traits.str_mul ?? 1) + st.attack)
    * (traits.weapon_skill_mul ?? 1) * (1 + st.crit * (0.5 + rate('CRIT_DMG')))
    * (1 + rate('DEF_PIERCE') * 0.25 + rate('EXTRA_HIT') * 0.5);
  // サブ武器は通常攻撃だけに寄与するため、通常攻撃と技能を半々とした汎用評価。
  const subWeapon = offhandWeapon(data, member);
  const offType = subWeapon && data.weaponTypes.get(gearDef(data, subWeapon).kind);
  const offhand = offType
    ? (st.str * (weaponCategoryTraits(data,offType,member).str_mul ?? 1) + st.offhandAttack)
      * (data.balance.battle.dual_wield_second_hit ?? 0.5) * 0.5 : 0;
  const spell = spellPower(data, member) + (profile.scythe ? scytheSpellPower(data, member) : 0);
  const magical = (st.mag * (traits.mag_mul ?? 1) + spell)
    * (profile.healing ? (traits.heal_mul ?? 1) * (1 + rate('HEAL_POWER')) : 1);
  const offense = (1 - profile.magic) * (physical + offhand) + profile.magic * magical;
  // HPとMPは他の能力より桁が大きいため重みを下げる。適性・追加効果は実能力へ反映済み。
  return offense + (st.def + st.res + st.hp / 8) * (profile.tank ? 0.65 : 0.3)
    + st.mp * (profile.magic ? 0.12 : 0.04) + st.spd * 0.5 + st.luk * 0.1
    + st.evasion * 30 + st.statusResist * 15
    + (rate('PHYS_CUT') + rate('MAGIC_CUT')) * (profile.tank ? 60 : 30)
    + rate('MP_SAVE') * (profile.magic ? 20 : 10)
    + otherEffectTotal(data, member) * OTHER_EFFECT_WEIGHT;
}

// 上の評価式に入っていない追加効果・エンチャント（弱点ダメージ・状態異常付与・特効など）は、
// 種類を見ずに数値の合計で比べる。ビルドを細かく組むときはプレイヤーが自分で選ぶ前提の目安。
const SCORED_EFFECTS = new Set(['STR', 'MAG', 'MND', 'DEF', 'RES', 'HP', 'MP', 'SPD', 'LUK', 'CRT', 'EVA', 'STATUS_RES',
  'CRIT_DMG', 'DEF_PIERCE', 'EXTRA_HIT', 'HEAL_POWER', 'PHYS_CUT', 'MAGIC_CUT', 'MP_SAVE']);
const OTHER_EFFECT_WEIGHT = 0.3;
function otherEffectTotal(data, member) {
  let total = 0;
  for (const gear of Object.values(member.equip ?? {})) {
    if (!gear) continue;
    for (const [key, value] of Object.entries(gearEffects(gear, definitionForInstance(data,gear), data, member))) {
      if (!(key === 'DEX' && memberCombatGeneration(data, member) === DEX_COMBAT) && !SCORED_EFFECTS.has(key.split(':')[0]) && Number.isFinite(value)) total += key.startsWith('ELEM_RES:') ? value : Math.max(0, value);
    }
  }
  return total;
}

/** セット中の技能と、現在の装備で発動できない理由。 */
function equipmentSkillAvailability(data, member) {
  const { actions = [], passives = [] } = member.loadout ?? {};
  return [...new Set([...actions, ...passives, ...equippedUltimateIds(member)].filter(Boolean))]
    .map(id => data.skills.get(id)).filter(Boolean)
    .map(skill => ({ skill, reason: skillWeaponBlock(data, member, skill) }));
}

/** 現在装備と所持品から選ぶ。転職時は専用モードで新しい職を優先する。 */
export function equipRecommended(data, game, member, { prioritizeJobSkills = false, forJobChange = false, targetStar = null } = {}) {
  if (targetStar !== null && (!Number.isInteger(targetStar) || targetStar < 1 || targetStar > 12)) throw Error('対象★が不正です。');
  const before = { ...member.equip };
  // 旧セーブやスキル変更後の不適合は固定枠より優先して返却する。
  ensureLoadout(data, member);
  reconcileOffhand(data, game, member);
  // 評価中のパッシブ正規化などで実セーブを書き換えない。
  const probe = structuredClone(member);
  const original = { ...member.equip };
  if (usesFixedEquipment(member)) {
    const result=recommendAutoLoadout(data,game,member,{prioritizeJobSkills,forJobChange});
    const pool=[...new Map([...Object.values(original),...game.storage.gear].filter(Boolean).map(g=>[g.uid,g])).values()];
    const equipped=new Set(Object.values(result.equip).filter(Boolean).map(g=>g.uid));
    game.storage.gear=pool.filter(g=>!equipped.has(g.uid));
    member.equip=result.equip;
    clampHpMp(data,member);
    return SLOTS.filter(slot=>member.equip[slot]?.uid!==before[slot]?.uid).length;
  }
  const pool = [...new Map([...Object.values(original), ...game.storage.gear]
    .filter(Boolean).map(gear => [gear.uid, gear])).values()];
  const locks = { ...(member.equipmentLocks ?? {}) };
  const availability = equipmentSkillAvailability(data, probe);
  const currentSkills = availability.filter(({ skill }) => skill.job === member.job).map(({ skill }) => skill);
  // 初めて就く職にも装備を選べるよう、その職の各経路の最初の攻撃・回復・全体強化技能を
  // 評価専用に参照する。習得・セット・APには一切反映しない。
  const roleSkills = new Map();
  if (forJobChange) for (const skill of jobSkills(data, member.job, probe)) {
    if (skill.isFinal || !['attack','jump','heal','heal_all','party_buff'].includes(skill.kind)) continue;
    const key = skill.path + ':' + skill.kind;
    if (!roleSkills.has(key)) roleSkills.set(key, skill);
  }
  const evaluationSkills = forJobChange
    ? [...new Map([...roleSkills.values(), ...currentSkills].map(skill => [skill.id, skill])).values()]
    : availability.map(({ skill }) => skill);
  const modern = memberCombatGeneration(data,member) === DEX_COMBAT;
  const skills = modern ? [] : evaluationSkills.map(skill => effectiveSkill(data, probe, skill));
  const prioritize = !forJobChange && prioritizeJobSkills && usesEquipmentWeight(member);
  // Normal recommendations can restore blocked job actions/ultimates too.
  // Only the explicit job-first mode may sacrifice an inherited skill.
  const preferredSkills = forJobChange
    ? currentSkills.filter(skill => skill.kind !== 'passive')
    : usesEquipmentWeight(member) ? availability.filter(({ skill, reason }) =>
      (reason || (prioritize && design(skill)?.fav?.length)) && skill.job === member.job && skill.kind !== 'passive').map(({ skill }) => skill) : [];
  if (prioritize && !preferredSkills.length) return 0;
  const protectedSkills = forJobChange ? [] : availability.filter(({ skill, reason }) =>
    !reason && (!prioritize || skill.job === member.job)).map(({ skill }) => skill);
  const profile = modern ? null : recommendationProfile(data, member, skills);
  let best = { ...original };
  probe.equip = best;
  const evaluate = modern
    ? makeRoleEvaluator(data,probe,evaluationSkills,equipmentTargetStar(member))
    : () => legacyRecommendationScore(data,probe,profile) + shieldRecommendationBonus(data,probe,skills);
  const enabledPriority = () => {
    if (!preferredSkills.length) return 0;
    return preferredSkills.filter(skill => !skillWeaponBlock(data, probe, skill)
      && (!prioritize || equippedProficiency(data, probe, skill) === 1)).length;
  };
  let enabled = enabledPriority();
  let score = equipmentWeight(data, probe)?.ok === false ? -Infinity : evaluate();
  const consider = equip => {
    const used = new Set();
    probe.equip = equip;
    for (const slot of SLOTS) {
      const gear = equip[slot];
      if (locks[slot] && gear?.uid !== original[slot]?.uid) return;
      if (!gear) continue;
      if (used.has(gear.uid) || !canUseSlot(data, probe, slot, gear, original).ok) return;
      used.add(gear.uid);
    }
    if (equipmentWeight(data, probe)?.ok === false || protectedSkills.some(skill => skillWeaponBlock(data, probe, skill))) return;
    const nextEnabled = enabledPriority();
    if ((prioritize && nextEnabled === 0) || nextEnabled < enabled) return;
    const next = evaluate();
    // 同点では変更しない。再実行でも同じ装備に落ち着く。
    if (nextEnabled > enabled || next > score + 1e-8) {
      enabled = nextEnabled;
      score = next;
      best = { ...equip };
    }
  };
  const candidates = slot => locks[slot] ? [original[slot]]
    : [best[slot], null, ...pool.filter(gear => {
      const def = gearDef(data, gear);
      return (!usesFixedEquipment(member)||isFixedEquipmentGear(gear)) && slotAcceptsGear(slot, def) && (member.lv >= equipmentRequiredLevel(def, data) || original[slot]?.uid === gear.uid);
    })];
  if (usesEquipmentWeight(member)) {
    // Beam by budget, so a lighter slot can unlock another slot's upgrade.
    // Keep representatives by class/weight, and preserve different weapon roles
    // until the offhand (and the weapon-dependent skill checks) are known.
    const weighted = ['weapon','offhand','head','body','arm'];
    const cap = equipmentWeight(data, probe)?.cap;
    const weightOf = gear => gear ? definitionWeight(data, gearDef(data, gear)) : 0;
    const seed = { ...original, ...Object.fromEntries(weighted.map(slot => [slot, null])) };
    let beam = [{equip:seed, subtotal:0, score:0}];
    const width = 8;
    for (const slot of weighted) {
      const groups = new Map();
      // A bounded candidate pool per relevant hand/class/weight. Scoring once
      // per item with the original loadout avoids a large-warehouse cross join.
      for (const gear of candidates(slot)) {
        if (!gear) continue;
        const def = gearDef(data, gear);
        const kind = def.kind ?? def.armorWeight ?? '';
        const hands = weaponHands(data, def, member.equipmentRulesGeneration) ?? '';
        probe.equip = { ...original, [slot]: gear };
        if (usesFixedEquipment(member)) {
          // Score a legal representative, never a transient two-handed+shield or duplicate loadout.
          if (slot==='weapon'&&probe.equip.offhand&&!canUseSlot(data,probe,'offhand',probe.equip.offhand,original).ok) probe.equip.offhand=null;
          if (Object.entries(probe.equip).some(([s,g])=>s!==slot&&g?.uid===gear.uid)) continue;
          if (!canUseSlot(data,probe,slot,gear,original).ok) {
            // An offhand candidate may become legal with another main weapon. Do not discard it.
            if(slot!=='offhand')continue;
            probe.equip={...original,weapon:null,offhand:null};
            const compatible=pool.find(w=>{if(!isFixedEquipmentGear(w)||gearDef(data,w).slot!=='weapon'||w.uid===gear.uid)return false;probe.equip.weapon=w;return canUseSlot(data,probe,'offhand',gear,original).ok;});
            if(!compatible)continue;
            probe.equip.offhand=gear;
          }
        }
        const key = `${weightOf(gear)}:${kind}:${hands}`;
        const rows = groups.get(key) ?? [];
        rows.push({ gear, score:evaluate() });
        rows.sort((a,b) => b.score-a.score || a.gear.uid-b.gear.uid);
        if (rows.length > 3) rows.pop();
        groups.set(key, rows);
      }
      const expanded = new Map();
      const choices = locks[slot] ? [original[slot]]
        : [...new Set([original[slot], null, ...[...groups.values()].flat().map(row=>row.gear)])];
      for (const {equip,subtotal} of beam) for (const gear of choices) {
        if (gear && Object.values(equip).some(old => old?.uid === gear.uid)) continue;
        const nextTotal = subtotal + weightOf(gear);
        if (nextTotal > cap) continue;
        const next = { ...equip,[slot]:gear };
        probe.equip = next;
        if (gear && !canUseSlot(data, probe, slot, gear, original).ok) continue;
        // Once both hands are known, unusable combinations must not crowd
        // legal kits out of the bounded search.
        if (slot === 'offhand' && protectedSkills.some(s=>skillWeaponBlock(data,probe,s))) continue;
        const main = slot === 'weapon' && gear ? gearDef(data, gear) : null;
        const key = main ? `${nextTotal}:${main.kind}:${weaponHands(data, main, member.equipmentRulesGeneration)}` : String(nextTotal);
        const rows = expanded.get(key) ?? [];
        rows.push({equip:next,subtotal:nextTotal,score:evaluate(),enabled:enabledPriority()});
        expanded.set(key, rows);
      }
      beam = [...expanded.values()].flatMap(rows=>rows.sort((a,b)=>b.enabled-a.enabled || b.score-a.score).slice(0,width));
    }
    beam.sort((a,b)=>b.enabled-a.enabled || b.score-a.score || SLOTS.filter(k=>a.equip[k]?.uid!==original[k]?.uid).length
      - SLOTS.filter(k=>b.equip[k]?.uid!==original[k]?.uid).length);
    for (const row of beam) consider(row.equip);
    if (prioritize && enabled === 0) return 0;
    if (!Number.isFinite(score)) throw new Error('固定枠と技能を保ったまま重量内に収まりません。装備を手動で外してください。');
    // Finish with a local pass over zero-weight slots, without relaxing the cap.
    for (const slot of ['cloak','accessory1','accessory2']) {
      for (const gear of candidates(slot)) consider({ ...best, [slot]:gear });
    }
    // Beam pruning scores partial kits before the final accessories are known.
    // Recheck armor against the complete, legal kit: the beam can miss a useful
    // item even when there is spare capacity. Bound the local search and use the
    // same legality, skill and score checks as the rest of the recommendation.
    const armorChoices = ARMOR_SLOTS.filter(slot => !locks[slot])
      .map(slot => [slot, [...new Set(candidates(slot))]]);
    for (let pass = 0; pass < armorChoices.length; pass++) {
      const incumbent = best;
      for (const [slot, choices] of armorChoices) {
        for (const gear of choices) {
          if (gear?.uid !== incumbent[slot]?.uid) consider({ ...incumbent, [slot]:gear });
        }
      }
      if (best === incumbent) break;
    }
  } else {
    // 主武器・サブ装備とアクセサリーはペア評価。他の枠は改善がなくなるまで反復。
    let previous;
    do {
      previous = score;
      for (const [a, b] of [['weapon', 'offhand'], ['accessory1', 'accessory2']]) {
        for (const first of candidates(a)) for (const second of candidates(b)) {
          consider({ ...best, [a]: first, [b]: second });
        }
      }
      for (const slot of ['head', 'body', 'arm', 'cloak']) {
        for (const gear of candidates(slot)) consider({ ...best, [slot]: gear });
      }
    } while (score > previous + 1e-8);
  }
  const changed = SLOTS.filter(slot => best[slot]?.uid !== original[slot]?.uid).length;
  if (changed) {
    const equipped = new Set(Object.values(best).filter(Boolean).map(gear => gear.uid));
    game.storage.gear = pool.filter(gear => !equipped.has(gear.uid));
    member.equip = best;
    clampHpMp(data, member);
  }
  return SLOTS.filter(slot => member.equip[slot]?.uid !== before[slot]?.uid).length;
}

function clampHpMp(data, member) {
  member.hp = Math.min(member.hp, maxHp(data, member));
  member.mp = Math.min(member.mp, maxMp(data, member));
}

// ---------------- キャラを作る ----------------

/** そのジョブの最初の装備（start_weapon / start_armor_weight のうち、いちばん低い段階のもの） */
export function starterGearIds(data, jobId) {
  const job = data.jobsById.get(jobId);
  const lowest = (pred) => [...data.equipment.values()].filter(pred).sort((a, b) => a.star - b.star)[0]?.id ?? null;
  const out = {};
  if (job.startWeapon) out.weapon = lowest((e) => e.slot === 'weapon' && e.kind === job.startWeapon);
  if (job.startArmorWeight) {
    for (const s of ARMOR_SLOTS) out[s] = lowest((e) => e.slot === s && e.armorWeight === job.startArmorWeight);
  }
  return out;
}

/**
 * キャラを1人作る（Lv1・HP/MP満タン・無装備・技能未修得）。
 * @param spec { name, job, icon }
 */
export function createMember(data, game, spec, index) {
  if (!data.jobsById.has(spec.job)) throw new Error(`ジョブ ${spec.job} がない`);
  const member = {
    ...(data.combatRulebook?.activeGeneration === DEX_COMBAT ? { combatRulesGeneration: DEX_COMBAT } : {}),
    ...(skillRefreshVersion(game) ? { skillRefreshVersion: skillRefreshVersion(game) } : {}),
    id: `m${index + 1}`, name: spec.name, icon: spec.icon, job: spec.job,
    lv: 1, xp: 0, hp: 0, mp: 0, ap: data.basicJobRules?.starting_ap ?? 30, apVersion: 1, skillAcquisitionVersion: 1, visitedJobs: [spec.job], persist: [], learned: [], common: [], loadout: null,
    equip: Object.fromEntries(SLOTS.map((s) => [s, null])),
  };
  if (data.skills) ensureLoadout(data, member);
  member.hp = maxHp(data, member);
  member.mp = maxMp(data, member);
  return member;
}



