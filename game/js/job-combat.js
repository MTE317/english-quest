import {rootStoneValue} from './magic-stone-combat.js';
import { sovereignWeapon } from './sovereign-skill-refresh.js?v=retired-runtime-1';
import { RACE_PASSIVE_CAP } from './f2.js';
import { tauntTarget } from './status-balance.js';
import { masterRoundThrough, roundState, expireRoundEntries } from './player-support-rules.js?v=player-support-1';
import { playerReactions, canPlayerCover, canPlayerCounter, recordPlayerCounter, finishDeviceGuardOpportunity } from './player-reaction-rules.js';
import {industryBlock,finishIndustryOpportunity} from './industry-skill-refresh.js?v=player-support-1-skill-fixed-1';
import {soulCondition,finishSoulAction} from './soul-skill-refresh.js';
import {tacticsCondition, tacticsHealBonus, finishTacticsOpportunity} from './tactics-skill-refresh.js';
import { absorbScopedShield, spendShieldParts, supportSkillDone } from './support-skill-refresh.js?v=enemy-redesign-runtime-3';
import { gardenBeast, gardenMaxHp, gardenRule, gardenValue } from './garden-skill-refresh.js?v=player-support-1-skill-fixed-1';
import { directStagecraftAttack, stagecraftRule, stagecraftValue, tickStagecraft } from './stagecraft-skill-refresh.js?v=player-reactions-1';
import { battleCombatGeneration, DEX_COMBAT } from './combat-rulebook.js?v=mnd-healing-1';
import { generatedShieldAmount } from './affix-combat-v2.js?v=enemy-redesign-runtime-3';
import { skillEquipmentBlock } from './skill-equipment.js?v=shield-skills-1';
import { skillCuresPetrify } from './skill-cure-targets.js';
// 職業の技能効果。数値は技能マスタ、蓄積は戦闘オブジェクトへ保存する。
import { effectiveSkill } from './growth.js?v=enemy-redesign-runtime-3';
import { gearDef, maxHp, maxMp } from './character.js?v=enemy-redesign-runtime-3';
import { refreshSkillAvailable, usesSkillRefresh } from './skill-refresh.js';

export const masterTags = (skill) => skill?.effect?.tags ?? [];
export const weaponSkill = (skill) => Boolean(skill && !skill.isFinal
  && (skill.effect?.master ? masterTags(skill).includes('active') && masterTags(skill).includes('weapon')
    && !masterTags(skill).some(tag => ['reaction', 'trap'].includes(tag)) : skill.effect?.base === 'weapon'));
export const songSkill = (skill) => masterTags(skill).includes('song');
export const healingSkill = (skill) => masterTags(skill).includes('healing') || ['heal', 'heal_all', 'revive', 'cure', 'cure_all'].includes(skill?.kind);
export function weaponAllowed(data, member, skill) {
  return !skillEquipmentBlock(data, member, skill);
}
export function passiveRules(data, member) {
  return (member.loadout?.passives ?? []).filter(id => (member.learned ?? []).includes(id)).map(id => data.skills.get(id)).filter(Boolean)
    .filter(skill => refreshSkillAvailable(data, member, skill)).map(skill => effectiveSkill(data, member, skill))
    .filter(skill => weaponAllowed(data, member, skill) && skill.effect?.rules)
    .map(skill => ({ skill, ...skill.effect.rules }));
}
export const ruleNumber = (data, member, key) => passiveRules(data, member).reduce((sum, rule) => sum + (Number(rule[key]) || 0), 0);
export const activeField = (game,b) => b.field?.remaining>0 && game.party[b.field.source]?.hp>0 ? b.field : null;
export const ownCurseMark = (b,actor,target) => b.enemies[target]?.curseMarks?.[actor]?.remaining>0
  ? b.enemies[target].curseMarks[actor] : null;
export function matchesTag(skill, tag) {
  if (!skill || skill.isFinal || reactionSkill(skill)) return false;
  if (tag === 'active' || !tag) return skill.kind !== 'passive';
  if (tag === 'weapon') return weaponSkill(skill);
  if (tag === 'weapon_or_qigong') return weaponSkill(skill) || masterTags(skill).includes('qigong');
  if (tag === 'heal') return ['heal','heal_all'].includes(skill.kind);
  if (tag === 'healing') return healingSkill(skill);
  return masterTags(skill).includes(tag);
}
function nextDamageMatches(skill, effect) {
  if (effect.weaponOnly) return sovereignWeapon(skill);
  if (effect.nextDirect) return !skill || skill.kind === 'attack' && !reactionSkill(skill);
  // A positional dance buff covers both the normal attack and a direct attack skill,
  // but not recovery, support or subordinate effects. Leave other tags unchanged.
  return effect.direct ? !skill || skill.kind === 'attack' && !reactionSkill(skill) : matchesTag(skill, effect.tag);
}
export function masterCondition(data, game, b, actor, target, condition = {}, skill = null) {
  const a = b.allies[actor], member = game.party[actor], enemy = b.enemies[target];
  const testStatus = unit => Boolean(unit && (condition.statuses?.length
    ? condition.statuses.some(id => unit.statuses?.[id]) : Object.keys(unit.statuses ?? {}).some(id => id !== 'taunt')));
  switch (condition.when) {
    case 'first_opportunity': return (a.jobOpportunities ?? 0) === 0;
    case 'target_stat_down': return targetStatDown(enemy);
    case 'target_def_down': return Boolean(enemy && (enemy.debuffs?.def?.[0] > 0 || Object.values(enemy.masterDebuffs ?? {}).some(e => e.stat === 'def' && e.value > 0)));
    case 'target_hp_below': return Boolean(enemy && enemy.hp <= enemy.maxHp * condition.threshold);
    case 'target_def_buff': return Boolean(enemy?.buffs?.def?.[0] > 0 || enemy?.buffs?.pcut?.[0] > 0 || enemy?.buffs?.cut?.[0] > 0);
    case 'has_clone': return cloneCount(a)>0;
    case 'self_status': return testStatus(a);
    case 'target_status': return testStatus(enemy);
    case 'target_acted': return Boolean(enemy && enemy.lastOpportunityRound === b.round);
    case 'target_unacted': return Boolean(enemy && enemy.lastOpportunityRound !== b.round);
    case 'any_enemy_status': return a.conditionSnapshot
      ? a.conditionSnapshot.enemy.some(ids => condition.statuses?.length ? condition.statuses.some(id => ids.includes(id)) : ids.length > 0)
      : b.enemies.some(unit => unit.hp > 0 && testStatus(unit));
    case 'any_ally_status': return a.conditionSnapshot
      ? a.conditionSnapshot.ally.some(ids => condition.statuses?.length ? condition.statuses.some(id => ids.includes(id)) : ids.length > 0)
      : b.allies.some((unit, i) => game.party[i].hp > 0 && testStatus(unit));
    case 'other_ally_status': return b.allies.some((unit, i) => i !== actor && game.party[i].hp > 0 && testStatus(unit));
    case 'target_type': return Boolean(enemy?.types?.some(id => condition.types?.includes(id)));
    case 'previous_weapon_skill': case 'previous_other_weapon_skill': return Boolean(a.previousWeaponSkill && a.previousWeaponSkill !== skill?.id);
    case 'weapon_type': return condition.weapons?.includes(member.equip?.weapon ? gearDef(data, member.equip.weapon).kind : 'none');
    case 'element': return skill?.elements?.some(id => condition.elements?.includes(id));
    case 'own_song': return b.allies.some(unit => Object.values(unit.masterEffects ?? {}).some(e => e.song && e.source === actor));
    case 'mp_threshold': return member.mp >= maxMp(data, member) * (condition.threshold ?? .5);
    case 'mp_half': return member.mp >= maxMp(data, member) * .5;
    case 'hp_below': return member.hp <= maxHp(data, member) * condition.threshold;
    default: return soulCondition(b,actor,target,condition.when) ?? tacticsCondition(b,actor,target,condition.when) ?? !condition.when;
  }
}
export function scopeMatches(skill, scope) {
  if (!scope || scope === 'all') return true;
  if (scope === 'weapon') return !skill || masterTags(skill).includes('weapon') || skill.effect?.base === 'weapon';
  if (scope === 'weapon_or_qigong') return scopeMatches(skill, 'weapon') || masterTags(skill).includes('qigong');
  // 連撃の表示と同じく、技能自体の攻撃回数で判定。通常攻撃の武器特性・別行動の追撃は含めない。
  if (scope === 'multi_hit' || scope === 'qigong_or_multi_hit') {
    const multi = skill?.skillRefreshVersion ? skill.effect.hits?.length > 1 : masterTags(skill).includes('multi_hit');
    return multi || (scope === 'qigong_or_multi_hit' && masterTags(skill).includes('qigong'));
  }
  if (scope === 'active_weapon_or_qigong') return !skill?.isFinal && Boolean(skill) && (weaponSkill(skill) || masterTags(skill).includes('active') && masterTags(skill).includes('qigong'));
  if (scope === 'weapon_or_phys') return scopeMatches(skill, 'weapon') || skill?.effect?.base === 'phys';
  if (scope === 'magic') return skill?.effect?.base === 'mag' && skill.kind === 'attack';
  return masterTags(skill).includes(scope);
}
export const ACTIVE_COVER_ATTACK_BONUS = .225;
export function masterDamageBonus(data, game, b, actor, target, skill, elements = skill?.elements ?? [], targetHp = null, { reaction = false } = {}) {
  const member = game.party[actor], a = b.allies[actor];
  let rate = 0;
  if (skill?.effect.rules?.combo_finish && a.previousWeaponSkill)
    rate += skill.effect.rules.combo_finish * Math.min(1, ((a.comboStage ?? 0) + 1) / 3);
  if (skill?.effect?.rules?.companion_attack) {
    rate += ruleNumber(data,member,'companion_command_damage');
    const fear=b.enemies[target]?.statuses?.fear;
    if (fear && (battleCombatGeneration(data,b)!==DEX_COMBAT || fear.actor===actor))
      rate += ruleNumber(data,member,'companion_fear_damage');
    if (skill.effect.rules.companion_high_damage && a.companion?.hp >= a.companion.maxHp*.5)
      rate += skill.effect.rules.companion_high_damage;
  }
  if (skill?.effect?.rules?.puppet_attack) rate += ruleNumber(data,member,'puppet_attack_damage')
    + (a.puppetQuick?.remaining>0 ? a.puppetQuick.bonus : 0);
  if (skill?.effect?.rules?.dance==='spin') rate += (a.rhythm??0)*ruleNumber(data,member,'spin_damage');
  if (skill?.effect?.rules?.gamble && a.advancedAction?.gambleFailed) rate+=ruleNumber(data,member,'gamble_miss_damage');
  if (skill?.effect?.base==='mag' && skill.job==='jester' && elements.some(el=>['wind','dark'].includes(el))
    && (b.enemies[target]?.statuses?.blind||b.enemies[target]?.statuses?.fear)) rate+=ruleNumber(data,member,'jester_status_damage');
  if ((!skill || skill.kind==='attack') && !masterTags(skill).some(tag=>['reaction','trap'].includes(tag))) {
    const order=a.strategistOrder,ultimate=a.strategistUltimate;
    const eligible=order?.type==='damage'||order?.type==='flank' && !skill
      && order.enemy===target;
    rate+=Math.max(eligible?order.rate:0,ultimate?.damage??0);
  }
  if ((!skill || skill.kind==='attack') && !reactionSkill(skill)) rate+=masterBuff(data,game,b,actor,'support_dmg');
  const field=activeField(game,b), state=a.advancedAction;
  if (field && !field.partOnly && elements.includes(field.element) && (!skill || skill.kind==='attack')) rate+=field.rate;
  if (directMagic(skill)) {
    if (field && elements.includes(field.element)) rate+=ruleNumber(data,member,'matching_field_magic');
    if (field?.source===actor && state?.fieldAtStart?.element===field.element
      && skill.effect.rules?.own_matching_field_damage && elements.includes(field.element))
      rate+=skill.effect.rules.own_matching_field_damage;
    const hex=passiveRules(data,member).find(rule=>rule.hex_status_magic)?.hex_status_magic;
    rate += a.familiar?.damage??0;
    const polarity=skill.elements?.length===1&&['light','dark'].includes(skill.elements[0])?skill.elements[0]:null;
    if(polarity&&['light','dark'].includes(a.arcanaLastMagic)&&a.arcanaLastMagic!==polarity)
      rate+=ruleNumber(data,member,'arcana_alternate_damage');
    rate-=ruleNumber(data,member,'arcana_magic_penalty');
    if (masterTags(skill).includes('summon')&&skill.mp>=26)rate+=ruleNumber(data,member,'arcana_costly_summon');
    if (hex && hex.statuses.some(id=>b.enemies[target]?.statuses?.[id]))rate+=hex.rate;
    for(const effect of Object.values(a.masterEffects??{}))if(effect.conditionalMagic?.elements.some(el=>elements.includes(el)))
      rate+=effect.conditionalMagic.rate;
  }
  if(skill?.kind==='attack' && skill.effect?.base==='mag' && !reactionSkill(skill)) {
    const elementRate=passiveRules(data,member).find(rule=>rule.witch_element_magic)?.witch_element_magic;
    if(elementRate && elementRate.elements.some(el=>elements.includes(el)))rate+=elementRate.rate;
  }
  if (skill?.effect.rules?.familiar_start_damage && state?.familiarAtStart)rate+=skill.effect.rules.familiar_start_damage;
  if (skill?.effect.rules?.own_curse_mark_damage && ownCurseMark(b,actor,target))rate+=skill.effect.rules.own_curse_mark_damage;
  // 同じ敵への種族特効パッシブだけを合算。技固有の特効と装備は別に扱う。
  let raceBonus = 0, unactedBonus = 0;
  for (const rule of [...passiveRules(data, member), skill?.effect?.rules ?? {}]) {
    for (const condition of rule.condition_damage ?? []) if (scopeMatches(skill, condition.scope)
      && (!condition.elements?.length || condition.elements.some(id => elements.includes(id)))
      && (condition.when==='target_hp_below' && targetHp!=null ? targetHp<=b.enemies[target].maxHp*condition.threshold
        : masterCondition(data, game, b, actor, target, condition, { ...skill, elements }))) {
      if (condition.when === 'target_unacted') unactedBonus=Math.max(unactedBonus,condition.rate??0);
      else if (condition.when === 'target_type' && rule.skill) raceBonus += condition.rate ?? 0;
      else rate += condition.rate ?? 0;
    }
    if (rule.combo && weaponSkill(skill)) rate += (a.comboStage ?? 0) * rule.combo.step;
    if (rule.instrument && member.equip?.weapon && gearDef(data, member.equip.weapon).kind === 'instrument'
      && skill?.elements?.some(el => rule.instrument.elements?.includes(el))) rate += rule.instrument.damage ?? 0;
  }
  rate += Math.min(RACE_PASSIVE_CAP, raceBonus);
  // The native skill multiplier is applied separately. Use only the larger bonus.
  const intrinsic=skill?.effect?.rules?.skill_multiplier_when;
  const builtIn=intrinsic?.when==='target_unacted'?intrinsic.m:skill?.effect?.rules?.legendFirst?.unactedMultiplier;
  if(unactedBonus)rate+=builtIn?Math.max(0,(1+unactedBonus)/builtIn-1):unactedBonus;
  if (a.currentBoost && !skill?.isFinal && skill?.effect?.base === 'mag' && !reactionSkill(skill)) rate += a.currentBoost.damage ?? 0;
  if (normalQigong(skill) && a.advancedAction?.executed) rate += (a.advancedAction.qigongBonus ?? 0)
    + (a.advancedAction.previousSelfRecovery ? skill.effect.rules?.previous_self_recovery ?? 0 : 0);
  if (skill?.effect?.base === 'mag' && a.advancedAction?.executed && !reactionSkill(skill)) rate += a.advancedAction.cloneFocus ?? 0;
  if (skill?.effect?.rules?.covered_attack_bonus) rate += Math.max(a.masterCover ? ACTIVE_COVER_ATTACK_BONUS : 0,a.lastCoverClock!=null && a.lastCoverClock>=(a.previousActionClock??-1)?skill.effect.rules.covered_attack_bonus/(skill.effect.m||1):0);
  for (const effect of Object.values(a.masterEffects ?? {})) {
    if (effect.nextDamage && (!(effect.nextDamage.nextDirect || effect.nextDamage.voluntaryOnly) || !reaction && b.voluntaryActor===actor) && nextDamageMatches(skill, effect.nextDamage)) rate += effect.nextDamage.rate;
    if (masterTags(skill).includes('qigong')) rate += effect.qigongDamage ?? 0;
    if (skill?.effect?.base === 'mag' && effect.magicDamage && (!effect.magicDamage.normalOnly || directMagic(skill))
      && effect.magicDamage.elements.some(element => elements.includes(element))) rate += effect.magicDamage.rate;
  }
  rate += masterBuff(data, game, b, actor, 'dmg');
  if (!skill || skill.effect?.base === 'weapon') {
    const anger = angerRule(data, member);
    rate += angerStage(data, game, b, actor) * (anger?.damage ?? 0);
    rate += Object.values(a.masterEffects ?? {}).reduce((sum,effect)=>sum+(effect.weaponDamage??0),0);
    if (weaponSkill(skill) && !skill.isFinal) {
      rate += a.advancedAction?.momentumRate ?? (a.masterEffects?.pirate_P01?.momentum?.rate ?? 0);
      const opening=passiveRules(data,member).find(rule=>rule.opening_weapon)?.opening_weapon;
      if ((a.jobOpportunities??0)<(opening?.opportunities??0)) rate+=opening.rate;
      if (a.advancedAction?.enchantAtStart && skill.effect?.rules?.enchant_start_bonus) rate+=skill.effect.rules.enchant_start_bonus;
      if (a.advancedAction?.enchantUltimateRate && skill.effect?.rules?.adaptive_enchant) rate+=a.advancedAction.enchantUltimateRate;
    }
    if (skill?.effect?.rules?.hybrid_mag_rate) rate+=ruleNumber(data,member,'hybrid_damage');
    if (skill?.effect?.base==='weapon' && masterTags(skill).includes('gunshot') && b.enemies[target]?.statuses?.bind)
      rate+=ruleNumber(data,member,'bound_gun_damage');
    if (!masterTags(skill).includes('reaction') && !masterTags(skill).includes('trap')) {
      rate += a.advancedAction?.damageBonus ?? 0;
      if (a.advancedAction?.paidHp > 0) rate += ruleNumber(data, member, 'paid_weapon_damage');
    }
  }
  for (const effect of Object.values(b.enemies[target]?.masterMarks ?? {})) rate += effect.rate ?? 0;
  rate += pursuitJumpDamage(data, game, b, actor, target, skill);
  if(member.skillRefreshVersion>=12 && a.advancedAction?.executed && directStagecraftAttack(skill)){
    const stagecraft=stagecraftRule(skill);
    rate+=a.stagecraftMomentum??0;
    if(stagecraft?.puppetAttack)rate+=stagecraftValue(passiveRules(data,member),'puppetDamage')+(a.puppet?.stagecraftEmpower?.attack??0);
  }
  if(member.skillRefreshVersion>=9&&!reactionSkill(skill)&&(!skill||skill.kind==='attack')) {
    const passives=passiveRules(data,member);
    rate+=gardenValue(passives,'directDamage');
    if(skill?.effect?.base==='mag'&&elements.length&&elements.every(e=>e==='earth'||e==='water'))
      rate+=gardenValue(passives,'elementMagic');
    const beast=gardenBeast(a) && gardenRule(skill);
    if(beast?.beastMultiplier||beast?.beastFear)rate+=gardenValue(passives,'beastDamage');
  }
  if (a.advancedAction?.executed && !reactionSkill(skill) && (!skill || skill.kind==='attack')) {
    if (a.disciplineLastAction==='heal') rate+=ruleNumber(data,member,'alternate_attack_heal');
    if ((!skill || skill.effect.base==='weapon') && ['heal','support'].includes(a.disciplineLastAction))
      rate+=ruleNumber(data,member,'previous_support_weapon_damage');
    rate+=a.advancedAction.disciplineHpPaid?.rate??0;
    if (a.advancedAction.paidHp>0 && skill?.effect.rules?.hp_cost)
      rate+=ruleNumber(data,member,'paid_hp_skill_damage');
    if (skill?.effect.jump_landing) rate+=ruleNumber(data,member,'landing_damage');
  }
  if ((!skill || skill.effect.base==='weapon') && elements.length===1)
    for (const rule of passiveRules(data,member))
      if (rule.weapon_element_damage?.element===elements[0]) rate+=rule.weapon_element_damage.rate;
  if (!skill || skill.effect?.base === 'weapon') {
    const duel = activeDuel(game, b, actor);
    if (duel?.target === target) rate += duel.damage + (duel.focus ? ruleNumber(data, member, 'duel_focus_bonus') : 0)
      + (skill?.effect.rules?.duel_finish_bonus ?? 0);
    if (duel?.target === target && duel.wasHit) rate += skill?.effect.rules?.duel_retaliation_bonus ?? 0;
    if (a.stance?.mode === 'attack') rate += skill?.effect.rules?.attack_stance_bonus ?? 0;
    if (!reactionSkill(skill)) rate += a.stance?.weaponDamage ?? 0;
    if (masterTags(skill).includes('reaction')) rate += ruleNumber(data, member, 'weapon_counter_bonus');
  }
  return rate;
}
export function masterCritBonus(data, game, b, actor, skill) {
  let rate = 0;
  for (const rule of passiveRules(data, game.party[actor])) for (const cond of rule.condition_crit ?? []) {
    if (masterCondition(data, game, b, actor, null, cond, skill)) rate += cond.rate ?? 0;
  }
  return rate;
}
export function masterEvasionBonus(data, game, b, actor) {
  let rate = 0;
  for (const rule of passiveRules(data, game.party[actor])) for (const condition of rule.condition_evasion ?? []) {
    if (masterCondition(data, game, b, actor, null, condition)) rate += condition.rate ?? 0;
  }
  return rate;
}
export function masterCutBonus(data, game, b, actor, magic, enemy = null, attackElements = undefined) {
  let rate = 0;
  if(b.allies.some(a=>a.strategistOrder?.source===actor&&a.strategistOrder.remaining>0))
    rate+=ruleNumber(data,game.party[actor],'order_self_cut');
  for (const rule of passiveRules(data, game.party[actor])) for (const cond of rule.condition_cut ?? []) {
    if ((cond.scope !== 'magic' || magic) && (cond.scope !== 'physical' || !magic)
      && masterCondition(data, game, b, actor, null, cond)) rate += cond.rate ?? 0;
  }
  rate -= angerStage(data, game, b, actor) * (angerRule(data, game.party[actor])?.received ?? 0);
  const duel = activeDuel(game, b, actor);
  if (duel && enemy != null) rate += duel.target === enemy ? -duel.received : ruleNumber(data, game.party[actor], 'outside_duel_cut');
  if(game.party[actor].skillRefreshVersion>=9) {
    const passives=passiveRules(data,game.party[actor]);
    if(gardenBeast(b.allies[actor]))rate+=gardenValue(passives,'beastCut');
    if(game.party[actor].hp>=gardenMaxHp(maxHp(data,game.party[actor]),b.allies[actor])*.75)rate+=gardenValue(passives,'healthyCut');
  }
  if(b.horizonForecasts?.some(row=>row.actor===actor))rate+=ruleNumber(data,game.party[actor],'horizon_forecast_cut');
  const source = b.enemies[enemy];
  const elements=attackElements ?? (Array.isArray(source?.attackElement)?source.attackElement:String(source?.attackElement??'').split('|'));
  const field=activeField(game,b);
  if (magic && field?.source===actor)rate+=ruleNumber(data,game.party[actor],'own_field_magic_cut');
  if (magic && b.allies[actor].familiar?.uses>0)rate+=ruleNumber(data,game.party[actor],'familiar_magic_cut');
  for(const effect of Object.values(b.allies[actor].masterEffects??{}))
    if(effect.fieldGuard && elements.includes(effect.fieldGuard.element))rate+=effect.fieldGuard.rate;
  if (elements.includes('water')) rate+=ruleNumber(data,game.party[actor],'water_cut');
  if (magic && b.allies[actor].weaponEnchant?.remaining>0) rate+=ruleNumber(data,game.party[actor],'enchanted_magic_cut');
  if (Object.values(b.allies[actor].masterEffects??{}).some(effect=>effect.enchantGuard && elements.includes(effect.enchantGuard.element)))
    rate+=Object.values(b.allies[actor].masterEffects).reduce((sum,effect)=>sum+(effect.enchantGuard && !effect.enchantGuard.attributeResistance && elements.includes(effect.enchantGuard.element)?effect.enchantGuard.rate:0),0);
  for (const rule of passiveRules(data, game.party[actor])) {
    if (source && rule.low_hp_source_cut && source.hp <= source.maxHp * rule.low_hp_source_cut.threshold) rate += rule.low_hp_source_cut.rate;
    if (b.allies[actor].familiar?.uses>0&&b.allies[actor].familiar?.remaining>0) rate += rule.refresh_familiar_cut??0;
    if (magic && aCloneSnapshot(b, actor)) rate += rule.clone_magic_cut ?? 0;
    if (activeMark(game, b, actor)?.target === enemy) rate += rule.marked_source_cut ?? 0;
    if (source?.types?.includes(rule.type_source_cut?.type)) rate += rule.type_source_cut.rate;
  }
  return rate;
}

export function grantMasterEffect(b, target, key, effect) {
  const effects = (b.allies[target].masterEffects ??= {});
  const old = effects[key];
  const root=b.magicStoneRoot;
  // Explicit matching active skill, not a passive's or another member's effect.
  const rate=root&&(effect.values||effect.gardenHp)&&effect.source===root.actor&&(effect.skillId??key)===root.originSkillId
    ?rootStoneValue(b,root.actor,root.originSkillId,'support_buff',['G'])/100:0;
  if(rate)effect={...effect,...(effect.gardenHp>0?{gardenHp:effect.gardenHp*(1+rate)}:{}),values:Object.fromEntries(Object.entries(effect.values??{}).map(([key,value])=>
    [key,value>0&&['hp','mp','str','dex','mag','mnd','def','res','spd','luk'].includes(key)?value*(1+rate):value]))};
  const next = { grantedClock: b.actionClock ?? 0, ...effect, remaining: Number.isFinite(effect.remaining) ? Math.max(1, effect.remaining) : 1 };
  const through=masterRoundThrough(b,key,next);
  if(through!==null)Object.assign(next,roundState(b,through));
  if (old) {
    // 同名の弱い効果で強い値や長い期間を延長しない。
    const strength = e => Object.values(e.values ?? {}).reduce((sum, value) => sum + Math.abs(value), 0) + (e.regen?.amount ?? 0) + (e.shield ?? 0)
      + (e.nextMpSave?.rate ?? 0) + (e.nextDamage?.rate ?? 0) + (e.statusResist?.rate ?? 0) + (e.weaponDamage ?? 0)
      + (e.nextAccuracy?.rate ?? 0) + (e.targetCrit?.rate ?? 0) + (e.nextMagicEcho?.m ?? 0) + (e.qigongDamage ?? 0)
      + (e.magicDamage?.rate ?? 0) + (e.cloneEvasion ?? 0)
      + (e.nextTargetDamage?.rate ?? 0) + (e.nextMarkedIgnore?.rate ?? 0) + (e.nextJumpDamage?.rate ?? 0) + (e.markedPartyDamage?.rate ?? 0);
    // Some ordinary supports use dedicated keys, not the generic stat map.
    const roundStrength=e=>strength(e)+(e.mpSave??[]).reduce((sum,v)=>sum+(v.rate??0),0)
      +(e.enchantGuard?.rate??0)+(e.fieldGuard?.rate??0)+(e.industryWeak??0)
      +(e.industrySpecies?.rate??0)+(e.industryAccuracy?.rate??0)
      + ['sovereignWeaponDamage','sovereignMagicMp','sovereignHealReceived','sovereignPhysicalCut'].reduce((sum,k)=>sum+(e[k]??0),0);
    const score=through===null?strength:roundStrength;
    if (score(old) > score(next)) return old;
    if (score(old) === score(next)) {
      next.remaining = Math.max(old.remaining, next.remaining);
      if(through!==null)next.roundThrough=Math.max(old.roundThrough??-1,through);
    }
  }
  effects[key] = next;
  return next;
}
function sourceSongBonus(data, game, b, effect) {
  const member = game.party[effect.source], actor = b.allies[effect.source];
  if (!effect.song || !member || !actor) return 0;
  let rate = 0;
  for (const rule of passiveRules(data, member)) if (rule.song_status?.statuses?.some(id => actor.statuses[id])) rate += rule.song_status.rate;
  return rate;
}
export function masterBuff(data, game, b, target, key) {
  const ally = b.allies[target];
  const stance = (ally?.stance?.values?.[key] ?? 0) + (key === 'res' && ally?.stance?.mode === 'guard' ? ruleNumber(data, game.party[target], 'guard_stance_res') : 0);
  let highest=0,regular=0;
  for(const effect of Object.values(ally?.masterEffects??{})){
    const value=(effect.values?.[key]??0)*(1+sourceSongBonus(data,game,b,effect));
    if(effect.highestOnly)highest=Math.max(highest,value);
    else regular+=value;
  }
  return stance+(highest?Math.max(regular,highest):regular);
}
export function masterMpSave(data, member, skill, b = null, actor = null) {
  if (skill.isFinal) return { rate: 0, minimum: 0 };
  let rate = 0;
  let minimum = 0;
  for (const rule of passiveRules(data, member)) {
    if (skill.effect?.rules?.mystic?.consumeSoul && !skill.isFinal && rule.skill.id === 'necromancer_P01')
      rate += rule.mystic.rate;
    if (skill.effect?.rules?.mystic?.consumeSeal && !skill.isFinal && rule.skill.id === 'onmyoji_P04')
      rate += rule.mystic.rate;
    if (['puppeteer_A03','puppeteer_A05','puppeteer_A09'].includes(skill.id)) rate += rule.puppet_mp_save??0;
    if (skill.effect?.rules?.dance==='finish' && b && actor!=null) rate += (b.allies[actor].rhythm??0)*(rule.finish_mp_save??0);
    if(rule.bow_skill_mp_save && weaponSkill(skill) && member.equip?.weapon && gearDef(data,member.equip.weapon).kind==='bow')rate+=rule.bow_skill_mp_save;
    for (const entry of rule.mp_save ?? []) if (matchesTag(skill, entry.tag)) {
      rate += entry.rate;
      if (entry.tag === 'tactics_order' && b && actor != null && !b.allies[actor].firstOrderUsed)
        rate += rule.firstOrderSave ?? 0;
      minimum = Math.max(minimum, entry.minimum ?? 0);
    }
    if (b && actor != null && !b.allies[actor].firstActiveUsed) rate += rule.first_mp_save ?? 0;
    if (b && actor != null && weaponSkill(skill) && rule.anger_mp_save
      && currentAnger(data, member, b.allies[actor]) >= rule.anger_mp_save.threshold) rate += rule.anger_mp_save.rate;
  }
  if (b && actor != null) {
    const a=b.allies[actor];
    if (['strategist_A01','strategist_A02','strategist_A03','strategist_A04','strategist_A06','strategist_A09'].includes(skill.id))
      rate+=ruleNumber(data,member,'order_mp_save');
    if (a.strategistOrder?.mpSave && a.strategistOrder.remaining>0 && (skill.kind==='attack'||!skill.isFinal&&skill.effect?.base))
      rate+=a.strategistOrder.mpSave;
    if (weaponSkill(skill) && a.masterEffects?.pirate_P01?.momentum) rate+=ruleNumber(data,member,'momentum_mp_save');
    if (skill?.effect?.rules?.adaptive_enchant && a.masterEffects?.spellblade_P01?.switchMp) rate+=a.masterEffects.spellblade_P01.switchMp.rate;
    for (const effect of Object.values(b.allies[actor].masterEffects ?? {})) {
      if (effect.nextMpSave && matchesTag(skill, effect.nextMpSave.tag)) rate += effect.nextMpSave.rate;
      for (const entry of effect.mpSave ?? []) if (matchesTag(skill, entry.tag)) rate += entry.rate;
    }
  }
  return { rate, minimum };
}
export function masterHealingBonus(data, game, b, actor, skill) {
  let rate = tacticsHealBonus(b,actor,skill) + (b.allies[actor].disciplineLastAction==='attack' && ['heal','heal_all'].includes(skill.kind)
    ? ruleNumber(data,game.party[actor],'alternate_attack_heal') : 0);
  for (const rule of passiveRules(data, game.party[actor])) for (const condition of rule.condition_heal ?? []) {
    if (masterCondition(data, game, b, actor, null, condition, skill)) rate += condition.rate ?? 0;
  }
  if(game.party[actor].skillRefreshVersion>=9&&(['heal','heal_all'].includes(skill.kind)||gardenRule(skill)?.reserveHeal))rate+=gardenValue(passiveRules(data,game.party[actor]),'directHeal');
  return rate;
}
export function masterStatusResist(data, game, b, actor, status) {
  let rate = passiveRules(data,game.party[actor]).reduce((n,r)=>n+(r.f2Resist??0)+(r.f2Extra===status?.25:0),0);
  for (const rule of passiveRules(data, game.party[actor])) if (rule.status_resist?.statuses?.includes(status) && !rule.status_resist.multiplicative) rate += rule.status_resist.rate;
  for (const effect of Object.values(b.allies[actor].masterEffects ?? {})) if (effect.statusResist?.statuses?.includes(status) && !effect.statusResist.multiplicative) rate += effect.statusResist.rate;
  for(const effect of Object.values(b.allies[actor].masterEffects??{}))if(effect.shield>0)rate+=effect.f2Resist??0;
  return rate;
}
export function masterStatusMultiplier(data, game, b, actor, status) {
  const definitions = [...passiveRules(data, game.party[actor]).map(rule => rule.status_resist), ...Object.values(b.allies[actor].masterEffects ?? {}).map(effect => effect.statusResist)];
  return definitions.filter(rule => rule?.multiplicative && rule.statuses.includes(status)).reduce((mul, rule) => mul * (1 - rule.rate), 1);
}
export function beginMasterAction(data, game, b, actor, skill) {
  b.actionClock = (b.actionClock ?? 0) + 1;
  const a = b.allies[actor];
  a.currentActionClock = b.actionClock;
  a.advancedAction = { paidHp: 0, damageBonus: 0, actualDamage: 0, executed: false, cloneCount: cloneCount(a) };
  a.advancedAction.fieldAtStart=activeField(game,b)?{...b.field}:null;
  a.advancedAction.familiarAtStart=Boolean(a.familiar?.uses>0 && a.familiar?.remaining>0);
  a.advancedAction.familiarStatuses=b.enemies.map(enemy=>Object.keys(enemy.statuses??{}));
  a.advancedAction.enchantAtStart=Boolean(a.weaponEnchant?.remaining>0);
  a.advancedAction.enchantUltimateRate=a.masterEffects?.spellblade_U01?.enchantWeaponDamage??0;
  a.advancedAction.momentumRate=weaponSkill(skill)?a.masterEffects?.pirate_P01?.momentum?.rate??0:0;
  if (!pursuitRule(data, game.party[actor])) a.pursuit = 0;
  a.advancedAction.startPursuit = pursuitStage(data, game, b, actor);
  a.advancedAction.markTarget = activeMark(game,b,actor)?.target;
  a.advancedAction.normalActive = Boolean(skill && !skill.isFinal && !reactionSkill(skill));
  a.advancedAction.statusAtStart = b.enemies.map(enemy => Object.keys(enemy.statuses ?? {}).some(id => data.statusEffects.has(id)));
  if (!angerRule(data, game.party[actor])) a.anger = 0;
  if (!prayerRule(data, game.party[actor])) a.prayer = 0;
  a.conditionSnapshot = { enemy: b.enemies.filter(unit => unit.hp > 0).map(unit => Object.keys(unit.statuses ?? {}).filter(id => id !== 'taunt')),
    ally: b.allies.filter((_, i) => game.party[i].hp > 0).map(unit => Object.keys(unit.statuses ?? {}).filter(id => id !== 'taunt')) };
  const combo = passiveRules(data, game.party[actor]).find(rule => rule.combo)?.combo;
  if (weaponSkill(skill)) a.comboStage = combo && a.previousWeaponSkill && a.previousWeaponSkill !== skill.id ? Math.min(combo.max, (a.comboStage ?? 0) + 1) : 0;
  else if (!skill?.effect.rules?.combo_finish) a.comboStage = 0;
}
export function startMasterOpportunity(data, game, b, actor, ctx) {
  const a = b.allies[actor];
  if (a.jump) { a.landingReady = a.jump; delete a.jump; }
  delete a.readGuard;
  delete a.substitute;
  clearDefeatedTacticalTargets(b);
  for (const [key, effect] of Object.entries(a.masterEffects ?? {})) if (effect.expire === 'start') delete a.masterEffects[key];
  if (a.masterCounter?.expire === 'start') delete a.masterCounter;
  for (const effect of Object.values(a.masterEffects ?? {})) if (effect.regen?.trigger === 'start' && game.party[actor].hp > 0 && !a.statuses.petrify) {
    ctx.heal(actor, masterRegenAmount(data, game, b, actor, effect));
  }
  delete a.masterCounterUsed;
}
export function masterRegenAmount(data, game, b, target, effect, gardenRules = null) {
  const caster=game.party[effect.source],regen=effect.regen,seed=regen.seed;
  const staleSize=seed ? seed.step*seed.count : 0;
  let amount = ((regen.amount ?? 0)+staleSize) * (1 + sourceSongBonus(data, game, b, effect));
  const rules=gardenRules??(caster?passiveRules(data,caster):[]);
  for (const rule of rules) {
    if(rule.regen_status?.statuses?.some(id=>b.allies[target].statuses[id]))amount*=1+rule.regen_status.rate;
    if(rule.regen_power)amount*=1+rule.regen_power;
  }
  if (effect.gardenMeal) amount = receivedMealHealing(data, game.party[target], amount);
  return amount*(1+gardenValue(rules,'regenPower')+(b.allies[target].masterEffects?.gardenCultivate?.gardenCultivate??0));
}

export function applySongFinale(data, game, battle, source, heal) {
  const member = game.party[source];
  const ally = battle.allies[source];
  if (!usesSkillRefresh(data, member) || !(member?.hp > 0) || ally.statuses?.petrify) return;
  const rate = ruleNumber(data, member, 'song_finale_heal');
  const opportunity = ally.jobOpportunities ?? 0;
  if (!rate || ally.lastSongFinaleOpportunity === opportunity) return;
  ally.lastSongFinaleOpportunity = opportunity;
  for (const [index, target] of game.party.entries()) {
    if (target.hp > 0 && !battle.allies[index].statuses?.petrify) heal(index, maxHp(data, target) * rate);
  }
}
export function finishMasterRoundEffects(data,game,b,ctx) {
  for(const a of b.allies) expireRoundEntries(b,a.masterEffects,'remaining',effect=>{
    if(effect.song && !b.allies.some(unit=>Object.values(unit.masterEffects??{}).some(other=>
      other.song && other.source===effect.source && other.skillId===effect.skillId))) {
      applySongFinale(data,game,b,effect.source,ctx.heal);
    }
  });
}

export function finishMasterOpportunity(data, game, b, actor, ctx, skill = null, voluntary = true) {
  const a = b.allies[actor], member = game.party[actor];
  const performed = a.advancedAction?.executed ?? true;
  const hadGardenHp=Object.values(a.masterEffects??{}).some(effect=>effect.gardenHp>0);
  let gardenCut=0;
  if (a.strategistOrder && a.strategistOrder.grantedClock!==b.actionClock && --a.strategistOrder.remaining<=0) delete a.strategistOrder;
  if (a.strategistUltimate && a.strategistUltimate.grantedClock!==b.actionClock && --a.strategistUltimate.remaining<=0) delete a.strategistUltimate;
  if (a.analysisMarks) for(const [enemy,mark] of Object.entries(a.analysisMarks))
    if(mark.grantedClock!==b.actionClock&&--mark.remaining<=0) delete a.analysisMarks[enemy];
  if (a.insurance && a.insurance.grantedClock!==b.actionClock && --a.insurance.remaining<=0) delete a.insurance;
  if (a.winCrit && a.winCrit.grantedClock!==b.actionClock && --a.winCrit.remaining<=0) delete a.winCrit;
  if (a.companion && a.companion.grantedClock!==b.actionClock && --a.companion.remaining<=0) delete a.companion;
  if (a.puppet && a.puppet.grantedClock!==b.actionClock && --a.puppet.remaining<=0) delete a.puppet;
  if (a.puppetQuick && a.puppetQuick.grantedClock!==b.actionClock && --a.puppetQuick.remaining<=0) delete a.puppetQuick;
  if (member.skillRefreshVersion>=12) {
    tickStagecraft(a,b.actionClock,voluntary&&performed,Boolean(playerReactions(b)));
    a.stagecraftLastLoss=Boolean(voluntary&&performed&&a.advancedAction?.stagecraftOutcome&&!a.advancedAction.stagecraftOutcome.won);
    if(!(member.hp>0)){delete a.stagecraftInsurance;delete a.stagecraftMomentum;delete a.stagecraftLastLoss;}
  }
  for (const key of ['ghost', 'mysticNext', 'mysticDark', 'mysticGuard']) {
    if (a[key] && a[key].grantedClock !== b.actionClock && --a[key].remaining <= 0) delete a[key];
  }
  if (voluntary && performed && skill?.effect?.rules?.dance) {
    const dance=skill.effect.rules.dance;
    if (dance==='finish') { a.rhythm=0; a.lastDance=null; }
    else { a.rhythm=a.lastDance && a.lastDance!==dance ? Math.min(2,(a.rhythm??0)+1) : 0; a.lastDance=dance; }
  } else { a.rhythm=0; a.lastDance=null; }
  const beforeMomentum=a.masterEffects?.pirate_P01?.momentum;
  const usingWeapon=voluntary&&performed&&weaponSkill(skill)&&!skill?.isFinal;
  const primaryKills=a.advancedAction?.primaryKills?.length??0;
  if (usingWeapon && beforeMomentum) delete a.masterEffects.pirate_P01;
  if (usingWeapon && skill.effect?.rules?.adaptive_enchant && a.masterEffects?.spellblade_P01?.switchMp)
    delete a.masterEffects.spellblade_P01;
  if (usingWeapon && masterTags(skill).includes('gunshot')) {
    delete a.masterEffects.gunner_P01;
    delete a.masterEffects.gunner_A07;
  }
  for (const [key, effect] of Object.entries(a.masterEffects ?? {})) {
    if (Number.isInteger(effect.roundThrough) || (effect.grantedClock === b.actionClock && voluntary)) continue;
    if(effect.regen?.trigger==='end' && member.hp>0 && !a.statuses.petrify) {
      const regen=effect.regen,seed=regen.seed,caster=game.party[effect.source];
      const rules=caster?passiveRules(data,caster):[];
      if(ctx.heal(actor,masterRegenAmount(data,game,b,actor,effect,rules))>0) {
        if(seed){
          const extra=seed.count===0?gardenValue(rules,'firstSeedGrowth'):0;
          seed.count=Math.min(seed.max,seed.count+1+extra);
        }
        gardenCut=Math.max(gardenCut,gardenValue(rules,'regenCut'));
      }
    }
    if (!effect.untilDirect && --effect.remaining <= 0) {
      delete a.masterEffects[key];
      if (effect.blessing && effect.shield > 0) expireBlessing(data, game, b, actor, effect);
      if (effect.song && !b.allies.some(unit => Object.values(unit.masterEffects ?? {}).some(other =>
        other.song && other.source === effect.source && other.skillId === effect.skillId))) {
        applySongFinale(data, game, b, effect.source, ctx.heal);
      }
    }
  }
  if (a.weaponEnchant?.remaining>0 && (a.weaponEnchant.grantedClock!==b.actionClock || !voluntary)
    && --a.weaponEnchant.remaining<=0) delete a.weaponEnchant;
  if (b.field?.source===actor && (b.field.grantedClock!==b.actionClock || !voluntary) && --b.field.remaining<=0)delete b.field;
  if (a.familiar?.remaining>0 && (a.familiar.grantedClock!==b.actionClock || !voluntary)
    && --a.familiar.remaining<=0)delete a.familiar;
  if (voluntary && performed && directMagic(skill))
    for(const [key,effect] of Object.entries(a.masterEffects??{}))
      if(effect.conditionalMagic && effect.grantedClock!==b.actionClock
        && (a.advancedAction?.elements??skill.elements??[]).some(el=>effect.conditionalMagic.elements.includes(el)))
        delete a.masterEffects[key];
  if (skill?.effect.rules?.support_refresh || a.supportLastDance) supportSkillDone(b,actor,skill,voluntary,performed);
  a.jobOpportunities=(a.jobOpportunities??0)+1;
  if (usingWeapon && primaryKills && a.momentumRound!==b.round) {
    const rule=passiveRules(data,member).find(p=>p.kill_momentum)?.kill_momentum;
    if (rule) { a.momentumRound=b.round;grantMasterEffect(b,actor,'pirate_P01',{skillId:'pirate_P01',momentum:{rate:rule.rate},remaining:rule.turns}); }
  }
  finishDeviceGuardOpportunity(b,actor,voluntary);
  for (const [index, covering] of b.allies.entries()) {
    const cover = covering.masterCover;
    if(index===actor && covering.masterUltimateCover && (covering.masterUltimateCover.grantedClock!==b.actionClock || !voluntary) && --covering.masterUltimateCover.remaining<=0)delete covering.masterUltimateCover;
    if (!cover || (cover.target === 'selected' ? cover.targetIndex !== actor : index !== actor)) continue;
    // 回数を持たない護衛（身代わりの誓い・仁王の構え）は、引き受けた時だけ解除する。
    if (Number.isFinite(cover.remaining) && (cover.grantedClock !== b.actionClock || !voluntary) && --cover.remaining <= 0) delete covering.masterCover;
  }
  if (a.masterCounter && !a.masterCounter.untilHit && (a.masterCounter.grantedClock !== b.actionClock || !voluntary) && --a.masterCounter.remaining <= 0) delete a.masterCounter;
  if(gardenCut)grantMasterEffect(b,actor,'gardenRegenCut',{values:{cut:gardenCut},remaining:1});
  if(member.hp>0&&hadGardenHp)member.hp=Math.min(member.hp,gardenMaxHp(maxHp(data,member),a));
  a.lastOpportunityRound = b.round;
  finishTacticsOpportunity(b,actor);
  if (usesSkillRefresh(data,member)&&member.skillRefreshVersion>=13) finishIndustryOpportunity(b,actor);
  if (usesSkillRefresh(data,member)&&member.skillRefreshVersion>=10) finishSoulAction(b,actor,skill,performed,voluntary);
  finishTacticalOpportunity(data, game, b, actor, skill, voluntary && performed, voluntary);
  finishSpecialistOpportunity(data, game, b, actor, skill, voluntary && performed, voluntary);
  finishPursuitJumpOpportunity(data, game, b, actor, skill, voluntary && performed);
  const disciplineAction=a.advancedAction;
  finishAdvancedAction(data, game, b, actor, skill, voluntary);
  if (a.masterEffects?.disciplineJumpPreparation?.grantedClock!==b.actionClock && a.masterEffects)
    delete a.masterEffects.disciplineJumpPreparation;
  if (voluntary && performed && disciplineAction?.executed) {
    if (disciplineAction.disciplineHeal>0) {
      const cut=ruleNumber(data,member,'successful_heal_cut');
      if (cut) grantMasterEffect(b,actor,'disciplineHealCut',{values:{cut},remaining:1});
    }
    if (passiveRules(data,member).some(p=>p.alternate_attack_heal || p.previous_support_weapon_damage)
      || usesSkillRefresh(data,member)) a.disciplineLastAction=!skill || skill.kind==='attack' ? 'attack'
        : ['heal','heal_all'].includes(skill.kind) ? 'heal'
        : masterTags(skill).includes('support') ? 'support' : null;
  } else delete a.disciplineLastAction;
  if (!voluntary || !performed) { a.previousWeaponSkill = null; a.comboStage = 0; delete a.conditionSnapshot; return; }
  for (const rule of passiveRules(data, member)) {
    if ((!skill || weaponSkill(skill)) && rule.on_attack) grantMasterEffect(b, actor, rule.skill.id, { values: rule.on_attack.buff, remaining: rule.on_attack.turns, expire: rule.on_attack.expire });
    if (healingSkill(skill) && rule.on_healing) grantMasterEffect(b, actor, rule.skill.id, { values: { cut: rule.on_healing.cut }, remaining: rule.on_healing.turns });
  }
  for (const [key, effect] of Object.entries(a.masterEffects ?? {})) {
    if (effect.grantedClock === b.actionClock) continue;
    if (effect.nextMpSave && matchesTag(skill, effect.nextMpSave.tag) && ((effect.nextMpSave.uses ??= 1), --effect.nextMpSave.uses <= 0)) delete a.masterEffects[key];
    if (effect.nextDamage && nextDamageMatches(skill, effect.nextDamage) || effect.nextAccuracy?.nextDirect && nextDamageMatches(skill,effect.nextAccuracy)) delete a.masterEffects[key];
  }
  a.previousWeaponSkill = weaponSkill(skill) ? skill.id : null;
  if (skill && !skill.isFinal && skill.kind !== 'passive') a.firstActiveUsed = true;
  a.previousActionClock = a.currentActionClock ?? b.actionClock;
  delete a.currentBoost;
  delete a.conditionSnapshot;
}

// 追加職も現在の職名には依存させず、装着した技能と保存可能な状態で判定する。
export const angerRule = (data, member) => passiveRules(data, member).find(rule=>rule.anger)?.anger;
function currentAnger(data, member, ally) {
  const rule=angerRule(data,member);
  return rule ? Math.max(0,Math.min(rule.max,Number(ally.anger)||0)) : 0;
}
export function angerStage(data, game, b, actor) {
  return currentAnger(data,game.party[actor],b.allies[actor]);
}
export function ownedBlessing(b, actor, target = actor) {
  const effect = b.allies[target]?.masterEffects?.blessing;
  return effect?.source === actor && effect.shield > 0 ? effect : null;
}
export function hpPayment(data, game, b, actor, skill) {
  const rate = skill?.effect.rules?.hp_cost;
  if (!rate || skill.isFinal) return 0;
  const preparation = Object.values(b.allies[actor].masterEffects ?? {}).find(effect=>effect.nextHpCost);
  return Math.max(1,Math.ceil(maxHp(data,game.party[actor])*rate*(preparation?.nextHpCost.rate??1)));
}
export function spendHpPayment(data, game, b, actor, skill) {
  const cost=hpPayment(data,game,b,actor,skill);
  if (cost>0) {
    game.party[actor].hp-=cost;
    for (const [key,effect] of Object.entries(b.allies[actor].masterEffects??{})) if (effect.nextHpCost) delete b.allies[actor].masterEffects[key];
  }
  return cost;
}
export function advancedSkillBlock(data, game, b, actor, skill) {
  const rules=skill.effect.rules??{}, ally=b.allies[actor];
  if (rules.spend_anger_multiplier && angerStage(data,game,b,actor)===0) return '怒気が必要';
  if (rules.refresh_calm && !(angerStage(data,game,b,actor)>0)
    && !Object.values(ally.masterEffects??{}).some(effect=>effect.calmRemovable)) return '解除できる怒気・効果がない';
  if (rules.blessing?.refresh && !b.allies.some((a,i)=>game.party[i]?.hp>0 && !a.statuses.petrify && a.masterEffects?.blessing?.shield>0))
    return '更新できる加護がない';
  if ((rules.decoy_move||rules.decoy_repair||rules.decoy_burst||rules.decoy_lure) && !(ally.decoy?.hp>0&&ally.decoy.remaining>0)) return '囮が必要';
  if (rules.decoy_repair && ally.decoyRepaired) return 'この戦闘ではもう補修できない';
  if (rules.ticket_heal && !(ally.comebackTickets>0)) return '再起札が必要';
  if (rules.order_front && ally.orderFrontRound===b.round) return 'このラウンドでは隊列整備済み';
  if (rules.order_front && !b.queue.some(u=>u.side==='ally'&&game.party[u.i]?.hp>0)) return '待機中の味方がいない';
  if (rules.requires_companion && !(ally.companion?.hp>0&&ally.companion.remaining>0)) return '相棒が必要';
  if ((rules.companion_guard||rules.companion_repair) && !(ally.companion?.hp>0&&ally.companion.remaining>0)) return '相棒が必要';
  if (rules.companion_repair && (ally.companionRepairs??0)>=rules.companion_repair.limit) return 'この戦闘ではもう手当てできない';
  if (skill.id==='beastmaster_A06' && battleCombatGeneration(data,b)===DEX_COMBAT
      && ally.companion.hp>=ally.companion.maxHp) return '相棒の耐久が満タン';
  if ((rules.requires_puppet||rules.puppet_stance||rules.puppet_guard||rules.puppet_repair||rules.puppet_shield||rules.puppet_quick_stance)
      && !(ally.puppet?.hp>0&&ally.puppet.remaining>0)) return '人形が必要';
  if ((rules.requires_puppet==='attack'||rules.puppet_attack) && ally.puppet?.stance!=='attack') return '攻撃型の人形が必要';
  if ((rules.puppet_guard||rules.puppet_shield) && ally.puppet?.stance!=='guard') return '防御型の人形が必要';
  if (rules.puppet_repair && (ally.puppetRepairs??0)>=rules.puppet_repair.limit) return 'この戦闘ではもう修復できない';
  if (battleCombatGeneration(data,b)===DEX_COMBAT && skill.job==='puppeteer') {
    if (skill.id==='puppeteer_A03'&&ally.puppet?.stance==='guard') return 'すでに防御型です';
    if (skill.id==='puppeteer_A05'&&ally.puppet?.hp>=ally.puppet?.maxHp) return '人形の耐久が満タン';
    if (['puppeteer_A03','puppeteer_A04','puppeteer_A05','puppeteer_A09'].includes(skill.id)
        && ally.puppet?.remaining<=1) return 'この行動のあと人形が消える';
  }
  if (rules.requires_shield && skillEquipmentBlock(data,game.party[actor],skill)) return '盾の装備が必要';
  if (rules.tactics_proxy && !game.party.some((m,i)=>i!==actor && m.hp>0 && m.equip.weapon
    && !['petrify','sleep','freeze','stun','paralysis','confusion','charm'].some(id=>b.allies[i]?.statuses?.[id]))) return '武器を装備した行動可能な味方が必要';
  if ((rules.soul_cost?.require??0) > (b.allies[actor].soul??0)) return '魂が足りない';
  if (rules.soul_bounty_party_accuracy && !soulCondition(b,actor,b.allies[actor].soulMark?.target,'bounty_mark')) return '追跡中の生存敵が必要';
  const industryReason=industryBlock(b,actor,skill,ruleNumber(data,game.party[actor],'industry_machine_cost'));
  if(industryReason)return industryReason;
  if (rules.tactics_target_edges && !tacticsCondition(b,actor,b.allies[actor].tacticsTarget?.target,'designated_target')) return '標的の指定が必要';
  if (rules.field_guard && !activeField(game,b))return '属性の場が必要';
  if (rules.release_field && activeField(game,b)?.source!==actor)return '自分の属性の場が必要';
  if ((rules.familiar_mode||rules.familiar_shield||rules.release_familiar) && !(ally.familiar?.uses>0&&ally.familiar?.remaining>0))
    return '使い魔の残回数が必要';
  if ((rules.refresh_requires_familiar||rules.refresh_familiar_command||rules.refresh_spend_familiar)
      && !(ally.familiar?.uses>0&&ally.familiar?.remaining>0)) return '使い魔の残回数が必要';
  if (rules.familiar_switch_requires_next && ally.familiar?.remaining === 1) return '切り替え後に使える行動がない';
  if (rules.release_curse && !b.enemies.some((enemy,index)=>enemy.hp>0&&ownCurseMark(b,actor,index)))
    return '自分の呪印が必要';
  if (rules.ammo && (ally.loaded??0)<rules.ammo) return '装填数が足りない';
  if (rules.reload && (ally.loaded??0)>=3) return '装填数が上限';
  if (rules.sea_first_round && b.round>1) return '初巡にのみ使用できる';
  if (rules.sea_release_enchant && !(ally.weaponEnchant?.remaining>0)) return '武器属性付与が必要';
  if (rules.spend_momentum && !ally.masterEffects?.pirate_P01?.momentum) return '勝鬨の余勢が必要';
  if ((rules.enchant_guard || rules.release_enchant) && !(ally.weaponEnchant?.remaining>0)) return '武器属性付与が必要';
  if (skill.effect.rules?.requires_mark && !activeMark(game, b, actor)) return '自分の追跡札が付いた生存敵が必要';
  if (skill.effect.rules?.move_mark && !b.enemies.some((enemy, i) => enemy.hp > 0 && i !== activeMark(game, b, actor)?.target)) return '追跡を移せる別の敵がいない';
  if (game.party[actor].hp <= hpPayment(data,game,b,actor,skill)) return 'HPの支払い後に1以上残す必要がある';
  if (skill.effect.rules?.consume_blessing && !ownedBlessing(b,actor)) return '自分に自分の加護が必要';
  if (skill.effect.rules?.move_blessing && !b.allies.some((_,target)=>ownedBlessing(b,actor,target))) return '移せる自分の加護がない';
  if (skill.effect.rules?.require_prayer && prayerStage(data, game, b, actor) <= 0) return '祈りの往還を装備して祈念をためてください';
  if ((skill.effect.rules?.spend_clone || skill.effect.rules?.requires_clone) && !cloneCount(b.allies[actor])) return '分身が1体必要';
  if (skill.effect.rules?.require_direct_magic && !(game.party[actor].loadout?.actions ?? []).some(id => {
    const magic = data.skills.get(id);
    return directMagic(magic) && weaponAllowed(data, game.party[actor], magic);
  })) return '通常の攻撃魔法を装備してください';
  return '';
}
export function advancedTargetBlock(data, game, b, actor, skill, target, action) {
  if (!skill.effect.additional) return '';
  const rule=skill.effect.rules??{};
  if (rule.gamble && rule.choose_mode && !['safe','risk'].includes(action.element)) return '堅実か大勝負を選んでください';
  if (rule.soul_doom && b.enemies[target]?.boss) return 'ボスには死の宣告が効かない';
  if (rule.tactics_proxy && (action.sourceTarget===actor || !(game.party[action.sourceTarget]?.equip.weapon))) return '武器を装備した別の味方を選んでください';
  if (rule.proxy_attack && (!game.party[action.sourceTarget]?.hp||
    ['petrify','sleep','freeze','stun','paralysis','confusion','charm'].some(id=>b.allies[action.sourceTarget]?.statuses?.[id]))) return '行動できる味方を選んでください';
  if ((rule.order?.enemy||rule.proxy_attack) && !(b.enemies[action.secondaryTarget]?.hp>0)) return '生存している敵を選んでください';
  if (rule.order_front && !b.queue.some(u=>u.side==='ally'&&u.i===target&&game.party[target]?.hp>0)) return '未行動の味方を選んでください';
  if (rule.order_speed && !b.queue.some(u=>u.side==='ally'&&u.i===target&&game.party[target]?.hp>0)) return '未行動の味方を選んでください';
  if (rule.orders_party && (!Array.isArray(action.targets)||action.targets.length!==Math.min(rule.orders_party.count,game.party.filter(m=>m.hp>0).length)
    || new Set(action.targets).size!==action.targets.length||action.targets.some(t=>!game.party[t]?.hp||b.allies[t]?.statuses?.petrify))) return '生存味方を指定人数選んでください';
  if (rule.decoy_ultimate && (!game.party[action.secondaryTarget]?.hp||b.allies[action.secondaryTarget]?.statuses?.petrify)) return '囮を置く味方を選んでください';
  if (rule.decoy_move && b.allies[actor].decoy?.target===target) return '別の味方を選んでください';
  if (rule.puppet_quick_stance && !['attack','guard'].includes(action.element)) return '人形の構えを選んでください';
  if (rule.release_curse && !ownCurseMark(b,actor,target))return '自分の呪印がある敵を選んでください';
  if (rule.familiar_mode && action.element===b.allies[actor].familiar?.mode)return '異なる使い魔の型を選んでください';
  if (rule.move_mark && target === activeMark(game, b, actor)?.target) return '現在の標的と別の敵を選んでください';
  if (skill.kind === 'jump' && !(b.enemies[target]?.hp > 0)) return '生存している敵を選んでください';
  if (skill.effect.tgt === 'selected_enemy' && !(b.enemies[target]?.hp > 0)) return '生存している敵を選んでください';
  if (rule.blessing?.refresh && !b.allies[target]?.masterEffects?.blessing?.shield) return '更新する加護のある味方を選んでください';
  // 伝説職の味方全体の技能は、画面が対象を選ばせない（target=null）ので単体の対象確認をしない。
  const declaredTarget = rule.legendary?.target ?? rule.legendary_final?.target;
  const partyTarget = ['ally_buff','heal','cure'].includes(skill.kind) && skill.effect.tgt!=='self'
    && (declaredTarget == null || declaredTarget === 'ally');
  if (partyTarget && (!game.party[target] || game.party[target].hp<=0
    || b.allies[target].statuses.petrify && !skillCuresPetrify(data, skill))) return '生存している対象を選んでください';
  if (rule.move_blessing && (!ownedBlessing(b,actor,action.sourceTarget) || action.sourceTarget===target
    || !game.party[action.sourceTarget]?.hp || b.allies[action.sourceTarget].statuses.petrify)) return '加護の移動元と別の移動先を選んでください';
  if (!skill.f2Plan && action.consumeBlessing && rule.optional_blessing && !ownedBlessing(b,actor)) return '消費できる自分の加護がない';
  if (!skill.f2Plan && action.consumeClone && rule.optional_clone && !cloneCount(b.allies[actor])) return '消費できる分身がない';
  if (skill.kind==='attack' && !b.enemies.some(enemy=>enemy.hp>0)) return '生存している敵を選んでください';
  if (skill.kind==='attack' && !['all','random'].includes(skill.effect.tgt) && (declaredTarget == null || declaredTarget === 'enemy') && !(b.enemies[target]?.hp>0)) return '生存している敵を選んでください';
  if (action.targets && !rule.orders_party && rule.legendary_final?.target!=='ko_allies' && (!Array.isArray(action.targets) || !action.targets.length || new Set(action.targets).size!==action.targets.length
    || action.targets.length>(skill.effect.target_limit??b.enemies.length) || action.targets.some(i=>!(b.enemies[i]?.hp>0)))) return '異なる生存敵を上限内で選んでください';
  return '';
}
export function payAdvancedCosts(data, game, b, actor, skill, action) {
  const ally=b.allies[actor], rule=skill.effect.rules??{}, state=ally.advancedAction;
  state.executed=true;
  if (rule.dance==='finish') { state.rhythmSpent=ally.rhythm??0; ally.rhythm=0; }
  if (rule.release_field) {state.releasedField=ally.advancedAction.fieldAtStart;delete b.field;}
  if (rule.release_familiar) {state.releasedFamiliar=ally.familiar?.uses??0;delete ally.familiar;}
  if (rule.familiar_shield && ally.familiar) {
    ally.familiar.uses--;
    if(ally.familiar.uses<=0)delete ally.familiar;
  }
  if (rule.release_curse) {
    state.releasedMark=ownCurseMark(b,actor,action.target);
    if(state.releasedMark)delete b.enemies[action.target].curseMarks[actor];
  }
  if (rule.ammo) ally.loaded=Math.max(0,(ally.loaded??0)-rule.ammo);
  if (rule.spend_momentum) delete ally.masterEffects.pirate_P01;
  state.previousPreparation = Boolean(ally.previousPreparation);
  state.previousLanding = Boolean(ally.previousLanding);
  delete ally.previousPreparation;
  delete ally.previousLanding;
  if (rule.spend_pursuit && activeMark(game,b,actor)?.target === action.target) {
    state.pursuitSpent = state.startPursuit;
    ally.pursuit = 0;
  }
  state.previousSelfRecovery = Boolean(ally.previousSelfRecovery);
  if (normalQigong(skill) && ally.breathReady && passiveRules(data, game.party[actor]).some(p => p.breath_cycle)) state.qigongBonus = ally.breathReady.rate;
  delete ally.breathReady;
  delete ally.previousSelfRecovery;
  for (const p of passiveRules(data, game.party[actor])) if (p.clone_focus && state.cloneCount >= p.clone_focus.count) state.cloneFocus = (state.cloneFocus ?? 0) + p.clone_focus.rate;
  if (rule.spend_clone || rule.optional_clone && (skill.f2Plan ? cloneCount(ally)>0 : action.consumeClone)) {
    ally.clones.shift();
    state.cloneSpent = true;
    if (typeof rule.optional_clone==='number') state.damageBonus += rule.optional_clone;
  }
  state.paidHp=spendHpPayment(data,game,b,actor,skill);
  if (rule.consume_blessing || rule.optional_blessing && (skill.f2Plan ? ownedBlessing(b,actor) : action.consumeBlessing)) {
    delete ally.masterEffects.blessing;
    if (rule.optional_blessing) state.damageBonus+=rule.optional_blessing;
  }
  if (rule.spend_anger_multiplier) {
    state.angerMultiplier=1+angerStage(data,game,b,actor)*rule.spend_anger_multiplier;
    ally.anger=0;
  }
  if (rule.spend_anger) {
    state.damageBonus+=angerStage(data,game,b,actor)*rule.spend_anger;
    ally.anger=0;
  }
  const prayer = prayerStage(data, game, b, actor), devotion = prayerRule(data, game.party[actor]);
  if (prayer > 0 && (rule.spend_prayer || weaponSkill(skill))) {
    state.prayerSpent = rule.spend_prayer?.all ? prayer : 1;
    state.damageBonus += state.prayerSpent * (rule.spend_prayer?.damage ?? devotion?.damage ?? 0);
    // 支援の全消費は攻撃強化を生成しない。
    if (rule.prayer_shield) state.damageBonus = 0;
    ally.prayer = prayer - state.prayerSpent;
  }
}
function finishAdvancedAction(data, game, b, actor, skill, voluntary) {
  const ally=b.allies[actor], rule=angerRule(data,game.party[actor]);
  if (game.party[actor].hp<=0 || !rule) ally.anger=0;
  else if (voluntary && ally.advancedAction?.executed) {
    if ((!skill || weaponSkill(skill)) && !skill?.isFinal && !skill?.effect.rules?.spend_anger && !skill?.effect.rules?.spend_anger_multiplier && skill?.id!=='V2-berserker-A90' &&
        (rule.refresh ? ally.advancedAction.attackLegal === true : ally.advancedAction.actualDamage>0))
      ally.anger=Math.min(rule.max,angerStage(data,game,b,actor)+1);
    else if (skill && skill.kind!=='attack' && !masterTags(skill).includes('attack_prepare'))
      ally.anger=rule.refresh ? 0 : Math.max(0,angerStage(data,game,b,actor)-1);
  }
  if (voluntary && ally.advancedAction?.attackLegal) delete ally.hitWeaponNext;
  delete ally.advancedAction;
}

// 装備による生命障壁だけは masterEffects ではなく buffs に保存される。
export const LIFE_BARRIER = Symbol('lifeBarrier');
export function masterShieldRoom(data, game, b, target, replaceKey = null) {
  const used=Object.entries(b.allies[target].masterEffects??{}).reduce((sum,[key,effect])=>sum+(key!==replaceKey?Math.max(0,effect.shield??0):0),0)
    + (replaceKey === LIFE_BARRIER ? 0 : Math.max(0,b.allies[target].buffs?.barrier?.[0]??0));
  return Math.max(0,Math.floor(maxHp(data,game.party[target])*(data.basicJobRules?.caps?.shield_hp??.5))-used);
}

// 発生源側の補正済みの量に受け手の補正を一度掛け、個別上限と合計上限を守る。
// 同じ枠を更新するときだけ、既存のその枠を空きとして扱う。
export function receivedShieldAmount(data, game, b, target, key, amount, {cap = Infinity, round = Math.floor} = {}) {
  const boosted = amount * (1 + ruleNumber(data, game.party[target], 'f2Shield'));
  return Math.max(0, Math.min(round(boosted), Math.floor(cap), masterShieldRoom(data, game, b, target, key)));
}

export function receivedMealHealing(data, member, amount) {
  return amount * (1 + ruleNumber(data, member, 'f2Meal'));
}

export function applyFirearmSeaArcaneRules(data, game, b, actor, skill, cm, living) {
  const ally=b.allies[actor], rule=skill.effect?.rules??{};
  if (rule.reload) {
    const previous=ally.loaded??0;
    ally.loaded=Math.min(3,previous+rule.reload);
    if (ally.loaded>previous && ruleNumber(data,game.party[actor],'reload_accuracy'))
      grantMasterEffect(b,actor,'gunner_P01',{skillId:'gunner_P01',gunAccuracy:ruleNumber(data,game.party[actor],'reload_accuracy'),remaining:2});
  }
  if (rule.aim) grantMasterEffect(b,actor,skill.id,{skillId:skill.id,gunCrit:rule.aim.rate*cm,remaining:rule.aim.turns});
  if (rule.enchant || rule.ultimate_enchant) {
    const incoming=rule.enchant?.element??skill.effect.element;
    const previous=ally.weaponEnchant?.remaining>0?ally.weaponEnchant.element:null;
    const extend=rule.sea_enchant?ruleNumber(data,game.party[actor],'sea_enchant_extend'):0;
    ally.weaponEnchant={element:incoming,remaining:(rule.enchant??rule.ultimate_enchant).turns+extend,grantedClock:b.actionClock};
    if (rule.enchant && previous && previous!==incoming && ruleNumber(data,game.party[actor],'switch_enchant_mp'))
      grantMasterEffect(b,actor,'spellblade_P01',{skillId:'spellblade_P01',
        switchMp:{rate:ruleNumber(data,game.party[actor],'switch_enchant_mp')},remaining:2});
    if (rule.ultimate_enchant) grantMasterEffect(b,actor,'spellblade_U01',{skillId:'spellblade_U01',
      enchantWeaponDamage:rule.ultimate_enchant.rate,remaining:rule.ultimate_enchant.turns});
  }
  if (rule.enchant_guard) grantMasterEffect(b,actor,skill.id,{skillId:skill.id,
    enchantGuard:{element:ally.weaponEnchant.element,rate:rule.enchant_guard.rate*cm,
      attributeResistance:rule.enchant_guard.attributeResistance===true},remaining:rule.enchant_guard.turns});
  if (rule.sea_release_enchant) delete ally.weaponEnchant;
  if (rule.sea_preparation) ally.seaPrep={m:1+(rule.sea_preparation.m-1)*cm,crit:rule.sea_preparation.crit*cm,clock:b.actionClock};
  const rally = rule.sea_party_weapon;
  if (rally) {
    // 主攻撃の全対象を処理した後で、一度だけ付与。継続強化とは別に消費する。
    const onKill = ally.advancedAction?.primaryKills?.length ? rally.onKill : 0;
    for (const target of living) {
      if (game.party[target].hp <= 0 || b.allies[target].statuses.petrify) continue;
      grantMasterEffect(b,target,skill.id,{skillId:skill.id,source:actor,party:true,
        weaponDamage:rally.rate*cm,remaining:rally.turns});
      if (onKill) grantMasterEffect(b,target,skill.id+':kill',{
        skillId:skill.id,source:actor,untilDirect:true,
        nextDamage:{rate:onKill*cm,nextDirect:true,weaponOnly:true},
      });
    }
  }
  if (rule.release_enchant) {
    delete ally.weaponEnchant;
    grantMasterEffect(b,actor,skill.id,{skillId:skill.id,nextDamage:{tag:'weapon',rate:rule.release_enchant.rate*cm},remaining:rule.release_enchant.turns});
  }
  if (rule.fill_ammo) ally.loaded=rule.fill_ammo;
  if (rule.after_party_buff) for (const target of living) grantMasterEffect(b,target,skill.id,{
    skillId:skill.id,source:actor,party:true,values:rule.after_party_buff.values,remaining:rule.after_party_buff.turns});
}
export function grantBlessing(data, game, b, actor, target, skill, stats, cm) {
  const rule=skill.effect.rules.blessing, formula=data.basicJobRules.protection;
  const base=Math.floor(formula.base+formula.per_level*game.party[actor].lv+formula.stat_scale*stats.res);
  const shield = receivedShieldAmount(data, game, b, target, 'blessing',
    generatedShieldAmount(data, b, game.party[actor], base * rule.m * cm * (1 + ruleNumber(data, game.party[actor], 'protection_power')),{allowStone:!rule.refresh}));
  const old=b.allies[target].masterEffects.blessing;
  if(rule.refresh) {
    if(!old?.shield)return;
    old.shield=Math.max(old.shield,shield);
    old.remaining=Math.max(old.remaining,rule.turns);
    old.grantedClock=b.actionClock;
    return;
  }
  if (!shield) return;
  if (old?.skillId===skill.id && old.source===actor && old.shield>shield) return;
  const passives=passiveRules(data,game.party[actor]);
  const effect={blessing:true,source:actor,skillId:skill.id,shield,remaining:rule.turns,grantedClock:b.actionClock,
    createdClock:b.actionClock,counter:rule.counter?structuredClone(rule.counter):null,
    breakHeal:Math.max(rule.break_heal??0,ruleNumber(data,game.party[actor],'blessing_break_heal')),
    healLimit:rule.heal_limit??1,expireBonus:structuredClone(passives.find(p=>p.blessing_expire)?.blessing_expire??null)};
  // 加護は使用者・技能にかかわらず対象に1枚。同名の弱い上書きで延長しない。
  if (old?.skillId===skill.id && old.source===actor && old.shield===shield) effect.remaining=Math.max(old.remaining,effect.remaining);
  b.allies[target].masterEffects.blessing=effect;
}
function expireBlessing(data, game, b, target, effect) {
  const source=b.allies[effect.source], bonus=effect.expireBonus;
  if (!bonus || !(game.party[target].hp>0) || !(game.party[effect.source]?.hp>0) || source.blessingExpireRound===b.round) return;
  source.blessingExpireRound=b.round;
  grantMasterEffect(b,target,'paladin_P03',{values:{cut:bonus.cut},remaining:bonus.turns,source:effect.source});
}
/** 敵1行動の全対象・全打撃後に反応させるため、破壊記録だけを残す。 */
export function absorbMasterShields(b, target, damage, source, notify, analyzed = false) {
  const shields=Object.entries(b.allies[target].masterEffects??{}).filter(([,effect])=>effect.shield>0)
    .sort(([ak,a],[bk,c])=>a.remaining-c.remaining || (a.createdClock??a.grantedClock)-(c.createdClock??c.grantedClock)||ak.localeCompare(bk));
  for (const [key,effect] of shields) {
    // 遺物の障壁は分析済みの敵に対してのみ強化。吸収可能量を整数にし、
    // 部分吸収時は元の単位で消費してから丸め、未消費分の二重丸めを避ける。
    const scale=effect.f2Analyzed && analyzed ? 1.30 / .85 : 1;
    const capacity=scale===1 ? effect.shield : Math.round(effect.shield*scale);
    const absorbed=Math.min(absorbScopedShield(effect,source,damage),capacity);
    if(absorbed<=0)continue;
    spendShieldParts(effect,source,absorbed);
    effect.shield=scale===1 ? effect.shield-absorbed : Math.round(effect.shield-absorbed/scale);
    damage-=absorbed;
    notify(absorbed);
    if (effect.shield<=0) {
      delete b.allies[target].masterEffects[key];
      if (effect.blessing) (b.brokenBlessings??=[]).push({target,effect,enemy:source.i});
      if(effect.skillId==='V2-paladin-A90'&&source?.direct)b.allies[target].shardGuard={enemy:source.i,until:b.round+1,after:b.enemyActionClock};
    }
    if (damage<=0) break;
  }
  return damage;
}
export function resolveBrokenBlessings(data, game, b, ctx) {
  const records=b.brokenBlessings??[];
  b.brokenBlessings=[];
  for (const {target,effect,enemy} of records) {
    const actor=effect.source, source=b.allies[actor];
    if (!(game.party[actor]?.hp>0) || !(game.party[target]?.hp>0)) continue;
    if (effect.breakHeal>0 && playerReactions(b)) {
      ctx.heal(target,Math.floor(maxHp(data,game.party[target])*effect.breakHeal));
    } else if (effect.breakHeal>0) {
      if (source.blessingHealRound!==b.round) {source.blessingHealRound=b.round;source.blessingHealCount=0;source.blessingNormalHealCount=0;source.blessingHealLimit=1;}
      source.blessingHealLimit=Math.max(source.blessingHealLimit,effect.healLimit);
      if (source.blessingHealCount<source.blessingHealLimit && (effect.healLimit>1 || source.blessingNormalHealCount<1)) {
        source.blessingHealCount++;
        if (effect.healLimit===1) source.blessingNormalHealCount++;
        ctx.heal(target,Math.floor(maxHp(data,game.party[target])*effect.breakHeal));
      }
    }
    if (effect.counter && b.enemies[enemy]?.hp>0 && ctx.canReact(actor)) {
      if (playerReactions(b)) {
        if (canPlayerCounter(b,actor,false)) {
          recordPlayerCounter(b,actor,false);
          ctx.react(actor,enemy,effect.counter);
        }
        continue;
      }
      if (source.counterRound!==b.round) {source.counterRound=b.round;source.counterCount=0;}
      if (source.counterCount<(data.basicJobRules?.caps?.counter_per_round??1)) {
        source.counterCount++;
        ctx.react(actor,enemy,effect.counter);
      }
    }
  }
}

export function masterCoverTarget(data, game, b, original, magic) {
  const reactions=playerReactions(b), candidates=[];
  for (let actor = 0; actor < game.party.length; actor++) {
    if (actor === original || game.party[actor].hp <= 0) continue;
    const a = b.allies[actor];
    if (isAirborne(b, actor) || ['petrify', 'sleep', 'freeze', 'stun', 'paralysis', 'confusion', 'charm'].some(id => a.statuses[id])) continue;
    const definitions = [a.masterCover, ...passiveRules(data, game.party[actor]).map(rule => rule.cover && ({ ...rule.cover, sourceSkill: rule.skill.id })), a.masterUltimateCover].filter(Boolean);
    for (const cover of definitions) {
      if (magic && cover.physical_only !== false) continue;
      if (cover.target === 'selected' && cover.targetIndex !== original) continue;
      if (cover.target === 'all_low_hp' && game.party[original].hp > maxHp(data, game.party[original]) * (cover.hp_threshold ?? .3)) continue;
      if (reactions) {
        const automatic=cover.sourceSkill!=null;
        if(canPlayerCover(b,actor,automatic)) candidates.push({actor,cover,rate:cover.rate??1,automatic});
        continue;
      }
      if (a.coverRound !== b.round) { a.coverRound = b.round; a.coverCount = 0; a.normalCoverCount=0; }
      const limit=a.masterUltimateCover?.limit??1;
      if(a.coverCount>=limit || (cover.target!=='all' && (a.normalCoverCount??0)>=1))continue;
      a.selectedCoverNormal=cover.target!=='all';
      return { actor, cover, rate: cover.rate ?? 1 };
    }
  }
  // Paid targeted/ultimate cover is chosen ahead of passive emergency cover.
  return candidates.sort((x,y)=>Number(x.automatic)-Number(y.automatic))[0]??null;
}

export function onMasterCover(data, game, b, actor, received = false) {
  const a = b.allies[actor];
  if (!received && playerReactions(b)) return;
  if (!received) { a.coverCount = (a.coverCount ?? 0) + 1; if(a.selectedCoverNormal)a.normalCoverCount=(a.normalCoverCount??0)+1; return; }
  a.lastCoverRound = b.round;
  a.lastCoverClock = b.actionClock ?? 0;
  for (const rule of passiveRules(data, game.party[actor])) if (rule.on_cover) {
    if (!a.masterEffects?.[rule.skill.id]) a.coverStages = 0;
    a.coverStages = Math.min(rule.on_cover.max, (a.coverStages ?? 0) + 1);
    grantMasterEffect(b, actor, rule.skill.id, { values: { def: rule.on_cover.def * a.coverStages }, remaining: rule.on_cover.turns });
  }
}


// 追加4〜6職。姿勢と反撃準備は別枠、資源・標的は戦闘内だけで保持する。
export const prayerRule = (data, member) => passiveRules(data, member).find(rule => rule.prayer)?.prayer;
export function prayerStage(data, game, b, actor) {
  const rule = prayerRule(data, game.party[actor]);
  return rule ? Math.max(0, Math.min(rule.max, Number(b.allies[actor].prayer) || 0)) : 0;
}
export function activeDuel(game, b, actor) {
  const duel = b.allies[actor]?.duel;
  return game.party[actor]?.hp > 0 && duel?.remaining > 0 && b.enemies[duel.target]?.hp > 0 ? duel : null;
}
export function tacticalDefIgnore(b, actor, skill) {
  return b.allies[actor].stance?.mode === 'guard' ? skill?.effect.rules?.guard_stance_pierce ?? 0 : 0;
}
export function prepareDuelAttack(game, b, actor, targets) {
  const duel = activeDuel(game, b, actor);
  if (duel && targets.some(target => target !== duel.target)) duel.focus = false;
}
export function targetedEvasion(b, actor, enemy) {
  const range = b.allies[actor].distance;
  return range?.remaining > 0 && range.target === enemy ? range.evasion : 0;
}
export function readGuardCut(b, actor, magic, elements) {
  const guard = b.allies[actor].readGuard;
  if (magic || !guard || !elements.includes(guard.element)) return 0;
  guard.usedAction = b.enemyActionClock;
  return guard.rate;
}
export function finishReadGuards(b) {
  for (const ally of b.allies) if (ally.readGuard?.usedAction != null && ally.readGuard.usedAction === b.enemyActionClock) delete ally.readGuard;
}
export function consumeStatusPreparation(b, actor, status) {
  for (const [key, effect] of Object.entries(b.allies[actor].masterEffects ?? {})) {
    if (effect.statusResist?.uses > 0 && effect.statusResist.statuses.includes(status)) {
      if (--effect.statusResist.uses <= 0) delete b.allies[actor].masterEffects[key];
    }
  }
}
export function clearDefeatedTacticalTargets(b) {
  for (const ally of b.allies) {
    if (ally.mark && !(b.enemies[ally.mark.target]?.hp > 0)) { delete ally.mark; ally.pursuit = 0; }
    for (const [key, effect] of Object.entries(ally.masterEffects ?? {})) {
      const target = (effect.nextTargetDamage ?? effect.nextMarkedIgnore ?? effect.markedPartyDamage)?.target;
      if (target != null && !(b.enemies[target]?.hp > 0)) delete ally.masterEffects[key];
    }
    for (const key of ['duel', 'distance']) if (ally[key] && !(b.enemies[ally[key].target]?.hp > 0)) delete ally[key];
    if (ally.masterCounter?.target != null && !(b.enemies[ally.masterCounter.target]?.hp > 0)) delete ally.masterCounter;
    for (const [key,effect] of Object.entries(ally.masterEffects??{})) if (effect.targetCrit && !(b.enemies[effect.targetCrit.target]?.hp>0)) delete ally.masterEffects[key];
  }
}
export function resetTacticalState(ally) {
  for (const key of ['stance', 'duel', 'distance', 'tacticsTarget', 'tacticsNextSpeed', 'soulMark', 'soulGhost', 'soulAim', 'soulPrevious', 'readGuard', 'clones', 'substitute', 'breathReady',
    'previousSelfRecovery', 'cloneDefense', 'cloneEnemySnapshot', 'mark', 'pursuit', 'jump', 'landingReady', 'previousPreparation', 'previousLanding']) delete ally[key];
  ally.prayer = 0;
  // 決着の余裕の一戦1回フラグは、蘇生しても戻さない。
}
export function duelVictory(data, game, b, actor, enemy, primary) {
  const ally = b.allies[actor], duel = ally?.duel;
  if (!primary || !ally.advancedAction?.executed || !duel || duel.target !== enemy || !(game.party[actor]?.hp > 0) || ally.duelRewardUsed) return 0;
  const rate = ruleNumber(data, game.party[actor], 'duel_victory');
  if (!rate) return 0;
  ally.duelRewardUsed = true;
  return Math.floor(maxHp(data, game.party[actor]) * rate);
}
export function noteDuelHit(game, b, actor, enemy) {
  const duel = activeDuel(game, b, actor);
  if (duel?.target === enemy) duel.wasHit = true;
}
export function grantProtection(data, game, b, actor, target, skill, rule, stats, cm) {
  const formula = data.basicJobRules.protection;
  const base = Math.floor(formula.base + formula.per_level * game.party[actor].lv + formula.stat_scale * stats[rule.stat]);
  const shield = receivedShieldAmount(data, game, b, target, skill.id,
    generatedShieldAmount(data, b, game.party[actor], base * rule.m * cm * (1 + ruleNumber(data, game.party[actor], 'protection_power'))));
  if (!shield) return;
  grantMasterEffect(b, target, skill.id, { shield, values: {}, remaining: rule.turns, source: actor, skillId: skill.id });
}
export function applyTacticalRules(data, game, b, actor, skill, target, cm, action, stats) {
  const ally = b.allies[actor], rules = skill.effect.rules ?? {}, passives = passiveRules(data, game.party[actor]);
  if (rules.stance) {
    const previous = ally.stance;
    const switched = previous && previous.mode !== rules.stance.mode;
    ally.stance = { mode: rules.stance.mode, skillId: skill.id, held: switched || !previous ? 0 : previous.held,
      ...(rules.stance.turns ? {remaining:rules.stance.turns, weaponDamage:(rules.stance.weaponDamage??0)*cm,
        counter:rules.stance.counter?{...rules.stance.counter,m:rules.stance.counter.m*cm}:null}:{}),
      values: Object.fromEntries(Object.entries(rules.stance.values).map(([key, value]) => [key, value * cm])), grantedClock: b.actionClock };
    if (switched) for (const p of passives) if (p.stance_switch && previous.held >= p.stance_switch.minimum_actions) {
      grantMasterEffect(b, actor, p.skill.id, { nextDamage: { tag: 'weapon', rate: p.stance_switch.rate, nextDirect:p.stance_switch.nextDirect }, remaining: p.stance_switch.turns??1, untilDirect:p.stance_switch.nextDirect });
    }
  }
  if (rules.duel) ally.duel = { ...rules.duel, target, remaining: rules.duel.turns, focus: true, wasHit: false, skillId: skill.id, grantedClock: b.actionClock };
  if (rules.distance) ally.distance = { ...rules.distance, target, remaining: rules.distance.turns, skillId: skill.id, grantedClock: b.actionClock };
  if (rules.read_guard) ally.readGuard = { ...rules.read_guard, element: action.element, skillId: skill.id };
  if (rules.after_self_buff) grantMasterEffect(b, actor, skill.id, { values: rules.after_self_buff.values, remaining: rules.after_self_buff.turns });
  if (rules.target_counter && b.enemies[target]?.hp > 0) ally.masterCounter = { ...rules.target_counter, target,
    remaining: rules.target_counter.turns, skillId: skill.id, grantedClock: b.actionClock };
  const living = game.party.flatMap((member, index) => member.hp > 0 && !b.allies[index].statuses.petrify ? [index] : []);
  if (rules.protection) {
    const recipients = skill.kind === 'self_buff' ? [actor] : [target];
    for (const index of recipients) if (living.includes(index)) grantProtection(data, game, b, actor, index, skill, rules.protection, stats, cm);
  }
  if (rules.prayer_shield) {
    const spent = ally.advancedAction?.prayerSpent ?? 0;
    for (const index of living) grantProtection(data, game, b, actor, index, skill, { ...rules.prayer_shield, m: rules.prayer_shield.m * spent }, stats, cm);
  }
  if (rules.guard_party_buff && ally.stance?.mode === 'guard') {
    for (const index of living) grantMasterEffect(b, index, skill.id, { values: Object.fromEntries(Object.entries(rules.guard_party_buff.values).map(([key,value])=>[key,value*cm])),
      remaining: rules.guard_party_buff.turns, source: actor, skillId: skill.id, party: true });
  }
}
function finishTacticalOpportunity(data, game, b, actor, skill, performed, voluntary) {
  const ally = b.allies[actor], state = ally.advancedAction;
  if (ally.stance && (ally.stance.grantedClock !== b.actionClock || !voluntary)){
    ally.stance.held++;
    if(Number.isFinite(ally.stance.remaining)&&--ally.stance.remaining<=0)delete ally.stance;
  }
  for (const key of ['duel', 'distance']) {
    if (ally[key] && (ally[key].grantedClock !== b.actionClock || !voluntary) && --ally[key].remaining <= 0) delete ally[key];
  }
  clearDefeatedTacticalTargets(b);
  if (!(game.party[actor].hp > 0)) { resetTacticalState(ally); return; }
  if (!performed || !state?.executed) return;
  const support = Boolean(skill && skill.kind !== 'attack' && !skill.effect.rules?.stance && state.effectiveSupport);
  const passives = passiveRules(data, game.party[actor]);
  if (support && !skill.isFinal && state.mpPaid > 0 && !skill.effect.rules?.no_prayer_gain) {
    const rule = prayerRule(data, game.party[actor]);
    if (rule) ally.prayer = Math.min(rule.max, prayerStage(data, game, b, actor) + 1);
  }
  for (const p of passives) {
    if (support && p.on_effective_support) grantMasterEffect(b, actor, p.skill.id, { values: { mcut: p.on_effective_support.cut }, remaining: p.on_effective_support.turns });
    if (state.prayerSpent > 0 && p.on_prayer_spend) grantMasterEffect(b, actor, p.skill.id, { values: { res: p.on_prayer_spend.res }, remaining: p.on_prayer_spend.turns });
    if (weaponSkill(skill) && state.elements?.includes('thunder') && p.thunder_next_mp) grantMasterEffect(b, actor, p.skill.id,
      { nextMpSave: { ...p.thunder_next_mp, uses: 1 }, remaining: p.thunder_next_mp.turns });
  }
  if (skill?.effect.rules?.end_duel) delete ally.duel;
  if (ally.duel) ally.duel.wasHit = false;
}

// 追加7〜9職。追撃は独立した自発行動にせず、実ダメージと費用の確定を分ける。
export const reactionSkill = skill => masterTags(skill).some(tag => ['reaction','trap','followup'].includes(tag));
export const directMagic = skill => Boolean(skill && !skill.isFinal && skill.kind === 'attack' && skill.effect?.base === 'mag' && !reactionSkill(skill));
const normalQigong = skill => Boolean(skill && !skill.isFinal && skill.kind === 'attack' && masterTags(skill).includes('qigong') && !reactionSkill(skill));
export const cloneCount = ally => (ally.clones ?? []).filter(clone => clone.remaining > 0).length;
function aCloneSnapshot(b, actor) {
  const snapshot = b.allies[actor].cloneEnemySnapshot;
  return Boolean(snapshot && snapshot.clock === b.enemyActionClock && snapshot.hadClone);
}
export function snapshotCloneDefense(b) {
  for (const ally of b.allies) ally.cloneEnemySnapshot = {clock:b.enemyActionClock,hadClone:cloneCount(ally)>0};
}
export function cloneDefense(b, actor, {single=true,sureHit=false}={}) {
  const ally=b.allies[actor];
  if (ally.cloneDefense && ally.cloneDefense.clock===b.enemyActionClock) return ally.cloneDefense;
  const result={clock:b.enemyActionClock,substitute:false,evasion:0};
  ally.cloneDefense=result;
  if (sureHit) return result;
  if (single && ally.substitute) {
    if (ally.substitute.consumeOnHit && !cloneCount(ally)) { delete ally.substitute; return result; }
    if (ally.substitute.consumeOnHit) {
      ally.clones.shift();
      if(ally.substitute.save)ally.shadowSave=ally.substitute.save;
    }
    result.substitute=true;
    delete ally.substitute;
    return result;
  }
  if (cloneCount(ally) && !ally.clones[0].explicitDefense) {
    const clone=ally.clones.shift();
    result.evasion=Math.max(clone.evasion, ...Object.values(ally.masterEffects??{}).map(effect=>effect.cloneEvasion??0));
  }
  return result;
}
export function specialistAccuracy(b, actor, skill, {reaction=false}={}) {
  return Object.values(b.allies[actor].masterEffects??{}).reduce((sum,effect)=>sum+
    (effect.nextAccuracy&&(effect.nextAccuracy.nextDirect?!reaction&&b.voluntaryActor===actor&&nextDamageMatches(skill,effect.nextAccuracy):weaponSkill(skill))?effect.nextAccuracy.rate:0)
    +(weaponSkill(skill)&&masterTags(skill).includes('gunshot')?(effect.gunAccuracy??0):0),0);
}
export function specialistCrit(b, actor, target, skill, targetHp = null) {
  if (!weaponSkill(skill)) return 0;
  const enemy=b.enemies[target];
  return Object.values(b.allies[actor].masterEffects??{}).reduce((sum,effect)=>sum
    +(effect.targetCrit?.target===target && (targetHp??enemy.hp)<=enemy.maxHp*effect.targetCrit.threshold ? effect.targetCrit.rate : 0)
    +(masterTags(skill).includes('gunshot')?(effect.gunCrit??0):0),0);
}
export function notePrimaryKill(b, actor, enemy, primary) {
  const state=b.allies[actor]?.advancedAction;
  if (primary && state?.executed) (state.primaryKills??=[]).push(enemy);
}
export function recordSelfSupport(b, actor, before, after, skill) {
  const state=b.allies[actor].advancedAction;
  if (!state || !before || skill.kind==='attack') return;
  const old=before[actor],next=after[actor];
  state.selfHealed=next.hp>old.hp;
  state.selfRecovery=state.selfHealed || old.statuses.some(id=>!next.statuses.includes(id));
  state.selfProtection=next.shield>old.shield;
}
export function applySpecialistRules(data, game, b, actor, skill, target, cm) {
  const ally=b.allies[actor],rules=skill.effect.rules??{};
  if (rules.qigong_damage) grantMasterEffect(b,actor,skill.id+':qigong',{
    skillId:skill.id,qigongDamage:rules.qigong_damage.rate*cm,remaining:rules.qigong_damage.turns});
  if (rules.next_target_crit) grantMasterEffect(b,actor,skill.id,{
    skillId:skill.id,targetCrit:{...rules.next_target_crit,target},remaining:rules.next_target_crit.turns});
  if (rules.next_accuracy) grantMasterEffect(b,actor,skill.id+':accuracy',{
    skillId:skill.id,nextAccuracy:{...rules.next_accuracy,rate:rules.next_accuracy.rate*(rules.next_accuracy.nextDirect?cm:1)},
    remaining:rules.next_accuracy.turns??1,untilDirect:rules.next_accuracy.nextDirect});
  if (rules.clones) {
    const rule=rules.clones;
    const clones=rule.replace?[]:(ally.clones??[]);
    for(let n=0;n<rule.count;n++) {
      while(clones.length>=rule.max)clones.shift();
      clones.push({remaining:rule.turns,evasion:rule.evasion,...(rule.explicitDefense?{explicitDefense:true}:{}),skillId:skill.id,level:skill.level??1,grantedClock:b.actionClock});
    }
    ally.clones=clones;
  }
  if (rules.substitute) ally.substitute={skillId:skill.id,expire:rules.substitute.expire,save:rules.substitute.save??0,...(rules.substitute.consume_on_hit?{consumeOnHit:true}:{})};
  if (rules.next_magic_echo) grantMasterEffect(b,actor,skill.id,{
    skillId:skill.id,nextMagicEcho:{m:rules.next_magic_echo.m},remaining:rules.next_magic_echo.turns});
  if (rules.clone_empower) grantMasterEffect(b,actor,skill.id,{
    skillId:skill.id,cloneEvasion:rules.clone_empower.evasion,magicDamage:rules.clone_empower.magic,remaining:rules.clone_empower.turns});
}
function finishSpecialistOpportunity(data, game, b, actor, skill, performed, voluntary) {
  const ally=b.allies[actor],state=ally.advancedAction,member=game.party[actor];
  ally.clones=(ally.clones??[]).filter(clone=>(clone.grantedClock===b.actionClock&&voluntary)||--clone.remaining>0);
  if (!(member.hp>0)) {resetTacticalState(ally);return;}
  if (!voluntary) {delete ally.breathReady;delete ally.previousSelfRecovery;return;}
  if (!performed || !state?.executed) return;
  // 通常攻撃・道具等も、直前の自己回復と整息の「次の行動」を使い切る。
  delete ally.breathReady;
  delete ally.previousSelfRecovery;
  const support=Boolean(skill && skill.kind!=='attack');
  const passives=passiveRules(data,member);
  if (support && state.selfRecovery) ally.previousSelfRecovery=true;
  for(const p of passives) {
    if (support && !skill.isFinal && p.breath_cycle && (state.selfRecovery||state.selfProtection))
      ally.breathReady={rate:p.breath_cycle.rate,skillId:p.skill.id,level:p.skill.level??1};
    if (support && !skill.isFinal && ['heal','heal_all'].includes(skill.kind) && state.selfHealed && p.on_self_heal)
      grantMasterEffect(b,actor,p.skill.id,{values:{res:p.on_self_heal.res},remaining:p.on_self_heal.turns});
    if (!skill?.isFinal && state.primaryKills?.length && p.on_primary_kill && ally.primaryKillRound!==b.round) {
      ally.primaryKillRound=b.round;
      grantMasterEffect(b,actor,p.skill.id,{skillId:p.skill.id,nextMpSave:{...p.on_primary_kill,uses:1},remaining:p.on_primary_kill.turns});
    }
    if (skill && !skill.isFinal && state.cloneSpent && p.on_clone_spend)
      grantMasterEffect(b,actor,p.skill.id,{values:{eva:p.on_clone_spend.evasion},remaining:p.on_clone_spend.turns});
  }
  for(const [key,effect] of Object.entries(ally.masterEffects??{})) {
    if (effect.grantedClock===b.actionClock)continue;
    if (effect.nextAccuracy && weaponSkill(skill)) delete ally.masterEffects[key];
    if (effect.targetCrit && weaponSkill(skill) && state.weaponTargets?.includes(effect.targetCrit.target)) delete ally.masterEffects[key];
  }
}

// 追加10〜12職。標的・次回準備・跳躍はJSONだけで途中保存できる。
export function targetStatDown(enemy) {
  const stats = ['str','mag','def','res','spd','luk'];
  return Boolean(enemy && (stats.some(key => enemy.debuffs?.[key]?.[0] > 0)
    || enemy.debuffs?.abilityDown?.[0] > 0
    || Object.values(enemy.masterDebuffs ?? {}).some(effect => stats.includes(effect.stat) && effect.value > 0 && effect.turns > 0)));
}
export const pursuitRule = (data, member) => passiveRules(data, member).find(rule => rule.pursuit)?.pursuit;
export function activeMark(game, b, actor) {
  const mark = b.allies[actor]?.mark;
  return game.party[actor]?.hp > 0 && mark?.remaining > 0 && b.enemies[mark.target]?.hp > 0 ? mark : null;
}
export function pursuitStage(data, game, b, actor) {
  const rule = pursuitRule(data, game.party[actor]);
  return rule && activeMark(game,b,actor) ? Math.max(0,Math.min(rule.max,Number(b.allies[actor].pursuit)||0)) : 0;
}
export function preparePursuitAttack(data, game, b, actor, targets) {
  const ally=b.allies[actor],mark=activeMark(game,b,actor);
  if (mark && targets.some(target=>target!==mark.target)) {
    ally.pursuit=0;
    if (ally.advancedAction) { ally.advancedAction.startPursuit=0; ally.advancedAction.pursuitSpent=0; }
  }
}
function pursuitJumpDamage(data, game, b, actor, target, skill) {
  const ally=b.allies[actor],state=ally.advancedAction,rules=skill?.effect?.rules??{};
  let rate=0;
  const marked=activeMark(game,b,actor)?.target===target;
  if (marked) {
    rate+=rules.own_mark_damage??0;
    if (rules.spend_pursuit) rate+=(state?.pursuitSpent??0)*rules.spend_pursuit;
    else if (weaponSkill(skill)) rate+=(state?.startPursuit??pursuitStage(data,game,b,actor))*(pursuitRule(data,game.party[actor])?.damage??0);
  }
  if (state?.previousPreparation) rate+=rules.previous_preparation_damage??0;
  if (state?.previousLanding) rate+=rules.previous_landing_damage??0;
  for (const effect of Object.values(ally.masterEffects??{})) {
    if (weaponSkill(skill) && effect.nextTargetDamage?.target===target
      && effect.nextTargetDamage.statuses.some(id=>b.enemies[target].statuses[id])) rate+=effect.nextTargetDamage.rate;
    if (!skill?.isFinal && !reactionSkill(skill) && effect.markedPartyDamage?.target===target) rate+=effect.markedPartyDamage.rate;
  }
  return rate;
}
export function pursuitAccuracy(data, game, b, actor, target, skill) {
  if (!weaponSkill(skill) || activeMark(game,b,actor)?.target!==target) return 0;
  const stage=b.allies[actor].advancedAction?.startPursuit??pursuitStage(data,game,b,actor);
  return passiveRules(data,game.party[actor]).reduce((sum,rule)=>sum
    +(rule.marked_accuracy && stage>=rule.marked_accuracy.threshold ? rule.marked_accuracy.rate : 0),0);
}
export function conditionalTargetCrit(data, game, b, actor, target, skill) {
  const member = game.party[actor];
  const bonus = (!skill || skill.effect?.base==='weapon') && targetStatDown(b.enemies[target])
    ? ruleNumber(data,member,'target_stat_down_crit') : 0;
  if (!usesSkillRefresh(data, member)) return bonus;
  return bonus + passiveRules(data, member).reduce((sum, rule) => sum + (rule.condition_target_crit ?? [])
    .filter(condition => masterCondition(data, game, b, actor, target, condition, skill))
    .reduce((rate, condition) => rate + condition.rate, 0), 0);
}
export function pursuitDefIgnore(b, actor, target, skill) {
  let rate=0;
  const mark=b.allies[actor].mark;
  if (weaponSkill(skill)) for (const effect of Object.values(b.allies[actor].masterEffects??{})) {
    if (effect.nextMarkedIgnore && mark?.remaining>0 && mark.target===target && b.enemies[target].hp>0) rate+=effect.nextMarkedIgnore.rate;
  }
  if (b.enemies[target].types?.includes(skill?.effect.rules?.type_def_ignore?.type)) rate+=skill.effect.rules.type_def_ignore.rate;
  return rate;
}
export function pursuitStatusBonus(data, game, b, actor, target, status) {
  const state=b.allies[actor].advancedAction;
  if (!state?.executed || !state.normalActive || activeMark(game,b,actor)?.target!==target) return 0;
  return passiveRules(data,game.party[actor]).reduce((sum,rule)=>sum
    +(rule.marked_status?.status===status && state.startPursuit>=rule.marked_status.minimum ? rule.marked_status.rate : 0),0);
}
export function recordPrimaryHits(b, actor, hits) {
  const state=b.allies[actor].advancedAction;
  if (state?.executed) state.primaryDamageTargets=[...new Set(hits.filter(hit=>hit.damage>0).map(hit=>hit.target))];
}
export function preparationSnapshot(ally) {
  const fields=['nextDamage','nextMpSave','nextAccuracy','targetCrit','nextTargetDamage','nextMarkedIgnore','nextJumpDamage'];
  return Object.fromEntries(Object.entries(ally.masterEffects??{}).flatMap(([key,effect])=>{
    const values=Object.fromEntries(fields.filter(field=>effect[field]).map(field=>[field,effect[field]]));
    return Object.keys(values).length ? [[key,JSON.stringify(values)]] : [];
  }));
}
export function recordPreparation(b, actor, skill, before) {
  if (!skill || skill.isFinal || skill.kind==='attack' || masterTags(skill).includes('attack_prepare')) return;
  const after=preparationSnapshot(b.allies[actor]);
  b.allies[actor].advancedAction.selfPreparation=Object.keys(after).some(key=>{
    const source=b.allies[actor].masterEffects[key].skillId??key;
    return (source===skill.id || source.startsWith(skill.id+':')) && after[key]!==before[key];
  });
}
export function applyPursuitJumpRules(data, game, b, actor, skill, target, cm, action={}) {
  const ally=b.allies[actor],rules=skill.effect.rules??{};
  const setMark=(enemy,turns)=>{
    if (!(b.enemies[enemy]?.hp>0)) return;
    ally.mark={target:enemy,remaining:turns,source:actor,skillId:skill.id,level:skill.level??1,grantedClock:b.actionClock};
    ally.pursuit=0;
  };
  if (rules.mark) setMark(target,rules.mark.turns);
  if (rules.move_mark) {
    const carry=Math.min(pursuitStage(data,game,b,actor),rules.move_mark.carry);
    setMark(target,rules.move_mark.turns);
    ally.pursuit=carry;
  }
  if (rules.after_mark) setMark(target,rules.after_mark.turns);
  if (rules.next_target_damage) grantMasterEffect(b,actor,skill.id,{skillId:skill.id,
    nextTargetDamage:{...rules.next_target_damage,rate:rules.next_target_damage.rate*cm,target},remaining:rules.next_target_damage.turns});
  if (rules.next_marked_ignore) grantMasterEffect(b,actor,skill.id,{skillId:skill.id,
    nextMarkedIgnore:{rate:rules.next_marked_ignore.rate*cm},remaining:rules.next_marked_ignore.turns});
  if (rules.next_jump_damage) grantMasterEffect(b,actor,skill.id,{skillId:skill.id,
    nextJumpDamage:{rate:rules.next_jump_damage.rate*cm},remaining:rules.next_jump_damage.turns});
  if (rules.marked_party_damage) for (const [index,member] of game.party.entries()) if (member.hp>0 && !b.allies[index].statuses.petrify) {
    grantMasterEffect(b,index,skill.id,{skillId:skill.id,source:actor,party:true,
      markedPartyDamage:{target:activeMark(game,b,actor).target,rate:rules.marked_party_damage.rate*cm},remaining:rules.marked_party_damage.turns});
  }
  if (rules.after_self_shield) grantMasterEffect(b,actor,skill.id,{skillId:skill.id,
    shield:receivedShieldAmount(data,game,b,actor,skill.id,generatedShieldAmount(data,b,game.party[actor],maxHp(data,game.party[actor])*rules.after_self_shield.hp_fraction*cm)),remaining:rules.after_self_shield.turns});
  if (rules.prepare_next_jump) grantMasterEffect(b,actor,'disciplineJumpPreparation',{
    nextJumpMultiplier:1+(rules.prepare_next_jump-1)*cm,remaining:1});
  if (rules.jump) {
    let boost=0;
    const preparation=ally.masterEffects?.disciplineJumpPreparation?.nextJumpMultiplier;
    if (preparation) delete ally.masterEffects.disciplineJumpPreparation;
    for (const [key,effect] of Object.entries(ally.masterEffects??{})) if (effect.nextJumpDamage) {
      boost+=effect.nextJumpDamage.rate; delete ally.masterEffects[key];
    }
    const landing={...skill,mp:0,kind:'attack',elements:[rules.jump.element],effect:{...skill.effect,
      base:'weapon',m:rules.jump.m*(skill.isFinal?1:(preparation??1)),element:rules.jump.element,tgt:'single',jump_landing:true,
      tags:['active','physical','weapon'],rules:rules.jump.cut?{discipline_landing_cut:{rate:rules.jump.cut,turns:rules.jump.turns}}:{}}};
    delete landing.effect.levels;
    ally.jump={skill:landing,target,source:actor,level:skill.level??1,cm,boost,mpPaid:ally.advancedAction.mpPaid};
  }
}
export const isAirborne=(b,actor)=>Boolean(b.allies[actor]?.jump);
export function landingAction(b, actor) {
  const ally=b.allies[actor],jump=ally.landingReady;
  if (!jump) return null;
  // 着地は単体攻撃。選択画面と再開後の実行で同じ挑発先を使う。
  const taunt=ally.statuses?.taunt;
  const forced=taunt ? tauntTarget(b,taunt) : null;
  const target=forced ?? (b.enemies[jump.target]?.hp>0?jump.target:b.enemies.findIndex(enemy=>enemy.hp>0));
  return target<0?null:{type:'landing',skillId:jump.skill.id,target};
}
function finishPursuitJumpOpportunity(data, game, b, actor, skill, performed) {
  const ally=b.allies[actor],state=ally.advancedAction;
  if (!(game.party[actor].hp>0)) {resetTacticalState(ally);return;}
  if (ally.mark && (ally.mark.grantedClock!==b.actionClock || !performed) && --ally.mark.remaining<=0) {delete ally.mark;ally.pursuit=0;}
  if (!performed || !state?.executed) {
    delete ally.previousPreparation; delete ally.previousLanding; delete ally.jump; delete ally.landingReady; return;
  }
  ally.previousPreparation=Boolean(state.selfPreparation);
  ally.previousLanding=Boolean(skill?.effect.jump_landing);
  const targets=state.primaryDamageTargets??[];
  if (weaponSkill(skill)) {
    const mark=activeMark(game,b,actor);
    if (mark && !skill.effect.rules?.no_pursuit_gain && targets.includes(mark.target) && pursuitRule(data,game.party[actor]))
      ally.pursuit=Math.min(pursuitRule(data,game.party[actor]).max,(ally.pursuit??0)+1);
    for (const p of passiveRules(data,game.party[actor])) {
      if (p.after_status_weapon && targets.some(target=>state.statusAtStart[target]))
        grantMasterEffect(b,actor,p.skill.id,{skillId:p.skill.id,values:{eva:p.after_status_weapon.evasion},remaining:p.after_status_weapon.turns});
      if (p.after_landing && skill.effect.jump_landing && targets.length)
        grantMasterEffect(b,actor,p.skill.id,{skillId:p.skill.id,values:p.after_landing.values,remaining:p.after_landing.turns});
    }
    for (const [key,effect] of Object.entries(ally.masterEffects??{})) {
      if (effect.grantedClock===b.actionClock) continue;
      const target=effect.nextMarkedIgnore ? state.markTarget : effect.nextTargetDamage?.target;
      if (target!=null && state.weaponTargets?.includes(target)) delete ally.masterEffects[key];
    }
  }
  if (skill?.effect.rules?.end_mark) {delete ally.mark;ally.pursuit=0;}
}
