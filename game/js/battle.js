import {applyStar13RouteBalance} from './star13-route-balance.js';
import {priorStrongEnemyStep10} from './strong-enemy-balance-step10.js';
import {strongExpansionRoundStart,strongExpansionEndRound,strongExpansionDamageFactor,strongExpansionOnHit,strongExpansionOptions,strongExpansionPrepared,strongExpansionPerformed,strongExpansionNoticeTransitions} from './strong-enemy-expansion-combat.js';
import {extraCStatusResult,extraCGravityResult,extraCBarrierSetup,extraCBarrierBroken} from './enemy-redesign-boss-extra-c.js?v=enemy-redesign-runtime-3';
import {extraDChargeReady} from './enemy-redesign-boss-extra-d.js?v=enemy-redesign-runtime-3';
import {extraBChargeSkillAllowed,extraBStatusApplied,extraBConditionalPower} from './enemy-redesign-boss-extra-b.js?v=enemy-redesign-runtime-3';
import {extraAChargeReady,extraAEndRound} from './enemy-redesign-boss-extra-a.js?v=enemy-redesign-runtime-3';
import {individualExtraPolicy,beginIndividualExtraOpportunity,recordIndividualExtraPlayerSkill,
  recordIndividualExtraPlayerHit,individualExtraStatBonus,recordIndividualExtraStatus,
  recordIndividualExtraEnemySkill,recordIndividualExtraEnemyHit,recordIndividualExtraPredationMark} from './enemy-redesign-individual-extra.js?v=enemy-redesign-runtime-3';
import {bossChoicePolicy,individualChoicePolicy,recordBossChoice,recordRedesignEnemyHit,recordRedesignPlayerHit,
 finishBossChoice,bossIncomingDefenseRate,bossRecordDirectPlayerHit,finishBossPlayerAction,invalidateBossOpportunity,bossChargeResolutionSkill,bossRecordEnemyTargets,bossRecordAllyRecovery,bossChargeResolutionTargets,bossFirstSlotCharge,recordBossEnemyStatus,reconcileBossStatusEnds,bossChainTargets} from './enemy-redesign-bosses.js?v=enemy-redesign-runtime-3';
import {initEnemySpecial,specialCanQueue,specialRoundStart,specialBeforeEnemyTurn,specialBeforeHit,specialOnHpLoss,settleEnemySpecials,
  specialActionChoice,performEnemySpecial,cancelEnemySpecialPending,
  specialDamageAffinity,classifyEnemyDamage,settleEnemyAbsorption,accumulateEnemyReflection,flushEnemyReflection,
  ensureSpecialAttackPath,specialStealable,specialRewardEnemies,specialSkillAvailable,specialSkillVariant,specialSkillPerformed,specialCoverFor,endSpecialCover,markSpecialParry,markSpecialDamageSeen,specialChargeResolved} from './enemy-redesign-special.js?v=monster-disclosure-1';
import {initEnemyPassives,passiveStat,passiveBeforeRound,passiveBeforeEnemyAction,passiveAttackMultiplier,
  passiveEnemyAttackHit,passiveDamageFactor,passiveLimitLethal,passiveTrackHit,passiveEndAction,
  passiveBeforeStatusChance,passiveStatusAttempted,passiveStatusApplied,passiveStatusEnded,
  passiveCoverTarget,passiveCoverFactor,passiveEnemyPriority,passiveAfterEnemySkill,passiveEnemyEvaded,passiveExtraSlot,passiveEnemySkillAllowed,passiveForcedChoice,passiveEnemyActionBlocked,passiveEnemySkillVariant,passiveEnemyTarget,passiveEndRound,passiveActionCount,passiveSlotSkill} from './enemy-redesign-passives.js?v=enemy-redesign-runtime-3';
import {applyEnemyProfile} from './enemy-profile-v1.js';
import { enemyAccuracy } from './enemy-accuracy-v6.js';
import { enemySkillHitBonus, enemyAttackMissRates } from './enemy-skill-accuracy.js';
import { effectiveEvasion, sweepMultiplier, weaponAccuracy } from './weapon-combat-v6.js';
import { magicStoneBattleLoadouts, startMagicStoneRoot, magicStoneDirectRoot, convertMagicStoneParts,
  stoneComponentBonus, stoneAccuracy, recordStoneLock, stonePenetration, stoneCritical, stoneLimitedDamage, rootStoneValue, loadoutStoneValue, stoneProcAttempts, takeMatchingProcRate, combineStoneStatusRate, DOT_IDS } from './magic-stone-combat.js';
import { magicStoneCatalog } from './magic-stone-catalog.js';
import {isFixedEquipmentGear} from './fixed-equipment.js?v=fixed-equipment-v1';
import {bossEffect,bossPassiveEffects,snapshotBossTarget,bossAttackBonus,bossIncomingCut,bossMpSave,bossHealingBonus} from './boss-equipment-effects.js';
import {fixedBattleWeaponType,FIXED_BATTLE_WEAPON_RULES,usesFixedEquipment,fixedLoadout,isFixedPersonalDirect,fixedDirectDamageBonus,fixedIncomingDamageMultiplier,fixedRoundRestoration,spendFixedPhoenix} from './fixed-equipment-combat.js?v=fixed-equipment-combat-v1';
import { delayOpeningEscape, rareHit, rareTurn, rareDefeat } from './rare-species.js';
import { rareRewards } from './rare-rewards.js?v=collection-xp-d-1';
import {design,skillKey as f2,weaponProfile,proficiency,arrowBonus} from './f2.js';
import {dropRefreshRole} from './drop-refresh.js?v=collection-xp-d-1';
import { machine as machineBase, puppetGuard, ghostPower } from './job-effect-values.js';
import { usesGearGap, weaponStarFactor, armorStarFactor } from './early-encounter-balance.js';
import { statusValueFor, statusBaseRateFor, statusRateCap, enemyStatusDuration, BURN_STR_DOWN, BIND_SPD_DOWN, tauntTarget, reassessEnemyProfile, playerAuthoredRate, STATUS_URGENCY } from './status-balance.js';
import { equippedUltimateIds } from './ultimate-slots.js?v=ultimate-rarity-2';
import { playerSupportSnapshot, playerSupport, guardForAnswer, activeCommandGuard, skillRoundThrough, roundState, putMasterDebuff, putRoundArray, expireRoundEntries, expireRoundArrays } from './player-support-rules.js?v=player-support-1';
import { playerReactionSnapshot, playerReactions, reactionActorAvailable, canPlayerCover, recordPlayerCover, canPlayerCounter, recordPlayerCounter, prepareReactionRound } from './player-reaction-rules.js';
import { distributeEnemyActions, enemyActionCount } from './enemy-action-order.js';
import { levelBand } from './encounter-stat-preview.js?v=enemy-redesign-runtime-3';
import { levelBasedEnemyXp, usesLevelBasedExpeditionXp, collectionExpeditionXpRate } from './expedition-experience.js?v=collection-xp-d-1';
import { alchemyEffect, putAlchemyEffect, tickAlchemyEffects, offensiveIncenseMultiplier, OFFENSIVE_INCENSE } from './alchemy-v2.js?v=step9-save-1';
import {
  arcanaCureStatus, curedBy, isGeneralAilment, danceCureIds, encourageCureIds, mysticCureStatus, universalCureStatus,
  currentPureCure, cureRecipientBlock, skillCuresPetrify,
} from './skill-cure-targets.js';
import {legendFirst,legendValue,legendTarget,legendTargetBlock,legendBlock,firstLegendMpSave,firstLegendMpCost,
  legendDamage,legendFinish,legendOnCover,runLegendFirst} from './legend-first-skill-refresh.js?v=collection-xp-d-1';
import {industryRule,industryMachine,repairable,industryGuardActive,industryTargetBlock,transformIndustry,industryDamage,industryPart,industryPartyDamage,industryPartyAccuracy,resolveIndustrySupport,industryAffinity,finishIndustryEnemy} from './industry-skill-refresh.js?v=player-support-1-skill-fixed-1';
import {soulCondition,soulSkillMultiplier,soulOutgoingBonus,beginSoulAction,finishSoulEnemy,grantSoul,canGhostStrike} from './soul-skill-refresh.js';
import {horizonRule,horizonChoices,horizonTarget,horizonBlock,horizonTargetBlock,horizonAtRound,horizonAtAlly,
  horizonThrift,horizonPartyMpSave,horizonMpSave,horizonOpportunityDone,horizonAttackBonus,runHorizon} from './horizon-skill-refresh.js?v=collection-xp-d-1';
import {tacticsOffense,tacticsCut,tacticsEvasion,tacticsEvadeCounter,consumeTacticsGuard,tacticsAttackSpent,consumeTacticsHeal,finishTacticsEnemy} from './tactics-skill-refresh.js';
import { applySupportSkill, supportElementAffinity, supportElementPart, supportEntry, supportFieldResist,
  supportMpRate, supportPrevented, supportRule, supportSkillBlock, supportSkillPower, supportStatusRate,
  supportTargetBlock } from './support-skill-refresh.js?v=collection-xp-d-1';
import { battleMpBudgetActive, deliverBattleMp, generationBudgetBlock } from './battle-mp-budget.js';
import { refreshSkillAvailable, usesSkillRefresh } from './skill-refresh.js';
import { applyGardenSkill, gardenBeast, gardenBlock, gardenMaxHp, gardenRule, gardenTargetKind, gardenValue, usefulGardenTarget } from './garden-skill-refresh.js?v=player-support-1-skill-fixed-1';
import { applySovereignSupport, sovereignRule, sovereignTarget, sovereignValue, sovereignMax, sovereignEffects, sovereignSupportBlock, sovereignMagicAction, sovereignMagic, sovereignWeapon } from './sovereign-skill-refresh.js?v=retired-runtime-1';
import { activeDevice, applyStagecraft, directStagecraftAttack, stagecraftBlock, stagecraftRoll, stagecraftRule, stagecraftTarget, stagecraftTargetBlock, stagecraftValue } from './stagecraft-skill-refresh.js?v=player-reactions-1';
import { readCombatFormula, normalizeAttackElements, weaponSkillElements, weaponSkillShares, affinityAverage, splitAffinityLabel, splitDamage, isPhysicalElement, defenseFactor, referenceEquipment, attackReference } from './combat-formula.js';
import { activeOnHitStacking, combinedNormalBleed, normalOnHitRates, ON_HIT_STACKING_GENERATION } from './on-hit-status.js?v=status-after-mnd-1';
import { definitionForInstance, individualWeaponRules, weaponCategoryTraits } from './individual-equipment.js?v=gear12-1';
import { affixBattleV2, affixBattleLimit, equipmentRate, cappedEquipmentRate, generatedShieldAmount, receivedSpellHealing } from './affix-combat-v2.js?v=collection-xp-d-1';
import { affixV4Active, AFFIX_V4_STACK_LIMITS, isAffixV4Gear, memberHasAffixV4, rollSkillProcV4 } from './affix-design-v4.js';
import { AFFIX_V2, randomOnHitCandidate } from './affix-rulebook-v2.js?v=alchemy-loot-1';
import { DEX_COMBAT, usesMndHealing, battleCombatGeneration, memberCombatGeneration, normalizedFleeBase, stagedWeaponBalance, weaponAbilityContribution } from './combat-rulebook.js?v=mnd-healing-1';
import { skillEquipmentBlock } from './skill-equipment.js?v=shield-skills-1';
import { equipmentTier } from './equipment-scaling.js?v=rarity-release-1';
import { savedPrefixReward, activeRewardProfile, fixedBattleRewards, monsterStealIds, snapshotRewardProfile } from './monster-rewards.js?v=step9-debug-cleanup-1';
import { redesignChoices, redesignCoverFor, chargeForbidden, conditionalPower, advanceRedesignPhase, recordOrdinarySkill } from './enemy-actions-v2.js?v=enemy-redesign-runtime-3';
import { enemySkillAllowed, enemyHealTarget, enemySkillChoices, spendEnemySkill, enemyBuffTarget } from './monster-skills.js?v=enemy-skills-1';
// 戦闘：行動順・通常攻撃とスキル・1行動ごとに1問・属性・状態異常・道具・逃げる。
//
// - 戦闘の状態（battle）はすべて JSON にできる形で持つ。乱数も battle.rng に入れておくので、
//   セーブ（save.js の setBattle）から読み直すと同じ結果になる（読み込み直しで結果を変えられない）。
// - 味方の HP・MP は game.party の各キャラが持つ（戦闘のあとも続くため）。戦闘だけの状態異常・強化は battle.allies が持つ。
// - 1行動の流れ：nextTurn() → 味方の番なら actionOptions() で選べる行動を出す → setPending() で行動と問題を保存
//   → 答えたら resolvePending(正解か) → また nextTurn()
//
// 式・効果の上限は data/balance.json から読む。BATTLE_FORMULAS は旧データ向けの既定値。
import { evaluate } from './expr.js?v=skill-growth-2';
import { trioItems, trioResourceChoices, trioModeChoices, trioBlock, trioTargetBlock, apothecaryEffectTargetBlock, apothecaryEffectTargets, clearTrio, finishTrioOpportunity, runTrio } from './trio-combat.js?v=collection-xp-d-1';
import { natureResources, natureBlock, natureTargetBlock, natureMpSave, natureEvasion, natureIncomingCut,
  natureAttackBonus, clearNature, finishNature, runNature } from './nature-combat.js?v=collection-xp-d-1';
import { legendaryTarget, legendaryBlock, legendaryTargetBlock, legendaryMpSave, legendaryAttackBonus, legendaryAccuracy,
 legendaryAttackUsed, legendaryIncomingCut, legendaryElementCut, legendaryAfterDamage, legendaryOnCover, legendaryOnHit,
 clearLegendary, finishLegendaryOpportunity, runLegendary } from './legendary-combat.js?v=collection-xp-d-1';
import {finalTarget,finalBlock,finalTargetBlock,finalMpSave,finalDamageMultiplier,finalIncomingCut,finalBeforeFatal,
 finalOnKO,finalOnHit,finalOnCover,clearFinal,finishFinalOpportunity,runFinal} from './legendary-final-combat.js?v=collection-xp-d-1';
import { civicItems, civicBlock, civicTargetBlock, clearCivic, finishCivicOpportunity, finishCivicEnemy,
  civicIncomingCut, civicAttackBonus, civicOnHit, runCivic } from './civic-combat.js?v=collection-xp-d-1';
import { weaponHands } from './dual-wield.js?v=dual-wield-1';
import { computeStats, mndHealingBase, equipmentHealingBonus, dexWeaponReference, commonWeaponSupport, gearDef, weaponPower, spellPower, scytheSpellPower, attackSpellPower, maxHp, maxMp, gearEffects, affixSum, memberCanAct, offhandWeapon } from './character.js?v=collection-xp-d-1';
import { actionSkills, ultimateSkills, memberMods, effectiveSkill } from './growth.js?v=collection-xp-d-1';
import { monsterUnlocks } from './monster-catalog.js?v=enemy-category-icons-1';
import { encounterMonsters, learnMonsterHp, learnMonsterElements, learnMonsterStates, hitEffectiveness, knownMonsterAffinities, learnMonsterAction, learnMonsterPassive, enemyAffinityDiscovery } from './monster-knowledge.js?v=enemy-redesign-runtime-1';
import { masterTags, weaponSkill, songSkill, passiveRules, ruleNumber, matchesTag,
  masterRegenAmount, applySongFinale, scopeMatches, masterCondition, grantProtection, masterDamageBonus, masterCritBonus, masterEvasionBonus, masterCutBonus, grantMasterEffect, masterBuff, masterMpSave,
  masterHealingBonus, masterStatusResist, masterStatusMultiplier, beginMasterAction, startMasterOpportunity, finishMasterOpportunity, finishMasterRoundEffects,
  masterCoverTarget, onMasterCover, hpPayment, spendHpPayment, ownedBlessing, advancedSkillBlock, advancedTargetBlock, payAdvancedCosts,
  masterShieldRoom, receivedShieldAmount, LIFE_BARRIER, receivedMealHealing, grantBlessing, absorbMasterShields, resolveBrokenBlessings,
  tacticalDefIgnore, prepareDuelAttack, targetedEvasion, readGuardCut, finishReadGuards,
  consumeStatusPreparation, clearDefeatedTacticalTargets, resetTacticalState, duelVictory, noteDuelHit, applyTacticalRules,
  directMagic, cloneCount, snapshotCloneDefense, cloneDefense, specialistAccuracy, specialistCrit,
  notePrimaryKill, recordSelfSupport, applySpecialistRules,
  activeMark, preparePursuitAttack, pursuitAccuracy, conditionalTargetCrit, pursuitDefIgnore, pursuitStatusBonus,
  recordPrimaryHits, preparationSnapshot, recordPreparation, applyPursuitJumpRules, isAirborne, landingAction,
  applyFirearmSeaArcaneRules, activeField, ownCurseMark } from './job-combat.js?v=collection-xp-d-1';

/** balance.json にまだ式がないもの（sim と同じ） */
export const BATTLE_FORMULAS = Object.freeze({
  enemy_def: '(6 + 3.2*Lv) * def_mul',
  enemy_res: '(6 + 3.2*Lv) * res_mul',
  // 味方の攻撃：(能力値 + 武器の攻撃力) × 倍率 × 属性 × 100/(100 + 防御) × 会心 × 乱数
  ally_damage: 'atk * em * 100 / (100 + max(0, df)) * crit * r',
  enemy_damage: 'atk * 1.62 * 100 / (100 + df) * r',
  heal: '(MAG + wpow) * m * heal_mul',
  fixed_damage: 'baseDamage * em * 100 / (100 + RES * 0.3)',
  flee: 'max(0.10, min(0.95, 0.5 + spd_diff*0.01 + luk*0.002 + lv_diff*0.02))',
  xp_per_enemy: '6 + 3.2*enemyLv',
  overlevel: 'max(0, 1 - 0.25 * max(0, (Lv - enemyLv) - 1))',
  boss_xp_mul: 5,
  ally_rand: [0.95, 1.05],
  enemy_rand: [0.9, 1.1],
  turn_rand: [0.9, 1.1],
  taunt_weight: 4,
  boss_status_mul: 0.75, // 毒・出血・弱体化をボス攻略にも使えるようにする
  boss_taunt_mul: 0.90, // 挑発は行動を封じず、タンクに攻撃を誘導する
  boss_control_mul: 0.45,
  boss_dot_mul: 0.65,
  boss_status_immune: ['petrify', 'doom'],
  dot_tick_cap: 0.12,
  dot_power_cap: 1,
  status_rate_cap: 0.95,
  crit_cap: 0.85,
  crit_multiplier_cap: 3,
  evasion_cap: 0.6,
  status_resist_cap: 1,
  damage_cut_cap: 0.7,
  element_resist_cap: 0.8,
  minimum_damage_share: 0.08,
  debuff_cap: 0.5,
  lifesteal_rate_cap: 0.25,
  lifesteal_action_cap: 0.1,
  on_hit_mp_cap: 0.05,
  extra_hit_cap: 0.4,
  counter_affix_cap: 0.35,
  counter_power: 0.75,
  status_damage_cap: 0.6,
  first_hit_cap: 0.5,
  normal_skill_cap: 0.4,
  evade_counter_cap: 0.35,
  evade_counter_power: 0.65,
  critical_mp_cap: 0.05,
  bonus_mp_action_cap: 0.05,
  attack_heal_rate_cap: 0.2,
  attack_heal_action_cap: 0.08,
  overheal_shield_rate_cap: 0.6,
  overheal_shield_hp_cap: 0.2,
  overheal_shield_turns: 2,
  imbue_mul: 1.1,
  confused_self_hit: 0.5,
  max_rounds: 30,
});

/** 武器種ごとの特性は data/weapon_types.csv の traits_json に集約する。 */
const battleWeaponType = (data,gear) => gear ? fixedBattleWeaponType(data,gear,data.weaponTypes.get(gearDef(data,gear).kind)) : null;
const weaponTraits = (data, gear, subject) => weaponCategoryTraits(data, battleWeaponType(data,gear), subject);
const equippedSpecials = (data,member) => usesFixedEquipment(member)?fixedLoadout(data,member).specials:[];

/** スキルの st にある名前で、status_effects.csv にないもの（sim と同じ扱い） */
// Keep legacy intrinsic lookup semantics. V2 always resolves the same final instance values as the field UI.
const battleAffix = (data, member, key, includeFixed = null) => affixSum(member,key,data,{includeFixed:includeFixed != null});
// Sum pieces per species, then use only the best match for a hybrid attacker.
function speciesDamageFactor(data, member, enemy) {
  let best = 0;
  for (const type of enemy.types ?? []) {
    const key = 'TYPE_RES:' + type;
    const rule = data.affixV2?.registry.get(key);
    if (rule) best = Math.max(best, Math.min(memberHasAffixV4(member)?AFFIX_V4_STACK_LIMITS.TYPE_RES:rule.cap, battleAffix(data, member, key)));
  }
  return 1 - best / 100;
}

const battleGearEffects = (data, member, gear) => gearEffects(gear,
  gear.effectSchema === AFFIX_V2 ? definitionForInstance(data,gear) : null, data, member);

// V4 random on-hit rows belong exclusively to direct skill attacks. A
// named weapon's authored fixed on-hit effect and native traits remain intact.
function normalAttackGearEffects(data,member,gear) {
  const effects=battleGearEffects(data,member,gear);
  if(isAffixV4Gear(gear))for(const [key,value] of Object.entries(gear.affixes??{})){
    if(!key.startsWith('STATUS_ON_HIT:'))continue;
    effects[key]=(effects[key]??0)-value;
    if(!(effects[key]>0))delete effects[key];
  }
  return effects;
}

const ENEMY_ABILITY_KEYS = ['str', 'mag', 'def', 'res', 'spd'];
const DEX_PLAYER_ABILITY_KEYS = ['str', 'dex', 'mag', 'def', 'res', 'spd'];
const playerAbilityKeys = (data, b) => {
  const keys = battleCombatGeneration(data, b) === DEX_COMBAT ? DEX_PLAYER_ABILITY_KEYS : ENEMY_ABILITY_KEYS;
  return usesMndHealing(data, b) ? [...keys, 'mnd'] : keys;
};
const OLD_DOWN_RATE = 0.2;
export const STATUS_ALIASES = Object.freeze({
  DEFダウン: { debuff: { def: 0.25 }, turns: 3 },
  能力ダウン: { debuff: Object.fromEntries(ENEMY_ABILITY_KEYS.map((key) => [key, OLD_DOWN_RATE])), turns: 3 },
});

const MAGIC_SKILL_KINDS = ['heal', 'heal_all', 'revive', 'cure', 'cure_all'];
const ATTACK_SKILL_KINDS = ['attack', 'fixed_damage', 'status', 'delayed', 'debuff'];

// ---------------- 乱数（battle.rng に状態を持つ） ----------------
export function rand(b) {
  // mulberry32
  b.rng = (b.rng + 0x6d2b79f5) >>> 0;
  let t = b.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (b, [lo, hi]) => lo + (hi - lo) * rand(b);
const chance = (b, p) => rand(b) < p;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
// Side-specific status strength and shared final rate policy (candidate B).
export { statusValueFor, statusBaseRateFor } from './status-balance.js';
export const STATUS_TIERS = Object.freeze({ '★': 2, '◎': 1.5, '〇': 1, '△': 0.5, '×': 0 });

/** 全状態異常・弱体の味方側付与率。耐性100%は完全無効。 */
export function allyStatusChance(data, game, b, i, id, rate, stats = battleStats(data, game, b, i)) {
  const st = data.statusEffects.get(id);
  const group = st?.group ?? '弱体化';
  const resist = clamp(stats.statusResist + battleAffix(data,game.party[i], `STATUS_RES:${id}`, data) / 100
    + bval(b.partyBuffs, 'sres:すべて') + bval(b.incenseBuffs ?? {}, 'sres:すべて')
     + bval(b.partyBuffs, 'sres:' + group) + bval(b.incenseBuffs ?? {}, 'sres:' + group) + bval(b.incenseBuffs ?? {}, 'sresv4:' + id) + partyPassive(data, game, b, 'party_sres')
    + masterStatusResist(data, game, b, i, id), 0, f(data, 'status_resist_cap'));
  if (st && memberMods(data, game.party[i]).nopoison && st.kind.startsWith('dot') && st.cure.includes('毒消し')) return 0;
  const shrine = mysticPassive(data, game.party[i], 'shrine_maiden_P04');
  const extra = shrine && b.allies[i].masterEffects?.kagura ? 1 - shrine.rate : 1;
  return clamp(rate * (1 - resist) * masterStatusMultiplier(data, game, b, i, id) * extra
    * (1 - clamp(bval(b.partyBuffs, 'immune'), 0, 1)), 0, 1)
    * (1 - (activeCommandGuard(b,i)?.statusCut??0));
}

// 一時的な行動阻害ガードやボス補正を適用する前の基礎相性。
export function enemyStatusTier(data, enemy, id) {
  if (enemy.boss && f(data, 'boss_status_immune').includes(id)) return '×';
  const tier = enemy.statusAffinity?.[id] ?? '〇';
  // ボスの挑発耐性・無効を撤廃。弱点は残し、上限で調整する。
  return enemy.boss && id === 'taunt' && ['△', '×'].includes(tier) ? '〇' : tier;
}

/** 敵側の状態異常・能力弱体の共通付与率。 */
export function enemyStatusChance(data, enemy, round, id, rate, control = false) {
  const tier = enemyStatusTier(data, enemy, id);
  if (tier === '×') return 0;
  let p = rate * (STATUS_TIERS[tier] ?? 1);
  if (enemy.rare && id==='bind' && tier==='〇') p*=.75;
  if (enemy.boss) {
    // 専用挑発は装備・相性次第で確定。全異常の共通95%上限を適用しない。
    // 攻撃スキルの追加付与は別途 rollSkillProcV4 で合算95%に制限する。
    if (id === 'taunt') return clamp(p * f(data, 'boss_taunt_mul'), 0, 1);
    if (control) {
      if ((enemy.controlGuardUntil ?? 0) >= round && enemy.controlGuardUntil > 0) return 0;
      p *= f(data, 'boss_control_mul') * 0.5 ** (enemy.statusHits?.[id] ?? 0);
    } else p *= f(data, 'boss_status_mul');
  }
  return clamp(p, 0, Math.min(f(data, 'status_rate_cap'), statusRateCap(id, enemy.boss)));
}

/** 強化と弱体は別々に上限を適用してから差し引く。 */
export function statModifier(data, buff, debuff, boss = false) {
  return 1 + clamp(buff, 0, data.basicJobRules?.caps?.stat_buff ?? .5)
    - clamp(debuff, 0, boss ? .3 : data.basicJobRules?.caps?.stat_debuff ?? f(data, 'debuff_cap'));
}
const pick = (b, arr) => arr[Math.floor(rand(b) * arr.length)];
function weighted(b, arr, weightOf) {
  const total = arr.reduce((a, x) => a + weightOf(x), 0);
  let r = rand(b) * total;
  for (const x of arr) { r -= weightOf(x); if (r <= 0) return x; }
  return arr[arr.length - 1];
}

// 調整値はデータ側を優先。旧データ・旧セーブでも既定値で動く。
function f(data, key) {
  return data.balance.battle_formulas?.[key] ?? BATTLE_FORMULAS[key];
}
const ultimateRules = data => data.basicJobRules?.ultimate ?? {};
function gainUltimate(data, member, amount) {
  member.ultimateGauge = Math.max(0, Math.min(ultimateRules(data).gauge_max ?? 100, (member.ultimateGauge ?? 0) + Math.max(0, amount)));
}
const masterContext = (data, game, b) => ({ heal: (i, amount) => healAlly(data, game, b, i, amount) });

// ---------------- 敵 ----------------
/**
 * 敵を1体作る
 * @param opts { lv, dungeonId, boss }
 */
const enemyMpCapacity = (level, boss) => Math.max(4, Math.round(6 + level * 0.6)) * (boss ? 2 : 1);

export function makeEnemy(data, monsterId, { lv, dungeonId = null, boss = false, formationSize = 1 } = {}) {
  const m = data.monsters.get(monsterId);
  if (!m) throw new Error(`monsters.csv に ${monsterId} がない`);
  const dg = dungeonId ? data.dungeons.get(dungeonId) : null;
  const star = dg?.rank ?? m.rank;
  const placement = dg?.worldKey && data.encounterStatsByStar?.get(star)?.get(monsterId);
  const priorStrong=priorStrongEnemyStep10(data,monsterId,star);
  const fixed = placement ?? priorStrong?.stats ?? m.fixedStats;
  const skillProfile = priorStrong?.profile ?? m.skillProfile;
  if (fixed) {
    lv = fixed.level;
    boss = boss || m.isBoss;
  }
  const E = data.balance.enemy;
  const muls = {
    hp_mul: m.hpMul, atk_mul: m.atkMul,
    def_mul: m.defMul, res_mul: m.resMul, spd_mul: m.spdMul,
  };
  const env = {
    Lv: lv, ...muls, 'dungeon.enemy_mul': dg?.enemyMul ?? 1,
    'hp_rank_mul[★]': E.hp_rank_mul?.[star] ?? 1, 'atk_rank_mul[★]': E.atk_rank_mul?.[star] ?? 1,
  };
  const maxHpV = Math.round(evaluate(E.hp, env) * (boss ? E.boss_hp_mul * (E.hp_boss_rank_mul?.[star] ?? 1) : 1));
  const atk = evaluate(E.str_mag, env) * (boss ? E.boss_atk_mul * (E.atk_boss_rank_mul?.[star] ?? 1) : 1);
  const maxMp = enemyMpCapacity(lv, boss);
  const enemy = {
    mp: maxMp, maxMp,
    actionCount: enemyActionCount({ monsterId, actionCount: data.pinnedEnemyActionCounts ? (Object.hasOwn(data.pinnedEnemyActionCounts, monsterId) ? data.pinnedEnemyActionCounts[monsterId] : 1) : (data.balance.enemy_action_counts?.[monsterId] ?? m.actionCount) }),
    monsterId, name: m.name, icon: m.icon, lv, boss,
    statusAffinity: m.statusAffinity, tactics: m.tactics, buffs: {},
    skillProfile: skillProfile ? structuredClone(skillProfile) : undefined,
    types: m.types, weak: m.weak, resist: m.resist, strongWeak: m.strongWeak, immune: m.immune, magicRate: m.magicRate,
    status: m.status, statusRate: m.statusRate,
    attackElement: m.attackElement,
    ...(m.strongExpansionEvade!=null ? {evasion:m.strongExpansionEvade} : data.fixedEquipmentPublicRelease && !m.arenaOnly
      ? enemyAccuracy(monsterId, star, dungeonId) : { evasion: 0 }), regen: 0,
    hp: maxHpV, maxHp: maxHpV, str: atk, mag: atk,
    def: evaluate(f(data, 'enemy_def'), env), res: evaluate(f(data, 'enemy_res'), env), spd: evaluate(E.spd, env),
    statuses: {}, debuffs: {}, statusHits: {}, revealed: false, controlGuardUntil: 0,
  };
  if (fixed) {
    for (const key of ['hp','mp','str','mag','def','res','spd']) {
      enemy[key] = Math.round(fixed[key] * 100) / 100;
    }
    enemy.hp = Math.round(enemy.hp); enemy.mp = Math.round(enemy.mp);
    enemy.maxHp = enemy.hp; enemy.maxMp = enemy.mp; enemy.statsVersion = 1;
    enemy.baseStats = { ...fixed, level: lv };
    if (placement) {
      enemy.star = star;
      const rules = data.encounterCombatByStar?.get(star);
      if (rules?.actions.has(monsterId)) enemy.actionCount = rules.actions.get(monsterId);
      if (enemy.skillProfile && !data.encounterStatPreview) enemy.skillProfile.level = lv; // keep the authored tactics unchanged in the versioned preview
    }
  }
  if (placement && data.enemyProfileRevision===1) applyEnemyProfile(enemy,star);
  if (placement) applyStar13RouteBalance(data,enemy,dungeonId,formationSize);
  // STEP8-3: 特定の地域ボスだけを調整する。同じ敵の他地点・闘技場には波及させない。
  const siteTuning = data.currentBattleOnly && boss && (
    dungeonId === 'map6_ice_arena' && monsterId === 'map6_dorgan' ? [.85, .90]
      : dungeonId === 'map19_last_arena' && monsterId === 'map19_arvel' ? [.80, .90] : null);
  if (siteTuning) {
    const [hpRate, attackRate] = siteTuning;
    enemy.hp = enemy.maxHp = Math.max(1, Math.round(enemy.maxHp * hpRate));
    enemy.str = Math.max(1, Math.round(enemy.str * attackRate));
    enemy.mag = Math.max(1, Math.round(enemy.mag * attackRate));
    if (enemy.baseStats) Object.assign(enemy.baseStats, { hp: enemy.maxHp, str: enemy.str, mag: enemy.mag });
  }
  // 闘技場は階級、遠征は配置先の★。敵能力の上書きがない地点にも適用する。
  const applyDungeonGap = dg?.worldKey && (data.gearGapVersion === 1 ||
    (placement && data.encounterCombatByStar?.has(star)));
  const gapStar = m.arenaOnly ? m.rank : (applyDungeonGap ? star : null);
  if (usesGearGap(gapStar)) enemy.gearGapStar = gapStar;
  if (dungeonId && data.worldRoutes?.version === 2 && !data.worldRoutes.legacyMap1Encounter
    && data.worldRoutes.nodes.some(node=>node.id === dungeonId)) {
    const profile = snapshotRewardProfile(data, monsterId);
    if (profile) enemy.rewardProfile = profile;
  }
  return enemy;
}

// ---------------- 戦闘を始める ----------------
const carriesBetweenBattles = (data, id, state) => id !== 'stun' && id !== 'taunt' &&
  data.statusEffects.has(id) && !state?.battleOnly;

/**
 * @param enemies makeEnemy で作った敵の配列
 * @param seed 乱数の種（整数）
 */
export function createBattle(data, game, { enemies, seed = Date.now(), canFlee = true, firstBattle = false, healingRulesGeneration = game.healingRulesGeneration, onHitStackingGeneration = activeOnHitStacking(data), horizonMpBudget = null, fixedPhoenixUsed = null, expeditionStoneSnapshot = null } = {}) {
  for (const enemy of enemies) if(!enemy.skillProfile?.strongExpansion&&!enemy.skillProfile?.redesignOrdinary&&!enemy.redesignBossPlacement&&!enemy.redesignIndividual) reassessEnemyProfile(enemy, data.monsters.get(enemy.monsterId)?.rank);
  const magicStoneLoadouts=expeditionStoneSnapshot?.members?.some(row=>row.stones?.length)
    ? magicStoneBattleLoadouts(game,expeditionStoneSnapshot,{groupFor:m=>m?.equip?.weapon?magicStoneCatalog.weaponGroup(gearDef(data,m.equip.weapon).kind):null}) : null;
  if(magicStoneLoadouts)enemies.forEach((enemy,index)=>{enemy.magicStoneTargetId=`enemy:${index+1}`;});
  encounterMonsters(game, enemies);
  const b = {
    ...(magicStoneLoadouts?{magicStoneLoadouts}:{}),
    ...playerReactionSnapshot(data,game),
    ...playerSupportSnapshot(data,game),
    ...(usesSkillRefresh(data,game)&&game.skillRefreshVersion>=11&&horizonMpBudget?{horizonMpBudget:structuredClone(horizonMpBudget)}:{}),
    ...(usesSkillRefresh(data, game)
      ? { combatFormula: { mode: 'split', equipmentElements: 'C50' } } : {}),
    ...(game.affixRulesGeneration === AFFIX_V2 ? { affixRulesGeneration:AFFIX_V2 } : {}),
    ...(onHitStackingGeneration === ON_HIT_STACKING_GENERATION ? { onHitStackingGeneration } : {}),
    ...(individualWeaponRules(data,game) ? { individualWeaponRules:true } : {}),
    ...(usesMndHealing(data, { healingRulesGeneration }) ? { healingRulesGeneration } : {}),
    ...(fixedPhoenixUsed&&game.party.some(usesFixedEquipment)?{fixedPhoenixUsed:structuredClone(fixedPhoenixUsed)}:{}),
    v: 1, rng: seed >>> 0, round: 0, queue: [], turn: null, result: null, canFlee, firstBattle,
    allies: game.party.map((m) => ({
      statuses: Object.fromEntries((m.persist ?? []).filter(id => carriesBetweenBattles(data, id, m.persistState?.[id])).map((id) => [id, { turns: data.statusEffects.get(id).turns, n: 1, ...m.persistState?.[id],
        ...(id === 'weaken' && m.persistState?.[id]?.turns === 99 ? { turns: data.statusEffects.get(id).turns } : {}) }])),
      buffs: {}, masterEffects: {}, imbue: null, loaded: 0, weaponEnchant: null, jobOpportunities: 0, once: [], endured: false,
      firstAttackUsed: false, normalSkillReady: false, evadeCounterRound: -1, anger: 0,
    })),
    ...(game.party.length && game.party.every(member => memberCombatGeneration(data, member) === DEX_COMBAT)
      ? { combatRulesGeneration: DEX_COMBAT } : {}),
    enemies, partyBuffs: {}, delayed: [], pending: null, log: [], actionClock: 0, field: null,
  };
  if (usesSkillRefresh(data,game)) for(const [i,member] of game.party.entries()) {
    if(member.hp<=0||isPetrified(b,i))continue;
    for(const {skill,entry_barrier:rule} of passiveRules(data,member)) if(rule) {
      const shield=receivedShieldAmount(data,game,b,i,skill.id,maxHp(data,member)*rule.rate);
      if(shield>0)grantMasterEffect(b,i,skill.id,{shield,remaining:rule.turns,source:i,skillId:skill.id});
    }
  }
  if (usesSkillRefresh(data,game)) supportEntry(data,game,b);
  horizonPartyMpSave(data,game,b);
  const curse = partyPassive(data, game, b, 'open_curse');
  if (curse) for (const enemy of b.enemies) {
    enemy.debuffs.def = [curse, f(data, 'max_rounds')];
    enemy.debuffs.res = [curse, f(data, 'max_rounds')];
  }
  log(b, `${enemies.map((e) => e.name).join('・')}が あらわれた！`);
  initEnemyPassives(b);
  initEnemySpecial(b,{log:message=>log(b,message)});
  recordSeenEnemyPassives(game,b);
  return b;
}

function log(b, text) {
  b.log.push(text);
  if (b.log.length > 40) b.log.splice(0, b.log.length - 40);
}

// 演出用の命中情報は処理中だけ集め、セーブには入れない。
const hitCollectors = new WeakMap();
const recoveryCollectors = new WeakSet();
const evasionCollectors = new WeakSet();

export function collectBattleHits(b, advance, { recoveries = false, evasions = false } = {}) {
  if (recoveries) recoveryCollectors.add(b);
  if (evasions) evasionCollectors.add(b);
  const hits = [];
  hitCollectors.set(b, hits);
  try {
    advance();
    return hits;
  } finally {
    hitCollectors.delete(b);
    recoveryCollectors.delete(b);
    evasionCollectors.delete(b);
  }
}

function recordHit(b, side, i, damage, source, effectiveness = 'normal') {
  if (damage > 0 || effectiveness === 'immune') hitCollectors.get(b)?.push({ target: { side, i }, source, damage, effectiveness });
}

function recordEvasion(b, allyIndex) {
  if (evasionCollectors.has(b)) {
    hitCollectors.get(b)?.push({ target: { side: 'ally', i: allyIndex }, evaded: true });
  }
}

function recordRecovery(b, side, i, amount, resource = 'HP') {
  if(side==='ally'&&amount>0)bossRecordAllyRecovery(b,i,amount,resource);
  if (amount > 0 && recoveryCollectors.has(b)) {
    hitCollectors.get(b)?.push({ target: { side, i }, recovery: amount, resource });
  }
}

// ---------------- 状態の見方 ----------------
const has = (unit, kind, data) => Object.keys(unit.statuses).some((id) => data.statusEffects.get(id)?.kind === kind);
const statusOfKind = (unit, kind, data) => Object.keys(unit.statuses).find((id) => data.statusEffects.get(id)?.kind === kind);
const bval = (buffs, k) => buffs[k]?.[0] ?? 0;

function isPetrified(b, i) {
  return Object.keys(b.allies[i].statuses).includes('petrify');
}
export function canAct(game, b, i) {
  return memberCanAct(game.party[i], isPetrified(b, i));
}
export const enemyCanAct = (enemy) => enemy.hp > 0 && !enemy.statuses?.petrify;
const livingEnemies = (b) => b.enemies.map((e, i) => i).filter((i) => enemyCanAct(b.enemies[i]));

/** 戦闘中の能力値（状態異常・強化を合わせたもの） */
function partyPassive(data, game, b, key) {
  return Math.max(0, ...game.party.map((m, index) => canAct(game, b, index) ? memberMods(data, m)[key] ?? 0 : 0));
}

export function battleStats(data, game, b, i, excludeSeriesCrit = false) {
  const m = game.party[i];
  const st = computeStats(data, m, battleCombatGeneration(data, b), excludeSeriesCrit);
  const a = b.allies[i];
  const down = Boolean(a.statuses.statdown);
  const baseLuck=st.luk;
  for (const k of new Set([...playerAbilityKeys(data, b), 'luk'])) {
    const buff = alchemyEffect(a,k) + bval(b.partyBuffs, k) + bval(a.buffs, k) + masterBuff(data, game, b, i, k)
      + (k==='mag'?a.legendForm?.mag??0:0)
      + (k === 'res' && b.round <= 3 ? partyPassive(data, game, b, 'start_res') : 0);
    const debuff = bval(a.buffs, 'down:' + k) + masterBuff(data, game, b, i, 'down:' + k) + (down && k!=='luk' ? OLD_DOWN_RATE : 0)
      + (k === 'str' && has(a, 'dot_strdown', data) ? BURN_STR_DOWN.ally : 0)
      + (k==='spd' && a.statuses.bind ? BIND_SPD_DOWN.ally : 0);
    st[k] *= statModifier(data, buff, debuff);
  }
  // Luck-dependent derived values use the same curve as the character sheet.
  const luckDenominator=20+6*m.lv;
  st.statusResist=Math.max(0,Math.min(f(data,'status_resist_cap'),st.statusResist+Math.min(.2,.10*st.luk/luckDenominator)-Math.min(.2,.10*baseLuck/luckDenominator)));
  st.crit = Math.max(0,Math.min(f(data, 'crit_cap'), st.crit + .15*(st.luk-baseLuck)/luckDenominator + alchemyEffect(a,'crt') + bval(a.buffs, 'crt') + masterBuff(data, game, b, i, 'crt') + masterCritBonus(data, game, b, i)));
  st.evasion = Math.min(f(data, 'evasion_cap'), st.evasion + alchemyEffect(a,'eva') + bval(b.partyBuffs, 'eva') + bval(a.buffs, 'eva') + masterBuff(data, game, b, i, 'eva') + masterEvasionBonus(data, game, b, i) + natureEvasion(data,game,b,i));
  return st;
}

/** 味方が受ける属性ダメージの補正。能力画面と戦闘で共用する。 */
export function allyElementMultiplier(data, game, b, index, element, magic = false) {
  const target = game.party[index];
  const resist = element
    ? Object.values(b.allies[index].masterEffects??{}).reduce((sum,effect)=>sum+(effect.enchantGuard?.attributeResistance&&effect.enchantGuard.element===element?effect.enchantGuard.rate:0),0)
      + (b.allies[index].sovereignLastMagic?.includes(element)?sovereignValue(passiveRules(data,target),'historyResist'):0)
      + (element==='dark'?ruleNumber(data,target,'soul_dark_resist'):0)
      + (['dark','fire'].includes(element)?legendValue(data,target,'darkFireResist'):0)
      + passiveRules(data,target).reduce((sum,p)=>sum+(p.sea_resist?.elements.includes(element)?p.sea_resist.rate:0),0)
      + passiveRules(data,target).reduce((total,p)=>total+(p.arcana_resist?.elements.includes(element)?p.arcana_resist.rate:0),0) + bval(b.partyBuffs, `eres:${element}`) + bval(b.incenseBuffs ?? {}, `eres:${element}`) + bval(b.allies[index].buffs, `eres:${element}`) + battleAffix(data,target, `ELEM_RES:${element}`, data) / 100 + partyPassive(data, game, b, 'party_eres')
      + masterBuff(data,game,b,index,`eres:${element}`)+supportFieldResist(game,b,element)
    : 0;
  return 1 - Math.min(f(data, 'element_resist_cap'), resist + (magic || element ? partyPassive(data, game, b, 'party_ecut') : 0));
}

export function elementMul(data, enemy, el) {
  if (el === 'none') return 1;
  const bt = data.balance.battle;
  if (enemy.immune?.includes(el)) return 0;
  const base=enemy.strongWeak?.includes(el) ? (bval(enemy.buffs ?? {}, 'guard:' + el) ? 1.5 : 2)
    : enemy.weak.includes(el) ? (bval(enemy.buffs ?? {}, 'guard:' + el) ? 1 : bt.weak)
    : enemy.resist.includes(el) ? bt.resist : 1;
  return industryAffinity(enemy,el,supportElementAffinity(enemy,el,base));
}

// ---------------- 行動順 ----------------
const enemyStatDebuff = (data, enemy, key) => Math.min(enemy.boss ? 0.3 : f(data, 'debuff_cap'),
  alchemyEffect(enemy,key) + bval(enemy.debuffs, key) + Object.values(enemy.masterDebuffs ?? {}).filter(e => e.stat === key).reduce((sum, e) => sum + e.value, 0)
    + (enemy.statuses.statdown ? OLD_DOWN_RATE : 0) + (key==='spd' && enemy.statuses.bind ? BIND_SPD_DOWN.enemy : 0));

function redesignStatModifier(data,b,enemy,key,additionalDebuff=0) {
  const passive=passiveStat(b,enemy,key);
  return statModifier(data, Math.max(bval(enemy.buffs??{},key),passive.buff??0,individualExtraStatBonus(b,enemy,key)),
    Math.max(enemyStatDebuff(data,enemy,key)+additionalDebuff,passive.debuff??0),enemy.boss);
}

function startRound(data, game, b) {
  b.round += 1;
  for(const r of b.dawn??[]){
    const m=game.party[r.target];
    if(r.round===b.round&&m.hp===0&&game.party.some(p=>p.hp>0)){
      m.hp=Math.max(1,Math.round(maxHp(data,m)*r.rate));
      recordRecovery(b,'ally',r.target,m.hp);log(b,m.name+'が夜明けの祈りで復帰した');
    }
  }
  delete b.dawn;
  passiveBeforeRound(b);
  specialRoundStart(b,{log:message=>log(b,message)});
  strongExpansionRoundStart(b,message=>log(b,message));
  for(const enemy of b.enemies){
    const special=enemy.skillProfile?.strongExpansion&&enemy.skillProfile.special;
    if(special?.reduction||special?.alternateAt||special?.hpThreshold&&enemy.strongExpansionState?.phase==='open')learnMonsterPassive(game,enemy,{name:special.name,description:special.description});
  }
  ensureSpecialAttackPath(b,()=>legalDirectPath(data,game,b),{log:message=>log(b,message)});
  for(const enemy of b.enemies)if(enemy.stoneLockUntil<b.round)delete enemy.stoneLockUntil;
  if(b.allies.some(industryMachine))industryMachineRound(data,game,b);
  for(const q of b.gardenMealQueue??[]) if(q.round===b.round && canAct(game,b,q.actor))
    for(const [i,m] of game.party.entries()) if(m.hp>0&&!isPetrified(b,i)) healAlly(data,game,b,i,receivedMealHealing(data,m,q.amount));
  if(b.gardenMealQueue) b.gardenMealQueue=b.gardenMealQueue.filter(q=>q.round>b.round);
  if(b.horizonForecasts?.length)horizonAtRound(data,game,b,horizonContext(data,game,b));
  const units = [];
  game.party.forEach((m, i) => {
    if (m.hp <= 0) return;
    let spd = battleStats(data, game, b, i).spd * (1 + (b.round === 1 ? (affixBattleV2(data,b)?cappedEquipmentRate(data,m,'FIRST_SPD'):equipmentRate(data,m,'FIRST_SPD')) + ruleNumber(data, m, 'first_spd') + ruleNumber(data,m,'tactics_first_speed')+Math.max(0,...game.party.map((p,k)=>k!==i&&p.hp>0?ruleNumber(data,p,'f2PartySpeed'):0)) + (game.skillRefreshVersion>=9?gardenValue(passiveRules(data,m),'openingSpeed'):0) : 0));
    const gravity=b.allies[i].redesignGravitySpeedRound;
    if(gravity===b.round)spd*=.85;
    if(gravity<=b.round)delete b.allies[i].redesignGravitySpeedRound;
    if (b.allies[i].tacticsNextSpeed) {spd *= 1 + b.allies[i].tacticsNextSpeed; delete b.allies[i].tacticsNextSpeed;}
    if (b.round === 1 && memberMods(data, m).first) spd += 1e6; // 早撃ち：1ターン目は必ず先に動く
    units.push({ side: 'ally', i, spd });
  });
  b.enemies.forEach((e, i) => {
    if (enemyCanAct(e)&&specialCanQueue(e,b.round)) units.push({ side: 'enemy', i, spd: e.spd * redesignStatModifier(data,b,e,'spd') });
  });
  for (const u of units) u.spd *= between(b, f(data, 'turn_rand'));
  units.sort((x, y) => y.spd - x.spd);
  b.queue = distributeEnemyActions(units, b.enemies).map(({ side, i, spd }) => ({ side, i, spd }));
  // D07 uses one extra single-target basic opportunity, independently of saved base count.
  for (const [i,e] of b.enemies.entries()) if(enemyCanAct(e)&&passiveExtraSlot(b,e)&&enemyActionCount(e)<3) {
    const slots=b.queue.flatMap((u,n)=>u.side==='enemy'&&u.i===i?[n]:[]);
    if (slots.length) b.queue.splice(Math.min(b.queue.length, slots[0]+Math.max(1,Math.floor(b.queue.length/(slots.length+1)))),0,{side:'enemy',i,spd:e.spd,redesignExtra:true});
  }
  for(const [i,e] of b.enemies.entries())if(e.redesignPassives?.length&&passiveActionCount(b,e)<enemyActionCount(e)) {
    const slots=b.queue.flatMap((u,n)=>u.side==='enemy'&&u.i===i?[n]:[]);
    if(slots.length>=2) {
      b.queue[slots[1]].redesignPrep=true;
      const removed=new Set(slots.slice(2));b.queue=b.queue.filter((_,n)=>!removed.has(n));
    }
  }
  if (b.round===1) delayOpeningEscape(b);
}

function endRound(data, game, b, onEnemyAction) {
  // 時間差の攻撃
  for (const d of b.delayed) {
    d.turns -= 1;
    if (d.turns === 0 && enemyCanAct(b.enemies[d.target])) {
      hitEnemy(data, game, b, d.actor, d.target, d.damage, { ...d, prefix: '刻印が発動！' });
      endEnemyRedesignAction(data,game,b);
    }
  }
  b.delayed = b.delayed.filter((d) => d.turns > 0);
  for (const [i, m] of game.party.entries()) {
    if (m.hp > 0 && expireDoom(data, b, b.allies[i], m.name)) koAlly(game, b, i);
    // 石化などで行動列から外れた場合も一巡を一機会として期限を進める。
    if (b.allies[i].lastOpportunityRound !== b.round) {
      tickAlchemyEffects(b.allies[i]);
      finishMasterOpportunity(data, game, b, i, masterContext(data, game, b), null, false);
      finishTrioOpportunity(b,i);
      finishCivicOpportunity(data,game,b,i);
      finishNature(data,game,b,i,natureContext(data,game,b,i));
      legendFinish(data,game,b,i,null,false);
      finishLegendaryOpportunity(b,i,null,false,data);
      finishFinalOpportunity(data,game,b,i);
    }
  }
  for (const enemy of b.enemies) {
    if (enemy.hp > 0 && expireDoom(data, b, enemy, enemy.name)) enemy.hp = 0;
  }
  endEnemyRedesignAction(data,game,b);
  for(const [i,enemy] of b.enemies.entries()){
    const charge=enemy.redesignCharge;
    if(!charge||charge.round>b.round)continue;
    if(enemyCanAct(enemy)&&(!extraAChargeReady(b,i,charge)||!extraDChargeReady(b,i,charge))){charge.round=b.round+1;continue;}
    if(bossFirstSlotCharge(b,i)){
      delete enemy.redesignCharge;
      recordBossChoice(b,i,charge.skill,{charge:true});finishBossChoice(b,i,charge.skill,{performed:false,charge:true});
      log(b,`${enemy.name}の構えが崩れた`);continue;
    }
    delete enemy.redesignCharge;
    if(checkEnd(game,b))break;
    if(!enemyCanAct(enemy)) {recordBossChoice(b,i,charge.skill,{charge:true});finishBossChoice(b,i,charge.skill,{performed:false,charge:true});log(b, `${enemy.name}の構えが崩れた`);continue;}
    enemyTurn(data,game,b,i,onEnemyAction,charge);
    endEnemyRedesignAction(data,game,b);
  }
  // Fixed accessory recovery only on completed rounds of a still-active battle.
  if(!b.result&&b.enemies.some(enemyCanAct)&&game.party.some((_,i)=>canAct(game,b,i))){
    for(const [i,m] of game.party.entries()){
      const a=b.allies[i];
      if(!usesFixedEquipment(m)||!canAct(game,b,i)||a.fixedLastPulseRound===b.round)continue;
      const maximum=battleMaxHp(data,game,b,i);
      const pulse=fixedRoundRestoration(equippedSpecials(data,m),b.round,maximum);
      if(!pulse.hp&&!pulse.mp)continue;
      a.fixedLastPulseRound=b.round;
      if(pulse.hp&&!has(a,'noheal',data)){
        const amount=Math.max(0,Math.min(pulse.hp,maximum-m.hp));
        if(amount){m.hp+=amount;recordRecovery(b,'ally',i,amount);log(b,`${m.name}の再生の指輪でHPが${amount}回復`);}
      }
      if(pulse.mp){
        const amount=deliverBattleMp(b,{kind:'generation',recipient:m,maximum:maxMp(data,m),request:pulse.mp});
        if(amount)log(b,`${m.name}の魔泉の護符でMPが${amount}回復`);
      }
    }
  }
  tick(b.partyBuffs);
  for (const a of b.allies) tick(a.buffs);
  // Only the round-based effects owned by the player use the new clock.
  if(playerSupport(b)) {
    finishMasterRoundEffects(data,game,b,masterContext(data,game,b));
    for (const a of b.allies) expireRoundEntries(b,a.alchemyEffects,'turns');
    for (const e of b.enemies) {
      expireRoundEntries(b,e.masterDebuffs,'turns');
      expireRoundArrays(b,e.debuffs);
      expireRoundEntries(b,e.alchemyEffects,'turns');
      expireRoundEntries(b,e.industryResists);
    }
    for(const a of b.allies)if(a.redesignGuard?.through<=b.round)delete a.redesignGuard;
  }
  extraAEndRound(b);
  passiveEndRound(b);
  strongExpansionEndRound(b,message=>log(b,message));
}

function expireDoom(data, b, unit, name) {
  const id = statusOfKind(unit, 'doom', data);
  if (!id || unit.statuses[id].soulTargetCountdown || --unit.statuses[id].turns > 0) return false;
  delete unit.statuses[id];
  log(b, name + 'に死の宣告が下った');
  return true;
}

function tick(buffs) {
  for (const k of Object.keys(buffs)) {
    if(Number.isInteger(buffs[k][2])) continue;
    buffs[k][1] -= 1;
    if (buffs[k][1] <= 0) delete buffs[k];
  }
}

function checkDefeat(game, b) {
  if (b.result || game.party.some((_, i) => canAct(game, b, i))) return false;
  b.result = 'lose';
  log(b, 'パーティは全滅した…');
  return true;
}

function checkEnd(game, b) {
  if (b.result || checkDefeat(game, b)) return true;
  if (!b.enemies.some(enemyCanAct)) {
    b.result = 'win';
    log(b, b.enemies.some((enemy) => enemy.hp > 0) ? '残りの敵はすべて石化した！' : b.enemies.some(e=>e.fled) ? '戦闘に勝利した！' : '敵をすべて倒した！');
  }
  return !!b.result;
}

/**
 * 次に行動を選ぶ味方の番まで進める（敵の番・状態異常で動けない番はここで処理する）
 * onEnemyAction は、敵が使った技を敵の添字と技名で通知する。
 * @returns b.turn（味方の番 { side:'ally', i }）か null（戦闘が終わった）
 */
export function nextTurn(data, game, b, { onEnemyAction } = {}) {
  if (b.turn || b.pending) return b.turn;
  for (let guard = 0; guard < 1000; guard++) {
    reconcileBossStatusEnds(b);
    if (b.result) return null;
    if (b.queue.length === 0) {
      if (checkDefeat(game, b)) return null;
      if (b.round > 0) endRound(data, game, b, onEnemyAction);
      if (checkEnd(game, b)) return null;
      if (b.round >= f(data, 'max_rounds')) { b.result = 'lose'; log(b, '戦いが長引き、力尽きた…'); return null; }
      startRound(data, game, b);
      continue;
    }
    if (checkEnd(game, b)) return null;
    const u = b.queue.shift();
    if (u.side === 'enemy') {
      if (enemyCanAct(b.enemies[u.i])) {
        const firstSlot=u.redesignExtra||u.redesignPrep?null:bossFirstSlotCharge(b,u.i);
        if(firstSlot){
          delete b.enemies[u.i].redesignCharge;
          if(firstSlot.broken){
            recordBossChoice(b,u.i,firstSlot.charge.skill,{charge:true});
            finishBossChoice(b,u.i,firstSlot.charge.skill,{performed:false,charge:true});
            log(b,`${b.enemies[u.i].name}の構えが崩れた`);
          }else enemyTurn(data,game,b,u.i,onEnemyAction,firstSlot.charge);
        }else enemyTurn(data, game, b, u.i, onEnemyAction,null,u.redesignExtra===true,u.redesignPrep===true);
        endEnemyRedesignAction(data,game,b);
      }
      continue;
    }
    const m = game.party[u.i];
    const a = b.allies[u.i];
    if (m.hp <= 0) continue;
    if (allyTurnStart(data, game, b, u.i)) {
      const forced = forcedAction(data, b, a);
      if (!forced) {
        if (a.landingReady) {
          const landing=landingAction(b,u.i);
          const block=landing && skillBlock(data,game,b,u.i,a.landingReady.skill);
          if (!landing || block) {
            delete a.landingReady;
            log(b, `${m.name}の着地攻撃は中断された${block?'（'+block+'）':''}`);
          }
        }
        b.turn = u;
        return u;
      }
      a.normalSkillReady = false;
      delete a.landingReady;
      log(b, m.name + 'は' + forced.name + 'で攻撃が乱れた！');
      forcedAllyAttack(data, game, b, u.i, forced.kind === 'charm');
      endEnemyRedesignAction(data,game,b);
    }
    tickStatuses(data, b, a, m.name);
    tickAlchemyEffects(b.allies[u.i]);
    finishMasterOpportunity(data, game, b, u.i, masterContext(data, game, b), null, false);
    finishTrioOpportunity(b,u.i);
    finishCivicOpportunity(data,game,b,u.i);
    finishNature(data,game,b,u.i,natureContext(data,game,b,u.i));
    legendFinish(data,game,b,u.i,null,false);
    finishLegendaryOpportunity(b,u.i,null,false,data);
    finishFinalOpportunity(data,game,b,u.i);
  }
  throw new Error('戦闘が進まない');
}

const START_DOT = new Set(['dot', 'dot_strdown', 'dot_rising']);

function tickStatuses(data, b, unit, name) {
  for (const [id, state] of Object.entries(unit.statuses)) {
    const st = data.statusEffects.get(id);
    if (st?.persists && !state.soulExpiry && !state.battleOnly || st?.kind === 'petrify' || st?.kind === 'doom') continue;
    if (--state.turns > 0 && st?.kind !== 'skip_once') continue;
    delete unit.statuses[id];
    if (b.enemies.includes(unit)) {passiveStatusEnded(b,unit,id,{natural:true});recordIndividualExtraStatus(unit,id,{ended:true});}
    if (st) log(b, name + 'の' + st.name + 'が治った');
  }
}

function blockedAction(data, b, unit) {
  const side=b.enemies.includes(unit)?'enemy':'ally';
  let skip = null;
  for (const id of Object.keys(unit.statuses)) {
    const st = data.statusEffects.get(id);
    if (!st) continue;
    if (['skip_until_hit', 'skip_once', 'petrify'].includes(st.kind)) skip = st;
    if (st.kind === 'skip_chance' && chance(b, statusValueFor(data,id,side))) skip = st;
  }
  return skip;
}

// 賞金首本人だけを対象とし、複数回行動の各枠を数える。麻痺自体は解除しない。
export function bountyActionBlock(data, enemy, skip, trapBlocked) {
  if (!enemy.bounty || enemy.hp <= 0) return skip;
  const streak = enemy.bountyBlockedSlots ?? 0;
  if (streak >= 3 && skip?.id === 'paralysis' && !trapBlocked
    && !Object.keys(enemy.statuses).some(key =>
      ['skip_once', 'skip_until_hit', 'petrify'].includes(data.statusEffects.get(key)?.kind))) {
    skip = null;
  }
  enemy.bountyBlockedSlots = skip ? Math.min(3, streak + 1) : 0;
  return skip;
}

function forcedAction(data, b, unit) {
  const charm = statusOfKind(unit, 'charm', data);
  if (charm) return data.statusEffects.get(charm);
  const confusion = data.statusEffects.get(statusOfKind(unit, 'random_target', data));
  return confusion && chance(b, statusValueFor(data,confusion.id,b.enemies.includes(unit)?'enemy':'ally')) ? confusion : null;
}

function updateMp(data, statuses, resources, maximum, regen, side) {
  if (!Number.isFinite(resources.mp) || !Number.isFinite(maximum)) return;
  const leak = data.statusEffects.get(statusOfKind({ statuses }, 'mp_drain', data));
  if (leak) resources.mp = Math.max(0, resources.mp - Math.max(1, Math.round(maximum * statusValueFor(data,leak.id,side,leak.value))));
  if (resources.hp > 0 && !statuses.petrify && regen > 0) {
    resources.mp = Math.min(maximum, resources.mp + Math.round(maximum * regen));
  }
}

function allyTurnStart(data, game, b, i) {
  const m = game.party[i];
  const a = b.allies[i];
  delete a.multiGuard;delete a.bloodGuard;delete a.bloodDebt;
  if(a.stance?.skillId==='V2-samurai-A90')a.stance.values.cut=.30;
  const mx = maxHp(data, m);
  const statuses = a.statuses;
  if(statuses.taunt && tauntTarget(b,statuses.taunt)==null)delete statuses.taunt;
  if(statuses.toxic)delete statuses.poison;
  if(b.horizonForecasts?.length)horizonAtAlly(data,game,b,i,horizonContext(data,game,b));
  horizonPartyMpSave(data,game,b);
  startMasterOpportunity(data, game, b, i, masterContext(data, game, b));
  for (const [id, state] of Object.entries(statuses)) {
    const st = data.statusEffects.get(id);
    if (!START_DOT.has(st?.kind)) continue;
    damageAlly(data, game, b, i, mx * statusValueFor(data,id,'ally') * (id==='toxic' ? Math.min(3,state.n??1) : 1), m.name + 'は' + st.name + 'で');
    if (st.kind === 'dot_rising') state.n = Math.min(3,(state.n ?? 1)+1);
    if (m.hp <= 0) break;
  }
  const mods = memberMods(data, m);
  updateMp(data, statuses, m, maxMp(data, m), bval(a.buffs, 'mp_regen') + bval(b.partyBuffs, 'mp_regen'), 'ally');
  if (m.hp <= 0) return false;
  const regenLimit=affixBattleV2(data,b) ? equipmentRate(data,m,'REGEN')-cappedEquipmentRate(data,m,'REGEN'):0;
  const regen = bval(a.buffs, 'regen') + bval(b.partyBuffs, 'regen') + (mods.regen ?? 0) - regenLimit;
  if (regen && !isPetrified(b, i)) healAlly(data, game, b, i, mx * regen);
  const skip = blockedAction(data, b, a);
  if (skip) log(b, m.name + 'は' + skip.name + 'で動けない');
  return !skip;
}

function allyBleed(data, game, b, i) {
  const m = game.party[i];
  const bleed = data.statusEffects.get(statusOfKind(b.allies[i], 'dot_on_action', data));
  if (bleed) damageAlly(data, game, b, i, maxHp(data, m) * statusValueFor(data,bleed.id,'ally'), m.name + 'は出血で');
  return m.hp > 0;
}

// コマンド確定後、問題を選ぶ前に出血を解決する。
export function prepareQuizAction(data, game, b) {
  if (!b.turn || b.pending || b.result) return false;
  if (b.turn.bleedProcessed) return true;
  const { i } = b.turn;
  if (allyBleed(data, game, b, i)) {
    b.turn.bleedProcessed = true;
    return true;
  }
  tickStatuses(data, b, b.allies[i], game.party[i].name);
  tickAlchemyEffects(b.allies[i]);
  finishMasterOpportunity(data, game, b, i, masterContext(data, game, b), null, false);
  finishTrioOpportunity(b,i);
  finishCivicOpportunity(data,game,b,i);
  finishNature(data,game,b,i,natureContext(data,game,b,i));
  legendFinish(data,game,b,i,null,false);
  finishLegendaryOpportunity(b,i,null,false,data);
  finishFinalOpportunity(data,game,b,i);
  b.turn = null;
  return false;
}

function f2Ward(data,game,b,m,i,caster){
  const rate=ruleNumber(data,caster,caster===m?'f2SelfShield':'f2RescueShield');
  if (rate <= 0) return;
  const shield = receivedShieldAmount(data, game, b, i, 'f2Ward', Math.max(1, maxHp(data,m)*rate), {round:Math.round});
  if (shield) grantMasterEffect(b, i, 'f2Ward', {shield, remaining:2});
}
function damageAlly(data, game, b, i, amount, prefix, source) {
  const m = game.party[i];
  const wasAlive=m.hp>0;
  const self=b.allies[i],attacker=source?.side==='enemy'?b.enemies[source.i]:null;
  if(source?.direct&&attacker){
    amount*=1-Math.max(self.f2Cut??0,attacker.f2Cut??0);
    delete self.f2Cut;delete attacker.f2Cut;
    if(self.masterCounter?.f2Guard){amount*=.80;delete self.masterCounter.f2Guard;}
  }
  if(!source?.direct&&Object.values(self.masterEffects).some(v=>v.f2==='V2-ascetic-A04'))amount*=.5;
  amount*=fixedIncomingDamageMultiplier(equippedSpecials(data,m),source?.side==='enemy'&&source?.direct===true);
  let dmg = Math.max(1, Math.round(amount));
  if (source?.side === 'enemy') {
    const analyzed = attacker && Object.values(self.masterEffects).some(v=>v.shield>0 && v.f2Analyzed)
      && industryAnalyzed(data,game,attacker);
    dmg = absorbMasterShields(b, i, dmg, source,
      absorbed => log(b, `${m.name}の防護が${absorbed}のダメージを防いだ`), analyzed);
    if (dmg <= 0) return;
    if (b.allies[i].gaugeHitClock !== (b.enemyActionClock ?? 0)) {
      gainUltimate(data, m, ultimateRules(data).gain_hit ?? 5);
      b.allies[i].gaugeHitClock = b.enemyActionClock ?? 0;
    }
  }
  const barrier = b.allies[i].buffs.barrier;
  // 生命障壁は敵の直接攻撃だけを吸収する。継続ダメージ・反動・混乱は防がない。
  if (m.hp > 0 && source?.side === 'enemy' && barrier?.[0] > 0) {
    const absorbed = Math.min(dmg, barrier[0]);
    dmg -= absorbed;
    barrier[0] -= absorbed;
    if (barrier[0] <= 0) delete b.allies[i].buffs.barrier;
    log(b, `${m.name}の生命障壁が ${absorbed}のダメージを防いだ`);
    if (dmg === 0) return;
  }
  if (m.hp > 0) {
    const displayed=Math.min(dmg,Math.max(1,source?.displayHits??1));
    // Per-hit visuals divide the final damage; shields, HP, statuses, reactions and EX still resolve once.
    if (displayed>1) {
      for(let hit=1;hit<=displayed;hit++)
        recordHit(b,'ally',i,Math.round(dmg*hit/displayed)-Math.round(dmg*(hit-1)/displayed),source);
    } else recordHit(b, 'ally', i, dmg, source);
  }
  m.hp = Math.max(0, m.hp - dmg);
  log(b, `${prefix} ${dmg}のダメージ`);
  const endure = passiveRules(data, m).find(rule => rule.endure);
  if (m.hp <= 0 && source?.side === 'enemy' && endure && !b.allies[i].endured) {
    m.hp = Math.max(1, Math.floor(maxHp(data, m) * endure.endure.hp_frac));
    b.allies[i].endured = true;
    if (endure.endure.buff) grantMasterEffect(b, i, endure.skill.id, { values: endure.endure.buff, remaining: endure.endure.turns });
    log(b, `${m.name}は不屈の意志で踏みとどまった！`); return;
  }
  if (m.hp <= 0 && memberMods(data, m).endure && !b.allies[i].endured) {
    m.hp = 1; b.allies[i].endured = true; log(b, `${m.name}は踏みとどまった！`); return;
  }
  if(m.hp<=0&&source?.side==='enemy'){
    const a=b.allies[i];
    const groups=Object.entries(a.masterEffects??{}).filter(([,e])=>e.sovereignImmortal||e.sovereignWard&&!b.sovereignWardUsed);
    const [ward,e]=groups.find(([,e])=>e.sovereignWard)??groups[0]??[];
    const personal=ruleNumber(data,m,'f2SelfWard')||sovereignValue(passiveRules(data,m),'selfWard');
    if(ward||personal>0&&!a.sovereignPersonalSpent){
      if(ward){delete a.masterEffects[ward];if(e.sovereignWard)b.sovereignWardUsed=true;}
      else {if(ruleNumber(data,m,'f2SelfWard'))f2Ward(data,game,b,m,i,m);a.sovereignPersonalSpent=true;const id=Object.keys(a.statuses).find(isGeneralAilment);if(id&&ruleNumber(data,m,'f2SelfWard'))delete a.statuses[id];}
      m.hp=Math.max(1,Math.floor(maxHp(data,m)*(e?.sovereignWard??(ward||ruleNumber(data,m,'f2SelfWard')?0:personal))));
      log(b,`${m.name}は致命傷を耐えた`);return;
    }
  }
  if(m.hp<=0&&source?.side==='enemy'&&source.direct&&!b.f2Rescued&&game.party.some((p,k)=>k!==i&&p.hp>0&&ruleNumber(data,p,'f2Rescue'))){
    const savior=game.party.find(p=>p.hp>0&&ruleNumber(data,p,'f2Rescue'));
    f2Ward(data,game,b,m,i,savior);b.f2Rescued=true;m.hp=1;log(b,m.name+'は不屈の灯に救われた');return;
  }
  if(m.hp<=0&&finalBeforeFatal(data,game,b,i,source)){log(b,`${m.name}は命の護符で踏みとどまった！`);return;}
  if(wasAlive&&m.hp<=0&&spendFixedPhoenix([...equippedSpecials(data,m),...(source?.side==='enemy'&&source?.direct===true?bossPassiveEffects(data,m).filter(e=>e.kind==='lethal_survival_hp').map(e=>({...e,lethal_survival_hp:e.hp})):[])],b.fixedPhoenixUsed,m.id)){
    m.hp=1;log(b,`${m.name}は不死鳥の護符で踏みとどまった！`);return;
  }
  if (m.hp <= 0) {finalOnKO(data,game,b,i,source);koAlly(game, b, i);}
}
function koAlly(game, b, i) {
  const m = game.party[i];
  m.hp = 0;
  clearTrio(b, i);
  clearCivic(b, i);
  clearNature(b, i);
  clearLegendary(b, i);
  clearFinal(b, i);
  for (const ally of b.allies) if (ally.machine?.guard?.target===i) delete ally.machine.guard;
  // 戦闘不能時に戦闘中の状態を解除する現行ルールを維持する。
  b.allies[i].statuses = {};
  m.persist = [];
  delete m.persistState;
  b.allies[i].buffs = {};
  if (playerSupport(b)) delete b.allies[i].redesignGuard;
  b.allies[i].masterEffects = {};
  delete b.allies[i].familiar;
  delete b.allies[i].companion;
  for(const key of ['legendForm','legendChain','legendPreparation','legendCoverTicket','legendUsedWeapon'])delete b.allies[i][key];
  delete b.allies[i].sovereignLastMagic;delete b.allies[i].sovereignNextElement;
  delete b.allies[i].horizonGuide;delete b.allies[i].horizonTicket;
  if(b.horizonForecasts)b.horizonForecasts=b.horizonForecasts.filter(row=>row.actor!==i&&(row.when!=='ally'||row.target!==i));
  delete b.allies[i].puppet;
  delete b.allies[i].puppetQuick;
  delete b.allies[i].decoy;
  delete b.allies[i].strategistOrder;
  delete b.allies[i].strategistUltimate;
  delete b.allies[i].analysisMarks;
  delete b.allies[i].insurance;
  delete b.allies[i].winCrit;
  clearMysticState(b, i);
  b.allies[i].rhythm=0;
  b.allies[i].lastDance=null;
  if(b.field?.source===i)delete b.field;
  for(const enemy of b.enemies)if(enemy.curseMarks)delete enemy.curseMarks[i];
  b.allies[i].anger = 0;
  resetTacticalState(b.allies[i]);
  delete b.allies[i].advancedAction;
  delete b.allies[i].masterCover;
  if(playerReactions(b))delete b.allies[i].masterUltimateCover;
  delete b.allies[i].masterCounter;
  b.allies[i].normalSkillReady = false;
  log(b, `${m.name}は倒れた`);
}
export const battleMaxHp=(data,game,b,i)=>gardenMaxHp(maxHp(data,game.party[i]),b.allies[i]);
function healAlly(data, game, b, i, amount, overhealRate = 0, shieldActor = null) {
  const m = game.party[i];
  if (m.hp <= 0) return 0;
  if (has(b.allies[i], 'noheal', data)) { log(b, `${m.name}は呪いで回復できない`); return 0; }
  if(b.allies[i].bloodDebt)amount*=.75;
  amount *= 1 + Math.max(0, bval(b.allies[i].buffs, 'receive_heal'));
  const before = m.hp;
  const maximum = battleMaxHp(data,game,b,i);
  // 聖杖の心得は回復が許可された技能に限り、全補正後の回復量から不足HPを引く。
  const shieldCaster = shieldActor == null ? null : game.party[shieldActor];
  const surplus = Math.max(0, before + amount - maximum);
  if (shieldCaster && surplus > 0) {
    const conversion = ruleNumber(data, shieldCaster, 'f2Overheal');
    if (conversion) {
      const key = 'staff:' + shieldActor;
      const shield = receivedShieldAmount(data, game, b, i, key, surplus * conversion,
        {cap: maxHp(data, m) * .10, round: Math.round});
      if (shield) grantMasterEffect(b, i, key, {shield, remaining:2, source:shieldActor});
    }
  }
  m.hp = Math.min(maximum, Math.round(m.hp + amount));
  if (overhealRate > 0) {
    const excess = Math.max(0, Math.round(amount) - (m.hp - before));
    const old = bval(b.allies[i].buffs, 'barrier');
    const barrier=shieldCaster ? generatedShieldAmount(data,b,shieldCaster,excess*overhealRate,{allowStone:false}):excess*overhealRate;
    const shield = receivedShieldAmount(data, game, b, i, LIFE_BARRIER, barrier, {cap: maximum * f(data, 'overheal_shield_hp_cap')});
    if (shield > 0) {
      putBuff(b.allies[i].buffs, 'barrier', shield, f(data, 'overheal_shield_turns') + 1);
      if (shield > old) log(b, `${m.name}に ${shield}の生命障壁ができた`);
    }
  }
  recordRecovery(b, 'ally', i, m.hp - before);
  return m.hp - before;
}

// ---------------- 選べる行動 ----------------
/** そのキャラが使えるスキル（スキルの枠につけている通常スキル。growth.js） */
export function knownSkills(data, member) {
  return actionSkills(data, member);
}

/** 名前（「剣」「炎」「獣」）が id に当たるか */
const nameIs = (map, id, name) => map.get(id)?.name === name || id === name;

function isMagicSkill(s) {
  if (s.effect.master) return s.effect.base === 'mag' || masterTags(s).includes('magic') || songSkill(s);
  return s.effect.base === 'mag' || MAGIC_SKILL_KINDS.includes(s.kind) || ['debuff', 'delayed'].includes(s.kind);
}

/** スキルを今使えるか → 使えない理由（使えるなら ''） */
export function skillMp(data, member, skill, { battle = null, actor = null } = {}) {
  if (skill.effect?.jump_landing) return 0;
  skill = effectiveSkill(data, member, skill, { generation: battle ? battleCombatGeneration(data, battle) : undefined });
  const rate = data.balance.mp_rules?.skill_mp_per_lv ?? 0;
  const elements = skill.effect?.element ? [skill.effect.element] : skill.elements?.length ? skill.elements : ['none'];
  const neutralMagic = skill.kind === 'attack' && skill.effect?.base === 'mag'
    && elements.length > 0 && elements.every(id => id === 'none');
  const cap = data.basicJobRules?.caps?.mp_save ?? 0.5;
  const master = masterMpSave(data, member, skill, battle, actor);
  const sovereignMp = sovereignMagic(skill)
    ? sovereignValue(passiveRules(data,member),'magicMp')+ (actor!=null&&battle?.allies[actor]?sovereignEffects(battle.allies[actor],'sovereignMagicMp'):0):0;
  const extraSave=expandedMpSave(battle,actor,skill);
  const reduction = Math.min(cap, battleAffix(data,member, 'MP_SAVE') / 100
    + (neutralMagic ? memberMods(data, member).neutral_magic_mp_save ?? 0 : 0)
    + (isFixedPersonalDirect(skill,{voluntary:true})&&skill.effect?.base==='mag'?bossMpSave([...bossPassiveEffects(data,member),bossEffect(data,member.equip?.weapon)],elements):0)
    + extraSave + sovereignMp + master.rate + supportMpRate(data,member,skill,battle) + natureMpSave(data,member,skill,battle,actor)
    + legendaryMpSave(data,member,skill,battle,actor)
    + finalMpSave(data,member,skill,battle,actor)
    + horizonMpSave(data,member,skill,battle,actor)+firstLegendMpSave(data,member,skill,battle,actor));
  if(skill.id==='druid_A07'&&actor!=null&&battle?.allies[actor]?.beast)return 0;
  const weaponSkill = skill.kind === 'attack' && (skill.effect?.base ?? 'weapon') === 'weapon';
  const weaponMul = weaponSkill ? weaponTraits(data, member.equip?.weapon, battle??member).weapon_skill_mp_mul ?? 1 : 1;
  const base = skill.mp * (1 + rate * (member.lv - 1));
  const cost=(r, surchargeOverride=null)=>{
    const multiplier=Math.max(1-cap,(1-r)*weaponMul);
    let value=Math.ceil(base*multiplier);
    if (master.minimum > 0) {
      const floor = Math.ceil(base * (1 - cap));
      const costWithMinimumSaving = Math.max(floor, Math.ceil(base * weaponMul) - master.minimum);
      value = Math.min(value, costWithMinimumSaving);
    }
    if(skill.effect?.rules?.horizon?.forecast&&battle?.allies[actor]&&!battle.allies[actor].f2Booked)value-=ruleNumber(data,member,'f2Forecast');
    let surcharge=0;
    if (skill.mp>0&&!skill.isFinal&&masterTags(skill).includes('summon')) {
      const rate=passiveRules(data,member).reduce((a,p)=>Math.max(a,p.arcana_overcast?.cost??0),0);
      if(rate>0)surcharge=surchargeOverride??Math.ceil(value*rate);
    }
    value+=surcharge;
    if (!skill.mp || skill.isFinal) return {value,surcharge};
    const minimum = data.basicJobRules?.rounding?.minimum_mp ?? 1;
    value = firstLegendMpCost(data, member, skill, battle, actor, Math.max(minimum, value));
    const ally = battle?.allies[actor], rules = skill.effect?.rules;
    if (ally && rules?.enchantedMpDiscount && allySeaEnchant(ally)) value -= rules.enchantedMpDiscount;
    if (rules?.repeatMpDiscount && ally?.legendChain?.id === skill.id) value -= rules.repeatMpDiscount;
    return {value:Math.max(minimum, value),surcharge};
  };
  const old=cost(reduction);
  const stone=skill.mp>0&&!skill.isFinal?loadoutStoneValue(battle,member,skill,'support_mp',['MP'])/100:0;
  if(!stone||old.value<=0)return old.value;
  const next=cost(Math.min(.5,reduction+stone),old.surcharge).value;
  return Math.min(old.value,Math.max(next,Math.min(old.value,Math.ceil(base*.50)+old.surcharge),1));
}

function ownedSongs(b, actor, target) {
  return Object.entries(b.allies[target].masterEffects ?? {})
    .filter(([, effect]) => effect.song && effect.source === actor && effect.remaining > 0);
}

function songEndBlock(game, b, actor, skill) {
  if (!skill.effect.rules?.song_end) return '';
  return game.party.some((member, target) => member.hp > 0 && !isPetrified(b, target) && ownedSongs(b, actor, target).length)
    ? '' : '終了できる自分の歌がない';
}

function isMpTransfer(skill) {
  return skill.kind === 'mp_give' && skill.effect.transfer;
}

function mpTransferFundingBlock(data, game, b, actor, skill) {
  const member=game.party[actor];
  return battleMpBudgetActive(b) && member.mp<=skillMp(data,member,skill,{battle:b,actor})
    ? '技能の消費後に渡せるMPがない' : '';
}

function mpTransferTargetBlock(data, game, b, actor, target) {
  const member = game.party[target];
  if (target === actor) return '自分には渡せない';
  if (!member || member.hp <= 0 || isPetrified(b, target)) return 'MPを渡せる味方を選んでください';
  return member.mp >= maxMp(data, member) ? 'MPが満タン' : '';
}

// 巫女の回復・治療は、戦闘メニューと回答直前で同じ対象条件を確認する。
function shrineCureTargetBlock(data, game, b, target, skill) {
  const member = game.party[target];
  if (!member || member.hp <= 0 || isPetrified(b, target)) return '生存している対象を選んでください';
  return mysticCureIds(data, b, target, skill.effect.rules.mystic).length ? '' : '治せる状態異常がない';
}

function shrineOfferingRecovery(data, member, rule) {
  const maximum = maxMp(data, member);
  return Math.min(rule.restore, Math.floor(maximum * rule.mpRestoreCapMaxMp), maximum - member.mp);
}

// 検証用の旧技能カタログだけが旧ID固有の条件を持つ。
// 現行カタログの技能には効果マスターから判定する新経路だけを適用する。
const historicalSkill = (data, skill) => !data.currentSkillCatalogOnly && !skill.skillRefreshVersion;

function shrineNoEffectBlock(data, game, b, actor, skill) {
  if (skill.id === 'shrine_maiden_A09') {
    const blocked=generationBudgetBlock(b);
    if(blocked)return blocked;
  }
  if (battleCombatGeneration(data, b) !== DEX_COMBAT) return '';
  if (skill.id === 'shrine_maiden_A02' && !game.party.some((_, target) => !shrineCureTargetBlock(data, game, b, target, skill))) {
    return '治せる状態異常のある味方がいない';
  }
  if (skill.id === 'shrine_maiden_A09' && !game.party.some((member, target) =>
    target !== actor && member.hp > 0 && !isPetrified(b, target) &&
    shrineOfferingRecovery(data, member, skill.effect.rules.mystic) > 0
  )) return 'MPを回復できる味方がいない';
  return '';
}

// 旧技能カタログの再現検証用。現行技能は効果別の判定を使う。
function berserkerNoEffectBlock(data, b, actor, skill) {
  if (battleCombatGeneration(data, b) !== DEX_COMBAT) return '';
  const a = b.allies[actor];
  if (skill.id === 'berserker_A05' && !(a.anger > 0) && !a.masterEffects?.berserker_A03)
    return '怒気も「吼える」の効果もない';
  if (skill.id === 'berserker_A07' && !skill.effect.rules?.cure_statuses?.some(id => a.statuses?.[id]))
    return '解除できる状態異常がない';
  return '';
}

// 準備だけの技は、戦闘中に使える対象技能が装着されていることを確認する。
function preparationTargetBlock(data, game, b, i, skill) {
  if (battleCombatGeneration(data,b) !== DEX_COMBAT) return '';
  const hpPreparation = skill.id === 'dark_knight_A06';
  if (!hpPreparation && skill.id !== 'dragoon_A06' && !skill.effect.rules?.prepare_next_jump) return '';
  const member = game.party[i];
  const supported = knownSkills(data,member).some(candidate => !skillEquipmentBlock(data,member,candidate)
    && (hpPreparation ? candidate.effect.rules?.hp_cost > 0 : candidate.kind === 'jump' && !candidate.isFinal && candidate.effect.rules?.jump));
  return supported ? '' : hpPreparation ? 'HPを消費する技能を装着してください' : '跳躍技能を装着してください';
}

const preciseAdvancedActions = new Set(['ninja_A02','ninja_A08','ninja_A09','witch_A05','witch_A07','witch_A09','spellblade_A06','spellblade_A07','hexer_A07']);
function temple3PendingBlock(data, game, b, i, skill, action) {
  if (battleCombatGeneration(data,b) !== DEX_COMBAT) return '';
  if (skill.job === 'dark_knight' && skill.effect.rules?.hp_cost && game.party[i].hp <= hpPayment(data,game,b,i,skill))
    return 'HPの支払い後に1以上残す必要がある';
  if (preciseAdvancedActions.has(skill.id))
    return advancedSkillBlock(data,game,b,i,skill) || advancedTargetBlock(data,game,b,i,skill,action.target,action);
  if (skill.job === 'apothecary')
    return trioBlock(data,game,b,i,skill) || trioTargetBlock(data,game,b,i,skill,action.target,action);
  return '';
}

const temple4EnemyTargets = new Set(['gladiator_A01','gladiator_A03','gladiator_A08','assassin_A03','executioner_A03','bounty_hunter_A01','bounty_hunter_A06','puppeteer_A07']);
function temple4SelectedEnemyBlock(data, b, skill, index) {
  if (battleCombatGeneration(data,b) === DEX_COMBAT && temple4EnemyTargets.has(skill.id)
      && !(b.enemies[index]?.hp > 0)) return '生存している敵を選んでください';
  return '';
}
function weaponSetupBlock(data, game, b, i, skill) {
  if (battleCombatGeneration(data,b) !== DEX_COMBAT || !['assassin_A03','executioner_A03','executioner_A07','bounty_hunter_A05'].includes(skill.id)) return '';
  const member = game.party[i];
  return knownSkills(data,member).some(x=>x.kind==='attack' && !x.isFinal && weaponSkill(x) && !skillEquipmentBlock(data,member,x))
    ? '' : '追撃に使える武器技能を装着してください';
}
function temple4PendingBlock(data,game,b,i,skill,action) {
  if (battleCombatGeneration(data,b) !== DEX_COMBAT) return '';
  if (skill.job==='gunner' && (skill.effect.rules?.ammo || skill.effect.rules?.reload))
    return advancedSkillBlock(data,game,b,i,skill) || advancedTargetBlock(data,game,b,i,skill,action.target,action);
  if (skill.job==='summoner')
    return natureBlock(data,game,b,i,skill) || natureTargetBlock(data,game,b,i,skill,action.target,action);
  return '';
}

function temple4AllyTargetBlock(data, game, b, target, skill) {
  if (battleCombatGeneration(data, b) !== DEX_COMBAT
      || !['onmyoji_A03','onmyoji_A08','strategist_A03','strategist_A07'].includes(skill.id)) return '';
  if (!game.party[target]?.hp || isPetrified(b, target)) return '生存している対象を選んでください';
  if (skill.id === 'onmyoji_A08') return shrineCureTargetBlock(data, game, b, target, skill);
  if (skill.id === 'onmyoji_A03')
    return masterShieldRoom(data, game, b, target, skill.id)>0 ? '' : '防護が上限に達している';
  const index = b.queue.findIndex(u => u.side==='ally' && u.i===target);
  if (index<0) return '未行動の味方を選んでください';
  if (skill.id === 'strategist_A07') return index>0 ? '' : 'すでに待機列の先頭にいる';
  const queued=b.queue[index], newSpeed=(queued.spd??battleStats(data,game,b,target).spd)*(1+skill.effect.rules.order_speed);
  return b.queue.slice(0,index).some(u=>newSpeed>(u.spd??0)) ? '' : '行動順が早まらない';
}

function temple4NoEffectBlock(data, game, b, skill) {
  if (battleCombatGeneration(data, b) !== DEX_COMBAT) return '';
  if (['onmyoji_A03','onmyoji_A08','strategist_A03','strategist_A07'].includes(skill.id)
      && game.party.every((_, target) => temple4AllyTargetBlock(data, game, b, target, skill)))
    return skill.id==='onmyoji_A08' ? '治せる状態異常のある味方がいない'
      : skill.id==='onmyoji_A03' ? '防護を付与できる味方がいない' : '行動順を早められる味方がいない';
  return '';
}

const temple5HealingActions = new Set(['druid_A06','cook_A02','cook_A05']);
function temple5AllyTargetBlock(data,game,b,skill,target) {
  if (!historicalSkill(data,skill) || battleCombatGeneration(data,b)!==DEX_COMBAT || !temple5HealingActions.has(skill.id)) return '';
  const member=game.party[target];
  if (!member?.hp || isPetrified(b,target)) return '生存している対象を選んでください';
  if (member.hp<maxHp(data,member) && !has(b.allies[target],'noheal',data)) return '';
  if (skill.id==='cook_A05' && member.mp<maxMp(data,member)) return '';
  return skill.id==='cook_A05' ? 'HPもMPも回復できない' : 'HPを回復できない';
}
function temple5NoEffectBlock(data,game,b,skill) {
  if (battleCombatGeneration(data,b) === DEX_COMBAT && temple5HealingActions.has(skill.id)
      && game.party.every((_,target)=>temple5AllyTargetBlock(data,game,b,skill,target)))
    return '回復できる味方がいない';
  return '';
}
function temple5PendingBlock(data,game,b,i,skill,action) {
  if (battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
  const beastBlock=b.allies[i].beast ? natureBlock(data,game,b,i,skill) : '';
  if (beastBlock) return beastBlock;
  if (skill.job==='druid') return natureBlock(data,game,b,i,skill)
    || natureTargetBlock(data,game,b,i,skill,action.target,action) || temple5AllyTargetBlock(data,game,b,skill,action.target);
  if (skill.job==='cook') {
    if (['cook_A01','cook_A06'].includes(skill.id)&&!['meat','vegetable','soup'].includes(action.element))
      return '皿の味を選んでください';
    return civicBlock(data,game,b,i,skill) || civicTargetBlock(data,game,b,i,skill,action.target,action)
      || temple5AllyTargetBlock(data,game,b,skill,action.target);
  }
  return '';
}

const merchantPreciseAllies = new Set(['merchant_A01','merchant_A02','merchant_A04','merchant_A05']);
function merchantEffectTarget(data,game,b,i,skill,target) {
  if (!historicalSkill(data,skill) || battleCombatGeneration(data,b)!==DEX_COMBAT || !merchantPreciseAllies.has(skill.id)) return '';
  const m=game.party[target],a=b.allies[i];
  if (!m?.hp || isPetrified(b,target)) return '生存している対象を選んでください';
  if (skill.id==='merchant_A01' && (a.supply??0)<3 && (a.supplyGained??0)<3) return '';
  if (skill.id==='merchant_A01'||skill.id==='merchant_A04')
    return masterShieldRoom(data,game,b,target,skill.id)>0 ? '' : '防護が上限に達している';
  return m.hp<maxHp(data,m) && !has(b.allies[target],'noheal',data) ? '' : 'HPを回復できない';
}
function temple6SupportBlock(data,game,b,i,skill) {
  if (!historicalSkill(data,skill) || skill.job!=='merchant' || battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
  if (merchantPreciseAllies.has(skill.id)
      && game.party.every((_,target)=>merchantEffectTarget(data,game,b,i,skill,target))) return '効果を受けられる味方がいない';
  if (skill.id==='merchant_A09' && !game.party.some((m,t)=>m.hp>0&&!isPetrified(b,t)
      && (m.hp<maxHp(data,m)&&!has(b.allies[t],'noheal',data) || !generationBudgetBlock(b)&&t!==i&&m.mp<maxMp(data,m))))
    return '補給できる味方がいない';
  return '';
}
function temple6SupportPending(data,game,b,i,skill,action) {
  if (battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
  if (skill.job==='merchant') return civicBlock(data,game,b,i,skill) || temple6SupportBlock(data,game,b,i,skill)
    || civicTargetBlock(data,game,b,i,skill,action.target,action) || merchantEffectTarget(data,game,b,i,skill,action.target);
  if (skill.job==='beastmaster') {
    if (skill.id==='beastmaster_A08') {
      const targets=action.targets??[action.target],limit=skill.effect.target_limit??1;
      if (!Array.isArray(targets)||targets.length===0||targets.length>limit||new Set(targets).size!==targets.length
          || targets.some(t=>!(b.enemies[t]?.hp>0))) return '生存している敵を選んでください';
    }
    return advancedSkillBlock(data,game,b,i,skill) || advancedTargetBlock(data,game,b,i,skill,action.target,action);
  }
  return '';
}

function asceticNoEffectBlock(data,game,b,i,skill) {
  if (!historicalSkill(data,skill) || battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
  const unit=b.allies[i], member=game.party[i];
  if (skill.id==='ascetic_A01') {
    if (has(unit,'noheal',data)) return 'HPを回復できない';
    // HPが満タンでも、満了前の生命障壁を更新できる装備には用途がある。
    const barrier = battleAffix(data,member,'OVERHEAL_SHIELD')>0
      && masterShieldRoom(data,game,b,i)+bval(unit.buffs,'barrier')>0;
    if (member.hp>=maxHp(data,member) && !barrier) return 'HPを回復できない';
  }
  if (skill.id==='ascetic_A05' && !skill.effect.rules.cure_statuses.some(id=>unit.statuses?.[id])) return '解除できる状態異常がない';
  return '';
}
function temple6Pending(data,game,b,i,skill,action) {
  if (battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
  if (skill.job==='ascetic') return asceticNoEffectBlock(data,game,b,i,skill);
  if (skill.job==='bounty_hunter')
    return advancedSkillBlock(data,game,b,i,skill) || advancedTargetBlock(data,game,b,i,skill,action.target,action);
  if (skill.job==='astrologer')
    return natureBlock(data,game,b,i,skill) || natureTargetBlock(data,game,b,i,skill,action.target,action);
  if (skill.job==='necromancer')
    return mysticSkillBlock(b,i,skill) || necromancerTargetBlock(data,b,skill,action.target)
      || advancedTargetBlock(data,game,b,i,skill,action.target,action);
  return temple6SupportPending(data,game,b,i,skill,action);
}
function necromancerTargetBlock(data,b,skill,target) {
  if (battleCombatGeneration(data,b)!==DEX_COMBAT || skill.job!=='necromancer') return '';
  if (skill.kind==='attack' && skill.effect.tgt==='all')
    return livingEnemies(b).length ? '' : '生存している敵を選んでください';
  if (['attack','debuff'].includes(skill.kind) && !enemyCanAct(b.enemies[target]??{hp:0})) return '生存している敵を選んでください';
  return '';
}

function temple7Pending(data,game,b,i,skill,action) {
  if (battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
  if (['alchemist','machinist'].includes(skill.job))
    return trioBlock(data,game,b,i,skill) || trioTargetBlock(data,game,b,i,skill,action.target,action);
  if (skill.job==='puppeteer')
    return advancedSkillBlock(data,game,b,i,skill) || advancedTargetBlock(data,game,b,i,skill,action.target,action);
  if (skill.job==='archaeologist')
    return civicBlock(data,game,b,i,skill) || civicTargetBlock(data,game,b,i,skill,action.target,action);
  return '';
}

function jesterLureBlock(data,b,skill,target) {
  if (!historicalSkill(data,skill) || skill.id!=='jester_A09' || battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
  const enemy=b.enemies[target];
  if (!enemyCanAct(enemy??{hp:0})) return '生存している敵を選んでください';
  if (enemyStatusTier(data,enemy,'taunt')==='×')
    return '囮の誘導が効かない敵';
  return '';
}
function temple7SupportBlock(data,game,b,i,skill) {
  if (!historicalSkill(data,skill) || battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
  const a=b.allies[i],m=game.party[i];
  if (skill.id==='jester_A07' && a.decoy?.hp>0 && a.decoy.hp>=a.decoy.maxHp) return '囮の耐久が満タン';
  if (skill.id==='gambler_A07' && a.comebackTickets>0) {
    const barrier = battleAffix(data,m,'OVERHEAL_SHIELD')>0 && masterShieldRoom(data,game,b,i)+bval(a.buffs,'barrier')>0;
    if (has(a,'noheal',data) || m.hp>=maxHp(data,m)&&!barrier) return 'HPを回復できない';
  }
  if (skill.id==='gambler_A03') {
    const ultimates=ultimateSkills(data,m).filter(skill => !(ultimateRules(data).once_per_battle && a.once.includes(skill.id)));
    const eligible=[...knownSkills(data,m),...ultimates];
    if (!eligible.some(s=>s.kind==='attack' && s.effect.rules?.gamble && !skillEquipmentBlock(data,m,s)))
      return '大勝負できる攻撃を装着してください';
  }
  if (skill.id==='jester_A09' && b.enemies.every((_,t)=>jesterLureBlock(data,b,skill,t)))
    return '囮へ誘導できる敵がいない';
  return '';
}
function temple7SupportPending(data,game,b,i,skill,action) {
  if (battleCombatGeneration(data,b)!==DEX_COMBAT || !['jester','gambler'].includes(skill.job)) return '';
  if (skill.id==='jester_A04') {
    const targets=action.targets??[action.target],limit=skill.effect.target_limit??1;
    if (!Array.isArray(targets)||targets.length===0||targets.length>limit||new Set(targets).size!==targets.length
        || targets.some(t=>!enemyCanAct(b.enemies[t]??{hp:0}))) return '生存している敵を選んでください';
  }
  return temple7SupportBlock(data,game,b,i,skill) || jesterLureBlock(data,b,skill,action.target)
    || advancedSkillBlock(data,game,b,i,skill) || advancedTargetBlock(data,game,b,i,skill,action.target,action);
}

const legendaryAllyChecks=new Set(['hero_A02','hero_A03','hero_A05','sage_A05','saint_A01','saint_A02','saint_A04','saint_A07','overlord_A04']);
const legendaryEnemyChecks=new Set(['hero','demon_lord','sword_saint','sage','saint','overlord']);
function legendaryUsefulAlly(data,game,b,i,skill,target){
  if(battleCombatGeneration(data,b)!==DEX_COMBAT||!legendaryAllyChecks.has(skill.id))return '';
  const m=game.party[target],a=b.allies[target];
  if(!m?.hp||isPetrified(b,target))return '生存中の味方を選ぶ';
  if(['hero_A02','overlord_A04'].includes(skill.id)&&i===target)return '自分以外を選ぶ';
  if(skill.id==='saint_A07'&&a.saintWardApplied)return 'この味方には既に護符を付けた';
  if(['hero_A05','saint_A02'].includes(skill.id))
    return masterShieldRoom(data,game,b,target,skill.id)>0?'':'防護が上限に達している';
  if(['hero_A03','saint_A01','saint_A04'].includes(skill.id)){
    if(skill.id==='saint_A04'&&legendaryCurable(data,a))return '';
    return legendaryCanHeal(data,game,b,target)?'':'HPを回復できない';
  }
  return '';
}
function legendaryCurable(data,a) {
  return Object.keys(a.statuses??{}).some(id=>id!=='petrify'&&universalCureStatus(data.statusEffects.get(id)));
}
function legendaryCanHeal(data,game,b,target) {
  const m=game.party[target];
  return m?.hp>0&&!isPetrified(b,target)&&m.hp<maxHp(data,m)&&!has(b.allies[target],'noheal',data);
}
function legendaryNoEffectBlock(data,game,b,i,skill){
  if(battleCombatGeneration(data,b)!==DEX_COMBAT)return '';
  if(legendaryAllyChecks.has(skill.id)&&game.party.every((_,target)=>legendaryUsefulAlly(data,game,b,i,skill,target)))
    return '効果を受けられる味方がいない';
  if(['hero_A07','saint_A05','saint_A08'].includes(skill.id)
      && !game.party.some((m,target)=>legendaryCanHeal(data,game,b,target)
         ||skill.id==='saint_A08'&&m.hp>0&&!isPetrified(b,target)&&legendaryCurable(data,b.allies[target])))
    return '回復・治療できる味方がいない';
  if(skill.id==='sage_A06'&&game.party[i].mp>=maxMp(data,game.party[i])) return 'MPが満タン';
  if(skill.id==='overlord_A05'&&!game.party.some((m,target)=>target!==i&&m.hp>0&&!isPetrified(b,target)))
    return '支援できる味方がいない';
  return '';
}
function legendaryPending(data,game,b,i,skill,action){
  if(battleCombatGeneration(data,b)!==DEX_COMBAT||!legendaryEnemyChecks.has(skill.job))return '';
  return legendaryBlock(data,game,b,i,skill)||finalBlock(data,game,b,i,skill)
    ||legendaryNoEffectBlock(data,game,b,i,skill)
    ||legendaryUsefulAlly(data,game,b,i,skill,action.target)
    ||legendaryTargetBlock(game,b,i,skill,action.target)||finalTargetBlock(game,b,i,skill,action.target,action);
}

const supportContext={maxHp,shieldRoom:masterShieldRoom};
function sovereignCurable(data,b,t) {
  return Object.keys(b.allies[t]?.statuses??{}).filter(id=>universalCureStatus(data.statusEffects.get(id)));
}
function sovereignBattleBlock(data,game,b,i,skill,t) {
  return sovereignSupportBlock(game,b,i,skill,t,{petrified:j=>isPetrified(b,j),curable:j=>sovereignCurable(data,b,j),
   shieldRoom:j=>masterShieldRoom(data,game,b,j,skill.id)});
}

function pureCureBlock(data, game, b, i, skill, target) {
  if (!currentPureCure(skill)) return '';
  const why = t => cureRecipientBlock(data, skill, game.party[t], b.allies[t]?.statuses);
  if (skill.effect.tgt === 'self') return why(i);
  if (skill.kind === 'cure_all' || skill.effect.tgt === 'all') return game.party.some((_, t) => !why(t)) ? '' : '治療できる状態異常がない';
  if (target != null) return why(target);
  return game.party.some((_, t) => !why(t)) ? '' : '治療できる状態異常がない';
}

function skillBlock(data, game, b, i, s) {
  const m = game.party[i];
  const a = b.allies[i];
  const historical = historicalSkill(data, s);
  const equipmentReason = skillEquipmentBlock(data, m, s);
  if (equipmentReason) return equipmentReason;
  const extraReason=expandedBlock(data,game,b,i,s);
  if(extraReason)return extraReason;
  const cureReason = pureCureBlock(data, game, b, i, s);
  if (cureReason) return cureReason;
  const fundingReason=isMpTransfer(s) ? mpTransferFundingBlock(data, game, b, i, s) : '';
  if (fundingReason) return fundingReason;
  const finaleReason = songEndBlock(game, b, i, s);
  if (finaleReason) return finaleReason;
  const shrineReason = (historical ? shrineNoEffectBlock(data, game, b, i, s) || berserkerNoEffectBlock(data, b, i, s) : '')
    || supportSkillBlock(data,game,b,i,s,supportContext);
  if (shrineReason) return shrineReason;
  const tacticsReason=historical ? temple4NoEffectBlock(data,game,b,s) || weaponSetupBlock(data,game,b,i,s) || temple5NoEffectBlock(data,game,b,s) || asceticNoEffectBlock(data,game,b,i,s) : '';
  if (tacticsReason) return tacticsReason;
  const supportReason=historical ? temple7SupportBlock(data,game,b,i,s) : '';
  if (supportReason) return supportReason;
  const stagecraftReason=stagecraftBlock(b,i,s,Boolean(stagecraftRule(s)?.insurance && knownSkills(data,m).some(k=>stagecraftRule(k)?.gamble&&!skillEquipmentBlock(data,m,k))));
  const industry=industryRule(s);
  if(industry?.repair&&!game.party.some((m,t)=>m.hp>0&&repairable(b.allies[t])))return '耐久が減った随伴物がいない';
  if(industry?.partyAccuracy&&!livingEnemies(b).some(t=>industryAnalyzed(data,game,b.enemies[t])))return '鑑定済みの敵がいない';
  const advancedBlock = stagecraftReason || gardenBlock(b,i,s) || preparationTargetBlock(data, game, b, i, s) || advancedSkillBlock(data, game, b, i, s);
  if (advancedBlock) return advancedBlock;
  const horizonReason=legendBlock(data,game,b,i,s)||horizonBlock(data,game,b,i,s);
  if(horizonReason)return horizonReason;
  if(s.effect.rules?.arcana_poison_amp&&!b.enemies.some(e=>enemyCanAct(e)&&arcanaAmpTarget(e))) return '増幅できる毒・猛毒がない';
  const cure=s.effect.rules?.arcana_cure;
  if(cure && s.kind==='cure' && !b.allies.some((a,t)=>game.party[t].hp>0&&!isPetrified(b,t)&&arcanaCureIds(data,a,cure).length))
    return '治せる異常がない';
  const mysticBlock = mysticSkillBlock(b, i, s);
  if (mysticBlock) return mysticBlock;
  const trioReason = trioBlock(data, game, b, i, s);
  if (trioReason) return trioReason;
  const civicReason = civicBlock(data, game, b, i, s) || (historical ? temple6SupportBlock(data,game,b,i,s) : '');
  if (civicReason) return civicReason;
  const natureReason = natureBlock(data,game,b,i,s);
  if (natureReason) return natureReason;
  const legendaryReason = historical ? legendaryBlock(data,game,b,i,s) || legendaryNoEffectBlock(data,game,b,i,s) : '';
  if (legendaryReason) return legendaryReason;
  const finalReason=historical ? finalBlock(data,game,b,i,s) : '';
  if(finalReason)return finalReason;
  if (s.isFinal && !s.effect.jump_landing && (m.ultimateGauge ?? 0) < (ultimateRules(data).gauge_max ?? 100)) return '必殺技ゲージが足りない';
  if (s.isFinal && !s.effect.jump_landing && ultimateRules(data).once_per_battle && a.once.includes(s.id)) return 'この戦闘ではもう使った';
  if (s.effect.require_weapon && (!m.equip.weapon || gearDef(data, m.equip.weapon).kind !== s.effect.require_weapon)) {
    return `${data.weaponTypes.get(s.effect.require_weapon)?.name ?? s.effect.require_weapon}を装備すると使える`;
  }
  const mp = skillMp(data, m, s, { battle: b, actor: i });
  if (m.mp < mp) return 'MP が足りない';
  if (isMpTransfer(s) && m.mp === mp) return '渡せるMPが残らない';
  if (s.effect.once && a.once.includes(s.id)) return 'この戦闘ではもう使った';
  if ((ATTACK_SKILL_KINDS.includes(s.kind) || masterTags(s).includes('attack_prepare')) && has(a, 'no_attack_skill', data)) return '恐怖で使えない';
  if (isMagicSkill(s) && has(a, 'no_magic', data)) return '沈黙で使えない';
  if (!isMagicSkill(s) && (['attack', 'fixed_damage', 'self_buff', 'imbue'].includes(s.kind) || masterTags(s).includes('physical')) && has(a, 'no_phys_skill', data)) return '封印で使えない';
  if (s.kind === 'utility' && !s.effect.master && !['thief_p2_s1', 'hunter_p2_s1'].includes(s.id)) return '効果が設定されていません';
  if (s.effect.imbue_only && !a.imbue) return '剣気をまとっていない';
  return '';
}

const CURRENT_BATTLE_ITEM_EFFECTS = new Set(['heal_hp', 'heal_hp_pct', 'heal_hp_all', 'heal_hp_all_pct',
  'heal_mp', 'heal_mp_pct', 'revive_pct', 'cure_status', 'escape', 'inspect_weakness']);
const LEGACY_BATTLE_ITEM_EFFECTS = new Set(['receive_heal', 'buff_str', 'buff_mag', 'buff_def', 'buff_res',
  'buff_spd', 'buff_crt', 'alchemy_buff', 'alchemy_debuff', 'alchemy_attack']);
const currentBattleItems = data => data.currentBattleOnly && affixV4Active(data);
function battleItemBlock(data, game, b, actor, item) {
  if (!item || !(game.items?.[item.id] > 0)) return 'この道具は使えません';
  if (!CURRENT_BATTLE_ITEM_EFFECTS.has(item.effect) &&
      (currentBattleItems(data) || !LEGACY_BATTLE_ITEM_EFFECTS.has(item.effect)))
    return !currentBattleItems(data) && INCENSE_EFFECTS.includes(item.effect) ? '香は戦闘の外で焚く' : '戦闘では使えない';
  if (item.effect === 'escape' && (b.allies[actor].beast || fleeRate(data, game, b, actor) <= 0)) return '逃げられない';
  return '';
}
// 香（属性よけ・状態異常よけ）は戦闘の外で使い、数戦のあいだ効く（dungeon.js の useIncense）。
export const INCENSE_EFFECTS = Object.freeze(['resist_elem_all', 'resist_status_all', OFFENSIVE_INCENSE]);

/** 逃げられる確率。装備の逃走補正は逃げる行動を選ぶ本人の分だけを足す。 */
export function fleeRate(data, game, b, actor = b.turn?.side === 'ally' ? b.turn.i : null) {
  const al = game.party.map((m, i) => i).filter((i) => canAct(game, b, i));
  const ae = b.enemies.filter(enemyCanAct);
  if (!b.canFlee || al.some((i) => has(b.allies[i], 'noevade_noflee', data))) return 0;
  const avg = (arr) => arr.reduce((x, y) => x + y, 0) / Math.max(1, arr.length);
  const sts = al.map((i) => battleStats(data, game, b, i));
  const staged = battleCombatGeneration(data, b) === DEX_COMBAT;
  const base = staged ? normalizedFleeBase(data, avg(sts.map(s => s.spd)), avg(ae.map(e => e.spd)),
    avg(sts.map(s => s.luk)), avg(al.map(i => game.party[i].lv)), avg(ae.map(e => e.lv))) : evaluate(f(data, 'flee'), {
    spd_diff: avg(sts.map((s) => s.spd)) - avg(ae.map((e) => e.spd)),
    luk: avg(sts.map((s) => s.luk)),
    lv_diff: avg(al.map((i) => game.party[i].lv)) - avg(ae.map((e) => e.lv)),
  });
  const bonus = al.includes(actor) ? battleAffix(data,game.party[actor], 'FLEE') / 100 + ruleNumber(data, game.party[actor], 'flee') : 0;
  const { min, max } = staged ? data.combatRulebook.weaponBalance.speed.escapeProposal : { min: 0.1, max: 0.95 };
  return Math.max(min, Math.min(max, base + bonus));
}

/** 味方 i が選べる行動 */
function skillMpBoost(data, member, skill, baseMp) {
  if (skill.isFinal || skill.kind !== 'attack' || skill.effect.base !== 'mag') return null;
  const boost = passiveRules(data, member).find(rule => rule.mp_boost)?.mp_boost;
  if (!boost || boost.mp_ratio == null) return boost;
  return { ...boost, mp: Math.ceil(baseMp * boost.mp_ratio) };
}

// 装着したパッシブの追加効果は、基本MPに加えて払える場合に自動発動する。
function automaticSkillExtras(data, member, skill, battle, actor, baseMp) {
  if (!battle || actor == null || !skill.f2Plan) return { boost: null, forecastSwitch: false, extraMp: 0 };
  const boost = skillMpBoost(data, member, skill, baseMp);
  const autoBoost = boost && member.mp >= baseMp + (boost.mp ?? 0) ? boost : null;
  const forecastSwitch = ['heal','shield'].includes(skill.effect.rules?.horizon?.forecast)
    && Boolean(perk(data,member,'astrologer')) && member.mp >= baseMp + 2;
  return { boost: autoBoost, forecastSwitch, extraMp: (autoBoost?.mp ?? 0) + (forecastSwitch ? 2 : 0) };
}

export function battleSkillMp(data, member, skill, { battle = null, actor = null } = {}) {
  const current = effectiveSkill(data, member, skill, { generation: battle ? battleCombatGeneration(data,battle) : undefined });
  const base = skillMp(data, member, current, { battle, actor });
  return base + automaticSkillExtras(data,member,current,battle,actor,base).extraMp;
}

// Re-check when the command menu opens and a new enemy reflection is active.
function legalDirectPath(data,game,b) {
  const opt=readCombatFormula(b),formula=opt?.affinityMode!=='legacy'?opt:null;
  for(const [actor,member] of game.party.entries()) {
    if(!canAct(game,b,actor)||['sleep','stun','freeze','petrify','confusion','charm'].some(id=>b.allies[actor].statuses[id]))continue;
    const ally=b.allies[actor];
    const skills=[null,...knownSkills(data,member),...ultimateSkills(data,member)].filter(skill=>!skill||skill.kind==='attack'&&!skillBlock(data,game,b,actor,skill));
    for(const authored of skills) {
      const choices=authored?.effect.rules?.choose_element??authored?.effect.choose_element??[];
      for(const element of choices.length?choices:[undefined]) {
        const skill=element?skillWithSelectedElement(authored,element):authored;
        const forced=forcedTauntTarget(data,b,actor,skill?{type:'skill',skillId:skill.id}:{type:'attack'},member);
        for(const target of (forced!=null?[forced]:livingEnemies(b))) {
          const protector=redesignCoverFor(b,target),index=protector>=0?protector:target,enemy=b.enemies[index];
          if(!enemyCanAct(enemy))continue;
          const origin=b.magicStoneLoadouts?startMagicStoneRoot(b,member,actor,skill,1,index,{normal:!skill}):null;
          const root=origin?magicStoneDirectRoot({...b,voluntaryActor:actor,magicStoneRoot:origin},member,actor,skill,{primary:true,selectedNormal:!skill}):null;
          const profile=attackProfile(data,member,ally,enemy,skill,false,id=>elementMul(data,enemy,id),formula);
          const plan=root?stoneAttackPlan(data,member,ally,skill,profile,root):null;
          const parts=normalizeAttackElements(plan?.elements??profile.elements).map(el=>({element:el,magic:profile.kind==='mag',damage:elementMul(data,enemy,el)>0||specialDamageAffinity(enemy,el,profile.kind==='mag',0)>0?1:0}));
          if(classifyEnemyDamage(enemy,parts).damage>0)return true;
        }
      }
    }
  }
  return false;
}
export function actionOptions(data, game, b, i) {
  ensureSpecialAttackPath(b,()=>legalDirectPath(data,game,b),{log:message=>log(b,message)});
  const entry = s => {
    const historical = historicalSkill(data, s);
    const boost = !s.f2Plan && !data.currentSkillCatalogOnly ? skillMpBoost(data, game.party[i], s, skillMp(data,game.party[i],s,{battle:b,actor:i})) : null;
    const targetReasons = s.effect.rules?.move_mark ? Object.fromEntries(b.enemies.map((_,index)=>[index,activeMark(game,b,i)?.target===index?'現在の標的と別の敵を選ぶ':''])) : s.kind === 'utility' && s.effect.rules?.steal ? Object.fromEntries(b.enemies.map((enemy, index) => {
      return [index, enemy.stolen ? 'すでに盗んでいる' : stealableIds(data, enemy).length ? '' : '盗める物を持っていない'];
    })) : {};
    // 実行時に対象ごとに確かめる条件は、メニューの段階でも示して押せないようにする（答えた後に失敗させない）。
    if (historical && battleCombatGeneration(data,b) === DEX_COMBAT && temple4EnemyTargets.has(s.id))
      for (let index=0;index<b.enemies.length;index++) targetReasons[index] ||= temple4SelectedEnemyBlock(data,b,s,index);
    if (s.job==='necromancer' && ['attack','debuff'].includes(s.kind) && s.effect.tgt!=='all' && battleCombatGeneration(data,b)===DEX_COMBAT)
      for (let index=0;index<b.enemies.length;index++) targetReasons[index]=necromancerTargetBlock(data,b,s,index);
    if (industryRule(s)?.noBoss||industryRule(s)?.requiresAnalysis)
      for (let j=0;j<b.enemies.length;j++){
        const r=industryRule(s);
        if(r.noBoss&&b.enemies[j].boss)targetReasons[j]='ボスには石化が効かない';
        if(r.requiresAnalysis&&!industryAnalyzed(data,game,b.enemies[j]))targetReasons[j]='鑑定済みの敵を選んでください';
      }
    if (s.effect.rules?.soul_doom) for (let j=0;j<b.enemies.length;j++) if (b.enemies[j].boss) targetReasons[j]='ボスには死の宣告が効かない';
    if (s.effect.rules?.release_curse) Object.assign(targetReasons, Object.fromEntries(b.enemies.map((_, index) => [index, ownCurseMark(b, i, index) ? '' : '自分の呪印がない'])));
    if (historical && ['archaeologist_A05', 'archaeologist_A08'].includes(s.id)) Object.assign(targetReasons, Object.fromEntries(b.enemies.map((enemy, index) => [index, enemy.civicMarks?.[i] ? '' : '鑑定印がない'])));
    const industryRepairReasons=industryRule(s)?.repair?Object.fromEntries(game.party.map((m,j)=>[j,m.hp>0&&repairable(b.allies[j])?'':'耐久が減った随伴物がいない'])):null;
    const allyTargetReasons = industryRepairReasons??( (historical && s.id === 'merchant_A03') || isMpTransfer(s) ? Object.fromEntries(game.party.map((_, index) => [index,
      mpTransferTargetBlock(data, game, b, i, index)])) : {});
    if(stagecraftRule(s)?.decoyMove) for(let t=0;t<game.party.length;t++) allyTargetReasons[t]=stagecraftTargetBlock(b,i,s,t,canAct(game,b,t));
    if(legendTarget(s)==='ally') for(let t=0;t<game.party.length;t++) allyTargetReasons[t]=legendTargetBlock(data,game,b,i,s,t);
    if(gardenRule(s)?.cultivate) for(let t=0;t<game.party.length;t++) allyTargetReasons[t]=usefulGardenTarget(b,s,t)?'':'継続回復中ではない';
    if(s.effect.rules?.blessing?.refresh)for(let target=0;target<game.party.length;target++){
      allyTargetReasons[target]=b.allies[target].masterEffects?.blessing?.shield?'':'更新対象の加護がない';
    }
    if (historical && s.id === 'shrine_maiden_A02' && battleCombatGeneration(data, b) === DEX_COMBAT)
      Object.assign(allyTargetReasons, Object.fromEntries(game.party.map((_, index) => [index,
        shrineCureTargetBlock(data, game, b, index, s)])));
    if (historical && s.kind !== 'revive') Object.assign(allyTargetReasons, apothecaryEffectTargets(data, game, b, s));
    const temple5Heal = historical && temple5HealingActions.has(s.id) && battleCombatGeneration(data,b)===DEX_COMBAT;
    if (temple5Heal) Object.assign(allyTargetReasons,Object.fromEntries(game.party.map((_,index)=>
      [index,temple5AllyTargetBlock(data,game,b,s,index)])));
    const tacticsTarget = historical && ['onmyoji_A03','onmyoji_A08','strategist_A03','strategist_A07'].includes(s.id)
      && battleCombatGeneration(data, b) === DEX_COMBAT;
    if (tacticsTarget) Object.assign(allyTargetReasons,Object.fromEntries(game.party.map((_,index)=>
      [index,temple4AllyTargetBlock(data,game,b,index,s)])));
    const merchantTarget=historical && merchantPreciseAllies.has(s.id) && battleCombatGeneration(data,b)===DEX_COMBAT;
    if (merchantTarget) {
      Object.assign(allyTargetReasons,Object.fromEntries(game.party.map((_,target)=>
        [target,merchantEffectTarget(data,game,b,i,s,target)])));
    }
    if (historical && s.id==='jester_A09' && battleCombatGeneration(data,b)===DEX_COMBAT)
      Object.assign(targetReasons,Object.fromEntries(b.enemies.map((_,index)=>[index,jesterLureBlock(data,b,s,index)])));
    const legendaryAlly=historical && legendaryAllyChecks.has(s.id)&&battleCombatGeneration(data,b)===DEX_COMBAT;
    if(legendaryAlly) for(let t=0;t<game.party.length;t++) allyTargetReasons[t]=legendaryUsefulAlly(data,game,b,i,s,t);
    if(historical&&battleCombatGeneration(data,b)===DEX_COMBAT&&legendaryEnemyChecks.has(s.job)
        && (legendaryTarget(s)==='enemy'||finalTarget(s)==='enemy'))
      for(let t=0;t<b.enemies.length;t++) targetReasons[t]=b.enemies[t]?.hp>0?'':'生存中の敵を選ぶ';
    if(sovereignTarget(s)==='ally') for(let t=0;t<game.party.length;t++) allyTargetReasons[t]=sovereignBattleBlock(data,game,b,i,s,t);
    const noTarget = Object.keys(targetReasons).length && b.enemies.every((enemy, index) => enemy.hp <= 0 || targetReasons[index]);
    if (supportRule(s) && s.effect.tgt==='single' && !['attack','debuff','status'].includes(s.kind))
      game.party.forEach((_,t)=>{allyTargetReasons[t]=supportTargetBlock(data,game,b,i,s,t,supportContext);});
    if (currentPureCure(s) && s.kind !== 'cure_all' && !['all', 'self'].includes(s.effect.tgt))
      game.party.forEach((_,t)=>{allyTargetReasons[t]=pureCureBlock(data,game,b,i,s,t);});
    // 単体MP供給の実行条件を対象選択にも共有する。満タンの味方や譲渡元自身を
    // 選んでから問題に答えて失敗することを防ぐ（MP計算・消費条件は変更しない）。
    const horizon=horizonRule(s);
    if(horizon?.target==='ally'&&['generate','transfer'].includes(horizon.mp)){
      const fee=skillMp(data,game.party[i],s,{battle:b,actor:i});
      game.party.forEach((_,target)=>{allyTargetReasons[target] ||= horizonTargetBlock(data,game,b,i,s,{target},fee);});
    }
    const curesPetrify = skillCuresPetrify(data,s);
    const noAlly = Object.keys(allyTargetReasons).length && game.party.every((member, index) => member.hp <= 0 || (b.allies[index].statuses?.petrify && !curesPetrify) || allyTargetReasons[index]);
    const steal = s.kind === 'utility' && s.effect.rules?.steal;
    let elements = s.effect.rules?.choose_element ?? s.effect.rules?.choose_mode ?? s.effect.choose_element ?? [];
    // 今と同じ使い魔の型・皿の味は選べない（選ぶと実行時に失敗する）。
    if (s.effect.rules?.familiar_mode) elements = elements.filter(mode => mode !== b.allies[i].familiar?.mode);
    if (historical && s.id==='summoner_A07' && battleCombatGeneration(data,b) === DEX_COMBAT) elements = elements.filter(mode=>mode!==b.allies[i].contract?.element);
    if (historical && s.id === 'machinist_A04') elements = trioModeChoices(data,b,i,s);
    if (historical && s.id === 'cook_A06') elements = elements.filter(taste => taste !== b.allies[i].dish?.taste);
    // 錬金術師：中和障壁は反応槽にある属性だけ、反応組み替えは先頭と別の属性だけ選べる。
    if (historical && s.id === 'alchemist_A07') elements = elements.filter(element => (b.allies[i].reagents ?? []).some(x => x.element === element));
    if (historical && battleCombatGeneration(data,b)===DEX_COMBAT && ['sage_A04','sage_A07','sage_A08','sage_A09'].includes(s.id))
      elements=elements.filter(element=>element!==b.allies[i].sageMemory?.element);
    if (historical && s.id === 'alchemist_A08') elements = elements.filter(element => b.allies[i].reagents?.[0]?.element !== element);
    const noMode = elements.length === 0 && (s.effect.rules?.choose_element ?? s.effect.rules?.choose_mode ?? s.effect.choose_element ?? []).length > 0;
    return { skill: s, reason: sovereignBattleBlock(data,game,b,i,s) || skillBlock(data, game, b, i, s) || (noTarget ? (steal ? '盗める物を持つ敵がいない' : Object.values(targetReasons).find(Boolean) ?? '選べる敵がいない') : '')
      || (noAlly && !supportRule(s) && !tacticsTarget && !temple5Heal && !merchantTarget && !legendaryAlly && !sovereignTarget(s) ? 'MPを渡せる味方がいない' : '') || (noMode ? '選べる型がない' : ''), targetReasons, allyTargetReasons, boost: boost ? { mp: boost.mp, bonus: boost.damage } : null,
      hpCost: hpPayment(data,game,b,i,s), optionalBlessing: Boolean(!s.f2Plan && !data.currentSkillCatalogOnly && s.effect.rules?.optional_blessing && ownedBlessing(b,i)),
      optionalClone: Boolean(!s.f2Plan && !data.currentSkillCatalogOnly && s.effect.rules?.optional_clone && cloneCount(b.allies[i])),
      ...(!data.currentSkillCatalogOnly ? {
        optionalCourage: historical && s.id==='hero_A05' && (b.allies[i].heroCourage??0)>0,
        optionalHaki: historical && s.id==='overlord_A08' && (b.allies[i].overlordHaki??0)>0,
      } : {}),
      itemChoices: trioItems(data, game, s),
      civicItems: civicItems(data, game, s),
      natureChoices: [...natureResources(b,i,s,data),...trioResourceChoices(data,b,i,s),...horizonChoices(game,b,i,s)],
      elements };
  };
  const skills = knownSkills(data, game.party[i]).map(entry);
  const ultimates = ultimateSkills(data, game.party[i]).map(skill => ({ ...entry(skill), gauge: game.party[i].ultimateGauge ?? 0, max: ultimateRules(data).gauge_max ?? 100 }));
  const items = Object.entries(game.items ?? {}).filter(([, n]) => n > 0).map(([id, count]) => {
    const item = data.items.get(id);
    return { item, count, reason: battleItemBlock(data, game, b, i, item) };
  }).filter((x) => x.item);
  const flee = fleeRate(data, game, b, i);
  return { landing: landingAction(b,i), skills, ultimates, ultimate: ultimates[0] ?? null, // 旧単一奥義参照用
    items, flee: { rate: flee, reason: b.allies[i].beast ? '獣化中は使えない' : flee > 0 ? '' : '逃げられない' } };
}

/** 行動の対象の選び方：'enemy'（敵1体）/ 'enemies'（敵全体）/ 'ally'（味方1人）/ 'ko_ally'（倒れた味方）/ 'allies' / 'self' / 'none' */
export function targetKind(data, action, member = null, battle = null) {
  if (action.type === 'item' && data.items.get(action.itemId)?.effect === 'escape') return 'none';
  if (action.type === 'attack') {
    const main = member?.equip?.weapon;
    return isFixedEquipmentGear(main) && !battle?.allies?.[battle?.turn?.i]?.beast
      && gearDef(data,main).fixedTraits.normal_all_pct ? 'enemies' : 'enemy';
  }
  if (action.type === 'landing') return 'enemy';
  if (action.type === 'flee' || action.type === 'redesignGuard') return 'none';
  if (action.type === 'item') {
    const it = data.items.get(action.itemId);
    if (!it) return 'none'; // 更新前に予約済みだった廃止アイテム
    if (it.effect === 'revive_pct') return 'ko_ally';
    if (it.effect === 'inspect_weakness') return 'enemy';
    if (it.effect === 'alchemy_attack' || it.effect === 'alchemy_debuff') return it.target === 'enemies' ? 'enemies' : 'enemy';
    return it.target === 'ally' ? 'ally' : 'allies';
  }
  const authored = data.skills.get(action.skillId);
  if (!authored) return 'none'; // 更新前の予約済み技能は対象を描画せず実行時に拒否する。
  const s = member ? effectiveSkill(data, member, authored) : authored;
  const tgt = s.effect.tgt;
  if (sovereignTarget(s)) return sovereignTarget(s);
  if (stagecraftTarget(s)) return stagecraftTarget(s);
  if (legendTarget(s)) return legendTarget(s);
  if (gardenTargetKind(s)) return gardenTargetKind(s);
  if(horizonRule(s))return battle?horizonTarget(null,battle,battle.turn?.i??0,s,action):horizonRule(s).target;
  if (s.effect.rules?.trio) return s.effect.rules.trio.targetKind;
  if (s.effect.rules?.civic) return s.effect.rules.civic.targetKind;
  if (s.effect.rules?.arcana_trinity) return action.element==='fire'?'enemies':'allies';
  if (s.id==='summoner_U01'&&action.element!=='fire') return 'self';
  if (s.id==='summoner_A09' && battleCombatGeneration(data,battle) === DEX_COMBAT
      && ['earth','water'].includes(battle.allies[battle.turn?.i]?.contract?.element)) return 'self';
  if (s.effect.rules?.nature) return s.effect.rules.nature_target;
  if (legendaryTarget(s)) return legendaryTarget(s);
  if (finalTarget(s)) return finalTarget(s);
  if (tgt === 'selected_enemy') return 'enemy';
  if (tgt === 'self') return 'self';
  if (s.effect.rules?.revive && s.kind === 'heal_all') return 'ko_ally';
  switch (s.kind) {
    case 'jump': return 'enemy';
    case 'attack': return tgt === 'all' || tgt === 'random' ? 'enemies' : 'enemy';
    case 'utility': case 'status': case 'debuff': return tgt === 'all' ? 'enemies' : 'enemy';
    case 'fixed_damage': case 'delayed': return 'enemies';
    case 'heal': case 'cure': case 'ally_buff': case 'mp_give': return tgt === 'all' ? 'allies' : 'ally';
    case 'revive': return 'ko_ally';
    case 'self_buff': case 'imbue': return 'self';
    default: return 'allies';
  }
}

/** 味方の挑発は敵単体への攻撃・妨害のみを誘導。回復・全体攻撃・調査は自由。 */
export function forcedTauntTarget(data,b,actor,action,member) {
  const state=b.allies[actor]?.statuses.taunt;
  if (!state) return null;
  const target=tauntTarget(b,state);
  if (target == null) { delete b.allies[actor].statuses.taunt; return null; }
  if (!['attack','skill','item','landing'].includes(action.type)) return null;
  if (action.type==='item' && data.items.get(action.itemId)?.effect==='inspect_weakness') return null;
  if (action.type==='skill' && (!data.skills.has(action.skillId) || data.skills.get(action.skillId).kind==='utility')) return null;
  return targetKind(data,action,member,b)==='enemy' ? target : null;
}

/**
 * 行動と問題を保存する（答える前に閉じても、同じ問題・同じ行動で再開する）
 * @param action { type: 'attack'|'redesignGuard'|'skill'|'item'|'flee'|'landing', skillId?, itemId?, target?: number }
 * @param question quiz.js の makeQuestion の結果（と出題の理由）
 */
export function setPending(b, action, question) {
  if (!b.turn) throw new Error('味方の番ではない');
  b.pending = { actor: b.turn.i, action, question };
}

function refreshSkillAction(data, game, battle, actor, skill, action) {
  const member = game.party[actor];
  if (!refreshSkillAvailable(data, member, skill)) return { blocked: 'このスキルは使えない' };
  if (!skill.skillRefreshVersion) return { action };
  if (skill.effect.rules?.soul_doom && battle.enemies[action.target]?.boss) return { blocked:'ボスには死の宣告が効かない' };
  const equipped = skill.isFinal ? equippedUltimateIds(member).includes(skill.id) : member.loadout?.actions?.includes(skill.id);
  if (!equipped) return { blocked: 'スキルを装備してください' };
  const invalid=validateChoice(data,game,battle,actor,skill,action);
  if(invalid)return {blocked:invalid};
  const reason = skillBlock(data, game, battle, actor, skill);
  if (reason) return { blocked: reason };
  const selectedElement=skill.effect.rules?.choose_element;
  if((supportRule(skill)||sovereignRule(skill)) && selectedElement?.length && !selectedElement.includes(action.element))return {blocked:'属性を選んでください'};
  const sovereignWhy=sovereignBattleBlock(data,game,battle,actor,skill,action.target);
  if(sovereignWhy)return {blocked:sovereignWhy};
  const supportTarget=supportTargetBlock(data,game,battle,actor,skill,action.target,supportContext);
  if(supportTarget)return {blocked:supportTarget};
  const industryTarget=industryTargetBlock(game,battle,actor,skill,action,enemy=>industryAnalyzed(data,game,enemy));
  if(industryTarget)return {blocked:industryTarget};
  const kind=targetKind(data, action, member, battle);
  if (currentPureCure(skill) && kind === 'ally') {
    const why = cureRecipientBlock(data, skill, game.party[action.target], battle.allies[action.target]?.statuses);
    if (why) return { blocked: why };
  }
  if(skill.skillRefreshVersion>=3&&kind==='ally'){
    const why=advancedTargetBlock(data,game,battle,actor,skill,action.target,action);
    if(why)return {blocked:why};
  }
  if (!['enemy', 'enemies'].includes(kind)) return { action };
  const living = livingEnemies(battle);
  if (skill.effect.select_targets) {
    const targets = action.targets ?? [action.target];
    if (!Array.isArray(targets) || !targets.length || targets.length > skill.effect.target_limit
      || new Set(targets).size !== targets.length || targets.some(target => !living.includes(target))) {
      return { blocked: `生存している敵を最大${skill.effect.target_limit}体まで選んでください` };
    }
    return { action: { ...action, target: targets[0], targets } };
  }
  if (skill.effect.tgt === 'all' && living.length) return { action: { ...action, target: living[0], targets: living } };
  if (living.includes(action.target)) return { action: { ...action, targets: undefined } };
  return { blocked: '生存している敵を選んでください' };
}

/**
 * 答えの結果で行動する（正解なら全力、不正解なら wrong_answer_mult の範囲で弱くなる）
 * @returns { cm } 効果の倍率
 */
export function resolvePending(data, game, b, correct) {
  const p = b.pending;
  if (!p) throw new Error('答える問題がない');
  const i = p.actor;
  const m = game.party[i];
  const a = b.allies[i];
  if (currentBattleItems(data) && p.action.type === 'item') {
    const item = data.items.get(p.action.itemId);
    const reason = battleItemBlock(data, game, b, i, item) ||
      (item?.effect === 'inspect_weakness' && !enemyCanAct(b.enemies[p.action.target] ?? {hp:0}) ? '調べられる敵がいない' : '');
    if (reason) { b.pending = null; return { blocked: reason }; }
  }
  const forcedTarget = forcedTauntTarget(data,b,i,p.action,m);
  if (forcedTarget != null) p.action = {...p.action,target:forcedTarget};
  if (p.action.type === 'skill') {
    const authored = data.skills.get(p.action.skillId);
    if (!authored) { b.pending = null; return { blocked: 'このスキルは使えない' }; }
    const skill = effectiveSkill(data, m, authored, { generation:battleCombatGeneration(data, b) });
    const historical = historicalSkill(data, skill);
    const selected = refreshSkillAction(data, game, b, i, skill, p.action);
    const reason = selected.blocked || legendTargetBlock(data,game,b,i,skill,p.action.target) || horizonBlock(data,game,b,i,skill)
      || horizonTargetBlock(data,game,b,i,skill,p.action,skillMp(data,m,skill,{battle:b,actor:i}))
      || skillEquipmentBlock(data, m, skill) || songEndBlock(game, b, i, skill)
      || (historical ? shrineNoEffectBlock(data, game, b, i, skill) || berserkerNoEffectBlock(data, b, i, skill) : '')
      || (historical && (skill.id === 'elementalist_A07' || skill.id === 'elementalist_A08') && battleCombatGeneration(data,b) === DEX_COMBAT
        ? advancedSkillBlock(data,game,b,i,skill) : '')
      || (historical && skill.id === 'shrine_maiden_A02' && battleCombatGeneration(data, b) === DEX_COMBAT
        ? shrineCureTargetBlock(data, game, b, p.action.target, skill) : '')
      || (historical ? apothecaryEffectTargetBlock(data, game, b, skill, p.action.target) : '')
      || stagecraftTargetBlock(b,i,skill,p.action.target,game.party[p.action.target]?.hp>0&&!isPetrified(b,p.action.target))
      || (gardenRule(skill)?.cultivate && !usefulGardenTarget(b,skill,p.action.target)?'継続回復中ではない':'')
      || preparationTargetBlock(data, game, b, i, skill) || temple3PendingBlock(data, game, b, i, skill, p.action)
      || (historical ? temple4AllyTargetBlock(data, game, b, p.action.target, skill)
        || temple4SelectedEnemyBlock(data,b,skill,p.action.target) || weaponSetupBlock(data,game,b,i,skill) : '')
      || temple4PendingBlock(data,game,b,i,skill,p.action)
      || temple5PendingBlock(data,game,b,i,skill,p.action)
      || temple6Pending(data,game,b,i,skill,p.action)
      || temple7Pending(data,game,b,i,skill,p.action)
      || temple7SupportPending(data,game,b,i,skill,p.action)
      || (historical ? legendaryPending(data,game,b,i,skill,p.action) : '')
      || (battleCombatGeneration(data,b) === DEX_COMBAT && skill.job==='strategist'
        ? (historical && skill.id==='strategist_A08' && !(b.enemies[p.action.target]?.hp>0) ? '生存している敵を選んでください'
          : advancedSkillBlock(data,game,b,i,skill) || advancedTargetBlock(data,game,b,i,skill,p.action.target,p.action)) : '')
      || (historical && skill.id==='merchant_A03' ? generationBudgetBlock(b) : '')
      || (isMpTransfer(skill) ? mpTransferTargetBlock(data, game, b, i, p.action.target)
        || mpTransferFundingBlock(data, game, b, i, skill) : '');
    if (reason) { b.pending = null; return { blocked: reason }; }
    p.action = selected.action;
  }
  // 通常攻撃の準備は次の選択行動だけに持ち越す。失敗・道具・回復で温存しない。
  const normalSkillReady = a.normalSkillReady ?? false;
  a.normalSkillReady = false;
  const cm = correct ? 1 : between(b, data.balance.battle.wrong_answer_mult);
  const bleedProcessed = b.turn?.bleedProcessed;
  b.pending = null;
  b.turn = null;
  if (!correct) log(b, `${m.name}の力が弱まった…（×${cm.toFixed(2)}）`);

  // 旧セーブや問題画面を経由しない呼び出しでは、ここで一度だけ出血を処理する。
  if (!bleedProcessed && !allyBleed(data, game, b, i)) {
    tickStatuses(data, b, a, m.name);
    tickAlchemyEffects(b.allies[i]);
    finishMasterOpportunity(data, game, b, i, masterContext(data, game, b), null, false);
    finishTrioOpportunity(b,i);
    finishCivicOpportunity(data,game,b,i);
    finishNature(data,game,b,i,natureContext(data,game,b,i));
    legendFinish(data,game,b,i,null,false);
    finishLegendaryOpportunity(b,i,null,false,data);
    finishFinalOpportunity(data,game,b,i);
    if (b.queue.length) checkEnd(game, b);
    else checkDefeat(game, b);
    return { cm };
  }

  const reserved=a.landingReady;
  const act = reserved ? landingAction(b,i) ?? p.action : p.action;
  const chosenSkill = reserved && act.type==='landing' ? reserved.skill
    : act.type === 'skill' ? effectiveSkill(data, m, data.skills.get(act.skillId), { generation:battleCombatGeneration(data, b) }) : null;
  const savedCombo=act.type==='attack'?a.keepCombo:null;
  beginMasterAction(data, game, b, i, chosenSkill);
  a.advancedAction.fullSoul=a.soul>=3;
  if(chosenSkill?.id==='V2-hero-A01')a.advancedAction.criticalFriends=game.party.flatMap((p,k)=>p.hp>0&&p.hp<=.30*maxHp(data,p)?[k]:[]);
  if (!chosenSkill && usesSkillRefresh(data,m) && m.skillRefreshVersion>=10) beginSoulAction(b,i,null);
  const horizonActor=usesSkillRefresh(data,m)&&m.skillRefreshVersion>=11;
  const beforeParty=game.party.map(p=>p.hp);
  const previousDance=a.supportDanceGroup;
  b.voluntaryActor=i;
  if(b.magicStoneLoadouts && ['attack','skill','landing'].includes(act.type) && (act.type!=='landing'||reserved?.magicStoneRoot)){
    const root=startMagicStoneRoot(b,m,i,chosenSkill,act.type==='landing'?cm*reserved.cm:cm,
      act.target,{normal:act.type==='attack',landing:act.type==='landing'?reserved.magicStoneRoot:null});
    if(root)b.magicStoneRoot=root;
  }
  if(horizonActor)b.horizonActionActor=i;
  if (act.type === 'redesignGuard') {
    a.redesignGuard=guardForAnswer(b,correct,cm);if(bossEffect(data,m.equip?.weapon)?.kind==='after_guard_next_normal_damage_add_pct'||bossEffect(data,m.equip?.offhand)?.kind==='after_guard_next_normal_damage_add_pct')a.bossGuardCharge=true;a.advancedAction.executed=true;log(b,m.name+'は防御した');
  } else if (act.type === 'attack') {
    a.advancedAction.selectedNormal=true;
    const beast=a.beast?{id:'druid_beast_attack',kind:'attack',elements:['blunt'],effect:{master:true,base:'phys',element:'blunt',m:.75,rules:{nature_beast:true,nature_normal_attack:true}}}:null;
    const thrift=horizonThrift(data,m);
    doAttack(data, game, b, i, beast, act.target,cm*(1-(thrift?.penalty??0)), { selectedNormal:true, correctAnswer:correct });
    if (correct) {
      const max = maxMp(data, m);
      const recovery = Math.min(max - m.mp, Math.ceil(max * (data.balance.mp_rules?.normal_attack_regen_rate ?? 0)));
      if (recovery > 0) {
        deliverBattleMp(b,{kind:'normal-exempt',recipient:m,maximum:max,request:recovery});
        log(b, `${m.name}のMPが ${recovery} 回復`);
      }
    }
  }
  else if (act.type === 'skill') doSkill(data, game, b, i, data.skills.get(act.skillId), act.target, cm, normalSkillReady, act, correct);
  else if (act.type === 'landing' && reserved) {
    delete a.landingReady;
    a.advancedAction.damageBonus+=reserved.boost;
    doSkill(data,game,b,i,reserved.skill,act.target,cm*reserved.cm,normalSkillReady,act,correct);
  }
  else if (act.type === 'item') { a.advancedAction.executed = true; doItem(data, game, b, i, data.items.get(act.itemId), act.target, cm); }
  else if (act.type === 'flee'&&!a.beast) { a.advancedAction.executed = true; doFlee(data, game, b, correct, i); }
  const soActual=a.advancedAction;
  const sovereignEnabled=game.party.some(member=>usesSkillRefresh(data,member)&&member.skillRefreshVersion>=15);
  if(sovereignEnabled && soActual?.executed){
    const attack=act.type==='attack'||chosenSkill?.kind==='attack';
    if(attack)for(let j=0;j<b.allies.length;j++)if(j!==i)b.allies[j].sovereignFormation=Math.min(5,(b.allies[j].sovereignFormation??0)+1);
    a.sovereignFormation=0;
    b.sovereignPreviousAttack=attack?i:null;
    const ownPassives=passiveRules(data,m),r=sovereignRule(chosenSkill);
    if(act.type==='attack'||chosenSkill&&sovereignWeapon(chosenSkill)){
      for(const [key,effect] of Object.entries(a.masterEffects??{})){
        delete effect.sovereignNextWeapon;delete effect.sovereignNextPen;
        if(key==='V2-overlord-A05')delete a.masterEffects[key];
      }
    }
    const kill=soActual.sovereignKill;
    const rally=kill?sovereignValue(ownPassives,'killRally'):0;
    const weaponType=battleWeaponType(data,game.party[i].equip?.weapon)?.id;
    if(act.type==='attack'&&correct&&soActual.actualDamage>0&&data.weaponTypes.get(weaponType)?.attackStat==='mag'){
      const maximum=maxMp(data,m),request=Math.floor(maximum*sovereignValue(ownPassives,'magicWeaponMp'));
      if(request>0)deliverBattleMp(b,{kind:'generation',recipient:m,maximum,request});
    }
    if(rally||r?.ultimateRally)for(let j=0;j<game.party.length;j++){
      if(!canAct(game,b,j))continue;
      if(rally)grantMasterEffect(b,j,'V2-overlord-P04',{sovereignWeaponDamage:rally,remaining:1,source:i,grantedClock:b.actionClock});
      if(r?.ultimateRally) {
        if(playerSupport(b)){
          grantMasterEffect(b,j,chosenSkill.id,{sovereignWeaponDamage:r.ultimateRally*cm,remaining:3,source:i,skillId:chosenSkill.id});
          grantMasterEffect(b,j,chosenSkill.id+':pen',{sovereignNextPen:r.ultimatePen*cm,remaining:3,source:i,skillId:chosenSkill.id});
        } else grantMasterEffect(b,j,chosenSkill.id,{sovereignWeaponDamage:r.ultimateRally*cm,
          sovereignNextPen:r.ultimatePen*cm,remaining:3,source:i,grantedClock:b.actionClock});
      }
    }
  }
  const soCast=a.advancedAction?.sovereignCast;
  if(soCast&&a.advancedAction?.executed){
    a.sovereignLastMagic=soCast.elements;
    if(soCast.switched&&a.advancedAction.actualDamage>0){
      const rate=sovereignValue(passiveRules(data,m),'paidMpRefund'),maximum=maxMp(data,m);
      const request=Math.min(a.advancedAction.mpPaid??0,Math.floor(maximum*rate));
      if(request>0)deliverBattleMp(b,{kind:'normal-exempt',recipient:m,maximum,request});
    }
  }
  if(b.enemies.some(e=>e.skillProfile?.version===2)) b.redesignPlayerActions=(b.redesignPlayerActions??0)+1;
  legendFinish(data,game,b,i,chosenSkill,Boolean(a.advancedAction?.executed));
  if(m.skillRefreshVersion>=15)finishExpanded(data,game,b,i,chosenSkill,act,correct);
  if(a.advancedAction?.executed){
    const n=f2(chosenSkill),w=design(chosenSkill)?.fav;
    const target=act.target??i,unit=b.allies[target],victim=game.party[target];
    const resist=(t,statuses,rate,remaining=2)=>grantMasterEffect(b,t,'resist:'+chosenSkill.id,{statusResist:{statuses,rate},remaining,source:i,skillId:chosenSkill.id});
    const curePrevention=chosenSkill?.effect.rules?.cure_prevention;
    if(curePrevention)resist(i,curePrevention.statuses,curePrevention.rate,curePrevention.turns);
    if(n==='V2-shrine_maiden-A09'&&victim?.hp>0)resist(target,[...data.statusEffects.keys()],.25);
    if(n==='V2-shrine_maiden-A12')resist(target,['doom'],1);
    if(n==='V2-apothecary-A07')resist(target,['poison','toxic'],.25,3);
    if (n === 'V2-apothecary-A01' && unit) {
      const id = ['toxic','poison'].find(x => unit.statuses[x]);
      if (id) cureAlly(data, game, b, target, status => status.id === id);
    }
    if(n==='V2-saint-A06'&&victim?.hp>0)unit.f2Cut=.3;
    if(n==='V2-samurai-A04'&&a.stance?.mode==='guard')a.f2Cut=.1;
    if(n==='V2-onmyoji-A01'&&a.f2Prev==='V2-onmyoji-A02')a.f2Cut=.15;
    if(n==='V2-onmyoji-A02'&&a.f2Prev==='V2-onmyoji-A01'&&b.enemies[target])b.enemies[target].f2Cut=.15;
    if(n==='V2-dancer-A08'&&previousDance&&previousDance!=='attack')a.f2Heal=true;
    if(n==='V2-hero-A02'&&a.masterCover)a.masterCover.remaining=2;
    if ((n === 'V2-hero-A02' || n === 'V2-hero-A03') && victim &&
        beforeParty[target] <= maxHp(data, victim) * (n === 'V2-hero-A02' ? .5 : .3)) {
      const shield = receivedShieldAmount(data, game, b, target, chosenSkill.id, maxHp(data, victim) * .1);
      if (shield) grantMasterEffect(b, target, chosenSkill.id, {shield, remaining:2, source:i});
    }
    if(chosenSkill&&ruleNumber(data,m,'f2Revive'))game.party.forEach((p,t)=>{
      if(beforeParty[t]===0&&p.hp>0)p.hp=Math.min(maxHp(data,p),p.hp+Math.round(maxHp(data,p)*.05));
    });
    a.f2LostBet=a.advancedAction.stagecraftOutcome?.won===false;
    a.f2Acted=true;
    if(a.advancedAction.f2Used)delete a.f2Boost;
    if(a.advancedAction.f2UsedAttack)delete a.f2Attack;
    if(a.advancedAction.elements?.includes('pierce'))delete a.f2Pierce;
    if(n==='V2-warrior_monk-A07')a.f2Pierce=true;
    a.f2Recipe=n==='V2-alchemist-A02'?(act.element??null):null;
    // 祓魔の光は直前の技能で治療・蘇生に成功したときだけ強化する。
    a.f2Aid = Boolean(chosenSkill && (a.advancedAction.curedAlly ||
      game.party.some((p,t) => beforeParty[t] === 0 && p.hp > 0)));
    a.f2Repeat=Boolean(w&&a.f2Weapon===chosenSkill.id);
    a.f2Weapon=w?chosenSkill.id:null;
    a.f2Prev=n??null;
  }
  resolveStoneProc(data,game,b,i,chosenSkill);
  if(b.magicStoneRoot && a.jump?.skill.id===b.magicStoneRoot.originSkillId)
    a.jump.magicStoneRoot=structuredClone(b.magicStoneRoot);
  delete b.magicStoneRoot;
  delete b.voluntaryActor;
  if(horizonActor){delete b.horizonActionActor;horizonOpportunityDone(b,i);}
  const performed = a.advancedAction?.executed;
  if(performed&&chosenSkill?.kind==='attack'&&b.enemies.some(e=>e.redesignIndividualExtra)){
    const target=b.enemies[act.target]??b.enemies[0];
    const profile=attackProfile(data,m,a,target,chosenSkill,false,undefined,readCombatFormula(b));
    recordIndividualExtraPlayerSkill(b,i,{physicalSkill:profile.kind==='phys'});
  }
  if (performed && chosenSkill && mysticSingleElement(chosenSkill) && !chosenSkill.isFinal) {
    const element = act.element ?? chosenSkill.effect.element;
    if (['light','dark'].includes(element) && a.mysticNext?.grantedClock !== b.actionClock) delete a.mysticNext;
    if (element === 'dark' && a.mysticDark?.grantedClock !== b.actionClock) delete a.mysticDark;
  }
  if (usesSkillRefresh(data,m)&&m.skillRefreshVersion>=6&&performed) {
    if (directMagic(chosenSkill) && (a.advancedAction?.actualDamage??0)>0 && a.advancedAction.elements?.length===1)
      a.arcanaLastMagic=a.advancedAction.elements[0];
    else delete a.arcanaLastMagic;
  }
  if(a.arcanaPrep&&a.arcanaPrep.clock!==b.actionClock)delete a.arcanaPrep;
  if(a.seaPrep&&a.seaPrep.clock!==b.actionClock)delete a.seaPrep;
  if(a.seaNextAttack?.clock!==b.actionClock && a.advancedAction?.seaDirectAttack)delete a.seaNextAttack;
  if(a.advancedAction?.seaPowerSpent && a.seaOwnKillClock!==b.actionClock)delete a.seaOwnKillClock;
  tickStatuses(data, b, a, m.name);
  tickAlchemyEffects(b.allies[i]);
  finishMasterOpportunity(data, game, b, i, masterContext(data, game, b), chosenSkill ?? (act.type === 'attack' ? null : { kind: 'utility', effect: {} }));
  if(savedCombo&&performed){a.comboStage=savedCombo.stage;a.previousWeaponSkill=savedCombo.id;}
  finishTrioOpportunity(b,i);
  finishCivicOpportunity(data,game,b,i);
  finishNature(data,game,b,i,natureContext(data,game,b,i));
  finishLegendaryOpportunity(b,i,chosenSkill,performed,data);
  finishFinalOpportunity(data,game,b,i,chosenSkill,performed);
  if (performed && correct && act.type !== 'flee' && !chosenSkill?.isFinal) gainUltimate(data, m, ultimateRules(data).gain_correct ?? 20);
  endEnemyRedesignAction(data,game,b);
  finishBossPlayerAction(b);
  if (b.queue.length) checkEnd(game, b);
  else checkDefeat(game, b);
  return { cm };
}

function forcedAllyAttack(data, game, b, i, charmed) {
  const allyTargets = game.party.flatMap((m, j) => canAct(game, b, j) && (!charmed || j !== i) ? [{ side: 'ally', i: j }] : []);
  const targets = charmed ? allyTargets : [...allyTargets, ...livingEnemies(b).map((j) => ({ side: 'enemy', i: j }))];
  if (!targets.length || !allyBleed(data, game, b, i)) return;
  const member = game.party[i];
  const skills = charmed ? knownSkills(data, member).filter((skill) => skill.kind === 'attack' && !skillBlock(data, game, b, i, skill)) : [];
  const skill = pick(b, [null, ...skills]);
  if (skill) {
    member.mp -= skillMp(data, member, skill, { battle:b, actor:i });
    const hp=spendHpPayment(data,game,b,i,skill);
    if (hp>0) log(b, `${member.name}はHPを${hp}支払った`);
    if (skill.effect.once) b.allies[i].once.push(skill.id);
    log(b, member.name + 'は' + skill.name + 'を使った');
  }
  const target = pick(b, targets);
  if (target.side === 'enemy') {
    doAttack(data, game, b, i, null, target.i, 1);
    return;
  }
  const st = battleStats(data, game, b, i);
  const magic = skill?.effect.base === 'mag';
  const formula = readCombatFormula(b);
  const split = formula && formula.affinityMode !== 'legacy';
  const profile = formula ? attackProfile(data,member,b.allies[i],null,skill,false,()=>1,split ? formula : null) : null;
  const legacy = magic ? st.mag + spellPower(data, member) : st.str + st.attack;
  const power = formula && formula.referenceMode !== 'legacy'
    ? experimentalAttackReference(data,member,b.allies[i],st,profile,skill,battleCombatGeneration(data,b),undefined,formula) : legacy;
  const victims = skill?.effect.tgt === 'all' ? allyTargets.sort((a,c)=>Number(c===target)-Number(a===target)).slice(0,skill.effect.target_limit??8) : [target];
  for (const victim of victims) {
    const defense = battleStats(data, game, b, victim.i);
    const attack = power * (skill?.effect.m ?? 1) * f(data, 'confused_self_hit');
    const damage = split ? splitDamage(attack,profile.elements,(id,physical) =>
      defenseFactor(physical?defense.def:defense.res) * allyElementMultiplier(data,game,b,victim.i,id,!physical),profile.elementShares)
      : attack * 100 / (100 + (magic ? defense.res : defense.def));
    damageAlly(data, game, b, victim.i, damage, member.name + 'は' + game.party[victim.i].name + 'を攻撃！', { side: 'ally', i });
  }
}

// ---------------- 攻撃 ----------------
function attackTargets(b, kind, target) {
  if (kind === 'enemies') return livingEnemies(b);
  const alive = livingEnemies(b);
  return [alive.includes(target) ? target : alive[0]];
}

// 武器属性・属性付与・スキルによる置き換えを、実際の攻撃と相性表示で揃える。
const allySeaEnchant=ally=>(ally.weaponEnchant?.remaining??0)>0;
const seaC50=Object.freeze({mode:'split',equipmentElements:'C50'});
function seaSkillFormula(b,skill){
  const rules=skill?.effect?.rules;
  return rules?.sea_formula||rules?.sea_fixed||rules?.soul_formula||rules?.industry?.formula||rules?.sovereignFormula ? {...(readCombatFormula(b)??seaC50),...((rules.soul_formula||rules.industry?.formula)?{referenceMode:'profile'}:{}),equipmentElements:'C50',affinityMode:'split'} : readCombatFormula(b);
}
function seaOnPrimaryKill(data,game,b,actor){
  const member=game.party[actor], ally=b.allies[actor];
  if(!usesSkillRefresh(data,member)||member.skillRefreshVersion<8)return;
  if(member.learned?.includes('V2-pirate-A08'))ally.seaOwnKillClock=b.actionClock;
  if(Object.values(ally.masterEffects).some(v=>v.f2==='V2-pirate-A06'))ally.f2Attack=true;
  const rage=ruleNumber(data,member,'sea_kill_str');
  if(rage>0)grantMasterEffect(b,actor,'V2-pirate-P01',{skillId:'V2-pirate-P01',source:actor,values:{str:rage},remaining:3});
  for(const [target,other] of game.party.entries()){
    if(other.hp<=0||isPetrified(b,target))continue;
    const rate=ruleNumber(data,other,target===actor?'sea_own_next_attack':'sea_ally_next_attack');
    if(rate>0)b.allies[target].seaNextAttack={rate:Math.max(rate,b.allies[target].seaNextAttack?.rate??0),clock:b.actionClock};
  }
}

export function attackProfile(data, member, ally, enemy, skill, offhand = false, elementRate = id => elementMul(data, enemy, id), formula = null, {selectedNormal=false}={}) {
  const profile=baseAttackProfile(data,member,ally,enemy,skill,offhand,elementRate,formula);
  const effect=selectedNormal&&!skill?bossEffect(data,profile.weapon):null;
  if(effect?.kind==='normal_attack_element_replace'&&!profile.imbued&&!ally.weaponEnchant?.remaining&&!allySeaEnchant(ally)){
    const shares=new Map([[effect.element,1]]);
    return {...profile,elements:[effect.element],elementShares:shares,basicShares:shares,bossIntrinsic:true};
  }
  return profile;
}
function baseAttackProfile(data, member, ally, enemy, skill, offhand, elementRate, formula) {
  const weapon = offhand ? member.equip.offhand : member.equip.weapon;
  const wdef = weapon ? gearDef(data, weapon) : null;
  const base = skill?.effect.base ?? 'weapon';
  const wt = base !== 'def' && wdef ? battleWeaponType(data,weapon) : null;
  const kind = base === 'weapon'
    ? wt?.attackStat === 'mag' && !skill?.effect.rules?.force_physical_weapon ? 'mag' : 'phys'
    : ['phys', 'def', 'dex'].includes(base) ? 'phys' : 'mag';
  if(member.skillRefreshVersion>=15 && data.skillRefresh?.version>=15 && base==='weapon' && (design(skill)?.fav || !skill || skill.effect.master && !skill.effect.element && !skill.elements?.length)){
    return {weapon,wt,base,kind,...weaponProfile(design(skill),wt,wdef?.addedElement,
      weapon?battleGearEffects(data,member,weapon):{},ally,weaponHands(data,wdef,member.equipmentRulesGeneration))};
  }
  const imbued = base === 'weapon' && ally.imbue && kind === 'phys';
  let elements = skill?.elements ?? [];
  let elementShares;
  let seaShared=[];
  if(base==='weapon'&&(skill?.effect.rules?.sea_fixed||industryRule(skill)?.elements?.length)){
    const weaponSource=normalizeAttackElements([...(wt?.elements??['blunt']),wdef?.addedElement,
      ...Object.keys(weapon?battleGearEffects(data,member,weapon):{}).filter(k=>k.startsWith('ELEMENT:')).map(k=>k.slice(8))]);
    const fixed=skill.effect.rules.sea_fixed??industryRule(skill).elements;
    const shares=weaponSkillShares(weaponSource,fixed);
    seaShared=weaponSource.filter(el=>fixed.includes(el)&&el!=='none');
    // This explicit branch partitions native/affix weapon elements and authored
    // fixed elements. Temporary replacement has its own separate skill route.
    return {weapon,wt,base,kind,elements:[...shares.keys()],elementShares:shares,imbued:false,seaShared};
  }
  if (base === 'weapon') {
    elements = wt?.elements ?? ['blunt'];
    if (wdef?.addedElement) elements = [...new Set([...elements, wdef.addedElement])];
    if (weapon) elements = [...new Set([...elements, ...Object.keys(battleGearEffects(data, member, weapon))
      .filter(key => key.startsWith('ELEMENT:')).map(key => key.slice(8))])];
    if (imbued) elements = [ally.imbue];
  }
  const bestElement = choices => choices.reduce((best, id) => elementRate(id) > elementRate(best) ? id : best);
  if (skill?.effect.element === 'best') {
    elements = [bestElement(skill.elements?.length ? skill.elements : ['wind', 'earth', 'water'])];
  } else if (skill?.effect.element) elements = [skill.effect.element];
  if (ally.weaponEnchant?.remaining > 0 && kind === 'phys' && (!skill || skill.effect.rules?.adaptive_enchant))
    elements = [ally.weaponEnchant.element];
  if (skill?.effect.rules?.secondary_element)
    elements = [...new Set([...elements, skill.effect.rules.secondary_element])];
  if (skill?.effect.rules?.choose_best_weapon_element && elements.length > 1) elements = [bestElement(elements)];
  if (formula) {
    const fixed = skill?.effect.element;
    const adaptive = ally.weaponEnchant?.remaining > 0 && kind === 'phys' && skill?.effect.rules?.adaptive_enchant ? ally.weaponEnchant.element : null;
    const own = fixed === 'best' || skill?.effect.rules?.choose_best_weapon_element ? elements
      : fixed ? [adaptive ?? fixed, ...(skill?.effect.rules?.secondary_element ? [skill.effect.rules.secondary_element] : [])]
      : skill?.effect.rules?.secondary_element ? [...(skill.elements ?? []), skill.effect.rules.secondary_element] : [];
    const c50 = formula.equipmentElements === 'C50';
    const dedicated = c50 && (adaptive || (ally.weaponEnchant?.remaining > 0 && kind === 'phys' && !skill)
      || (imbued && !own.length));
    // Temporary attack-element replacement retains the live skill behavior.
    if (!dedicated && base === 'weapon' && own.length && (fixed || skill?.effect.rules?.secondary_element)) {
      const native = wt?.elements ?? ['blunt'];
      const extra = [
        wdef?.addedElement,
        ...Object.keys(weapon ? battleGearEffects(data, member, weapon) : {}).filter(x => x.startsWith('ELEMENT:')).map(x => x.slice(8)),
        imbued ? ally.imbue : null,
        adaptive,
      ].filter(Boolean);
      if (c50) {
        const weaponSide = imbued ? [ally.imbue] : [...native, ...extra];
        elementShares = weaponSkillShares(weaponSide, own);
        elements = [...elementShares.keys()];
      } else elements = weaponSkillElements(formula.equipmentElements, own, extra, native);
    } else if (!dedicated && base === 'weapon' && !fixed && !skill?.effect.rules?.choose_best_weapon_element) {
      // An imbue adds to the weapon's own/native attributes in the experiment.
      elements = normalizeAttackElements([...(wt?.elements ?? ['blunt']), wdef?.addedElement,
        ...Object.keys(weapon ? battleGearEffects(data, member, weapon) : {}).filter(x => x.startsWith('ELEMENT:')).map(x => x.slice(8)),
        imbued ? ally.imbue : null, ally.weaponEnchant?.remaining > 0 && kind === 'phys' && (!skill || skill.effect.rules?.adaptive_enchant) ? ally.weaponEnchant.element : null]);
    }
    elements = normalizeAttackElements(elements);
  }
  if (!elements.length && kind === 'mag') elements = ['none'];
  return { weapon, wt, base, kind, elements, elementShares, imbued, seaShared };
}

function skillWithSelectedElement(skill, element) {
  const state = skill.effect.rules?.element_status?.[element];
  return { ...skill, elements: [element], effect: { ...skill.effect, element, ...(state ? { st: state } : {}) } };
}

/** 行動・乱数・図鑑を変更せず、指定された敵の判明済みの相性を確認する。 */
export function skillAffinityTargets(data, game, battle, actor, action, indices) {
  const affinities = new Map();
  const opt = readCombatFormula(battle);
  let formula = opt?.affinityMode !== 'legacy' ? opt : null;
  const normal = formula && action?.type === 'attack';
  if (!indices.length || (!normal && action?.type !== 'skill' && action?.type !== 'landing')) return affinities;
  const member = game.party[actor];
  const ally = battle.allies[actor];
  const authored = action.type === 'skill' ? data.skills.get(action.skillId) : null;
  let skill = action.type === 'landing' ? ally.landingReady?.skill
    : authored ? effectiveSkill(data, member, authored, { generation: battleCombatGeneration(data, battle) }) : null;
  if (!normal && skill?.kind !== 'attack') return affinities;
  skill=transformIndustry(ally,skill,action);
  if(skill?.effect.rules?.sea_formula||skill?.effect.rules?.sea_fixed||skill?.effect.rules?.sovereignFormula||industryRule(skill)?.formula)formula=seaSkillFormula(battle,skill);
  const rules = skill?.effect.rules;
  // 独自の攻撃処理で属性を決める技能は、定義の属性だけで相性を予告しない。
  if (rules?.nature || rules?.legendary || rules?.legendary_final || rules?.trio || rules?.civic || rules?.proxy_attack)
    return affinities;
  if(supportRule(skill)?.releaseField&&activeField(game,battle))skill=skillWithSelectedElement(skill,battle.field.element);
  const choices = rules?.choose_element ?? skill?.effect.choose_element;
  if (choices?.includes(action.element) && !rules?.choose_mode) skill = skillWithSelectedElement(skill, action.element);
  if(sovereignMagic(skill)&&(sovereignRule(skill)||ally.sovereignNextElement)){
    const cast=sovereignMagicAction(ally,skill);
    skill={...skill,elements:cast.elements,effect:{...skill.effect,element:cast.elements.length===1?cast.elements[0]:undefined}};
  }
  if (rules?.gamble && !skill.effect.element) skill = skillWithSelectedElement(skill, 'pierce');
  for (const index of indices) {
    const enemy = battle.enemies[index];
    if (!enemy || !enemyCanAct(enemy)) continue;
    const id = enemy.monsterId;
    const unlocked = monsterUnlocks(enemy, enemy.redesignDerived?0:game.catalog?.defeats?.[id], enemyAffinityDiscovery(game,enemy));
    const known = unlocked.elements ? data.elements : knownMonsterAffinities(game, enemy);
    if (!known.size) continue;
    // 複合属性で未判明の属性が残るときは、その属性で耐性を回避できる可能性を残す。
    let unknownChoice = false;
    const knownRate = id => {
      if (id === 'none' || known.has(id)) return elementMul(data, enemy, id);
      unknownChoice = true;
      return 1;
    };
    const profile = attackProfile(data, member, ally, enemy, skill, false, knownRate, formula,{selectedNormal:action.type==="attack"&&!ally.beast});
    // A preview borrows the persisted departure loadout, without creating an
    // action root in the live battle. Respect the same guards and conversion
    // inputs as the actual direct attack; matching-only stones leave affinity unchanged.
    const previewBattle = formula && battle.magicStoneLoadouts ? {
      ...battle, voluntaryActor: actor,
      magicStoneRoot: action.type === 'landing' && !ally.landingReady?.magicStoneRoot ? null :
        startMagicStoneRoot(battle,member,actor,skill,1,index,{normal:Boolean(normal),landing:action.type==='landing'?ally.landingReady?.magicStoneRoot??null:null})
    } : null;
    const root = previewBattle ? magicStoneDirectRoot(previewBattle,member,actor,skill,{primary:true,selectedNormal:Boolean(normal)}) : null;
    const plan = root ? stoneAttackPlan(data,member,ally,skill,profile,root) : null;
    const elements = plan?.elements ?? profile.elements;
    const shares = plan?.shares ?? profile.elementShares;
    // Don't reveal any partial classification: all contributing elements,
    // including newly converted ones, must be known before displaying a grade.
    if (formula && (unknownChoice || elements.some(id => id !== 'none' && !known.has(id)))) continue;
    const affinity = formula ? splitAffinityLabel(affinityAverage(elements, knownRate, shares))
      : hitEffectiveness(attackElementMultiplier(elements, knownRate, skill));
    if (affinity !== 'normal') affinities.set(index, affinity);
  }
  return affinities;
}

function experimentalAttackReference(data, member, ally, stats, {weapon,wt,base}, skill, generation, actualWeaponPower, formula) {
  const rules = skill?.effect.rules;
  const qigong = masterTags(skill).includes('qigong');
  const weight = base === 'phys' ? 'str' : base;
  const hybrid = rules?.hybrid_mag_rate > 0;
  const fallback = rules?.nature_snapshot || rules?.nature_beast ? { weights: { mag: 1 } }
    : hybrid ? { weights: { weaponAbility: .5, mag: .5 }, equipment: ['weapon', 1] }
    : rules?.companion_attack || skill?.id === 'blessing_reaction' ? { weights: { str: 1 }, equipment: ['common',0] }
    : qigong && base==='phys' ? { weights: { str: 1 } }
    : base === 'weapon' ? { weights: { weaponAbility: 1 }, equipment: ['weapon', 1] }
    : { weights: { [weight]: 1 } };
  const profile = formula.referenceProfiles?.[skill?.id] ?? rules?.attack_reference ?? fallback;
  const current = {...stats};
  if (profile.weights.weaponAbility) {
    current.weaponAbility = weaponAbilityContribution(data,stats,wt);
    // Character passives modify the base reference, not the authored dependency proportions.
    if (wt?.attackStat === 'mag') current.weaponAbility *= 1 + bval(ally.buffs,'magb');
    else current.weaponAbility += stats.mag * (memberMods(data,member).mag2phys ?? 0);
  }
  if (profile.weights.hp) current.hp = maxHp(data,member,generation)/10;
  if (profile.weights.mp) current.mp = maxMp(data,member,generation);
  if (profile.weights.mag) current.mag = rules?.nature_snapshot?.mag ?? stats.mag * (1 + bval(ally.buffs, 'magb'));
  const [type, rate] = referenceEquipment(profile);
  let value = 0;
  if (rate > 0) {
    if (type === 'weapon') value = actualWeaponPower ?? weaponPower(data,member,weapon,generation);
    if (type === 'spell') value = rules?.nature_snapshot?.spell ?? attackSpellPower(data,member,skill,generation);
    if (type === 'common') value = commonWeaponSupport(data,member,member.equip.weapon,{discipline:qigong?'qigong':null});
  }
  return attackReference(profile, current, ['weapon','spell','common'].includes(type) ? {[type]:value} : {}) + (rules?.companion_attack ? Math.floor(maxHp(data,member,generation)*.08) : 0);
}

function attackElementMultiplier(elements, rate, skill) {
  const multiplier = elements.length ? Math.max(...elements.map(rate)) : 1;
  return skill?.effect.noresist && multiplier > 0 ? Math.max(1, multiplier) : multiplier;
}

// Keep target-affinity preview and damage execution on the same conversion path.
function stoneAttackPlan(data,member,ally,skill,profile,root,{offhand=false}={}) {
  const { weapon, elements, elementShares, basicShares, base, kind } = profile;
  const fixedElements=design(skill)?.fixed??skill?.effect.rules?.sea_fixed??industryRule(skill)?.elements??
    (skill?.effect.element&&skill.effect.element!=='best'?[skill.effect.element,...(skill.effect.rules?.secondary_element??[])]:[]);
  return convertMagicStoneParts(root,{elements,elementShares,basicShares,base,kind,
    fixedElements,temporary:Boolean(ally.imbue||allySeaEnchant(ally)),offhand,bossIntrinsic:profile.bossIntrinsic===true,
    legacyElement:profile.bossIntrinsic===true||!basicShares&&Object.keys(weapon?battleGearEffects(data,member,weapon):{}).some(key=>key.startsWith('ELEMENT:')),
    actualMixed:Boolean(ally.advancedAction?.sovereignCast?.switched||elements.some(el=>!root.authoredSkillElements.includes(el)))});
}

/**
 * 1回の攻撃のダメージ（会心・命中を含む）
 * @param skill null なら通常攻撃
 */
function attackDamage(data, game, b, i, e, skill, cm, { offhand = false, actionBonus = 0, reaction = false, selectedNormal = false, stonePrimary = false, bossRoot = null } = {}) {
  const m = game.party[i];
  const a = b.allies[i];
  // Remove the main-hand series bonus before the stat cap. Apply only the striking hand below.
  const st = battleStats(data, game, b, i, true);
  const enemy = b.enemies[e];
  const j=f2(skill), direct=b.voluntaryActor===i&&!reaction&&!masterTags(skill).some(t=>['reaction','trap','followup'].includes(t))&&!skill?.effect?.rules?.companion_attack;
  const parts={},unacted=enemy.lastOpportunityRound!==b.round;
  const hasRegen=x=>Object.values(x.masterEffects??{}).some(y=>y.regen?.seed&&y.source===i);
  const critical=p=>p.hp<=maxHp(data,p)*.3;
  const marked=enemy.gardenMarks?.[i]?.remaining>0||enemy.curseMarks?.[i]?.remaining>0;
  const guarded=enemy.buffs?.def?.[0]>0;
  const f2Analyzed=industryAnalyzed(data,game,enemy);
  let penetration=0,bonusCrit=0;
  if(j==='V2-warrior-A07'&&guarded)penetration=.15;
  if(j==='V2-black_mage-A03'&&unacted)cm*=1.25;
  if(j==='V2-bard-A08'&&b.allies.some(x=>Object.values(x.masterEffects).some(y=>y.song&&y.source===i&&y.remaining>0)))cm*=1.2;
  if(j==='V2-berserker-A07'&&guarded)cm*=1.25;
  if(j==='V2-gladiator-A02'&&a.tacticsTarget?.target===e)cm*=1.25;
  if(j==='V2-gladiator-A04'&&a.tacticsTarget?.target===e)penetration=.15;
  if(j==='V2-warrior_monk-A03'&&['heal','support'].includes(a.disciplineLastAction))parts.light=1.25;
  if(j==='V2-ascetic-A03'&&['poison','burn','toxic','bleed'].some(key=>a.statuses[key]))cm*=1.30;
  if(j==='V2-executioner-A01'&&enemy.hp<=enemy.maxHp*.5)cm*=1.3;
  if(j==='V2-executioner-A04'&&enemy.hp<=enemy.maxHp*.5)cm*=1.35;
  if(j==='V2-executioner-A05'&&enemy.statuses.bleed)parts.dark=1.3;
  if(j==='V2-ninja-A04'&&a.clones?.length)cm*=1.25;
  if(j==='V2-assassin-A02'&&(enemy.statuses.poison||enemy.statuses.toxic))cm*=1.40;
  if (unacted && skill?.effect.rules?.unactedCritBonus) bonusCrit = skill.effect.rules.unactedCritBonus;
  if(j==='V2-assassin-A06'&&enemy.statuses.bleed)penetration=.20;
  if(j==='V2-dragoon-A03'&&guarded)parts.thunder=1.3;
  if(j==='V2-dragoon-A05'&&enemy.types?.includes('dragon'))cm*=1.12;
  if ((['V2-elementalist-A04','V2-elementalist-A92'].includes(j) && b.field?.element==='wind') || (j==='V2-elementalist-A05' && b.field?.element==='earth') || (j==='V2-elementalist-A06' && b.field?.element==='water')) cm*=1.15;
  if (a.familiar?.uses > 0 && skill?.effect.rules?.familiarMultiplier) cm *= skill.effect.rules.familiarMultiplier;
  if(j==='V2-hexer-A02'&&marked)parts.dark=1.2;
  if(j==='V2-druid-A02'&&b.allies.some(hasRegen))cm*=1.3;
  if(j==='V2-astrologer-A03'&&a.f2Forecast===b.round)cm*=1.4;
  if(j==='V2-astrologer-A05'&&a.f2Targets?.[e]===b.round)cm*=1.5;
  if(j==='V2-beastmaster-A07'&&direct&&a.companion?.hp>0&&a.companion.remaining>0)cm*=1.3;
  if(j==='V2-dancer-A01'&&a.supportDanceGroup&&a.supportDanceGroup!=='attack')cm*=1.25;
  if(j==='V2-jester-A02'&&(enemy.statuses.blind||enemy.statuses.taunt))cm*=1.3;
  if(j==='V2-archaeologist-A06'&&f2Analyzed)parts.earth=1.25;
  if(j==='V2-hero-A01'&&game.party.some(p=>p.hp>0&&critical(p)))parts.light=1.3;
  if(j==='V2-demon_lord-A02'&&(m.mp+(a.advancedAction?.mpPaid??0))>=.75*maxMp(data,m))parts.dark=1.2;
  if(j==='V2-saint-A03'&&a.f2Aid)cm*=1.35;
  if(j==='V2-overlord-A01'&&!a.f2Acted)cm*=1.25;
  if(direct&&a.f2Boost&&design(skill)?.fav){cm*=1.15;a.advancedAction.f2Used=true;}
  if(direct&&a.f2Attack){cm*=1.15;a.advancedAction.f2UsedAttack=true;}
  if(direct&&a.f2Pierce)parts.pierce=1.2;
  if(direct&&a.f2Recipe&&skill?.effect.rules?.industry?.elements?.length>1)parts[a.f2Recipe]=1.15;
  if(skill?.effect.rules?.horizon_release)cm*=1+ruleNumber(data,m,'f2Star');
  if(skill?.effect.rules?.companion_attack||skill?.effect.rules?.horizon_pet_strike)cm*=1+ruleNumber(data,m,'f2Pet');
  const industryWeakActive=ruleNumber(data,m,'industry_known_weak')>0
    ||Object.values(a.masterEffects??{}).some(effect=>effect.industryWeak>0);
  const formula = seaSkillFormula(b,skill)??(industryWeakActive?{...seaC50,affinityMode:'split'}:null);
  const split = formula && formula.affinityMode !== 'legacy';
  const profile = attackProfile(data, m, a, enemy, skill, offhand, undefined, split ? formula : null,{selectedNormal:Boolean(bossRoot&&stonePrimary&&direct&&selectedNormal&&!skill)});
  let blended=false;
  if(direct&&a.bridge&&weaponSkill(skill)&&design(skill)?.fav&&!design(skill).fixed&&!skill.effect.rules?.proxy_attack){
    const shares=new Map(profile.basicShares??profile.elementShares??profile.elements.map(el=>[el,1/profile.elements.length]));
    for(const [el,v]of shares)shares.set(el,v*.7);
    shares.set(a.bridge,(shares.get(a.bridge)??0)+.30);
    Object.assign(profile,{elements:[...shares.keys()],elementShares:shares,basicShares:shares});
  }
  if(['V2-alchemist-A03','V2-alchemist-A04'].includes(j)&&!a.industryReplace&&profile.elements.length===2&&perk(data,m,'alchemist')){
    const [x,y]=[...profile.elements].sort((l,r)=>elementMul(data,enemy,l)-elementMul(data,enemy,r));
    const low=elementMul(data,enemy,x),high=elementMul(data,enemy,y);
    if(low>0&&low<1&&high>=1){
      profile.elementShares=new Map([[x,.35],[y,.65]]);
      blended=y;
    }
  }
  const bossDirect=Boolean(bossRoot&&stonePrimary)&&isFixedPersonalDirect(skill,{voluntary:direct,reaction,selectedNormal});
  const striking=bossDirect&&data.bossCraftingV1===true?bossEffect(data,profile.weapon):null;
  const { weapon, wt, base, kind, elements: els, elementShares, basicShares, imbued, seaShared } = profile;
  const stoneRoot=split?magicStoneDirectRoot(b,m,i,skill,{primary:stonePrimary,reaction,selectedNormal}):null;
  const stonePlan=stoneRoot?stoneAttackPlan(data,m,a,skill,profile,stoneRoot,{offhand}):null;
  const resolvedEls=stonePlan?.elements??els,resolvedShares=stonePlan?.shares??elementShares;
  if(base==='weapon')cm*=proficiency(design(skill),wt?.name);
  const generation = battleCombatGeneration(data, b);
  const baseOnly=individualWeaponRules(data,b);
  const staged = isFixedEquipmentGear(weapon)?FIXED_BATTLE_WEAPON_RULES:stagedWeaponBalance(data, wt?.id, generation,baseOnly);
  const traits = base === 'def' ? {} : weaponCategoryTraits(data,wt,b);
  const wdef=weapon?gearDef(data,weapon):null;
  const mods = memberMods(data, m);
  const imb = imbued ? f(data, 'imbue_mul') + (mods.imbue ?? 0) : 1;
  const hits = skill?.effect.hits ?? (base !== 'weapon' || skill?.effect.master || (staged && skill) ? [1]
    : wt?.id === 'fist' && mods.fist ? [mods.fist, mods.fist] : staged?.hits ?? (!baseOnly && wt?.hits?.length ? wt.hits : [1]));
  const seaRules=skill?.effect.rules??{};
  const seaDirect=!reaction&&m.skillRefreshVersion>=8&&b.voluntaryActor===i
    && a.advancedAction?.executed&&!masterTags(skill).some(t=>['reaction','trap','followup'].includes(t));
  const seaWeapon=seaDirect&&base==='weapon';
  const seaPrep=seaWeapon&&!skill?.isFinal?a.seaPrep:null;
  const seaScale=(seaPrep?.m??1)*(seaRules.sea_hp_power?.find(x=>enemy.hp<=enemy.maxHp*x.threshold)?.m??1)
    *(b.round<=1?(seaRules.sea_opening_power??1):1)
    *(a.seaOwnKillClock!=null&&a.seaOwnKillClock<b.actionClock?(seaRules.sea_own_kill_power??1):1)
    *(allySeaEnchant(a)&&seaRules.sea_enchanted_power?seaRules.sea_enchanted_power:1);
  const industry=industryDamage(b,i,skill,els,key=>ruleNumber(data,m,key),industryAnalyzed(data,game,enemy));
  const mult = industry.m*soulSkillMultiplier(b,i,skill)*seaScale*((skill?.effect.m ?? 1) + (skill?.effect.rules?.rhythm_power ?? 0)*(a.advancedAction?.rhythmSpent ?? 0))
    * (skill && base === 'weapon' && !(staged && wt?.id === 'greatsword') ? traits.weapon_skill_mul ?? 1 : 1)
    * (skill?.effect.rules?.blessed_multiplier && a.masterEffects?.blessing?.shield > 0 ? skill.effect.rules.blessed_multiplier : 1)
    * (a.stance ? skill?.effect.rules?.stance_multiplier ?? (a.stance.mode==='attack'?skill?.effect.rules?.attack_stance_multiplier:1) ?? 1 : 1)
    * (skill?.effect.rules?.spend_anger_multiplier ? a.advancedAction?.angerMultiplier ?? 1 : 1)
    * (gardenBeast(a)?gardenRule(skill)?.beastMultiplier??1:1)
    * (stagecraftRule(skill)?.puppetAttack && a.puppet?.stance==='guard' ? puppetGuard.damage : 1)
    * (stagecraftRule(skill)?.afterFailure && a.stagecraftLastLoss?stagecraftRule(skill).afterFailure:1)
    * (skill?.effect.rules?.previous_support_multiplier && ['heal','support'].includes(a.disciplineLastAction) ? skill.effect.rules.previous_support_multiplier : 1)
    * (skill?.effect.rules?.skill_multiplier_when && masterCondition(data,game,b,i,e,skill.effect.rules.skill_multiplier_when,skill)
      ? skill.effect.rules.skill_multiplier_when.m : 1);
  const qigong = masterTags(skill).includes('qigong') || skill?.effect.rules?.no_weapon_power;
  // DEX applies to weapon-based attacks, not pure-stat or spell-power actions.
  const dexWeapon = base === 'weapon' && !qigong && !skill?.effect.rules?.nature_beast
    && !skill?.effect.rules?.nature_snapshot && generation === DEX_COMBAT
    ? dexWeaponReference(data, m, weapon, st, { magicMultiplier: 1 + bval(a.buffs, 'magb'), hybridMagRate: skill?.effect.rules?.hybrid_mag_rate ?? 0, mods }) : null;
  const statVal = generation === DEX_COMBAT && base === 'dex' ? st.dex : dexWeapon ? dexWeapon.ability
    + (skill?.effect.rules?.companion_attack ? Math.floor(maxHp(data,m)*.08) : 0)
    : base === 'def' ? st.def : skill?.effect.rules?.nature_snapshot?.mag ?? (skill?.effect.rules?.nature_beast ? st.mag : (kind === 'phys'
    ? (skill?.effect.beststat ? Math.max(st.str, st.mag) : st.str) * (qigong ? 1 : traits.str_mul ?? 1) + (qigong ? 0 : st.mag * (mods.mag2phys ?? 0))
      + st.mag*(skill?.effect.rules?.hybrid_mag_rate??0)
    : st.mag * ((staged && wt?.id === 'tome') || (skill?.effect.master && base !== 'weapon') ? 1 : traits.mag_mul ?? 1) * (1 + bval(a.buffs, 'magb')))
    + (skill?.effect.rules?.companion_attack ? Math.floor(maxHp(data,m)*.08) : 0));
  const wpow = base === 'def' || base === 'dex' ? 0 : skill?.effect.rules?.nature_snapshot?.spell ?? (qigong ? 0 : skill && (base === 'mag'||skill.effect.rules?.nature_beast) ? attackSpellPower(data,m,skill,generation)
    : dexWeapon?.power ?? (weaponPower(data, m, weapon, generation) + st.mag * (mods.mag_to_atk ?? 0)));
  const bard = !data.basicJobRules && game.party.find((x, j) => x.job === 'bard' && canAct(game, b, j));
  const song = bard ? data.balance.battle.bard_song + (weaponTraits(data, bard.equip.weapon, b).song_bonus ?? 0) : 0;
  // STR/MAG の強化は battleStats に含む。ここで二重に掛けない。
  const dm = 1 + Math.min(data.balance.battle.buff_cap, song + bval(b.partyBuffs, 'dmg'));
  // パッシブ：武器・属性・種別へのダメージ、ピンチのときのダメージ
  let pm = 1;
  const modernAffixes=affixBattleV2(data,b);
  const accessories=equippedSpecials(data,m);
  const fixedDirect=isFixedPersonalDirect(skill,{voluntary:direct,reaction,selectedNormal});
  const uniqueEffects=bossDirect&&data.bossCraftingV1===true?[...bossPassiveEffects(data,m),...(striking?[striking]:[])]:[];
  const unique=uniqueEffects.length?bossAttackBonus(uniqueEffects.filter(e=>e.kind!=='element_direct_attack_magic_res_ignore_pct'||els.includes(e.element)),{
    target:bossRoot?.targets?.[e]??snapshotBossTarget(enemy),normal:selectedNormal&&!skill,weapon:base==='weapon',magic:base==='mag'&&skill?.kind==='attack',
    single:bossRoot?.single===true,guardCharge:bossRoot?.guardCharge===true&&(!offhand||bossEffect(data,m.equip?.weapon)?.kind!=="after_guard_next_normal_damage_add_pct")}):{damage:0,crit:0,pierce:0,resIgnore:0};
  penetration+=unique.pierce;bonusCrit+=unique.crit;
  const fixedBonus=(fixedDirect&&accessories.length?fixedDirectDamageBonus(accessories,m.hp,maxHp(data,m)):0)+unique.damage;
  // Opt-in C50/Affix V2 trial: only the existing ELEM_DMG reader is
  // classified here. Passives, fields and weakness effects stay on their old paths.
  const separateEquipmentElement = split && modernAffixes
    && formula.equipmentElements === 'C50' && formula.outgoingElementGroup === 'equipment-v1';
  const triggered= reaction || masterTags(skill).some(tag=>['reaction','trap'].includes(tag)) || Boolean(skill?.effect.rules?.proxy_attack);
  const directBonus = !triggered ? (!skill ? 'NORMAL_DMG' : base==='weapon' && !qigong ? 'WEAPON_SKILL_DMG'
    : base==='mag' && kind==='mag' && !skill.effect.rules?.nature_beast ? 'MAGIC_DMG' : null) : null;
  const tactics=tacticsOffense(b,i,e,skill,wt?.id,key=>ruleNumber(data,m,key),{reaction:triggered});
  const soul=soulOutgoingBonus(b,i,e,skill,els,key=>ruleNumber(data,m,key));
  const masterBonus=masterDamageBonus(data,game,b,i,e,skill,els,null,{reaction});
  pm += masterBonus+tactics.damage+soul.bonus+industry.bonus+industryPartyDamage(b,i,e);
  if(['V2-alchemist-A03','V2-alchemist-A04'].includes(j)&&!a.industryReplace&&perk(data,m,'alchemist'))pm+=.30;
  if(b.horizonActionActor===i||skill?.effect?.rules?.horizon_pet_strike)pm+=horizonAttackBonus(data,game,b,i,e,skill,base);
  if(seaDirect){
    if(b.round<=1)pm+=ruleNumber(data,m,'sea_opening_damage');
    pm+=a.seaNextAttack?.clock!==b.actionClock?a.seaNextAttack?.rate??0:0;
    if(seaWeapon){
      if(hits.length===1&&(skill||!offhandWeapon(data,m)))pm+=ruleNumber(data,m,'sea_single_weapon');
      if(allySeaEnchant(a))pm+=ruleNumber(data,m,'sea_enchanted_weapon');
      if(masterTags(skill).includes('spellblade'))pm+=ruleNumber(data,m,'sea_rune_damage');
      const mixed=els.filter(el=>el!=='none'&&(basicShares?(basicShares.get(el)??0):(elementShares?.get(el)??1/els.length))>=.2&&elementMul(data,enemy,el)>0);
      if(mixed.length>=2)pm+=ruleNumber(data,m,'sea_mixed_damage');
    }
  }
  if (!split) pm += mysticDamageBonus(data, game, b, i, skill, els);
  pm += civicAttackBonus(data,game,b,i,e,skill);
  pm += natureAttackBonus(data,game,b,i,skill,els);
  if (!split) pm += legendaryAttackBonus(data,game,b,i,skill,e,els,kind);
  if (!split && els.some(el => elementMul(data, enemy, el) > 1)) pm += skill?.effect.rules?.weak_damage ?? 0;
  for (const [names, v] of mods.wdmg ?? []) if (base === 'weapon' && wt && names.some((n) => nameIs(data.weaponTypes, wt.id, n))) pm += v;
  for (const [name, v] of mods.edmg ?? []) if (!split && els.some((el) => nameIs(data.elements, el, name))) pm += v;
  // 複合属性でも装備による属性攻撃強化は最大の1系統だけ使う。
  const elementDamage=Math.max(0, ...els.map((el) => battleAffix(data,m, `ELEM_DMG:${el}`) / 100));
  if (!modernAffixes && !split) pm+=elementDamage;
  for (const [names, v] of mods.tdmg ?? []) if (enemy.types.some((t) => names.some((n) => nameIs(data.monsterTypes, t, n)))) pm += v;
  const typeDamage=enemy.types.map(type=>((weapon ? battleGearEffects(data,m,weapon)['特効:' + type] ?? 0 : 0)
    + battleAffix(data,m, 'TYPE_BONUS:' + type)) / 100);
  if(!modernAffixes)pm+=typeDamage.reduce((sum,value)=>sum+value,0);
  if (wt?.id === 'gun' && base === 'phys' && skill) pm += mods.bullet ?? 0;
  if (!split && els.some((id) => ['wind', 'earth', 'water'].includes(id) && enemy.weak.includes(id))) pm += mods.weak_wew ?? 0;
  const affected=Object.keys(enemy.alchemyEffects??{}).length || Object.keys(enemy.debuffs).length || Object.keys(enemy.statuses).length ||
    (modernAffixes && Object.keys(enemy.masterDebuffs??{}).length);
  if (affected) pm += mods.vs_debuffed ?? 0;
  const debuffedDamage=affected ? equipmentRate(data,m,'VS_DEBUFFED') : 0;
  // Status damage is evaluated before the hit can remove sleep/freeze.
  const legacyDown = enemy.debuffs.abilityDown ? Math.max(0, equipmentRate(data,m,'VS_STATUS:statdown')) : 0;
  const statusRates = Object.keys(enemy.statuses).map(id=>Math.max(0,equipmentRate(data,m,`VS_STATUS:${id}`)));
  let skillStatusDamage = 0;
  for (const [ids, rate, weaponType, element] of mods.status_count_damage ?? []) {
    if (weaponType && (base !== 'weapon' || wt?.id !== weaponType)) continue;
    if (element && !els.includes(element)) continue;
    skillStatusDamage += [...new Set(ids)].filter(id => enemy.statuses[id]).length * rate;
  }
  let elementalAffixHeadroom = Infinity;
  if (modernAffixes) {
    const down=Object.keys(enemy.alchemyEffects??{}).length||Object.keys(enemy.debuffs).length||Object.keys(enemy.masterDebuffs??{}).length ? equipmentRate(data,m,'VS_STATUS:statdown') : 0;
    const bestStatus=Math.min(affixBattleLimit(data,'maxStatusPct'),Math.max(0,down,debuffedDamage,...statusRates));
    const bestType=Math.min(memberHasAffixV4(m)?AFFIX_V4_STACK_LIMITS.TYPE_BONUS/100:affixBattleLimit(data,'maxTypePct'),Math.max(0,...typeDamage));
    const bestElement=Math.min(affixBattleLimit(data,'maxTypePct'),elementDamage);
    const specific=directBonus ? cappedEquipmentRate(data,m,directBonus) : 0;
    const commonAffix = bestStatus+bestType+specific+actionBonus+fixedBonus;
    const directCap = affixBattleLimit(data,'directDamagePct');
    elementalAffixHeadroom = Math.max(0, directCap - commonAffix);
    pm += Math.min(directCap, commonAffix + (split ? 0 : bestElement))
      + Math.min(f(data,'status_damage_cap'),skillStatusDamage);
  } else {
    pm += debuffedDamage + Math.min(f(data,'status_damage_cap'),statusRates.reduce((sum,v)=>sum+v,legacyDown)+skillStatusDamage) + actionBonus + fixedBonus;
  }
  if (base === 'weapon' && traits.vs_status && enemy.statuses[traits.vs_status.id]) pm += (traits.vs_status.mul ?? 1) - 1;
  if (!skill) pm += mods.normal_damage ?? 0;
  // The quiz resolver releases b.turn before calculating damage. Only the
  // acting player's own attack may claim these bonuses, never a reaction.
  if (usesSkillRefresh(data,m) && b.voluntaryActor===i && a.advancedAction?.executed && !reaction && (selectedNormal||weaponSkill(skill))) {
    if (a.hitWeaponNext>0) pm+=a.hitWeaponNext;
    if (!offhand && (!skill ? !wdef?.fixedTraits?.normal_all_pct : !['all','random'].includes(skill.effect.tgt)) && hits.length===1 &&
        wdef && weaponHands(data,wdef,m.equipmentRulesGeneration)===2) pm+=ruleNumber(data,m,'two_handed_single');
  }
  if (selectedNormal && !reaction) {
    // Normal-shaped counters/forced/splash attacks never pass this marker.
    pm += passiveRules(data,m).reduce((total,rule)=>{
      const rate=rule.selected_normal_damage;
      return total+(Number.isFinite(rate)&&rate>0 ? rate : 0);
    },0);
  }
  if (kind === 'mag') pm += mods.magic_damage ?? 0;
  if (mods.lowhp_dmg && m.hp < maxHp(data, m) * 0.5) pm += mods.lowhp_dmg;
  const legacyReference = statVal + (base === 'weapon' || kind === 'mag' || skill?.effect.rules?.nature_beast ? wpow : wpow * 0.8);
  const reference = formula && formula.referenceMode !== 'legacy'
    ? experimentalAttackReference(data,m,a,st,{weapon,wt,base},skill,generation,dexWeapon?.power,formula) : legacyReference;
  const freshLegend=m.skillRefreshVersion>=14?legendDamage(data,game,b,i,e,skill):{bonus:0,scale:1};
  const tacticalSovereign=usesSkillRefresh(data,m)&&m.skillRefreshVersion>=15&&b.voluntaryActor===i&&!reaction&&base==='weapon'&&(selectedNormal||sovereignWeapon(skill));
  const soRules=sovereignRule(skill);
  if(tacticalSovereign){
    const prior=b.sovereignPreviousAttack!=null&&b.sovereignPreviousAttack!==i;
    const own=passiveRules(data,m);
    const party=Math.max(0,...game.party.map((f,j)=>f.hp>0&&!isPetrified(b,j)?sovereignMax(passiveRules(data,f),'partyWeapon'):0));
    pm+=party+sovereignEffects(a,'sovereignWeaponDamage')+(skill?sovereignEffects(a,'sovereignNextWeapon'):0)+(prior?sovereignValue(own,'preceding'):0);
  }
  pm+=freshLegend.bonus;
  const attackBase = weaponStarFactor(enemy.gearGapStar, wdef?.star) * reference * mult * cm * dm * imb * freshLegend.scale
    * (tacticalSovereign&&soRules?.preceding&&b.sovereignPreviousAttack!=null&&b.sovereignPreviousAttack!==i?soRules.preceding:1)
    * (tacticalSovereign&&soRules?.formation?1+soRules.formation*Math.min(soRules.limit,a.sovereignFormation??0):1);
  const pierce = (split || kind === 'phys')
    ? Math.min(data.basicJobRules?.caps?.def_ignore ?? .9, (qigong || base === 'def' ? 0 : staged ? (base === 'weapon' ? staged.pierce : 0) : baseOnly ? 0 : wt?.defPierce ?? 0) + penetration + (skill?.effect.defign ?? 0) + tactics.penetration
      + (tacticalSovereign?sovereignEffects(a,'sovereignNextPen'):0) + tacticalDefIgnore(b, i, skill) + pursuitDefIgnore(b,i,e,skill) + battleAffix(data,m, 'DEF_PIERCE') / 100
      + (base==='weapon' && wt?.id==='gun' ? ruleNumber(data,m,'gun_def_ignore') : 0)) : 0;
  const magicalPierce=modernAffixes && (split || kind==='mag')
    ? Math.min(.9,cappedEquipmentRate(data,m,'RES_PIERCE')+(j==='V2-black_mage-A02'?.10:j==='V2-archaeologist-A03'&&f2Analyzed?.30:0)) : 0;
  const exposure=magic=>enemy.redesignPassives?.some(p=>p.id==='K68')?1:bossIncomingDefenseRate(enemy,magic);
  const defense = (kind === 'phys' ? enemy.def * (1 - pierce) : enemy.res * (1-Math.min(.9,magicalPierce+(els.every(el=>uniqueEffects.some(e=>e.kind==='element_direct_attack_magic_res_ignore_pct'&&e.element===el))?unique.resIgnore:0))))*exposure(kind==='mag');
  const df = defense * redesignStatModifier(data,b,enemy,kind === 'phys' ? 'def' : 'res');
  const rate = el => {
    const v=elementMul(data,enemy,el);
    const blendRate=el===blended&&v>1?1+(v-1)/2:v;
    return !triggered?specialDamageAffinity(enemy,el,kind==='mag',blendRate):blendRate;
  };
  let em = split ? affinityAverage(resolvedEls, rate, resolvedShares) : attackElementMultiplier(els, rate, skill);
  if (!split) {
    if(directMagic(skill) && em>1 && els.some(el=>['wind','earth','water'].includes(el)))
      pm+=ruleNumber(data,m,'field_weak_magic');
    if (em > 1) em *= skill?.effect.wb ?? 1;
    if (em > 1 && mods.weak_all) em *= 1 + mods.weak_all;
    if (base === 'weapon' && em > 1) em *= traits.weak_damage_mul ?? 1;
    if (em > 1) em *= 1 + Math.min(0.6, battleAffix(data,m, 'WEAK_DMG') / 100);
  }
  let firstPhysical=0;
  if(direct&&!offhand&&!skill?.effect.secondStrike){
    if(skill?.kind==='attack'&&base!=='mag'&&!['all','random'].includes(skill.effect.tgt)){
      if(a.witness?.until>=b.round&&a.witness.except!==e){
        firstPhysical+=perk(data,m,'executioner');
        delete a.witness;
      }
    }
  }
  const partFactor = (el, physical, stone = false) => {
    const raw = rate(el), weak = raw >= 1.5;
    const defenseKind = physical ? 'def' : 'res';
    const extra=hitIndex===1&&physical?firstPhysical:0;
    const penetration=Math.min(.9,(physical?pierce:magicalPierce+(uniqueEffects.some(e=>e.kind==='element_direct_attack_magic_res_ignore_pct'&&e.element===el)?unique.resIgnore:0))+extra);
    const partDf = enemy[defenseKind] * (physical?exposure(kind==='mag'):1) * (1-(stone?stonePenetration(stoneRoot,physical,penetration):penetration))
      * redesignStatModifier(data,b,enemy,defenseKind);
    const floorResist = skill?.effect.noresist && raw > 0 ? Math.max(1, raw) : raw;
    return (parts[el]??1)*floorResist * defenseFactor(partDf) * (weak ? (skill?.effect.wb ?? 1) * (1 + (mods.weak_all ?? 0))
      * (base === 'weapon' ? traits.weak_damage_mul ?? 1 : 1) * (1 + Math.min(.6, battleAffix(data,m,'WEAK_DMG') / 100)) : 1);
  };
  const equipmentElementRate = el => Math.max(0, battleAffix(data,m,'ELEM_DMG:'+el)/100);
  const equipmentElementFactor = el => separateEquipmentElement
    ? 1 + Math.min(1.5, equipmentElementRate(el)) : 1;
  const refreshed = usesSkillRefresh(data, m);
  const weakAttributeDamage = refreshed ? ruleNumber(data, m, 'weak_attribute_damage') : 0;
  const outgoingPenalty = refreshed ? Math.max(0, 1 - ruleNumber(data, m, 'outgoing_damage_penalty')) : 1;
  const partBonus = el => {
    const weakness = rate(el) >= 1.5;
    const field = ['wind','earth','water'].includes(el);
    const elem = separateEquipmentElement ? 0 : equipmentElementRate(el);
    const industryWeak=industryPart(b,i,e,skill,el,weakness,industryAnalyzed(data,game,enemy)||knownMonsterAffinities(game,enemy).has(el),key=>ruleNumber(data,m,key));
    const partMod=(base==='weapon'&&b.round<=1?ruleNumber(data,m,'f2First'):0)
      +(el==='thunder'&&a.stance&&ruleNumber(data,m,'f2Stance')?.15:0)
      +(el==='dark'&&ruleNumber(data,m,'f2Soul')?.05*Math.min(3,a.soul??0):0)
      +(el==='dark'&&ruleNumber(data,m,'f2Dark')&&m.mp>=maxMp(data,m)*.75?.12:0);
    return partMod + industryWeak + (seaWeapon&&seaShared?.includes(el)?ruleNumber(data,m,'sea_matched_part'):0) + arcanaElementPart(data,m,skill,el) + supportElementPart(data,game,b,i,skill,el) + (mods.edmg ?? []).reduce((sum,[name,value]) => sum + (nameIs(data.elements, el, name) ? value : 0),0)
      + (modernAffixes ? Math.min(elem, elementalAffixHeadroom, affixBattleLimit(data,'maxTypePct')) : elem)
      + (weakness ? (skill?.effect.rules?.weak_damage ?? 0) + weakAttributeDamage : 0)
      + (weakness && field && directMagic(skill) ? ruleNumber(data,m,'field_weak_magic') : 0)
      + (field && enemy.weak.includes(el) ? mods.weak_wew ?? 0 : 0);
  };
  const fixedStrike = base === 'weapon' && !qigong ? wdef?.fixedTraits : null;
  const critBase = st.crit + (fixedStrike?.crit_bonus_pp ?? 0) / 100 + (seaPrep?.crit??0) + (base === 'weapon' && !qigong ? staged?.crit ?? 0 : 0) + (skill?.effect.crt ?? skill?.effect.crit ?? 0);
  const blind = statusOfKind(a, 'blind', data);
  const combinedAccuracy = ruleNumber(data,m,'f2Hit')+(wt?.id==='gun'?ruleNumber(data,m,'f2GunHit'):0)+alchemyEffect(a,'hit') + (usesFixedEquipment(m)?0:modernAffixes ? cappedEquipmentRate(data,m,'HIT') : 0) + (base === 'weapon' && !qigong ? staged?.accuracy ?? 0 : 0)
    + (skill?.effect.rules?.accuracy ?? 0) + (skill?.effect.accuracy ?? 0) + (mods.accuracy ?? 0) + tactics.accuracy + soul.accuracy + industry.accuracy + industryPartyAccuracy(b,i,e) + legendValue(data,m,'accuracy') + masterBuff(data,game,b,i,'hit') + specialistAccuracy(b,i,skill,{reaction})+pursuitAccuracy(data,game,b,i,e,skill)+legendaryAccuracy(data,game,b,i,skill);
  const passiveHit=ruleNumber(data,m,'f2Hit')+(wt?.id==='gun'?ruleNumber(data,m,'f2GunHit'):0)
    +industry.accuracy+legendValue(data,m,'accuracy')+(mods.accuracy??0)
    +(wt?.id==='gun'&&masterTags(skill).includes('gunshot')?ruleNumber(data,m,'tactics_gun_accuracy'):0);
  const accuracyBase=combinedAccuracy-(m.skillRefreshVersion>=15?Math.max(0,passiveHit-.20):0);
  const aim = stoneAccuracy(stoneRoot,base,kind);
  const accuracyCap = base==='weapon' && !qigong ? staged?.accuracyCap ?? 1 : 1;
  // Preserve the no-roll path (and RNG sequence) when Aim cannot affect a guaranteed hit.
  const aimRoll = aim>0 && (kind==='phys' && blind || !enemy.statuses.bind && enemy.evasion>0);
  const refreshPenalty=usesSkillRefresh(data,m) ? ruleNumber(data,m,'refresh_accuracy_penalty') : 0;
  const analyzed=masterTags(skill).some(tag=>['reaction','trap'].includes(tag))?0:a.analysisMarks?.[e]?.rate??0;
  let total = 0, unstonedTotal = 0;
  const componentDamage=enemy.redesignReflect||enemy.redesignPassives?.length||enemy.redesignBossPlacement||enemy.redesignIndividualExtra?new Map():null;
  const collectPart=(el,amount)=>{if(componentDamage)componentDamage.set(el,(componentDamage.get(el)??0)+amount);};

  let crits = 0;
  let misses = 0, evadedHits = 0, evadedAny=false;

  const spread = fixedStrike?.variance_pct;
  const stagecraftBuild=m.skillRefreshVersion>=12&&!reaction&&directStagecraftAttack(skill)?passiveRules(data,m):[];
  let hitIndex=0;
  for (const h of hits) {
    const points=skill?.effect.hitPoints?.[hitIndex]??0;
    let accuracy=accuracyBase+points/100;
    if(hitIndex++===0&&direct&&weaponSkill(skill)&&skill.effect.tgt!=='all'&&enemy.stepSignal?.round===b.round&&enemy.stepSignal.owner!==i){
      accuracy+=enemy.stepSignal.points/100;
      delete enemy.stepSignal;
    }
    const hitRate=usesFixedEquipment(m)?weaponAccuracy(enemy,kind==='phys'&&blind,fixedStrike?.hit_pp??0,accuracy+analyzed+aim-refreshPenalty):null;
    const hpBefore=Math.max(0,enemy.hp-Math.round(total));
    if (hpBefore<=0) break;
    const bypass=j==='V2-gambler-A01'&&a.f2LostBet&&!blind;
    const fixedRoll=!bypass&&hitRate!=null&&hitRate<1?rand(b):null;
    const evaded=fixedRoll!=null&&fixedRoll>=hitRate&&fixedRoll<weaponAccuracy({...enemy,evasion:0},kind==='phys'&&blind,fixedStrike?.hit_pp??0,accuracy+analyzed+aim-refreshPenalty);
    let hit = true, loggedEvade = evaded;
    if (!bypass) {
      if (hitRate != null) hit = hitRate >= 1 || fixedRoll < hitRate;
      else if (accuracy+analyzed !== 0 || aimRoll || refreshPenalty>0 || accuracyCap<1) {
        const blindFactor=1-(kind==='phys'&&blind?statusValueFor(data,blind,'ally')*(traits.blind_miss_mul??1):0);
        const rate=Math.max(0,Math.min(1,accuracyCap,blindFactor*(1-(enemy.statuses.bind?0:enemy.evasion??0))+accuracy+analyzed+aim-refreshPenalty));
        const roll=rand(b);
        hit=roll<rate;
        loggedEvade=!hit&&roll<Math.max(0,Math.min(1,accuracyCap,blindFactor+accuracy+analyzed+aim-refreshPenalty));
      } else if (kind === 'phys' && blind && chance(b,statusValueFor(data,blind,'ally')*(traits.blind_miss_mul??1))) hit=false;
      else if (!enemy.statuses.bind && enemy.evasion > 0 && chance(b,enemy.evasion)) {
        hit=false; loggedEvade=true;
      }
    }
    // The additional cause is presentation-only; preserve the existing passive hooks and RNG.
    if (!hit) { misses += 1; if(loggedEvade)evadedHits++; if(evaded){evadedAny=true;if(enemy.redesignPassives?.length)passiveEnemyEvaded(b,enemy);} continue; }
    const crit = chance(b, Math.min(f(data,'crit_cap'),critBase+bonusCrit+tactics.crit+specialistCrit(b,i,e,skill,hpBefore)+conditionalTargetCrit(data,game,b,i,e,skill)
      +(a.winCrit && (!skill||skill.job==='gambler'&&(!skill.effect.rules?.gamble||!a.advancedAction?.gambleRisk)) ? a.winCrit.rate : 0)));
    if (crit) crits += 1;
    const criticalFactor = crit ? Math.min(f(data, 'crit_multiplier_cap'), data.balance.battle.crit_mult + (mods.crit_dmg ?? 0)
        + (mods.crit_damage ?? 0) + battleAffix(data,m, 'CRIT_DMG') / 100
        + (selectedNormal&&!reaction ? ruleNumber(data,m,'selected_normal_crit') : 0)
        + stagecraftValue(stagecraftBuild,'criticalDamage')) : 1-stagecraftValue(stagecraftBuild,'nonCriticalCut');
    const variance = spread == null ? between(b, f(data, 'ally_rand'))
      : spread === 0 ? 1 : between(b, [1 - spread/100, 1 + spread/100]);
    const perHitPm = pm-masterBonus+masterDamageBonus(data,game,b,i,e,skill,els,hpBefore,{reaction})
      + (!split ? els.reduce((sum,el)=>sum+arcanaElementPart(data,m,skill,el),0)/Math.max(1,els.length):0);
    let extra=0;
    const componentBase=(el)=>
      pm-masterBonus+masterDamageBonus(data,game,b,i,e,skill,[el],hpBefore,{reaction})
        +(el==='dark'&&base==='mag'&&skill?.kind==='attack'?legendValue(data,m,'darkMagic'):0)
        +mysticDamageBonus(data,game,b,i,skill,[el])+legendaryAttackBonus(data,game,b,i,skill,e,[el],kind)+partBonus(el);
    const componentFactor=(el,physical,stone=false)=>{if(profile.bossIntrinsic)physical=kind==='phys';return equipmentElementFactor(el)*partFactor(el,physical,stone)
      *finalDamageMultiplier(data,game,b,i,skill,physical?'phys':'mag')*offensiveIncenseMultiplier(b,physical,rate(el)>=1.5);};
    if(stoneRoot){
      const criticalStone=stoneCritical(stoneRoot,crit,criticalFactor);
      // Same rolled accuracy, critical and variance; no extra random draw.
      total+=h*splitDamage(attackBase*variance,resolvedEls,(el,physical)=>{
        const core=componentBase(el);
        const d0=core*criticalFactor*componentFactor(el,physical);
        const add=stoneComponentBonus(stoneRoot,stonePlan,{el,enemyTypes:enemy.types??[],weak:rate(el)>=1.5,base,kind,selectedNormal,offhand,targetStableId:enemy.magicStoneTargetId});
        const value=stoneLimitedDamage(d0,(core+add)*criticalStone*componentFactor(el,physical,true));
        collectPart(el,h*attackBase*variance*(resolvedShares?.get(el)??1/resolvedEls.length)*value);
        return value;
      },resolvedShares);
      // Intrinsic arrow links and normal followups use the original damage,
      // not a stone-amplified copy of the direct attack.
      unstonedTotal+=h*splitDamage(attackBase*criticalFactor*variance,els,(el,physical)=>{
        const contribution=componentBase(el)*componentFactor(el,physical);
        if(direct&&enemy.f2Arrow)extra+=h*attackBase*criticalFactor*variance*contribution*(elementShares?.get(el)??1/els.length)*arrowBonus(enemy,b.round,el);
        return contribution;
      },elementShares);
    }else{
    total += h * (split ? splitDamage(attackBase * criticalFactor * variance, els, (el, physical) => {
      if(profile.bossIntrinsic)physical=kind==='phys';
      const contribution=
      (pm-masterBonus+masterDamageBonus(data,game,b,i,e,skill,[el],hpBefore,{reaction})
        +(el==='dark'&&base==='mag'&&skill?.kind==='attack'?legendValue(data,m,'darkMagic'):0)
        +mysticDamageBonus(data,game,b,i,skill,[el])+legendaryAttackBonus(data,game,b,i,skill,e,[el],kind)+partBonus(el)) * equipmentElementFactor(el) * partFactor(el, physical) * finalDamageMultiplier(data,game,b,i,skill,physical ? 'phys' : 'mag')
        * offensiveIncenseMultiplier(b,physical,rate(el)>=1.5);
      if(direct&&enemy.f2Arrow)extra+=h*attackBase*criticalFactor*variance*contribution*(elementShares?.get(el)??1/els.length)*arrowBonus(enemy,b.round,el);
      collectPart(el,h*attackBase*criticalFactor*variance*(elementShares?.get(el)??1/els.length)*contribution);
      return contribution;
    }, elementShares)
      : evaluate(f(data, 'ally_damage'), {atk:attackBase*perHitPm, em, df, crit:criticalFactor, r:variance})
        * offensiveIncenseMultiplier(b,kind==='phys',attackElementMultiplier(els,rate,skill)>=1.5));
    }
    if(extra>0&&Math.round(total*outgoingPenalty)>(enemy.buffs?.barrier?.[0]??0)){delete enemy.f2Arrow;total+=extra;if(stoneRoot)unstonedTotal+=extra;}

  }
  if (a.advancedAction && !masterTags(skill).some(tag => ['reaction','trap'].includes(tag))) a.advancedAction.elements = [...new Set([...(a.advancedAction.elements ?? []), ...els])];
  legendaryAttackUsed(b,i);
  return { damage: Math.round(total * outgoingPenalty * (split ? 1 : finalDamageMultiplier(data,game,b,i,skill,kind))), crits, misses, evadedHits, evadedAny, landed: misses < hits.length, em, attackMagic:kind==='mag', attackDirect:!triggered&&!masterTags(skill).includes('followup')&&!skill?.effect.rules?.companion_attack, ...(componentDamage?.size?{damageParts:[...componentDamage].map(([element,damage])=>({element,damage,magic:kind==='mag'}))}:{}), basicElements:basicShares?[...basicShares.keys()]:els, elements: resolvedEls,
    ...(stoneRoot?{authoredElements:els,originalDamage:Math.round(unstonedTotal*outgoingPenalty),originalEm:affinityAverage(els,rate,elementShares),
      stonePacket:{rootId:stoneRoot.rootId,packetId:++b.magicStoneRoot.packetCount,targetStableId:enemy.magicStoneTargetId}}:{}), ...(split ? { effectiveness: splitAffinityLabel(em) } : {}) };
}

function hitEnemy(data, game, b, i, e, damage, { prefix = '', em = 1, elements = [], landed = damage > 0, primaryAction = false, preserveStatus, allowKillEffects = true, effectiveness, playerReaction = false, stonePacket = null, attackMagic=false, attackDirect=false, damageParts=null,evadedAny=false,misses=0,evadedHits=0,passiveMainTarget=false } = {}) {
  const enemy = b.enemies[e],actionId=b.enemySpecialState?.actionId;
  if (enemy.hp > 0 && misses > 0) {
    const missed=misses-evadedHits;
    if (missed > 0) log(b, `${landed?'':prefix}${enemy.name}への攻撃ははずれた${missed>1?`（${missed}回）`:''}`);
    if (evadedHits > 0) log(b, `${landed||missed?'':prefix}${enemy.name}は攻撃を回避した${evadedHits>1?`（${evadedHits}回）`:''}`);
  }
  if (!landed || enemy.hp <= 0 || !specialBeforeHit(b,e,actionId)) {
    if(!landed&&attackDirect&&i!=null){recordRedesignPlayerHit(b,e,{element:elements[0],magic:attackMagic,damage:0,landed:false});recordIndividualExtraPlayerHit(b,e,{element:elements[0],magic:attackMagic,damage:0,landed:false,evaded:evadedAny});}
    return;
  }
  if((enemy.redesignReflect||enemy.redesignSpecial?.slashParry)&&attackDirect&&!playerReaction&&i!=null&&damage>0) {
    const raw=damageParts?.length?damageParts:normalizeAttackElements(elements).map(element=>({element,magic:attackMagic,damage:1}));
    const sum=raw.reduce((n,p)=>n+p.damage,0);
    if(sum>0) {
      const packet=raw.map(p=>({...p,damage:p.damage*damage/sum}));
      const result=classifyEnemyDamage(enemy,packet);markSpecialDamageSeen(enemy,result);
      if(result.absorbed>0)settleEnemyAbsorption(b,e,result.absorbed,{log:message=>log(b,message)});
      if(result.reflected>0) {
        accumulateEnemyReflection(b,i,result.reflected,actionId);
        log(b,enemy.name+'は攻撃を反射した');
      }
      if(result.nullified>0)markSpecialParry(b,e);
      damage=Math.max(0,Math.round(result.damage));
      if(!damage&&(result.reflected||result.absorbed||result.nullified)) {
        enemy.redesignBlockedStatusAction=actionId;
        learnMonsterElements(game,enemy,elements);
        return;
      }
      delete enemy.redesignBlockedStatusAction;
      damageParts=result.remainingParts;
    }
  }
  if (enemy.rare && damage>0) damage=rareHit(enemy,damage,elements);
  if (attackDirect&&!playerReaction&&i!=null) {
    let cut=passiveDamageFactor(b,enemy,{magic:attackMagic,elements,direct:true});
    if(damageParts?.length){
      const total=damageParts.reduce((sum,p)=>sum+p.damage,0);
      if(total>0){damageParts=damageParts.map(p=>({...p,damage:p.damage*passiveDamageFactor(b,enemy,{magic:p.magic,element:p.element,direct:true})}));
        cut=damageParts.reduce((sum,p)=>sum+p.damage,0)/total;}
    }
    cut*=passiveCoverFactor(b,enemy);
    cut*=strongExpansionDamageFactor(enemy,attackMagic,elements,damageParts);
    if (cut!==1) damage=Math.max(0,Math.round(damage*cut));
  }
  const wasAlive = enemy.hp > 0;
  const barrier=enemy.buffs?.barrier;
  if (damage>0 && barrier?.[0]>0 && barrier[1]>0) {
    const absorbed=Math.min(damage,barrier[0]);
    damage-=absorbed;barrier[0]-=absorbed;
    if(barrier[0]<=0){delete enemy.buffs.barrier;extraCBarrierBroken(b,e);}
    log(b,`${enemy.name}の障壁が${absorbed}のダメージを防いだ`);
  }
  if(enemy.redesignPassives?.length) damage=passiveLimitLethal(b,enemy,damage,{direct:attackDirect&&!playerReaction});
  if (damage === 0) {
    learnMonsterElements(game, enemy, elements);
    if (em === 0) { log(b, enemy.name + (effectiveness === 'immune' ? 'には無効' : 'には効かなかった'));
      if (effectiveness === 'immune') recordHit(b,'enemy',e,0,i == null ? undefined : {side:'ally',i},effectiveness); }
    return;
  }
  if (wasAlive) {
    learnMonsterElements(game, enemy, elements);
    if ((effectiveness ? ['weak','strongWeak'].includes(effectiveness) : em > 1) && enemy.tactics === 'ward') {
      enemy.lastWeakElement = elements.find((id) => elementMul(data, enemy, id) > 1) ?? enemy.lastWeakElement;
    }
    recordHit(b, 'enemy', e, damage, i == null ? undefined : { side: 'ally', i }, effectiveness ?? hitEffectiveness(em));
  }
  const previousHp=enemy.hp;
  enemy.hp = Math.max(0, enemy.hp - damage);
  const hpLost=previousHp-enemy.hp;
  if(attackDirect&&!playerReaction&&i!=null){
    const dominant=damageParts?.length?[...damageParts].sort((a,c)=>c.damage-a.damage)[0].element:elements[0];
    const damagingElements=damageParts?.length?damageParts.filter(p=>p.damage>0).map(p=>p.element):elements;
    strongExpansionOnHit(enemy,b.round,{elements:damagingElements,magic:attackMagic,damage:hpLost},message=>log(b,message));
    const strongSpecial=enemy.skillProfile?.strongExpansion&&enemy.skillProfile.special;
    if(strongSpecial?.triggerMode&&enemy.strongExpansionState?.specialUsed)learnMonsterPassive(game,enemy,{name:strongSpecial.name,description:strongSpecial.description});
    recordRedesignPlayerHit(b,e,{element:dominant,magic:attackMagic,damage:hpLost,landed:true});
    recordIndividualExtraPlayerHit(b,e,{element:dominant,elements:damagingElements,magic:attackMagic,damage:hpLost,landed:true,evaded:evadedAny});
    bossRecordDirectPlayerHit(b,e,{element:dominant,elements:damagingElements,magic:attackMagic,damage:hpLost,landed:true,log:message=>log(b,message)});
  }
  if (b.enemySpecialState&&hpLost>0)specialOnHpLoss(b,e,{elements:attackDirect&&!playerReaction?elements:[],actionId,log:message=>log(b,message)});
  if (enemy.redesignPassives?.length) passiveTrackHit(b,enemy,{actor:i,dealt:hpLost,magic:attackMagic,elements,components:damageParts?Object.fromEntries(damageParts.map(p=>[p.element,p.damage])):undefined,direct:attackDirect&&!playerReaction,covered:enemy.redesignCoveredAction===b.actionClock,coverTarget:enemy.redesignCoveredTarget,primary:primaryAction,mainTarget:passiveMainTarget});
  if(primaryAction&&stonePacket&&b.magicStoneRoot?.rootId===stonePacket.rootId&&
    stonePacket.targetStableId===enemy.magicStoneTargetId&&previousHp>enemy.hp&&
    !b.magicStoneRoot.positiveDirectHits.some(hit=>hit.packetId===stonePacket.packetId))
    b.magicStoneRoot.positiveDirectHits.push({...stonePacket,damage:previousHp-enemy.hp});
  if(advanceRedesignPhase(enemy))log(b,`${enemy.name}の戦い方が変わった`);
  if(i!=null&&game.party[i])finalOnHit(data,game,b,i,damage,primaryAction);
  if(!playerReaction&&i!=null&&game.party[i])legendaryOnHit(data,game,b,i,e,{landed,em:effectiveness && !['weak','strongWeak'].includes(effectiveness) ? 1 : em},b.allies[i]?.advancedAction?.skillId ? data.skills.get(b.allies[i].advancedAction.skillId) : null,damage);
  if(i!=null&&game.party[i])civicOnHit(data,game,b,i,e,primaryAction);
  if (enemy.hp <= 0) delete enemy.stoneLockUntil;
  if (wasAlive && enemy.hp <= 0 && game.party[i]) {
    const m = game.party[i];
    notePrimaryKill(b,i,e,primaryAction);
    if(primaryAction&&b.voluntaryActor===i&&b.allies[i].advancedAction)b.allies[i].advancedAction.sovereignKill=true;
    if (primaryAction && allowKillEffects && b.allies[i]?.advancedAction?.executed) {
      const state=b.allies[i].advancedAction;
      if (ruleNumber(data,m,'soul_on_kill')) grantSoul(b,i);
      const refund=ruleNumber(data,m,'soul_kill_mp');
      if (refund>0&&!state.soulKillMp) {
        state.soulKillMp=true;
        deliverBattleMp(b,{kind:'generation',recipient:m,maximum:maxMp(data,m),request:Math.floor(maxMp(data,m)*refund)});
      }
    }
    if(primaryAction&&allowKillEffects&&b.allies[i]?.advancedAction?.executed)seaOnPrimaryKill(data,game,b,i);
    if (allowKillEffects) {
      const recovery = duelVictory(data, game, b, i, e, primaryAction);
      if (recovery) healAlly(data, game, b, i, recovery);
      const km = memberMods(data, m).kill_mp;
      if (km) m.mp = Math.min(maxMp(data, m), m.mp + km);
      spreadPoison(data, game, b, i, enemy);
    }
    clearDefeatedTacticalTargets(b);
  }
  // 解除を見送れるのは同じ状態につきパーティー全体で一度。追撃には引き継がない。
  let preserved;
  for (const [id, state] of Object.entries(enemy.statuses)) {
    const status = data.statusEffects.get(id);
    if (status?.kind !== 'skip_until_hit') continue;
    if (primaryAction && id === preserveStatus && !state.preserved && !enemy.boss && enemy.hp > 0) {
      state.preserved = true;
      preserved = id;
      log(b, `${enemy.name}の${status.name}を維持した`);
    } else {delete enemy.statuses[id];passiveStatusEnded(b,enemy,id,{natural:false});recordIndividualExtraStatus(enemy,id,{ended:true});}
  }
  log(b, `${prefix}${enemy.name}に ${damage}のダメージ`);
  if (enemy.hp <= 0) log(b, `${enemy.name}を倒した！`);
  return preserved;
}

function describeHit({ crits, em, landed, effectiveness }) {
  if (!landed) return '';
  const tag = effectiveness ?? hitEffectiveness(em);
  const label = tag === 'strongWeak' ? '大弱点！' : tag === 'weak' ? '弱点！'
    : tag === 'resist' ? (effectiveness ? '耐性あり' : '効きにくい…') : '';
  return [crits ? '会心！' : '', label].join('');
}

function doAttack(data, game, b, i, skill, target, cm, { normalSkillReady = false, spentMp = 0, selectedTargets = null, secondaryTarget = null, selectedNormal = false, correctAnswer = false } = {}) {
  const m = game.party[i];
  const a = b.allies[i];
  if (a.advancedAction) a.advancedAction.executed = true;
  const kind = skill ? (skill.effect.rules?.nature_normal_attack||skill.effect.jump_landing?'enemy':targetKind(data, { type: 'skill', skillId: skill.id }, m)) : 'enemy';
  const mainDef = m.equip.weapon ? gearDef(data, m.equip.weapon) : null;
  const wt = mainDef ? battleWeaponType(data,m.equip.weapon) : null;
  const generation = battleCombatGeneration(data, b);
  const baseOnly=individualWeaponRules(data,b);
  const traits=weaponCategoryTraits(data,wt,b);
  const stagedWeapon = isFixedEquipmentGear(m.equip.weapon)?FIXED_BATTLE_WEAPON_RULES:stagedWeaponBalance(data, wt?.id, generation,baseOnly);
  const normalAll = stagedWeapon?.normalAll ?? traits.normal_all_mul ?? 0;
  const weaponAll = normalAll > 0 ? memberMods(data, m).whip ?? normalAll : 0;
  const sweep = selectedNormal && !skill && mainDef?.fixedTraits?.normal_all_pct;
  const sweepTargets = sweep ? livingEnemies(b) : null;
  const bossRoot=data.bossCraftingV1===true?{targets:b.enemies.map(snapshotBossTarget),guardCharge:selectedNormal&&b.voluntaryActor===i&&a.bossGuardCharge===true,single:kind==="enemy"&&!sweep&&!(selectedTargets?.length>1),status:null}:null;
  if(bossRoot?.guardCharge)delete a.bossGuardCharge;
  const allMul = sweep ? sweepMultiplier(sweep, sweepTargets.length) : !skill ? Math.max(weaponAll, battleAffix(data,m, 'NORMAL_ALL') / 100) || null : null;
  if(bossRoot&&allMul)bossRoot.single=false;
  if (!skill) log(b, `${m.name}の攻撃！`);
  // 初撃は命中や正誤にかかわらず一行動で消費。全体・連打・二刀目には同じ倍率を渡す。
  const firstBonus = a.firstAttackUsed ? 0 : Math.min(f(data, 'first_hit_cap'), Math.max(0, battleAffix(data,m, 'FIRST_HIT') / 100));
  const cycleBonus = skill && normalSkillReady ? Math.min(f(data, 'normal_skill_cap'), Math.max(0, battleAffix(data,m, 'NORMAL_SKILL') / 100)) : 0;
  const actionBonus = firstBonus + cycleBonus;
  a.firstAttackUsed = true;
  if (firstBonus > 0) log(b, `${m.name}は初撃に力を込めた！`);
  if (cycleBonus > 0) log(b, `${m.name}は通常攻撃から技能へつないだ！`);
  let onHitMpGranted = false;
  let criticalMpGranted = false;
  const thunderCritMp = memberMods(data, m).thunder_crit_mp ?? 0;
  const gearCritMp = battleAffix(data,m, 'CRIT_MP') / 100;
  let extraHitGranted = false;
  let absorbedHp = 0;
  let actualDamage = 0;
  let weakMpGranted = false;
  let primaryTarget = sweep ? sweepTargets[0] : b.enemies[target]?.hp > 0 ? target : livingEnemies(b)[0];
  const primaryHits = [];
  if (sweep && b.magicStoneRoot?.actor === i) b.magicStoneRoot.sweepingNormal = true;
  if(b.magicStoneRoot?.actor===i)b.magicStoneRoot.primaryTargetId=b.enemies[primaryTarget]?.magicStoneTargetId??null;
  // 基礎の通常正解MP回復とは別の装備・追加効果枠。
  const modernAffixes=affixBattleV2(data,b);
  const extraRoom=Math.ceil(maxMp(data,m)*(modernAffixes ? affixBattleLimit(data,'bonusMpPct') : f(data,'bonus_mp_action_cap')));
  let mpRoom = skill ? (modernAffixes ? Math.min(spentMp,extraRoom) : spentMp) : extraRoom;
  const grantMp = (requested, prefix) => {
    const recovery = Math.max(0, Math.min(mpRoom, maxMp(data, m) - m.mp, requested));
    if (!recovery) return;
    m.mp += recovery;
    mpRoom -= recovery;
    log(b, `${prefix}${m.name}のMPが${recovery}回復`);
  };
  // resolvePending clears b.turn before dispatch. The voluntary-action marker
  // distinguishes an actual player attack from forced/reaction attacks.
  if (a.advancedAction?.executed && b.voluntaryActor===i
    && (!skill || !skill.isFinal && skill.effect.base==='weapon' && !skill.effect.jump_landing)
    && !a.advancedAction.disciplineHpPaid) {
    const pact=passiveRules(data,m).find(rule=>rule.voluntary_weapon_hp_power)?.voluntary_weapon_hp_power;
    const cost=pact ? Math.ceil(maxHp(data,m)*pact.cost) : 0;
    if (cost>0 && m.hp>cost) {
      m.hp-=cost;
      a.advancedAction.disciplineHpPaid={cost,rate:pact.rate};
      log(b,`${m.name}はHPを${cost}支払った`);
    }
  }
  const weaponHitBonus = (dealt, hit, primary = false) => {
    if (dealt <= 0) return;
    actualDamage += dealt;
    const weakMp = ruleNumber(data, m, 'normal_weak_mp');
    // 正誤を威力係数から推測しない。徹底節約で威力が下がっても正答であり、
    // 混乱による質問なしの攻撃は cm=1 でも正答ではない。
    if (!skill && primary && selectedNormal && correctAnswer && (hit.effectiveness ? ['weak','strongWeak'].includes(hit.effectiveness) : hit.em > 1) && weakMp > 0 && !weakMpGranted) {
      grantMp(Math.ceil(maxMp(data, m) * weakMp), '弱点を捉えた！');
      weakMpGranted = true;
    }
    // 吸血は武器を使った攻撃（通常／武器スキル）のみ。オーバーキル分は吸収しない。
    if (!skill || (skill.effect.base ?? 'weapon') === 'weapon') {
      const instant = skill?.effect.rules?.instant_lifesteal;
      const ongoing = Object.values(a.masterEffects ?? {}).reduce((sum,effect)=>sum+(effect.lifesteal??0),0);
      const rate = (instant?.rate ?? Math.min(f(data, 'lifesteal_rate_cap'), battleAffix(data,m, 'LIFESTEAL') / 100)
        + (skill?.effect.rules?.lifesteal ?? 0) + ongoing + (!skill && a.advancedAction?.selectedNormal ? ruleNumber(data,m,'normal_lifesteal') : 0))
        * (1+ruleNumber(data,m,'lifesteal_bonus'));
      if (rate > 0) {
        const cap = instant?.cap ?? Math.max(f(data,'lifesteal_action_cap'),ruleNumber(data,m,'lifesteal_cap'));
        const room = Math.max(0, Math.floor(maxHp(data, m) * cap) - absorbedHp);
        const healed = healAlly(data, game, b, i, Math.min(room, dealt * rate));
        absorbedHp += healed;
        if (healed) log(b, `${m.name}はHPを${healed}吸収した`);
      }
    }
    // MP回復は通常攻撃1行動につき1回だけ。複数体攻撃で無限に増えない。
    if (!skill && cm === 1 && !onHitMpGranted && battleAffix(data,m, 'MP_ON_HIT') > 0) {
      grantMp(Math.ceil(maxMp(data, m) * Math.min(f(data, 'on_hit_mp_cap'), battleAffix(data,m, 'MP_ON_HIT') / 100)), '');
      onHitMpGranted = true;
    }
    if (cm === 1 && hit?.crits > 0 && !criticalMpGranted) {
      const rate = gearCritMp + (hit.elements?.includes('thunder') ? thunderCritMp : 0);
      if (rate > 0) {
        grantMp(Math.ceil(maxMp(data, m) * Math.min(f(data, 'critical_mp_cap'), rate)), '会心の余韻！');
        criticalMpGranted = true;
      }
    }
    // 吸魔と会心回復を合わせても、この技能で払ったMPを超えて回収しない。
    if (cm === 1 && skill?.effect.drain) grantMp(Math.round(dealt * skill.effect.drain / 10), '');
  };
  const tacticsBefore = Object.values(a.masterEffects??{}).some(e=>e.tacticsExploit||e.tacticsStatusCrit)
    ? b.enemies.map(e=>({statuses:{...e.statuses},debuffs:{...e.debuffs},masterDebuffs:{...e.masterDebuffs}})) : [];
  const finishAttack = () => {
    if(m.skillRefreshVersion>=15)afterExpandedAttack(data,game,b,i,skill,primaryHits,selectedNormal);
    if(bossRoot?.status){
      const effect=bossRoot.status,enemy=b.enemies[primaryTarget],st=data.statusEffects.get(effect.status);
      // Consume the single stone-proc slot on this root, even on immunity or failure.
      const attempts=stoneProcAttempts(b,skill);
      if(b.magicStoneRoot)b.magicStoneRoot.procAttempted=true;
      const same=attempts.find(x=>x.target===primaryTarget&&x.id===effect.status);
      if(st&&enemyCanAct(enemy)&&!enemy.statuses?.[effect.status]&&!(effect.status==="poison"&&enemy.statuses?.toxic)){
        const rate=combineStoneStatusRate(effect.value/100*Math.min(1,Math.max(0,cm)),same?.rate??0);
        const finalRate=enemyStatusChance(data,enemy,b.round,effect.status,rate,CONTROL_KINDS.has(st.kind));
        const probability=passiveBeforeStatusChance(b,enemy,effect.status,finalRate);
        passiveStatusAttempted(b,enemy,effect.status,finalRate);
        if(probability>0&&chance(b,probability))applyLandedEnemyStatus(data,game,b,primaryTarget,effect.status,stoneStatusSource(data,game,b,i,effect.status,1,{proc:true}));
      }
    }else resolveStoneProc(data,game,b,i,skill);
    // Resolve at most one extra V4 ailment across this action's primary hits,
    // before any follow-up attacks. Natural attacks transformed into a proxy
    // skill and reaction/trap/follow-up skills are not eligible.
    if(!selectedNormal)tryV4SkillProc(data,game,b,i,skill,cm,primaryTarget,primaryHits);
    if(a.advancedAction?.executed&&directStagecraftAttack(skill))delete a.stagecraftMomentum;
    if((a.seaPrep||a.seaNextAttack||a.seaOwnKillClock!=null)&&a.advancedAction?.executed && b.voluntaryActor===i
      && !masterTags(skill).some(t=>['reaction','trap','followup'].includes(t))) {
      a.advancedAction.seaDirectAttack=true;
      if(skill?.effect.rules?.sea_own_kill_power&&a.seaOwnKillClock!=null&&a.seaOwnKillClock<b.actionClock)
        a.advancedAction.seaPowerSpent=true;
    }
    tacticsAttackSpent(b,i,skill,wt?.id,primaryHits.map(hit=>tacticsBefore[hit.target]));
    recordPrimaryHits(b,i,primaryHits);
    if(industryRule(skill)&&a.advancedAction)a.advancedAction.primaryHitTargets=primaryHits.filter(h=>h.damage>0).map(h=>h.target);
    if (skill?.effect.rules?.soul_gain_attack && primaryHits.some(hit=>hit.damage>0)) grantSoul(b,i);
    const order=a.strategistOrder;
    if(order && (order.type==='damage'||order.type==='flank' && !skill && primaryHits.some(h=>h.target===order.enemy&&h.damage>0)))
      delete a.strategistOrder;
    if(a.strategistUltimate?.damage)delete a.strategistUltimate.damage;
    if(a.winCrit && (!skill||skill.job==='gambler'&&(!skill.effect.rules?.gamble||!a.advancedAction?.gambleRisk)))delete a.winCrit;
    for(const hit of primaryHits)if(a.analysisMarks?.[hit.target])delete a.analysisMarks[hit.target];
    // The ordinary follow-up already spent the voluntary action's shared slot.
    // Do not let specialist/party/familiar reactions claim it a second time.
    let followupUsed=extraHitGranted||specialistFollowups(data,game,b,i,skill,cm,primaryTarget,secondaryTarget,primaryHits);
    if(usesSkillRefresh(data,m)&&m.skillRefreshVersion>=15&&b.voluntaryActor===i&&(selectedNormal||sovereignWeapon(skill))){
      const target=primaryHits.find(x=>x.damage>0&&b.enemies[x.target]?.hp>0)?.target;
      if(!followupUsed&&target!=null)for(let j=0;j<game.party.length;j++){
        const member=game.party[j], unit=b.allies[j];
        if(j===i||!canAct(game,b,j)||unit.sovereignFollowupRound===b.round)continue;
        const power=sovereignValue(passiveRules(data,member),'partyFollowup');
        if(!(power>0))continue;
        unit.sovereignFollowupRound=b.round;
        const proxy={kind:'attack',effect:{base:'weapon',m:power,tags:['weapon','reaction']},elements:[]};
        const hit=attackDamage(data,game,b,j,target,proxy,cm,{reaction:true});
        hitEnemy(data,game,b,j,target,hit.damage,{...hit,prefix:'進軍の余勢！',allowKillEffects:false});
        followupUsed=true;
        break;
      }
    }
    const ghostTarget=!followupUsed ? canGhostStrike(b,i,skill,primaryHits) : undefined;
    if (ghostTarget!=null) {
      const proxy={id:'soul_ghost_followup',kind:'attack',elements:['dark'],effect:{base:'mag',master:true,element:'dark',
        m:ghostPower*(1+a.soulGhost.rate+ruleNumber(data,m,'soul_ghost_damage')),tags:['reaction','magic'],
        rules:{soul_formula:true,attack_reference:{weights:{mag:1},equipment:['spell',1]}}}};
      const hit=attackDamage(data,game,b,i,ghostTarget,proxy,cm,{reaction:true});
      hitEnemy(data,game,b,i,ghostTarget,hit.damage,{...hit,prefix:'亡霊の追撃！',allowKillEffects:false});
    }
    resolveFamiliar(data,game,b,i,skill,cm,primaryTarget,primaryHits,followupUsed||ghostTarget!=null);
    if (a.advancedAction) a.advancedAction.actualDamage += actualDamage;
    if (!skill && cm === 1 && actualDamage > 0 && battleAffix(data,m, 'NORMAL_SKILL') > 0) {
      a.normalSkillReady = true;
      log(b, `${m.name}は次の攻撃技能に備えた`);
    }
    if (skill?.effect.selfcost) {
      const before = m.hp;
      m.hp = Math.max(1, Math.round(m.hp - maxHp(data, m) * skill.effect.selfcost));
      recordHit(b, 'ally', i, before - m.hp);
      log(b, `${m.name}は反動を受けた`);
    }
    const rate = Math.min(f(data, 'attack_heal_rate_cap'), battleAffix(data,m, 'ATTACK_HEAL') / 100);
    if (cm !== 1 || actualDamage <= 0 || rate <= 0) return;
    const targets = game.party.map((member, index) => ({ member, index, max: maxHp(data, member) }))
      .filter(({ member, max }) => member.hp > 0 && member.hp < max)
      .sort((x, y) => x.member.hp / x.max - y.member.hp / y.max);
    const weakest = targets[0];
    if (!weakest) return;
    const amount = Math.min(Math.floor(weakest.max * f(data, 'attack_heal_action_cap')), Math.round(actualDamage * rate));
    const healed = healAlly(data, game, b, weakest.index, amount);
    if (healed > 0) log(b, `${m.name}の攻撃が癒しとなり、${weakest.member.name}のHPが ${healed} 回復`);
  };
  if (skill?.effect.tgt === 'random') {
    if (a.advancedAction?.executed) prepareDuelAttack(game, b, i, livingEnemies(b));
    const randomHits = skill.effect.master && skill.effect.hits?.length ? skill.effect.hits : null;
    const spread = skill.effect.rules?.spread_random_hits;
    const struck = new Set();
    // 標的を持つ連撃は打撃先を先に抽選し、別対象を含むなら最初の打撃から追跡0で計算する。
    const plannedTargets = !spread && activeMark(game,b,i)
      ? Array.from({length:randomHits?.length??skill.effect.n??1},()=>pick(b,livingEnemies(b))) : null;
    if (a.advancedAction?.executed) preparePursuitAttack(data, game, b, i, spread ? livingEnemies(b) : plannedTargets ?? []);
    const statusTargets = new Set();
    for (let n = 0; n < (randomHits?.length ?? skill.effect.n ?? 1); n++) {
      const alive = livingEnemies(b);
      if (!alive.length) break;
      const planned=plannedTargets?.[n];
      let pool = alive;
      if (spread) {
        const unstruck = alive.filter(index => !struck.has(index));
        if (unstruck.length) pool = unstruck;
        else struck.clear();
      }
      const e = planned!=null && b.enemies[planned]?.hp>0 ? planned : pick(b, pool);
      if (spread) struck.add(e);
      if (weaponSkill(skill) && a.advancedAction?.executed) (a.advancedAction.weaponTargets??=[]).push(e);
      const strike = randomHits ? { ...skill, effect: { ...skill.effect, hits: [randomHits[n]] } } : skill;
      const r = attackDamage(data, game, b, i, e, strike, cm, { actionBonus, stonePrimary:true, bossRoot });
      const before = b.enemies[e].hp;
      hitEnemy(data, game, b, i, e, r.damage, { ...r, prefix: describeHit(r), primaryAction: true });
      primaryHits.push({target:e,damage:Math.max(0,before-b.enemies[e].hp),elements:r.authoredElements??r.elements,killed:before>0&&b.enemies[e].hp<=0});
      if (!statusTargets.has(e) && (!skill.effect.status_once_action || statusTargets.size === 0)) {
        if (r.landed && r.damage > 0) applyAttackStatuses(data, game, b, i, e, skill.effect, cm,(!b.magicStoneRoot||b.magicStoneRoot.originSkillId===skill.id)&&!skill.effect.rules?.proxy_attack&&!skill.effect.rules?.companion_attack&&!masterTags(skill).some(t=>['reaction','trap','followup'].includes(t)));
        applyMasterAttackAfter(data, game, b, i, e, skill, cm, { ...r, dealt: Math.max(0,before-b.enemies[e].hp) });
        statusTargets.add(e);
      }
      weaponHitBonus(Math.max(0, before - b.enemies[e].hp), r);
    }
    finishAttack();
    return;
  }
  const targets = (allMul ? sweepTargets ?? livingEnemies(b) : selectedTargets ?? attackTargets(b, kind, target)).slice(0,skill?.effect.target_limit??b.enemies.length);
  if(b.horizonActionActor===i&&a.advancedAction)a.advancedAction.horizonMultiTargets=new Set(targets).size;
  if (a.advancedAction && (selectedNormal||weaponSkill(skill)) && targets.some(j=>b.enemies[j]&&enemyCanAct(b.enemies[j]))) a.advancedAction.attackLegal=true;
  if(kind==='enemy'&&!allMul&&targets.length===1){const requested=targets[0],activeProtector=redesignCoverFor(b,requested),specialProtector=activeProtector<0?specialCoverFor(b,requested,b.enemySpecialState?.actionId):-1,protector=activeProtector>=0?activeProtector:specialProtector>=0?specialProtector:passiveCoverTarget(b,requested);
    if(protector>=0){const guard=b.enemies[protector];guard.redesignCoveredAction=b.actionClock;guard.redesignCoveredTarget=requested;
      if(guard.skillProfile?.redesignOrdinary&&b.enemies[requested].skillProfile?.skills?.some(s=>s.kind==='heal'))guard.ordinaryHealerCovered=true;
      if(activeProtector>=0){if(guard.redesignCover?.remaining>1)guard.redesignCover.remaining--;else delete guard.redesignCover;}targets[0]=primaryTarget=protector;if(b.magicStoneRoot)b.magicStoneRoot.primaryTargetId=b.enemies[protector].magicStoneTargetId;log(b,b.enemies[protector].name+'が'+b.enemies[requested].name+'をかばった！');}}
  if (a.advancedAction?.executed) preparePursuitAttack(data,game,b,i,targets);
  if (weaponSkill(skill) && a.advancedAction?.executed) a.advancedAction.weaponTargets=targets;
  if (a.advancedAction?.executed) prepareDuelAttack(game, b, i, targets);
  for (const e of targets) {
    let strike=skill,scale=cm;
    if(skill?.id==='V2-spellblade-A90')strike={...skill,effect:{...skill.effect,m:skill.effect.m/2,hitPoints:[0]}};
    if(skill?.id==='V2-monk-A06'&&a.f2Weapon&&a.f2Weapon!==skill.id&&a.lastWeaponTarget!==e)
      strike={...skill,effect:{...skill.effect,hitPoints:[(skill.effect.hitPoints?.[0]??0)+10]}};
    const r = attackDamage(data, game, b, i, e, strike, scale, { actionBonus, selectedNormal, stonePrimary:true, bossRoot });
    const before = b.enemies[e].hp;
    const primaryDamage = Math.round(r.damage * (allMul ?? 1));
    const preserved = hitEnemy(data, game, b, i, e, primaryDamage, {
      ...r, prefix: describeHit(r), primaryAction: true, passiveMainTarget:e===primaryTarget,
      preserveStatus: b.voluntaryActor === i ? skill?.effect.rules?.preserveStatus : undefined,
    });
    if(skill?.id==='V2-spellblade-A90'){
      delete a.weaponEnchant;delete a.imbue;
      if(b.enemies[e].hp>0){
        const next={...strike,effect:{...strike.effect,hitPoints:[10],secondStrike:true}};
        const second=attackDamage(data,game,b,i,e,next,cm,{actionBonus});
        hitEnemy(data,game,b,i,e,second.damage,{...second,prefix:describeHit(second),primaryAction:true,passiveMainTarget:e===primaryTarget});
      }
    }
    if(skill?.id==='V2-gladiator-A90'&&secondaryTarget!=null&&b.enemies[secondaryTarget]?.hp>0){
      const sub={...skill,effect:{...skill.effect,tags:['followup'],m:.8}};
      const other=attackDamage(data,game,b,i,secondaryTarget,sub,cm,{reaction:true});
      hitEnemy(data,game,b,i,secondaryTarget,other.damage,{...other,prefix:'横薙ぎ返しの追撃',allowKillEffects:false});
    }
    const dealt = Math.max(0, before - b.enemies[e].hp);
    const code=f2(skill);
    if(dealt>0){
      if (skill?.effect.rules?.kaguraCure) cureWithKagura(data, game, b, i);
      if(code==='V2-beastmaster-A02'&&a.companion?.hp>0)a.companion.hp=Math.min(a.companion.maxHp,a.companion.hp+Math.round(a.companion.maxHp*.1));
      if(code==='V2-warrior_monk-A02'||code==='V2-druid-A03'){
        const t=game.party.map((p,k)=>k).filter(k=>game.party[k].hp>0&&(code==='V2-warrior_monk-A02'||Object.values(b.allies[k].masterEffects).some(v=>v.regen)))
          .sort((x,y)=>game.party[x].hp/maxHp(data,game.party[x])-game.party[y].hp/maxHp(data,game.party[y]))[0];
        if(t!=null)healAlly(data,game,b,t,maxHp(data,game.party[t])*.05);
      }
      if(skill?.effect.rules?.industry?.elements?.length>1&&skill.effect.base==='mag'){
        for(const [key,v] of Object.entries(b.enemies[e].masterDebuffs??{}))if(key.startsWith('V2-alchemist-')&&v.f2Reaction){v.value+=.1;delete v.f2Reaction;}
      }
    }
    primaryHits.push({target:e,damage:dealt,preserved,elements:r.authoredElements??r.elements,killed:before>0&&b.enemies[e].hp<=0});
    const hits = [[dealt, r]];
    if (skill?.effect.rules?.companion_follow && a.companion?.hp>0 && b.enemies[e].hp>0) {
      const follow=skill.effect.rules.companion_follow;
      const followSkill={...skill,elements:[follow.element],effect:{...skill.effect,base:'phys',element:follow.element,m:follow.m,
        tags:['active','physical'],rules:{companion_attack:true,no_weapon_power:true}}};
      const extra=attackDamage(data,game,b,i,e,followSkill,cm);
      const beforeExtra=b.enemies[e].hp;
      hitEnemy(data,game,b,i,e,extra.damage,{...extra,prefix:'相棒の連携！'});
      const dealtExtra=Math.max(0,beforeExtra-b.enemies[e].hp);
      hits.push([dealtExtra,extra]);
    }
    // 追撃は通常攻撃1行動につき最大1回。追加ヒットからの再発動はなし。
    if (!skill && !extraHitGranted && dealt > 0 && b.enemies[e].hp > 0) {
      const followUp = selectedNormal && e === primaryTarget && usesSkillRefresh(data, m) ? passiveRules(data, m).reduce((best, rule) => {
        const follow = rule.normal_follow_up;
        return follow && (!follow.weak || r.basicElements.some(el => elementMul(data, b.enemies[e], el) >= 1.5))
          ? Math.max(best, follow.multiplier) : best;
      }, 0) : 0;
      if (followUp || chance(b, Math.min(f(data, 'extra_hit_cap'), battleAffix(data,m, 'EXTRA_HIT') / 100))) {
        extraHitGranted = true;
        const beforeExtra = b.enemies[e].hp;
        hitEnemy(data, game, b, i, e, Math.round((r.originalDamage==null?primaryDamage:Math.round(r.originalDamage*(allMul??1))) * (followUp || .5)), { ...r, ...(r.authoredElements?{elements:r.authoredElements,em:r.originalEm,effectiveness:splitAffinityLabel(r.originalEm),stonePacket:null}:{}), prefix: '追加攻撃！', misses:0, evadedHits:0 });
        hits.push([Math.max(0, beforeExtra - b.enemies[e].hp), r]);
      }
    }
    if (selectedNormal && e === primaryTarget && dealt > 0 && b.enemies[e].hp > 0 && usesSkillRefresh(data, m)) {
      for (const { normal_hit_status: status } of passiveRules(data, m)) {
        if (status && inflictByActor(data, game, b, i, e, [status.id, status.rate], cm, false)) {
          b.enemies[e].statuses[status.id].turns = status.id==='fear'?enemyStatusDuration('fear',b.enemies[e].boss,false,Math.max(b.enemies[e].statuses[status.id].turns,status.turns)):Math.max(b.enemies[e].statuses[status.id].turns, status.turns);
        }
      }
    }
    let secondLanded=false, secondDealt=0;
    if (!skill && offhandWeapon(data, m) && b.enemies[e].hp > 0) {
      const r2 = attackDamage(data, game, b, i, e, null, cm, { offhand: true, actionBonus, selectedNormal, stonePrimary:true, bossRoot });
      const secondRate = generation === DEX_COMBAT ? data.combatRulebook.weaponBalance.secondHand : data.balance.battle.dual_wield_second_hit;
      const secondDamage = Math.round(r2.damage * secondRate);
      const beforeSecond = b.enemies[e].hp;
      hitEnemy(data, game, b, i, e, secondDamage, { ...r2, prefix: `二刀目！${describeHit(r2)}`, primaryAction: true,passiveMainTarget:e===primaryTarget });
      secondDealt = Math.max(0, beforeSecond - b.enemies[e].hp);
      hits.push([secondDealt, r2]);
      // サブ武器の通常攻撃固有効果も命中時に発動する（例：鎚のスタン）
      secondLanded=r2.landed;
      const offhandTrait = weaponTraits(data, m.equip.offhand, b).normal_status;
      if (!modernAffixes && r2.landed && b.enemies[e].hp > 0 && offhandTrait) {
        const status = data.statusEffects.get(offhandTrait.id);
        if (status) inflictByActor(data, game, b, i, e, [status.name, offhandTrait.chance], cm);
      }
      if (!modernAffixes && r2.landed && b.enemies[e].hp > 0) {
        for (const [key, value] of Object.entries(normalAttackGearEffects(data,m,m.equip.offhand))) {
          if (!key.startsWith('STATUS_ON_HIT:')) continue;
          const status = data.statusEffects.get(key.slice('STATUS_ON_HIT:'.length));
          if (status) inflictByActor(data, game, b, i, e, [status.name, Math.min(0.5, value / 100)], cm);
        }
      }
    }
    if(bossRoot&&selectedNormal&&!skill&&e===primaryTarget){
      const main=dealt>0?bossEffect(data,m.equip.weapon):null,off=secondDealt>0?bossEffect(data,m.equip.offhand):null;
      bossRoot.status=[main,off].find(e=>e?.kind==='normal_attack_status_add_pp')??null;
    }
    if (skill && r.landed && r.damage > 0) {
      applyAttackStatuses(data, game, b, i, e, skill.effect, cm,(!b.magicStoneRoot||b.magicStoneRoot.originSkillId===skill.id)&&!skill.effect.rules?.proxy_attack&&!skill.effect.rules?.companion_attack&&!masterTags(skill).some(t=>['reaction','trap','followup'].includes(t)));
      if(skill.effect.rules?.horizon_pet_strike)horizonPetFear(data,game,b,i,e,cm);
    }
    if (skill) applyMasterAttackAfter(data, game, b, i, e, skill, cm, { ...r, dealt });
    const ap = memberMods(data, m).auto_poison;
    if (!skill && ap && r.landed && b.enemies[e].hp > 0) inflictByActor(data, game, b, i, e, [data.statusEffects.get('poison').name, ap], cm);
    // 通常攻撃で発動する武器固有の状態異常（鎚・鎌）
    if (!modernAffixes && !skill && r.landed && b.enemies[e].hp > 0 && traits.normal_status) {
      const effect = traits.normal_status;
      const status = data.statusEffects.get(effect.id);
      if (status) inflictByActor(data, game, b, i, e, [status.name, effect.chance], cm);
    }
    // 専用武器の追加状態異常は本体の命中時だけ発動する。
    if (!modernAffixes && !skill && r.landed && b.enemies[e].hp > 0 && m.equip.weapon) {
      for (const [key, value] of Object.entries(normalAttackGearEffects(data,m,m.equip.weapon))) {
        if (!key.startsWith('STATUS_ON_HIT:')) continue;
        const status = data.statusEffects.get(key.slice('STATUS_ON_HIT:'.length));
        if (status) inflictByActor(data, game, b, i, e, [status.name, Math.min(0.5, value / 100)], cm);
      }
    }
    const tacticsParalysis=selectedNormal && !skill && e===primaryTarget
      && (r.landed && wt?.id==='gun' || secondLanded && gearDef(data,m.equip.offhand)?.kind==='gun')
      ? ruleNumber(data,m,'tactics_gun_normal_paralysis') : 0;
    const applyTacticsParalysis=rate=>{
      if (inflictByActor(data,game,b,i,e,['paralysis',Math.min(.25,rate)],cm))
        b.enemies[e].statuses.paralysis.turns=b.enemies[e].boss?1:3;
    };
    if (!modernAffixes && tacticsParalysis>0 && b.enemies[e].hp>0) applyTacticsParalysis(tacticsParalysis);
    if (modernAffixes && !skill && e===primaryTarget && b.enemies[e].hp>0) {
      const sources=[];
      const offer=(id,rate)=>{
        if(data.statusEffects.has(id))sources.push([id,rate]);
      };
      for (const [gear,landed] of [[m.equip.weapon,r.landed],[m.equip.offhand,secondLanded]]) {
        if(!gear || !landed)continue;
        const trait=weaponTraits(data,gear,b).normal_status;
        if(trait)offer(trait.id,trait.chance);
        for(const [id,value] of Object.entries(normalAttackGearEffects(data,m,gear)))
          if(id.startsWith('STATUS_ON_HIT:'))offer(id.slice(14),value/100);
      }
      if (r.landed || secondLanded) for(const gear of [m.equip.accessory1,m.equip.accessory2]) {
        if (!gear) continue;
        const def=definitionForInstance(data,gear);
        if(def.introEquipmentDefinition?.decor&&selectedNormal) for(const [id,value] of Object.entries(def.intrinsicEffects??{}))
          if(id.startsWith('STATUS_ON_HIT:')) offer(id.slice(14),value/100);
        if (isAffixV4Gear(gear)||!gear.affixContext?.onHitAffixGeneration || gear.effectSchema!==AFFIX_V2) continue;
        for(const [id,value] of Object.entries(gear.affixes??{}))
          if(gear.affixOrigins?.[id]==='common' && randomOnHitCandidate(data,def,id)) offer(id.slice(14),value/100);
      }
      const rules=b.onHitStackingGeneration===ON_HIT_STACKING_GENERATION && data.affixV2.onHitStacking;
      const rates=normalOnHitRates(sources,{mode:rules?'additive':'maximum',
        singleCap:affixBattleLimit(data,'onHitStatusPct'),
        ...(rules?{defaultCap:rules.defaultCapPct/100,
          caps:Object.fromEntries(Object.entries(rules.statusCapsPct).map(([id,pct])=>[id,pct/100]))}:{})});
      const bleedPassives=selectedNormal && (dealt>0||secondDealt>0)
        ? [...new Map(passiveRules(data,m).map(rule=>[rule.skill.id,rule.selected_normal_bleed])).values()]
          .filter(rule=>Number.isFinite(rule?.rate)&&rule.rate>0&&rule.turns===3) : [];
      for(const rate of rates) {
        if(bleedPassives.length&&rate[0]==='bleed'||tacticsParalysis>0&&rate[0]==='paralysis')continue;
        inflictByActor(data,game,b,i,e,rate,cm);
      }
      if(tacticsParalysis>0) applyTacticsParalysis(tacticsParalysis+(rates.find(([id])=>id==='paralysis')?.[1]??0));
      if(bleedPassives.length) {
        const rate=combinedNormalBleed(sources.filter(([id])=>id==='bleed').map(([,value])=>value),
          bleedPassives.map(rule=>rule.rate));
        const oldDuration=b.enemies[e].statuses.bleed?.turns??0;
        if(inflictByActor(data,game,b,i,e,['bleed',rate],cm,false))
          b.enemies[e].statuses.bleed.turns=Math.max(oldDuration,3);
      }
    }
    for (const [index, [damage, hit]] of hits.entries()) weaponHitBonus(damage, hit, index === 0);
    // 槍の貫通：通常攻撃時に別の敵へ追加攻撃（連鎖しない）
    if (!skill && dealt > 0 && traits.splash_chance) {
      const others = livingEnemies(b).filter((j) => j !== e);
      if (others.length && chance(b, traits.splash_chance)) {
        const other = pick(b, others);
        const extra = attackDamage(data, game, b, i, other, null, cm, { actionBonus });
        const beforeOther = b.enemies[other].hp;
        hitEnemy(data, game, b, i, other, Math.round(extra.damage * (traits.splash_mul ?? 0.5)),
          { ...extra, prefix: `貫通！${describeHit(extra)}` });
        weaponHitBonus(Math.max(0, beforeOther - b.enemies[other].hp), extra);
      }
    }
  }
  finishAttack();
}

function specialistFollowups(data, game, b, actor, skill, cm, primaryTarget, secondaryTarget, hits) {
  const ally=b.allies[actor];
  if (!ally.advancedAction?.executed || game.party[actor].hp<=0) return false;
  const strike=(target,base,m,elements,label,rules)=>{
    const followup={id:'specialist_followup',kind:'attack',elements,
      effect:{master:true,base,m,rules,tags:['reaction','followup'],hits:[1],...(elements.length===1?{element:elements[0]}:{})}};
    const result=attackDamage(data,game,b,actor,target,followup,cm);
    hitEnemy(data,game,b,actor,target,result.damage,{...result,prefix:label,allowKillEffects:false});
    if(rules?.horizon_pet_strike&&result.landed&&result.damage>0)horizonPetFear(data,game,b,actor,target,cm);
  };
  const killed=hits.some(hit=>hit.target===primaryTarget&&hit.killed);
  const primary=hits.find(hit=>hit.target===primaryTarget&&hit.damage>0);
  if (primary && b.enemies[primaryTarget]?.hp>0 && !skill?.isFinal) {
    const clone=ally.advancedAction.cloneSpent ? skill?.effect.rules?.clone_followup : null;
    const opening=b.enemies[primaryTarget].lastOpportunityRound!==b.round ? ruleNumber(data,game.party[actor],'unacted_followup') : 0;
    const power=clone ? clone*(1+ruleNumber(data,game.party[actor],'clone_followup_damage')) : opening;
    if (power>0) { strike(primaryTarget,'weapon',power,primary.elements,'影の追撃！');return true; }
  }
  const rule=skill?.effect.rules?.kill_followup;
  if (rule && killed) {
    const candidates=livingEnemies(b).filter(target=>target!==primaryTarget);
    const next=candidates.includes(secondaryTarget)?secondaryTarget:candidates[0];
    if (next!=null) {
      strike(next,'weapon',rule.m,rule.inheritElements?[]:[rule.element],'断ち継ぐ追撃！');
      if(rule.inheritElements)return true;
    }
  }
  if(primary&&b.enemies[primaryTarget]?.hp>0&&ally.advancedAction.familiarStatuses?.[primaryTarget]?.includes('bleed')
      && !skill?.isFinal&&!masterTags(skill).some(t=>['reaction','trap','followup'].includes(t))){
    const power=ruleNumber(data,game.party[actor],'sea_bleed_follow');
    if(power>0){strike(primaryTarget,'weapon',power,[],'血の追撃！');return true;}
  }
  if(primary&&b.horizonActionActor===actor&&ally.companion?.hp>0&&ally.companion.remaining>0){
    const candidate=skill?.effect.rules?.horizon_pet_follow??(!skill?ruleNumber(data,game.party[actor],'horizon_pet_normal_follow'):0);
    if(candidate>0){
      if(skill?.effect.rules?.horizon_pet_restore)ally.companion.hp=ally.companion.maxHp;
      if(b.enemies[primaryTarget]?.hp>0)
        strike(primaryTarget,'phys',candidate,['blunt'],'相棒の追撃！',{horizon_pet_strike:true,no_weapon_power:true,sea_formula:true,attack_reference:{weights:{str:1},equipment:['common',0]}});
      return true;
    }
  }
  if (directMagic(skill)) {
    const preparation=Object.entries(ally.masterEffects??{}).find(([,effect])=>effect.nextMagicEcho);
    if (!preparation) return false;
    const [key,effect]=preparation;
    delete ally.masterEffects[key];
    const primary=hits.find(hit=>hit.target===primaryTarget&&hit.damage>0);
    if (primary && b.enemies[primaryTarget]?.hp>0) strike(primaryTarget,'mag',effect.nextMagicEcho.m,primary.elements,'影写しの追撃！');
    return true;
  }
  return Boolean(rule&&killed);
}

function arcaneReactionAllowed(game,b,actor){
  return game.party[actor]?.hp>0 && !['petrify','sleep','freeze','stun','paralysis','confusion','charm']
    .some(id=>b.allies[actor]?.statuses?.[id]);
}
function indirectMagicDamage(data, b, enemy, attack, affinity=1) {
  if(affinity===0)return 0;
  attack*=affinity;
  const defense = enemy.res * redesignStatModifier(data,b,enemy,'res');
  const variance = between(b, f(data,'ally_rand'));
  const formula = readCombatFormula(b);
  return Math.max(0, Math.round(formula && formula.affinityMode !== 'legacy'
    ? splitDamage(attack * variance, ['none'], () => defenseFactor(defense))
    : evaluate(f(data,'ally_damage'), {atk:attack,em:1,df:defense,crit:1,r:variance})));
}

function resolveFamiliar(data,game,b,actor,skill,cm,target,hits,followupUsed){
  const ally=b.allies[actor],familiar=ally.familiar;
  if(familiar?.refresh && (!directMagic(skill)||skill.effect.rules?.refresh_familiar_command))return;
  if(!familiar?.uses || !familiar.remaining || skill?.id==='witch_U01' || !ally.advancedAction?.executed
    || followupUsed || !arcaneReactionAllowed(game,b,actor))return;
  // 反応枠は主対象に固定し、全体攻撃でも追撃を複製しない。
  if(!hits.some(hit=>hit.target===target&&hit.damage>0)||!(b.enemies[target]?.hp>0))return;
  if (hits.some(hit => hit.target === target && hit.preserved === 'freeze')) return;
  const enemy=b.enemies[target];
  familiar.uses--;
  if(familiar.mode==='pursuit'){
    const bonus=passiveRules(data,game.party[actor]).find(p=>p.familiar_condition)?.familiar_condition;
    const enhanced=bonus?.statuses.some(id=>ally.advancedAction.familiarStatuses?.[target]?.includes(id));
    const attack=familiar.power*familiar.m*familiar.cm*cm*(1+(enhanced?bonus.rate:0));
    const elements=familiar.elements??['none'];
    const affinity=elements.reduce((sum,element)=>sum+elementMul(data,enemy,element),0)/elements.length;
    const damage=familiar.refresh?indirectMagicDamage(data,b,enemy,attack,affinity):indirectMagicDamage(data,b,enemy,attack);
    hitEnemy(data,game,b,actor,target,damage,{prefix:'使い魔の追撃！',elements,allowKillEffects:false});
  }else if(chance(b,enemyStatusChance(data,enemy,b.round,'statdown',familiar.mischiefRate*familiar.cm*cm))){
    enemy.masterDebuffs??={};const key='witch_familiar:'+actor,old=enemy.masterDebuffs[key];
    if(!old||old.value<=.1)enemy.masterDebuffs[key]={stat:'res',value:.1,turns:Math.max(old?.turns??0,2)};
    log(b,enemy.name+'のRESが下がった');
  }
  if(familiar.uses<=0)delete ally.familiar;
}

const CONTROL_KINDS = new Set(['skip_until_hit', 'skip_once', 'skip_chance', 'petrify', 'random_target', 'charm']);

function applyAttackStatuses(data, game, b, actor, target, effect, cm, intrinsic=false) {
  if (b.enemies[target].hp <= 0||b.enemySpecialState&&(b.enemies[target].redesignBlockedStatusAction===b.enemySpecialState.actionId||!specialBeforeHit(b,target,b.enemySpecialState.actionId))) return;
  const member = game.party[actor];
  const gunAttack = effect.base === 'weapon' && member.equip.weapon
    && gearDef(data, member.equip.weapon).kind === 'gun';
  const apply = (status) => {
    const who=b.allies[actor];
    if(effect.f2==='V2-bounty_hunter-A03'&&who.soulMark?.target===target)status=[status[0],status[1]+.20];
    if(effect.f2==='V2-ninja-A05'&&who.clones?.length)status=[status[0],status[1]+.15];
    const multiplier = gunAttack && data.statusByName.get(status[0])?.id === 'petrify'
      ? 1 + (memberMods(data, member).gun_petrify_rate ?? 0) : 1;
    const success = inflictByActor(data, game, b, actor, target, [status[0], status[1] * multiplier], cm,
      !effect.ultimate && !effect.tags?.some(tag=>['reaction','trap','followup'].includes(tag)),intrinsic);
    const id = data.statusByName.get(status[0])?.id ?? status[0];
    if(success&&effect.f2==='V2-hunter-A04'&&id==='sleep')
      b.enemies[target].f2Arrow={until:b.round+1,all:id==='sleep'};
    if (success && effect.status_turns && b.enemies[target].statuses[id]) {
      if(effect.f2==='V2-hexer-A09')b.enemies[target].statuses[id].soulExpiry=true;
      const control = CONTROL_KINDS.has(data.statusEffects.get(id)?.kind);
      b.enemies[target].statuses[id].turns = enemyStatusDuration(id,b.enemies[target].boss,control,effect.status_turns);
    }
  };
  if (effect.st) apply(effect.st);
  for (const status of effect.extra_st ?? []) apply(status);
  const typed=effect.rules?.type_status;
  if (typed && b.enemies[target].types?.includes(typed.type)) {
    const success=inflictByActor(data,game,b,actor,target,[typed.id,typed.rate],cm,true,intrinsic);
    if (success && b.enemies[target].statuses[typed.id]) b.enemies[target].statuses[typed.id].turns=enemyStatusDuration(typed.id,b.enemies[target].boss,CONTROL_KINDS.has(data.statusEffects.get(typed.id)?.kind),typed.turns);
  }
}

function resolveStoneProc(data,game,b,actor,skill){
  for(const stoneProc of stoneProcAttempts(b,skill)){
    const {target,id,rate}=stoneProc,enemy=b.enemies[target];
    const st=data.statusEffects.get(id);
    const finalRate=st?enemyStatusChance(data,enemy,b.round,id,rate,CONTROL_KINDS.has(st.kind)):0;
    const probability=passiveBeforeStatusChance(b,enemy,id,finalRate)*(b.magicStoneRoot.sweepingNormal ? .30 : 1);
    passiveStatusAttempted(b,enemy,id,finalRate);
    if(probability>0&&chance(b,probability))
      applyLandedEnemyStatus(data,game,b,target,id,stoneStatusSource(data,game,b,actor,id,1,{proc:true}));
  }
}

function stoneStatusSource(data,game,b,actor,id,potency,{intrinsic=false,proc=false}={}){
  const root=b.magicStoneRoot;
  if(!DOT_IDS.has(id))return {actor,potency,lockSource:intrinsic||proc};
  if(!root||!intrinsic&&!proc)return {actor,potency};
  if(proc){ const m=game.party[actor];potency=1+Math.min(f(data,'dot_power_cap'),(memberMods(data,m).dot_power??0)+(['poison','toxic'].includes(id)?ruleNumber(data,m,'arcana_poison_dot'):0));}
  const delta=Math.min(rootStoneValue(b,actor,root.originSkillId,'dot_power',proc?['DP','D']:['D'])/100,Math.max(0,2-potency));
  if(!delta)return {actor,potency};
  const garden=game.party[actor]?.skillRefreshVersion>=9?gardenValue(passiveRules(data,game.party[actor]),'dotPower'):0;
  return {actor,potency:potency*(1+garden)+delta,stoneDot:{base:potency,bonus:delta}};
}

// 毒・猛毒・火傷・出血に共通。魔石の確定威力には自然系倍率も既に含む。
function enemyDotPotency(data,game,state){
  return (state.potency ?? 1) * (state.stoneDot ? 1
    : 1 + (game.party[state.actor]?.skillRefreshVersion>=9 ? gardenValue(passiveRules(data,game.party[state.actor]),'dotPower') : 0));
}

// 呪術は従来の技能固有16種だけ。追加付与の新3種には波及させない。
function canAmplifyIntrinsicStatus(id) {
  return !['taunt','curse','doom'].includes(id) && Boolean(magicStoneCatalog.effect('proc_'+id));
}

function inflictByActor(data, game, b, actor, target, status, cm, allowPursuit = true, intrinsic = false) {
  const member = game.party[actor];
  const mods = memberMods(data, member);
  const id = data.statusByName.get(status[0])?.id ?? data.statusEffects.get(status[0])?.id ?? status[0];
  const targetId = data.statusEffects.has(id) ? id : 'statdown';
  const sourceSkill=data.skills.get(b.allies[actor]?.advancedAction?.skillId);
  const root=b.magicStoneRoot;
  const matchRate=intrinsic?takeMatchingProcRate(b,actor,sourceSkill,target,id):0;
  if(intrinsic&&root?.actor===actor&&root.originSkillId===sourceSkill?.id)root.intrinsicRolls.push({targetStableId:b.enemies[target]?.magicStoneTargetId,statusId:id});
  const stoneRate=intrinsic&&canAmplifyIntrinsicStatus(id)?rootStoneValue(b,actor,sourceSkill?.id,'status_rate',['S']):0;
  const base = [status[0], playerAuthoredRate(id,status[1]*(1+stoneRate/100),sourceSkill) + (allowPursuit ? pursuitStatusBonus(data, game, b, actor, target, id) : 0)];
  const danceCharm=base?.[0]==='charm' && b.allies[actor]?.advancedAction?.skillId==='dancer_A03'
    ? ruleNumber(data,member,'charm_bonus') : 0;
  const actionSkill=data.skills.get(b.allies[actor]?.advancedAction?.skillId);
  const arcanaStatus=usesSkillRefresh(data,member)&&!masterTags(actionSkill).some(t=>['reaction','trap'].includes(t))
    ? passiveRules(data,member).reduce((sum,p)=>{
      const r=p.arcana_status_rate;
      return sum+(r&&(!r.statuses||r.statuses.includes(targetId))&&(!r.magic||actionSkill&&isMagicSkill(actionSkill))?r.rate:0);
    },actionSkill&&isMagicSkill(actionSkill)?b.allies[actor].familiar?.status??0:0):0;
  const arcanaDot=['poison','toxic'].includes(targetId)?ruleNumber(data,member,'arcana_poison_dot'):0;
  const skillRate = usesSkillRefresh(data, member) ? passiveRules(data, member).reduce((sum, rule) => sum + (rule.status_rate ?? [])
    .filter(entry => entry.statuses.includes(targetId)).reduce((total, entry) => total + entry.rate, 0), 0) : 0;
  const gearRate=(battleAffix(data,member, 'STATUS_RATE') + battleAffix(data,member, `STATUS_RATE:${targetId}`)) / 100;
  const stagecraft=member.skillRefreshVersion>=12?passiveRules(data,member):[];
  const trick=['blind','confusion'].includes(id)?stagecraftValue(stagecraft,'trickRate'):id==='taunt'?stagecraftValue(stagecraft,'lureRate'):0;
  const old=Boolean(b.enemies[target]?.statuses[id]);
  const authoredRate=supportStatusRate(data,member,id,base[1]*(1+trick));
  const applied=inflictEnemy(data, game, b, target, [base[0], Math.min(.95,authoredRate+danceCharm)], cm,
    (mods.stat_rate ?? 0) + skillRate + ruleNumber(data,member,'tactics_status_rate') + (targetId==='bind'?ruleNumber(data,member,'soul_bind_rate'):0) + (actionSkill?.effect?.tags?.includes('magic')?ruleNumber(data,member,'industry_status_rate'):0)
       + (targetId==='stun'?ruleNumber(data,member,'industry_stun_rate'):0) + arcanaStatus + (affixBattleV2(data,b) ? Math.min(affixBattleLimit(data,'statusRatePct'),gearRate) : gearRate),
    stoneStatusSource(data,game,b,actor,targetId,1 + Math.min(f(data, 'dot_power_cap'), (mods.dot_power ?? 0) + arcanaDot
      + (battleAffix(data,member, 'DOT_POWER') + battleAffix(data,member, `DOT_POWER:${targetId}`)) / 100),{intrinsic}),matchRate);
  const a=b.allies[actor], state=a.advancedAction, evasion=stagecraftValue(stagecraft,'trickEvasion');
  if(applied&&!old&&evasion&&state?.executed&&!state.stagecraftEvasionUsed&&['blind','confusion','taunt','bind'].includes(id)){
    state.stagecraftEvasionUsed=true;
    grantMasterEffect(b,actor,'stagecraftTrickEvasion',{values:{eva:evasion},remaining:1});
  }
  return applied;
}

function spreadPoison(data, game, b, actor, defeated) {
  const member = game.party[actor], ally = b.allies[actor];
  if (!member || !canAct(game, b, actor) || ally.poisonSpreadRound === b.round) return;
  const rate = memberMods(data, member).poison_spread ?? 0;
  if (rate <= 0) return;
  const id = ['toxic', 'poison'].find(status => defeated.statuses[status]);
  if (!id) return;
  const target = b.enemies.findIndex(enemy => enemyCanAct(enemy) && !enemy.statuses[id] && enemy.statusAffinity?.[id] !== '×');
  if (target < 0) return;
  ally.poisonSpreadRound = b.round;
  inflictByActor(data, game, b, actor, target, [data.statusEffects.get(id).name, rate], 1);
}

/** 敵に状態異常をかける。継続ダメージと行動封じを別々に調整する。 */
function inflictEnemy(data, game, b, e, [name, rate], cm, statRate = 0, source = {}, matchRate = 0) {
  const enemy = b.enemies[e];
  enemy.statusHits ??= {};
  const alias = STATUS_ALIASES[name];
  const st = data.statusByName.get(name) ?? data.statusEffects.get(name);
  if (!st && !alias) return false;
  const key = st?.id ?? 'statdown';
  const control = Boolean(st && CONTROL_KINDS.has(st.kind));
  if (key === 'poison' && enemy.statuses.toxic) return false;
  // Apply skill-specific adjustments first. Resistances and boss limits run once.
  const skillRate = statusBaseRateFor(data,key,rate) * cm * (1 + statRate);
  const baseRate=enemyStatusChance(data,enemy,b.round,key,combineStoneStatusRate(skillRate,matchRate),control);
  const p=passiveBeforeStatusChance(b,enemy,key,baseRate);
  passiveStatusAttempted(b,enemy,key,baseRate);
  if (!chance(b, p)) { log(b, `${enemy.name}には効かなかった`); return false; }
  return applyLandedEnemyStatus(data,game,b,e,name,source);
}

function applyLandedEnemyStatus(data,game,b,e,name,source={}) {
  const enemy=b.enemies[e],alias=STATUS_ALIASES[name];
  const st=data.statusByName.get(name)??data.statusEffects.get(name);
  if(!st&&!alias)return false;
  const key=st?.id??'statdown',control=Boolean(st&&CONTROL_KINDS.has(st.kind));
  if(key==='poison'&&enemy.statuses.toxic)return false;
  enemy.statusHits??={};
  enemy.statusHits[key] = (enemy.statusHits[key] ?? 0) + 1;
  if (alias) {
    for (const [k, v] of Object.entries(alias.debuff)) putBuff(enemy.debuffs, k, v, alias.turns);
    if (name === '能力ダウン') putBuff(enemy.debuffs, 'abilityDown', 1, alias.turns);
    log(b, enemy.name + (name === '能力ダウン' ? 'の能力が下がった' : 'の守りが下がった'));
  } else if (st) {
    if(st.id==='toxic')delete enemy.statuses.poison;
    const current = enemy.statuses[st.id];
    const stoneComparison=DOT_IDS.has(st.id)&&(source.stoneDot||current?.stoneDot);
    if(stoneComparison&&current){
      // 侵蝕付きは自然系倍率まで確定済み。通常の威力は実行時倍率なので、
      // 保存値をそのまま比較すると実効威力が低い付与で置き換わる。
      const old=enemyDotPotency(data,game,current),next=enemyDotPotency(data,game,source);
      if(next<old||next===old&&source.actor!==current.actor)return false;
    }
    enemy.statuses[st.id] = { turns: enemyStatusDuration(st.id, enemy.boss, control, st.turns),
      n: current?.n ?? 1, actor: source.actor,
      potency: stoneComparison?source.potency??1:Math.max(current?.potency ?? 1, source.potency ?? 1),
      ...(source.stoneDot?{stoneDot:source.stoneDot}:{}),
      ...(current?.preserved && {preserved:true}),
      ...(current?.arcanaAmplified && {arcanaAmplified:true}) };
    if(!current){passiveStatusApplied(b,enemy,st.id);recordIndividualExtraStatus(enemy,st.id);}
    if (source.lockSource) recordStoneLock(enemy,st.id,b.round);
    if (enemy.boss && control) enemy.controlGuardUntil = b.round + 1;
    if (st.kind === 'maxhp_down') {
      enemy.baseMaxHp ??= enemy.maxHp;
      enemy.maxHp = Math.max(1, Math.round(enemy.baseMaxHp * (1 - st.value * (enemy.boss ? 0.5 : 1))));
      enemy.hp = Math.min(enemy.hp, enemy.maxHp);
    }
    log(b, `${enemy.name}は${st.name}になった`);
  }
  return true;
}

/** V4 extra ailments are independent of a skill's authored ailment roll.
 *  A successful selection uses the same enemy resistance, duration, immunity
 *  and landed-state application as other ailments, without a second RNG roll.
 */
export function tryV4SkillProc(data,game,b,actor,skill,cm,primaryTarget,hits) {
  const member=game.party[actor],ally=b.allies[actor];
  if(cm!==1||b.voluntaryActor!==actor||skill?.kind!=='attack'
    ||masterTags(skill).some(tag=>['reaction','trap','followup'].includes(tag))
    ||skill.effect?.rules?.companion_attack||skill.effect?.rules?.proxy_attack
    ||ally.v4ProcClock===b.actionClock||!memberHasAffixV4(member))return false;
  const target=skill.effect?.tgt==='random'
    ? hits.find(hit=>hit.damage>0&&b.enemies[hit.target]?.hp>0)?.target : primaryTarget;
  if(target==null||!hits.some(hit=>hit.target===target&&hit.damage>0)||!(b.enemies[target]?.hp>0))return false;
  const enemy=b.enemies[target],weapons=[member.equip.weapon,offhandWeapon(data,member)].filter(isAffixV4Gear),
    accessories=[member.equip.accessory1,member.equip.accessory2].filter(isAffixV4Gear);
  ally.v4ProcClock=b.actionClock;
  const selected=rollSkillProcV4(weapons,accessories,(id,rate)=>{
    if(id==='poison'&&enemy.statuses.toxic)return 0;
    const st=data.statusEffects.get(id);
    return st?enemyStatusChance(data,enemy,b.round,id,rate,CONTROL_KINDS.has(st.kind)):0;
  },()=>rand(b));
  if(!selected)return false;
  const potency=1+Math.min(f(data,'dot_power_cap'),(memberMods(data,member).dot_power??0)
    +(battleAffix(data,member,'DOT_POWER')+battleAffix(data,member,'DOT_POWER:'+selected))/100);
  return applyLandedEnemyStatus(data,game,b,target,selected,{actor,potency});
}

/** 弱い強化で強い強化を上書きしたり、弱い技で強い効果だけを延長しない。 */
function putBuff(buffs, key, value, turns) {
  const old = buffs[key];
  if (!old || value > old[0]) buffs[key] = [value, turns];
  else if (value === old[0]) buffs[key] = [value, Math.max(turns, old[1])];
}

// ---------------- スキル ----------------
function basicJobHealing(data, game, b, actor, target, amount, shieldRate = 0) {
  const caster = game.party[actor];
  const recipient = game.party[target];
  const passives = usesSkillRefresh(data, caster) ? passiveRules(data, caster) : [];
  const bonus = passives.reduce((sum, rule) => rule.low_hp_healing
    && recipient.hp <= maxHp(data, recipient) * rule.low_hp_healing.threshold ? sum + rule.low_hp_healing.rate : sum, 0);
  const p=passiveRules(data,caster),low=recipient.hp<=maxHp(data,recipient)*.30;
  const sovereign=sovereignValue(p,'heal')+(game.party.some(m=>m.hp<=0)?sovereignValue(p,'healDown'):0)
    +(low?sovereignValue(p,'healLow'):0);
  const received=low?sovereignEffects(b.allies[target],'sovereignHealReceived'):0;
  const uniqueHeal=b.voluntaryActor===actor&&['heal','heal_all'].includes(data.skills.get(b.allies[actor]?.advancedAction?.skillId)?.kind)?bossHealingBonus([...bossPassiveEffects(data,caster),...(bossEffect(data,caster.equip?.weapon)?[bossEffect(data,caster.equip.weapon)]:[])],recipient.hp,maxHp(data,recipient)):0;
  const healed = healAlly(data, game, b, target, amount * (1 + bonus + sovereign + uniqueHeal) * (1 + received), shieldRate, actor);
  if (healed > 0) for (const passive of passives) {
    if (passive.on_target_healing) {
      const { cut, turns } = passive.on_target_healing;
      grantMasterEffect(b, target, passive.skill.id, { values: { cut }, remaining: turns, source: actor });
    }
  }
  return healed;
}

const stoneHealFactor=(b,actor,skill)=>1+rootStoneValue(b,actor,skill?.id,'support_heal',['H','HB'])/100;
function modernHealingStrength(data, game, b, actor, skill) {
  const member = game.party[actor];
  const mnd = battleStats(data, game, b, actor).mnd;
  return mndHealingBase(data, mnd, spellPower(data, member)) *
    (1 + (memberMods(data, member).healp ?? 0) + equipmentHealingBonus(data, member, true)
      + (skill ? masterHealingBonus(data, game, b, actor, skill) : 0))*stoneHealFactor(b,actor,skill);
}

function scaledDirectHealing(data, game, b, actor, skill, power, cm, legacyBonuses = 0) {
  const guide=b.allies[actor].horizonGuide;
  if(guide&&guide.clock!==b.actionClock)power*=1+guide.rate;
  if (usesMndHealing(data, b)) return modernHealingStrength(data, game, b, actor, skill) * power * cm;
  const member = game.party[actor], st = battleStats(data, game, b, actor);
  return evaluate(f(data, 'heal'), { MAG: st.mag, wpow: spellPower(data, member), m: power,
    heal_mul: weaponTraits(data, member.equip.weapon, b).heal_mul ?? 1 }) * cm * (1 + legacyBonuses)*stoneHealFactor(b,actor,skill);
}

function horizonPetFear(data,game,b,i,t,cm){
  if(b.enemies[t]?.hp<=0)return;
  const chance=ruleNumber(data,game.party[i],'horizon_pet_fear');
  if(chance>0&&inflictByActor(data,game,b,i,t,['fear',chance],cm,false))
    b.enemies[t].statuses.fear.turns=enemyStatusDuration('fear',b.enemies[t].boss,false,3);
}
function horizonContext(data,game,b){
  return {
    log:message=>log(b,message),
    recovery:(actor,skill,power,cm)=>Math.max(0,Math.round(scaledDirectHealing(data,game,b,actor,skill,power,cm))),
    forecastSkill:(actor,id,source)=>effectiveSkill(data,game.party[actor],data.skills.get(id),{level:game.party[actor].skillLevels?.[source]??1}),
    snapshot:(actor,skill,type,power,cm)=>{
      const member=game.party[actor],st=battleStats(data,game,b,actor),rule=data.basicJobRules.protection;
      const guide=b.allies[actor].horizonGuide;
      if(type.startsWith('attack'))return {mag:st.mag*(guide&&guide.clock!==b.actionClock?1+guide.rate:1),spell:spellPower(data,member)*(guide&&guide.clock!==b.actionClock?1+guide.rate:1)};
      if(type==='shield')return generatedShieldAmount(data,b,member,Math.floor(rule.base+rule.per_level*member.lv+rule.stat_scale*st.res)*power*cm);
      return scaledDirectHealing(data,game,b,actor,skill,power,cm);
    },
    attack:(row,target)=>{
      const proxy={id:row.id,kind:'attack',elements:['none'],effect:{master:true,base:'mag',element:'none',m:row.power,
        tags:['reaction'],rules:{nature_snapshot:row.snapshot,sea_formula:true,horizon_release:true}}};
      const result=attackDamage(data,game,b,row.actor,target,proxy,row.cm);
      if(result.damage>0){const who=b.allies[row.actor];who.f2Forecast=b.round;(who.f2Targets??={})[target]=b.round;}
      hitEnemy(data,game,b,row.actor,target,result.damage,{...result,prefix:'予兆が発動！',allowKillEffects:false});
    },
    heal:(row,target)=>healAlly(data,game,b,target,receivedSpellHealing(data,b,game.party[target],row.snapshot)),
    shield:(row,target)=>{
      const amount=receivedShieldAmount(data,game,b,target,row.id,row.snapshot);
      if(amount>0)grantMasterEffect(b,target,row.id,{skillId:row.id,source:row.actor,shield:amount,remaining:row.turns});
    },
  };
}

function natureContext(data,game,b,i,cm=1,skill=null){
  const member=game.party[i];
  return {
    stats:()=>battleStats(data,game,b,i),
    snapshot:type=>type==='heal' && usesMndHealing(data,b)
      ? { healingStrength: modernHealingStrength(data,game,b,i,skill)*cm }
      : {mag:battleStats(data,game,b,i).mag,spell:spellPower(data,member)},
    heal:(target,power,snapshot=null)=>{
      if (usesMndHealing(data,b)) {
        const amount = (snapshot?.healingStrength ?? modernHealingStrength(data,game,b,i,skill)*cm)*power;
        return healAlly(data,game,b,target,amount);
      }
      const st=battleStats(data,game,b,i),traits=weaponTraits(data,member.equip.weapon,b);
      const value=evaluate(f(data,'heal'),{MAG:snapshot?.mag??st.mag,wpow:snapshot?.spell??spellPower(data,member),m:power,heal_mul:traits.heal_mul??1})*cm;
      return healAlly(data,game,b,target,value);
    },
    healRaw:(target,value)=>healAlly(data,game,b,target,value*stoneHealFactor(b,i,skill)),
    shield:(target,power,key)=>{
      const amount=(10+.5*member.lv+battleStats(data,game,b,i).res)*power*cm;
      const value=receivedShieldAmount(data,game,b,target,key,generatedShieldAmount(data,b,member,amount));
      if(value)grantMasterEffect(b,target,key,{shield:value,remaining:2,source:i,skillId:key,grantedClock:b.actionClock});
      return value;
    },
    statusResist:(target,rate,key)=>grantMasterEffect(b,target,key,{statusResist:{multiplicative:true,statuses:[...data.statusEffects.keys()],rate},remaining:2,source:i,skillId:key,grantedClock:b.actionClock}),
    inflict:(target,status,rate,multiplier,turns)=>{
      const key=data.statusByName.get(status)?.id??status;
      const root=b.magicStoneRoot;
      const authored=root?.originSkillId===skill?.id;
      if(authored)root.intrinsicRolls.push({targetStableId:b.enemies[target]?.magicStoneTargetId,statusId:key});
      const bonus=authored&&canAmplifyIntrinsicStatus(key)?rootStoneValue(b,i,skill.id,'status_rate',['S'])/100:0;
      const applied=inflictEnemy(data,game,b,target,[status,rate*(1+bonus)],multiplier,0,stoneStatusSource(data,game,b,i,key,1,{intrinsic:authored||!root}));
      if(applied&&b.enemies[target].statuses[status])b.enemies[target].statuses[status].turns=enemyStatusDuration(status,b.enemies[target].boss,true,turns);
      return applied;
    },
    attack:(target,power,element,base,id,snapshot=null,status=null)=>{
      const original=data.skills.get(id),skill=original?effectiveSkill(data,member,original):null;
      const proxy={...skill,id,kind:'attack',elements:[element],effect:{...skill?.effect,base:base==='beast'?'phys':'mag',element,m:power,
        rules:{...skill?.effect?.rules,nature_beast:base==='beast',nature_forecast:Boolean(snapshot),nature_snapshot:snapshot}}};
      const result=attackDamage(data,game,b,i,target,proxy,cm,{stonePrimary:!snapshot});
      hitEnemy(data,game,b,i,target,result.damage,{...result,primaryAction:!snapshot});
      if(result.landed&&result.damage>0&&status){const root=b.magicStoneRoot,authored=!snapshot&&root?.originSkillId===skill?.id;
        if(authored)root.intrinsicRolls.push({targetStableId:b.enemies[target]?.magicStoneTargetId,statusId:status.id});
        const bonus=authored&&canAmplifyIntrinsicStatus(status.id)?rootStoneValue(b,i,skill.id,'status_rate',['S'])/100:0;
        const applied=inflictEnemy(data,game,b,target,[status.id,status.rate*(1+bonus)],cm,0,stoneStatusSource(data,game,b,i,status.id,1,{intrinsic:authored||(!snapshot&&!root)}));
        if(applied)b.enemies[target].statuses[status.id].turns=enemyStatusDuration(status.id,b.enemies[target].boss,true,status.turns);}
      return result;
    },
  };
}

function doSkill(data, game, b, i, s, target, cm, normalSkillReady = false, action = {}, correct = false) {
  if (!s.effect?.jump_landing) s = effectiveSkill(data, game.party[i], s, { generation:battleCombatGeneration(data, b) });
  const m = game.party[i];
  const a = b.allies[i];
  const block = skillBlock(data, game, b, i, s);
  if (block) { log(b, `${s.name}は使えなかった（${block}）`); return; }
  if (s.effect.tgt === 'self') target = i;
  const targetBlock = advancedTargetBlock(data,game,b,i,s,target,action);
  if (targetBlock) { log(b, `${s.name}は使えなかった（${targetBlock}）`); return; }
  const trioReason = apothecaryEffectTargetBlock(data,game,b,s,target) || trioTargetBlock(data,game,b,i,s,target,action);
  if (trioReason) { log(b, `${s.name}は使えなかった（${trioReason}）`); return; }
  const civicReason = civicTargetBlock(data,game,b,i,s,target,action);
  if (civicReason) { log(b, `${s.name}は使えなかった（${civicReason}）`); return; }
  const natureReason = natureTargetBlock(data,game,b,i,s,target,action);
  const legendaryReason = legendaryTargetBlock(game,b,i,s,target);
  if (legendaryReason) { log(b, `${s.name}: ${legendaryReason}`); return; }
  const finalReason=finalTargetBlock(game,b,i,s,target,action);
  if(finalReason){log(b,`${s.name}: ${finalReason}`);return;}
  if (natureReason) { log(b, `${s.name}は使えなかった（${natureReason}）`); return; }
  if (s.effect.rules?.mystic && (
    (s.kind === 'attack' && !(s.effect.rules?.arcana_trinity&&['earth','water'].includes(action.element)) && (s.effect.tgt === 'all' ? !livingEnemies(b).length : !enemyCanAct(b.enemies[target] ?? {hp:0})))
    || (s.kind === 'debuff' && !enemyCanAct(b.enemies[target] ?? {hp:0}))
    || (s.id === 'shrine_maiden_A09' && !game.party.some((member,index)=>index!==i && member.hp>0 && !isPetrified(b,index)))
  )) { log(b, `${s.name}は使えなかった（対象がいない）`); return; }
  if (s.effect.rules?.mystic && ['ally_buff', 'cure'].includes(s.kind)
    && s.effect.tgt !== 'self' && (!game.party[target] || game.party[target].hp <= 0 || isPetrified(b, target))) {
    log(b, `${s.name}は使えなかった（対象が行動できない）`); return;
  }
  if ((s.kind === 'mp_give' && s.effect.transfer || s.effect.rules?.cover?.target === 'selected') && target === i) {
    log(b, '自分以外の味方を選んでください'); return;
  }
  const choices = s.effect.rules?.choose_element ?? s.effect.rules?.choose_mode ?? s.effect.choose_element;
  if (choices?.length) {
    if (!choices.includes(action.element)) { log(b, '属性を選んでください'); return; }
    if (!s.effect.rules?.choose_mode) s = skillWithSelectedElement(s, action.element);
  }
  const soBlock=sovereignBattleBlock(data,game,b,i,s,target);
  if(soBlock){log(b,soBlock);return;}
  const arcanaRule=s.effect.rules??{};
  if (arcanaRule.arcana_poison_amp && !arcanaAmpTarget(b.enemies[target])) { log(b,'増幅できる毒・猛毒がない'); return; }
  if ((arcanaRule.arcana_cure&&s.kind==='cure'||arcanaRule.arcana_prevent&&s.kind==='ally_buff'||arcanaRule.arcana_barrier&&!arcanaRule.arcana_barrier.all)
      && (!game.party[target]||game.party[target].hp<=0||isPetrified(b,target)
        ||arcanaRule.arcana_cure&&s.kind==='cure'&&!arcanaCureIds(data,b.allies[target],arcanaRule.arcana_cure).length)) {
    log(b,'有効な対象がいない');return;
  }
  const baseMp = skillMp(data,m,s,{battle:b,actor:i});
  const automatic = automaticSkillExtras(data,m,s,b,i,baseMp);
  const legacyBoost = !s.f2Plan && !data.currentSkillCatalogOnly && action.boost ? skillMpBoost(data,m,s,baseMp) : null;
  const boost = automatic.boost ?? legacyBoost;
  const spentMp = baseMp + automatic.extraMp + (legacyBoost?.mp ?? 0);
  // 予約の付け替えはユーザーの入力値ではなくMP・装着パッシブから決定。
  action = {...action, forecastSwitch: automatic.forecastSwitch};
  if (m.mp < spentMp) { log(b, '追加分のMPが足りない'); return; }
  const garden=gardenRule(s), stagecraft=stagecraftRule(s);
  const stagedTargetBlock=stagecraftTargetBlock(b,i,s,target,game.party[target]?.hp>0&&!isPetrified(b,target));
  if(stagedTargetBlock){log(b,stagedTargetBlock);return;}
  if(garden?.target==='ally' && (!(game.party[target]?.hp>0) || isPetrified(b,target) || !usefulGardenTarget(b,s,target))) {
    log(b, '対象の味方には使えない'); return;
  }
  const supportBefore = s.kind !== 'attack' && !s.effect.rules?.stance ? supportSnapshot(data, game, b) : null;
  const preparationBefore = preparationSnapshot(a);
  if (boost) a.currentBoost = boost;
  payAdvancedCosts(data,game,b,i,s,action);
  payMysticCosts(b, i, s);
  if (usesSkillRefresh(data,m)&&m.skillRefreshVersion>=10) beginSoulAction(b,i,s);
  a.advancedAction.skillId=s.id;
  if (a.advancedAction.paidHp > 0) log(b, `${m.name}はHPを${a.advancedAction.paidHp}支払った`);
  m.mp -= spentMp;
  if(a.advancedAction.paidHp>0&&perk(data,m,'dark_knight'))a.bloodGuard=a.bloodDebt=true;
  // プレビューや行動不能では初回の軽減を消費しない。
  if (matchesTag(s,'tactics_order')) a.firstOrderUsed=true;
  const industryAfterPay=m.mp;
  const hpRate = passiveRules(data, m).reduce((rate, rule) => rule.tag_hp_cost && scopeMatches(s, rule.tag_hp_cost.scope)
    ? Math.max(rate, rule.tag_hp_cost.rate) : rate, 0);
  if (hpRate) {
    const before = m.hp;
    m.hp = Math.max(1, m.hp - Math.ceil(maxHp(data, m) * hpRate));
    recordHit(b, 'ally', i, before - m.hp);
  }
  a.advancedAction.mpPaid = spentMp;
  if(spentMp>0)delete a.horizonTicket;
  const thrift=horizonThrift(data,m);
  if(thrift)cm*=1-thrift.penalty;
  if (s.isFinal && !s.effect.jump_landing) { m.ultimateGauge = 0; if (ultimateRules(data).once_per_battle) a.once.push(s.id); }
  if (s.effect.once) a.once.push(s.id);
  log(b, `${m.name}の${s.name}！`);
  s=expandAttack(data,game,b,i,s,action,correct);
  if(runExpandedSupport(data,game,b,i,s,action,cm))return;
  s=supportSkillPower(data,game,b,i,s,action);
  s=arcanaSkillPower(data,game,b,i,s,action,spentMp);
  if (s.id === 'necromancer_U01') s = { ...s, effect: { ...s.effect, m: 1.8 + (a.advancedAction.soulSpent ?? 0) * .25 } };
  s=transformIndustry(a,s,action);
  if(s.id==='V2-sage-A90')delete a.sovereignLastMagic;
  if(s.id!=='V2-sage-A90'&&sovereignMagic(s)&&usesSkillRefresh(data,m)&&m.skillRefreshVersion>=15){
    const cast=sovereignMagicAction(a,s),r=sovereignRule(s),p=passiveRules(data,m);
    const mixed=cast.elements.length>=2&&cast.elements.length<=5;
    // 定理は今回の合成で新しい属性を加えた場合のみ。傾倒は固定複合にも適用。
    const combined=r?.combine && cast.switched;
    let delta=0;
    if (mixed) {
      const applicable=combined?p:p.filter(rule=>!rule.sovereign_passive?.requiresCombination);
      delta=sovereignValue(applicable,'mixed');
    } else if (cast.elements.length===1) {
      delta=-sovereignValue(p,'singlePenalty');
    }
    const multiplier=(s.effect.m??1)*(1+delta+(cast.switched?sovereignValue(p,'alternating'):0))*(cast.switched?r?.alternating??1:1);
    s={...s,elements:cast.elements,effect:{...s.effect,m:multiplier,element:cast.elements.length===1?cast.elements[0]:undefined}};
    a.advancedAction.sovereignCast=cast;
    delete a.sovereignNextElement;
  }
  const no=f2(s);
  if(s.effect.rules?.horizon?.forecast)a.f2Booked=true;
  const e = {...s.effect};
  if(no==='V2-dragoon-A07'&&gearDef(data,m.equip.weapon)?.kind==='spear')e.turns++;
  if(no==='V2-pirate-A04'&&b.round<=1)e.rules={...e.rules,attack_after:{...e.rules.attack_after,rate:.90}};
  if(no==='V2-necromancer-A06'&&a.soul>0)e.st=['weaken',.90];
  if(no==='V2-necromancer-A08'||no==='V2-overlord-A04')e.buff={cut:e.buff.cut+(no==='V2-necromancer-A08'?.05*Math.min(3,a.soul??0):b.round<=1?.15:0)};
  if(no==='V2-dancer-A02'&&a.supportDanceGroup&&a.supportDanceGroup!=='attack')e.rules={...e.rules,support_refresh:{...e.rules.support_refresh,nextDamage:e.rules.support_refresh.nextDamage+.15}};
  if(no==='V2-dancer-A04'&&a.supportDanceGroup==='attack')e.m*=1.35;
  if(no==='V2-saint-A01'&&game.party[target]?.hp<=.3*maxHp(data,game.party[target]))e.m*=1.3;
  if(no==='V2-saint-A05'&&game.party.filter(p=>p.hp>0&&p.hp<=.3*maxHp(data,p)).length>=2)e.m*=1.25;
  if(no==='V2-sage-A05'&&a.sovereignLastMagic?.includes(action.element))e.rules={...e.rules,sovereign:{...e.rules.sovereign,elementShield:e.rules.sovereign.elementShield*1.15}};
  if(a.f2Heal&&['heal','heal_all'].includes(s.kind)){e.m*=1.2;delete a.f2Heal;}
  s={...s,effect:e};
  if (e.rules?.before_party_buff) {
    const rule = e.rules.before_party_buff;
    for (let j = 0; j < game.party.length; j++) if (game.party[j].hp > 0 && !isPetrified(b, j)) {
      grantMasterEffect(b, j, s.id, { values: Object.fromEntries(Object.entries(rule.values).map(([key,value])=>[key,value*cm])), remaining: rule.turns, source: i, skillId: s.id, party: true });
    }
  }
  const shieldRate = cm === 1 ? Math.min(f(data, 'overheal_shield_rate_cap'), battleAffix(data,m, 'OVERHEAL_SHIELD') / 100) : 0;
  const allies = (pred = (j) => game.party[j].hp > 0) => game.party.map((x, j) => j).filter(pred);
  const legacyHealingBonuses = (capped = false) => (memberMods(data, m).healp ?? 0)
    + (capped && affixBattleV2(data,b) ? cappedEquipmentRate(data,m,'HEAL_POWER') : battleAffix(data,m,'HEAL_POWER')/100)
    + masterHealingBonus(data, game, b, i, s);
  const healAmt = () => scaledDirectHealing(data, game, b, i, s, (e.m ?? 1)
    + (e.rules?.dance_ultimate ? (a.advancedAction?.rhythmSpent??0)*.10 : 0), cm, legacyHealingBonuses(true));
  if (e.master && s.kind === 'heal_all' && e.rules?.cure_statuses) {
    for (const j of allies()) if (!isPetrified(b, j)) masterCure(data, game, b, i, j, e.rules.cure_statuses, cm);
  }
  if (e.rules?.cure_before_heal) masterCure(data,game,b,i,i,e.rules.cure_before_heal,cm);
  if (e.rules?.companion_ultimate) summonCompanion(data,game,b,i,2,true);
  if (e.rules?.puppet_ultimate) summonPuppet(data,game,b,i,2,true);
  if(stagecraft?.gamble){
    const ps=passiveRules(data,m), luck=Math.min(.10,Math.floor(battleStats(data,game,b,i).luk/5)/100);
    const hadInsurance=Boolean(a.stagecraftInsurance);
    const result=stagecraftRoll(stagecraft.gamble,{luck,added:stagecraftValue(ps,'gambleChance'),
      failureDamage:stagecraftValue(ps,'failureDamage'),insurance:a.stagecraftInsurance?.floor??0,roll:p=>chance(b,p)});
    if(!result.won)delete a.stagecraftInsurance;
    const followupRate = perk(data,m,'gambler');
    if(s.f2Plan&&correct&&a.lossId&&a.lossId!==s.id&&!s.isFinal&&!hadInsurance&&followupRate&&m.mp>=6){
      a.advancedAction.followupBet=true;
      if(result.won)result.multiplier*=followupRate;
      else m.mp-=6;
    }
    a.advancedAction.stagecraftOutcome=result;
    s={...s,effect:{...s.effect,m:s.effect.m*result.multiplier}};
    log(b,`${m.name}の${result.won?'勝負成功':'勝負失敗'}！`);
  }
  if(stagecraft?.decoyBurst)delete a.decoy;
  if(e.rules?.gamble){
    const gamble=e.rules.gamble,risk=e.rules.risk_only||action.element==='risk';
    const luck=Math.min(.10,Math.floor(battleStats(data,game,b,i).luk/5)/100);
    const chanceRate=Math.min(.75,gamble.chance+luck+ruleNumber(data,m,'gamble_chance')+(a.comebackTickets>0?.05:0));
    const won=risk&&chance(b,chanceRate),failed=risk&&!won;
    const insurance=a.insurance;
    const multiplier=risk?(won?gamble.win:gamble.fail+(insurance?.rate??0)):gamble.safe;
    s={...s,effect:{...s.effect,m:multiplier,element:s.effect.element||'pierce'}};
    a.advancedAction.gambleFailed=failed;a.advancedAction.gambleWon=won;a.advancedAction.gambleRisk=risk;
    if(risk){if(insurance)delete a.insurance;if(a.comebackTickets>0)a.comebackTickets--;}
    log(b,`${m.name}の${risk?(won?'大勝負成功':'大勝負失敗'):'堅実な選択'}！`);
  }
  if(e.rules?.decoy_burst && a.decoy){
    const full=a.decoy.hp>=a.decoy.maxHp*.5;
    if(full)s={...s,effect:{...s.effect,m:(s.effect.m??1)*1.10}};
    delete a.decoy;
  }
  const firstLegend=legendFirst(s);
  if(firstLegend?.target){a.advancedAction.executed=true;runLegendFirst(data,game,b,i,s,target,cm,{
    heal:(t,scale)=>healAlly(data,game,b,t,scaledDirectHealing(data,game,b,i,s,scale,cm,legacyHealingBonuses())),
    revive:(t,rate)=>{const ally=game.party[t];ally.hp=Math.max(1,Math.round(maxHp(data,ally)*rate*cm));recordRecovery(b,'ally',t,ally.hp);},
    shield:(t,scale,magic)=>{const raw=(10+.5*m.lv+battleStats(data,game,b,i).res)*scale*cm;
      const amount=receivedShieldAmount(data,game,b,t,s.id,generatedShieldAmount(data,b,m,raw));
      if(amount>0)grantMasterEffect(b,t,s.id,{shield:amount,...(magic&&{shieldScope:{scope:'magic'}}),remaining:3,source:i,skillId:s.id});},
    status:(t,id,rate)=>{if(!inflictByActor(data,game,b,i,t,[id,rate],cm,true,true))return;
      b.enemies[t].statuses[id].turns=enemyStatusDuration(id,b.enemies[t].boss,false,3);
      if(id==='doom')b.enemies[t].statuses[id].soulTargetCountdown=true;},
  });}
  else if(applySovereignSupport(game,b,i,s,target,action.element,cm,{
    petrified:t=>isPetrified(b,t),passive:(t,key)=>sovereignValue(passiveRules(data,game.party[t]),key),
    grant:(t,key,fx)=>grantMasterEffect(b,t,key,{...fx,source:i,skillId:s.id,grantedClock:b.actionClock}),
    cure:t=>masterCure(data,game,b,i,t,sovereignCurable(data,b,t),cm),
    shield:(t,power,attribute)=>{
      const amount=receivedShieldAmount(data,game,b,t,s.id,
        generatedShieldAmount(data,b,m,(data.basicJobRules.protection.base+data.basicJobRules.protection.per_level*m.lv+data.basicJobRules.protection.stat_scale*battleStats(data,game,b,i).res)*power*cm));
      if(amount>0)grantMasterEffect(b,t,s.id,{shield:amount,remaining:3,source:i,skillId:s.id,grantedClock:b.actionClock,
        ...(attribute?{shieldScope:{scope:'element',element:attribute}}:{})});
    },
    revive:(t,rate)=>{const member=game.party[t];if(member?.hp!==0||isPetrified(b,t))return;
      member.hp=Math.min(maxHp(data,member),Math.max(1,Math.round(maxHp(data,member)*rate*cm)));recordRecovery(b,'ally',t,member.hp);
      log(b,`${member.name}が起き上がった`);},
    heal:(t,power)=>basicJobHealing(data,game,b,i,t,
      receivedSpellHealing(data,b,game.party[t],scaledDirectHealing(data,game,b,i,s,power,cm)),shieldRate),
  })){a.advancedAction.executed=true;}
  else if(horizonRule(s)){a.advancedAction.executed=true;runHorizon(data,game,b,i,s,target,cm,action,horizonContext(data,game,b));}
  else if(e.rules?.nature){a.advancedAction.executed=true;runNature(data,game,b,i,s,target,cm,action,natureContext(data,game,b,i,cm,s));}
  else if(e.rules?.legendary){a.advancedAction.executed=true;runLegendary(data,game,b,i,s,target,cm,action,{
    correct, stats:()=>battleStats(data,game,b,i),elementMultiplier:(enemy,element)=>elementMul(data,enemy,element),
    heal:(t,power)=>healAlly(data,game,b,t,scaledDirectHealing(data,game,b,i,s,power,cm)),
    healRaw:(t,amount)=>healAlly(data,game,b,t,amount*stoneHealFactor(b,i,s)),
    shield:(t,amount,key)=>{const value=receivedShieldAmount(data,game,b,t,key,generatedShieldAmount(data,b,m,amount*cm));
      if(value)grantMasterEffect(b,t,key,{shield:value,remaining:2,source:i,skillId:key,grantedClock:b.actionClock});return value;},
    attack:(t,power,element,base='weapon',status=null,finalMultiplier=1)=>{
      const proxy={...s,elements:element?[element]:s.elements,effect:{...s.effect,base,m:power,element,st:status,status_turns:status?2:undefined}};
      const r=attackDamage(data,game,b,i,t,proxy,cm,{stonePrimary:true});r.damage=Math.max(0,Math.round(r.damage*finalMultiplier));
      hitEnemy(data,game,b,i,t,r.damage,{...r,primaryAction:true});
      if(r.landed&&r.damage>0&&status)applyAttackStatuses(data,game,b,i,t,proxy.effect,cm,Boolean(r.stonePacket));
      return r;
    },
  });}
  else if(e.rules?.legendary_final){a.advancedAction.executed=true;runFinal(data,game,b,i,s,target,cm,action,{
    correct, spentMp,stats:()=>battleStats(data,game,b,i),
    heal:(t,power)=>healAlly(data,game,b,t,scaledDirectHealing(data,game,b,i,s,power,cm,legacyHealingBonuses())),
    revive:(t,rate)=>{const member=game.party[t];if(member.hp>0||isPetrified(b,t))return false;
      member.hp=Math.max(1,Math.round(maxHp(data,member)*rate*cm));recordRecovery(b,'ally',t,member.hp);return true;},
    cure:(t,count)=>{const candidates=Object.entries(b.allies[t].statuses??{}).filter(([id])=>
      id!=='petrify'&&universalCureStatus(data.statusEffects.get(id)))
      .sort((x,y)=>(x[1].turns??99)-(y[1].turns??99)).slice(0,count);
      for(const [id] of candidates)delete b.allies[t].statuses[id];
      if (candidates.length) a.advancedAction.curedAlly = true;
      return candidates.length;},
    putBuff:(t,key,value,turns)=>putBuff(b.allies[t].buffs,key,value,turns),
    shield:(t,amount,key)=>{const value=receivedShieldAmount(data,game,b,t,key,generatedShieldAmount(data,b,m,amount*cm));
      if(value)grantMasterEffect(b,t,key,{shield:value,remaining:2,source:i,skillId:key,grantedClock:b.actionClock});return value;},
    attack:(t,power,elements,base='mag')=>{
      const el=Array.isArray(elements)?elements:elements?[elements]:undefined;
      const proxy={...s,elements:el??s.elements,effect:{...s.effect,base,m:power,element:Array.isArray(elements)?undefined:elements}};
      const r=attackDamage(data,game,b,i,t,proxy,cm,{stonePrimary:true});
      hitEnemy(data,game,b,i,t,r.damage,{...r,primaryAction:true});return r;
    },
  });}
  else if (e.rules?.trio || e.rules?.civic) (e.rules?.civic ? runCivic : runTrio)(data,game,b,i,s,target,cm,action,{
    log: message=>log(b,message), spentMp, stats:()=>battleStats(data,game,b,i),
    elementMultiplier:(enemy,element)=>elementMul(data,enemy,element),
    elementName:element=>data.elements.get(element)?.name??element,
    heal:(t,power,cap=1)=>{
      const amount=scaledDirectHealing(data,game,b,i,s,power,cm,legacyHealingBonuses());
      return healAlly(data,game,b,t,Math.min(amount,maxHp(data,game.party[t])*cap));
    },
    healRaw:(t,amount,cap=1)=>healAlly(data,game,b,t,Math.min(amount,maxHp(data,game.party[t])*cap)),
    cure:(t,ids,count)=>{const candidates=ids.map((id,index)=>({id,index,state:b.allies[t].statuses[id]})).filter(x=>x.state)
      .sort((x,y)=>(x.state.turns??Infinity)-(y.state.turns??Infinity)||x.index-y.index).slice(0,count);
      for(const {id} of candidates)delete b.allies[t].statuses[id];
      if (candidates.length) a.advancedAction.curedAlly = true;
      return candidates.length;},
    putBuff:(t,key,value,turns)=>putBuff(b.allies[t].buffs,key,value,turns),
    shield:(t,amount,key)=>{const value=receivedShieldAmount(data,game,b,t,key,generatedShieldAmount(data,b,m,amount*cm));
      if(value)grantMasterEffect(b,t,key,{shield:value,remaining:2,source:i,skillId:s.id,grantedClock:b.actionClock});return value;},
    attack:(t,power,element,base,status,finalMultiplier=1)=>{
      const elements=Array.isArray(element)?element:element?[element]:undefined;
      const bonus=s.id.startsWith('machinist_')&&['machinist_A02','machinist_A06'].includes(s.id)?a.machine?.overdrive?.rate??0:0;
      const known=enemyAffinityDiscovery(game,b.enemies[t])?.elements??[];
      const weak=elements?.some(el=>b.enemies[t].weak?.includes(el)&&known.includes(el));
      const p05=passiveRules(data,m).find(x=>x.skill.id==='machinist_P05')?.trio?.level??0;
      const proxy={...s,elements:elements??s.elements,effect:{...s.effect,base,m:power,...(elements?{element:elements.length===1?elements[0]:undefined}:{}),st:status??undefined}};
      const result=attackDamage(data,game,b,i,t,proxy,cm,{stonePrimary:true});
      result.damage=Math.max(0,Math.round(result.damage*finalMultiplier*(1+bonus)*(s.id.startsWith('machinist_')&&weak&&p05?1+[0,.05,.08,.10][p05]:1)));
      hitEnemy(data,game,b,i,t,result.damage,{...result,primaryAction:true});
      if(result.landed&&result.damage>0&&status)applyAttackStatuses(data,game,b,i,t,proxy.effect,cm);
      return result;
    },
  });
  else if (!garden?.target && !stagecraft?.target) switch (s.kind) {
    case 'jump': break; // 準備だけ。武器攻撃の資源と命中処理は着地時に一度だけ。
    case 'utility': {
      if (e.master) break;
      const enemy = b.enemies[target];
      if (!enemy || enemy.hp <= 0) break;
      if (s.id === 'hunter_p2_s1') {
        if (!chance(b, cm)) { log(b, '弱点を見極められなかった'); break; }
        enemy.revealed = true;
        learnMonsterElements(game, enemy, enemy.weak, true);
        const names = enemy.weak.map((id) => data.elements.get(id)?.name ?? id);
        log(b, `${enemy.name}の弱点：${names.join('・') || 'なし'}`);
      } else if (!enemy.stolen && chance(b, cm * 0.5)) {
        const id = stealableIds(data, enemy).length ? stolenItem(data, b, enemy) : null;
        if (id) {
          enemy.stolen = true;
          (b.stolen ??= []).push(id);
          log(b, `${data.materials.get(id).name}を盗んだ`);
        }
      } else log(b, '盗めなかった');
      break;
    }
    case 'attack':
      if(e.rules?.proxy_attack){
        const source=action.sourceTarget,enemy=action.secondaryTarget;
        const proxy=e.rules.tactics_proxy ? {id:s.id,job:s.job,kind:'attack',elements:[],effect:{master:true,base:'weapon',m:e.m,tags:['reaction','physical','weapon'],rules:{}}}
          : {id:s.id,job:s.job,kind:'attack',elements:['pierce'],effect:{master:true,base:'weapon',m:s.effect.m,
          element:'pierce',tags:['reaction','physical'],rules:{}}};
        const hit=attackDamage(data,game,b,source,enemy,proxy,cm);
        hitEnemy(data,game,b,i,enemy,hit.damage,{...hit,prefix:`${game.party[source].name}との連携！`});
      }else doAttack(data, game, b, i, s, target, cm, { normalSkillReady, spentMp, selectedTargets: action.targets ?? null, secondaryTarget: action.secondaryTarget ?? null });
      if(firstLegend?.afterPartyHeal)for(const j of allies())if(!isPetrified(b,j))
        healAlly(data,game,b,j,scaledDirectHealing(data,game,b,i,s,firstLegend.afterPartyHeal,cm,legacyHealingBonuses()));
      break;
    case 'heal': {
      const t = e.tgt==='self' ? i : game.party[target]?.hp > 0 ? target : i;
      if (e.master && isPetrified(b, t)) break;
      const blessingBonus = e.rules?.heal_own_blessing && ownedBlessing(b,i,t) ? e.rules.heal_own_blessing : 0;
      const low=game.party[t].hp<=maxHp(data,game.party[t])*.3;
      const early=game.party[t].hp<=maxHp(data,game.party[t])*0.50;
      const lowBonus=(low?(e.rules?.arcana_low_heal??1):1)*(early?1+ruleNumber(data,m,'arcana_low_target_healing'):1);
      const soulRecovery=e.rules?.soul_self_heal ? 1+ruleNumber(data,m,'soul_self_heal_power')
        +(a.advancedAction.soulPrior==='qigong'?ruleNumber(data,m,'soul_cycle'):0) : 1;
      if (e.rules?.soul_cleanse) masterCure(data,game,b,i,t,e.rules.soul_cleanse,cm);
      const amount = e.rules?.ticket_heal ? maxHp(data,game.party[t])*e.rules.ticket_heal*cm*stoneHealFactor(b,i,s)
        : e.rules?.heal_frac ? maxHp(data,game.party[t])*e.rules.heal_frac*cm*soulRecovery*stoneHealFactor(b,i,s)
        : healAmt()*(1+blessingBonus)*lowBonus*between(b,f(data,'ally_rand'));
      const directSpell=isMagicSkill(s)&&!e.rules?.ticket_heal&&!e.rules?.heal_frac;
      const v = basicJobHealing(data, game, b, i, t, directSpell ? receivedSpellHealing(data, b, game.party[t], amount) : amount, shieldRate);
      if (e.rules?.soul_self_heal) a.advancedAction.soulHealing=v;
      a.advancedAction.disciplineHeal=v;
      log(b, `${game.party[t].name}のHPが ${v} 回復`);
      break;
    }
    case 'heal_all': {
      const amt = healAmt();
      for (const j of allies()) if (!e.master || !isPetrified(b, j))
        {
          const low=game.party[j].hp<=maxHp(data,game.party[j])*0.50;
          const amount=amt*(low?1+ruleNumber(data,m,'arcana_low_target_healing'):1);
          basicJobHealing(data, game, b, i, j, isMagicSkill(s) ? receivedSpellHealing(data,b,game.party[j],amount) : amount, shieldRate);
        }
      if (e.cure) for (const j of allies()) cureAlly(data, game, b, j, () => chance(b, cm));
      if (e.revive_all) {
        for (const j of allies((x) => game.party[x].hp <= 0 && !isPetrified(b, x))) {
          game.party[j].hp = Math.max(1, Math.round(maxHp(data, game.party[j]) * e.revive_all * cm));
          recordRecovery(b, 'ally', j, game.party[j].hp);
          log(b, `${game.party[j].name}が起き上がった`);
        }
      }
      log(b, '味方全員のHPが回復した');
      break;
    }
    case 'revive': {
      const t = game.party[target]?.hp <= 0 ? target : allies((x) => game.party[x].hp <= 0)[0];
      if (t == null) { log(b, 'しかし誰も倒れていない'); break; }
      if (isPetrified(b, t)) break;
      game.party[t].hp = Math.max(1, Math.round(maxHp(data, game.party[t]) * (e.frac ?? 0.3) * cm));
      recordRecovery(b, 'ally', t, game.party[t].hp);
      log(b, `${game.party[t].name}が起き上がった`);
      break;
    }
    case 'cure': case 'cure_all': {
      if(e.rules?.arcana_cure) break;
      if (e.master) {
        const ts = s.kind === 'cure_all' || e.tgt === 'all' ? allies() : [game.party[target]?.hp > 0 ? target : i];
        const statuses = e.rules?.cure_statuses ?? [];
        for (const j of ts) if (!isPetrified(b, j) || statuses.includes('petrify'))
          masterCure(data, game, b, i, j, statuses, cm, e.rules?.cure_limit);
        break;
      }
      // 治せるのは status_effects.csv の cure 列にこのスキルの名前があるもの
      const ts = s.kind === 'cure_all' ? allies() : [game.party[target]?.hp > 0 ? target : i];
      for (const j of ts) cureAlly(data, game, b, j, (st) => curedBy(st, s.name) && chance(b, cm));
      break;
    }
    case 'party_buff': {
      if (e.master) break;
      const traitMul = (weaponTraits(data, m.equip.weapon, b).party_buff_mul ?? 1)
        * (1 + Math.min(0.5, battleAffix(data,m, 'PARTY_BUFF_POWER') / 100));
      for (const [k, v] of Object.entries(e.buff ?? {})) {
        const song = s.job === 'bard' ? memberMods(data, m) : {};
        const base = (v + (k === 'dmg' ? song.song ?? 0 : 0)) * traitMul * cm;
        putBuff(b.partyBuffs, k, Math.min(k === 'immune' ? 1 : data.balance.battle.buff_cap, base),
          (e.turns ?? 1) + 1 + (song.song_turns ?? 0) + (s.job === 'dancer' ? memberMods(data, m).dance_turns ?? 0 : 0));
      }
      log(b, '味方全員が力を得た');
      break;
    }
    case 'self_buff':
      if (e.master) break;
      for (const [k, v] of Object.entries(e.buff ?? {})) putBuff(a.buffs, k, v * cm, (e.turns ?? 1) + 1);
      log(b, `${m.name}は構えた`);
      break;
    case 'ally_buff': {
      if (e.master) break;
      const t = game.party[target]?.hp > 0 ? target : i;
      for (const [k, v] of Object.entries(e.buff ?? {})) putBuff(b.allies[t].buffs, k, v * cm*(s.kind!=='self_buff'&&['hp','mp','str','dex','mag','mnd','def','res','spd','luk'].includes(k)&&v>0?1+rootStoneValue(b,i,s.id,'support_buff',['G'])/100:1), (e.turns ?? 1) + 1);
      log(b, `${game.party[t].name}は力を得た`);
      break;
    }
    case 'mp_give': {
      const t = game.party[target]?.hp > 0 ? target : i;
      const mx = maxMp(data, game.party[t]);
      const requested = Math.max(0, Math.min(mx - game.party[t].mp, Math.round(mx * (e.frac ?? 0) * cm)));
      const v=deliverBattleMp(b,{kind:e.transfer?'transfer':'generation',recipient:game.party[t],
        maximum:mx,request:requested,donor:e.transfer?m:undefined});
      log(b, `${game.party[t].name}のMPが ${v} 回復`);
      break;
    }
    case 'imbue':
      a.imbue = s.elements[0] ?? null;
      log(b, `${m.name}の武器に${data.elements.get(a.imbue)?.name ?? ''}の力が宿った`);
      break;
    case 'debuff': {
      if(e.rules?.arcana_poison_amp) break;
      if (e.rules?.attack_after) {
        const targets = e.select_targets && action.targets ? action.targets.slice(0,e.target_limit)
          : e.tgt === 'all' ? livingEnemies(b).slice(0,e.target_limit??b.enemies.length) : [target];
        for (const t of targets) applyMasterAttackAfter(data, game, b, i, t, s, cm, { landed: true, damage: 1 });
        break;
      }
      const ts = e.tgt === 'all' ? livingEnemies(b).sort((a,c)=>Number(c===target)-Number(a===target)).slice(0,e.target_limit??8) : attackTargets(b, 'enemy', target);
      const changes = Object.entries(e.deb ?? {});
      for (const t of ts) {
        for (const [k, v] of changes) putBuff(b.enemies[t].debuffs, k,
          Math.min(f(data, 'debuff_cap'), v * cm), (e.turns ?? 1) + 1);
      }
      if (changes.length && ts.length) log(b, '敵の力が弱まった');
      break;
    }
    case 'status': {
      const ts = (action.targets ?? (e.tgt === 'all' ? livingEnemies(b) : attackTargets(b, 'enemy', target))).slice(0,e.target_limit??b.enemies.length);
      for (const t of ts) {
        if (e.rules?.soul_doom && b.enemies[t].boss) continue;
        const low=e.rules?.low_hp_status;
        const state=low && b.enemies[t].hp<=b.enemies[t].maxHp*low.threshold ? [e.st[0],low.rate] : e.st;
        const applied = inflictByActor(data, game, b, i, t, state, cm,true,true);
        const id = data.statusByName.get(e.st?.[0])?.id ?? e.st?.[0];
        if (applied && e.status_turns && b.enemies[t].statuses[id]) {
          if (e.rules?.soul_doom) b.enemies[t].statuses[id].soulTargetCountdown=true;
          if (s.id==='V2-necromancer-A07') b.enemies[t].statuses[id].soulExpiry=true;
          const control = CONTROL_KINDS.has(data.statusEffects.get(id)?.kind);
          b.enemies[t].statuses[id].turns = enemyStatusDuration(id,b.enemies[t].boss,control,e.status_turns);
        }
      }
      break;
    }
    case 'fixed_damage': {
      const baseDamage = m.equip.weapon ? equipmentTier(data, gearDef(data, m.equip.weapon).star).fixedDamageBase
        : equipmentTier(data, 1).fixedDamageBase;
      for (const t of livingEnemies(b)) {
        const en = b.enemies[t];
        const opt=readCombatFormula(b);
        const split=opt && opt.affinityMode!=='legacy';
        const elements = split ? normalizeAttackElements(s.elements) : s.elements.length ? s.elements : ['none'];
        const rate = el => elementMul(data,en,el);
        const em = split ? affinityAverage(elements,rate) : Math.max(...elements.map(rate));
        const variance=between(b, f(data,'enemy_rand'));
        const damage = Math.round(split ? splitDamage(baseDamage*cm*variance,elements,
          (el,physical)=>rate(el)*defenseFactor(physical?en.def:en.res))
          : evaluate(f(data, 'fixed_damage'), { baseDamage, em, RES: en.res }) * cm * variance);
        hitEnemy(data, game, b, i, t, damage, { em, elements, landed: true, ...(split ? {effectiveness:splitAffinityLabel(em)} : {}) });
      }
      break;
    }
    case 'delayed':
      for (const t of livingEnemies(b)) {
        const r = attackDamage(data, game, b, i, t, { ...s, effect: { ...e, base: 'mag' } }, cm);
        b.delayed.push({ turns: e.delay ?? 1, target: t, actor: i, damage: r.damage, em: r.em, elements: r.elements, landed: r.landed, misses:r.misses, evadedHits:r.evadedHits, ...(r.effectiveness ? {effectiveness:r.effectiveness} : {}) });
      }
      log(b, `${e.delay ?? 1}ターン後に発動する`);
      break;
    default:
      log(b, 'しかし何も起こらなかった');
  }
  if (supportRule(s)) applySupportSkill(data,game,b,i,s,target,cm,action,{
    maxHp:t=>maxHp(data,game.party[t]), chance:rate=>chance(b,rate),
    roll:(t,id,rate)=>chance(b,enemyStatusChance(data,b.enemies[t],b.round,id,rate)),
    log:message=>log(b,message),buff:(buffs,key,value,turns)=>putRoundArray(b,buffs,key,value,turns,skillRoundThrough(b,s.id,'debuff',turns)),
    cure:(t,ids,limit,rate)=>cureAlly(data,game,b,t,st=>ids.includes(st.id)&&chance(b,rate),limit),
    rawHeal:(t,amount)=>healAlly(data,game,b,t,amount),
    healing:power=>modernHealingStrength(data,game,b,i,s)*power,
    shield:(t,rate)=>{
      const formula=data.basicJobRules.protection;
      const base=Math.floor(formula.base+formula.per_level*m.lv+formula.stat_scale*battleStats(data,game,b,i).res);
      return receivedShieldAmount(data,game,b,t,s.id,generatedShieldAmount(data,b,m,base*rate));
    },
  });
  if(stagecraft?.target)applyStagecraft(b,i,s,target,cm,{
    maxHp:battleMaxHp(data,game,b,i),passives:passiveRules(data,m),
    allies:allies().filter(j=>!isPetrified(b,j)),enemies:livingEnemies(b),
    heal:j=>healAlly(data,game,b,j),
    log:msg=>log(b,msg),
    healing:power=>scaledDirectHealing(data,game,b,i,s,power,cm),
    shield:(j,power,turns)=>grantProtection(data,game,b,i,j,s,{stat:'res',m:power,turns},battleStats(data,game,b,i),cm),
    status:(j,id,rate,turns)=>{
      const success=inflictByActor(data,game,b,i,j,[id,rate],cm,true,true);
      if(success&&b.enemies[j].statuses[id])b.enemies[j].statuses[id].turns=enemyStatusDuration(id,b.enemies[j].boss,CONTROL_KINDS.has(data.statusEffects.get(id)?.kind),turns);
      return success;
    },
  });
  if(garden?.target)applyGardenSkill(game,b,i,s,target,action,cm,{
    passives:passiveRules(data,m),
    eligible:j=>game.party[j].hp>0 && !isPetrified(b,j),
    enemyEligible:j=>enemyCanAct(b.enemies[j]),
    grant:(j,key,state)=>grantMasterEffect(b,j,key,state),
    mag:()=>battleStats(data,game,b,i).mag,
    healing:power=>scaledDirectHealing(data,game,b,i,s,power,cm),
    heal:(j,amount)=>{const healed=healAlly(data,game,b,j,receivedSpellHealing(data,b,game.party[j],garden.meal ? receivedMealHealing(data,game.party[j],amount) : amount));
      a.advancedAction.disciplineHeal=(a.advancedAction.disciplineHeal??0)+healed;return healed;},
    status:(j,id,rate,turns)=>applyAttackStatuses(data,game,b,i,j,{st:[id,rate],status_turns:turns,f2:no},cm,true),
    roll:(j,rate)=>chance(b,enemyStatusChance(data,b.enemies[j],b.round,'statdown',rate*cm)),
  });
  if (e.master) applyMasterSkillRules(data, game, b, i, s, target, cm, action);
  consumeTacticsHeal(b,i,s);
  runIndustry(data,game,b,i,s,target,cm,action,allies,spentMp,industryAfterPay);
  applyRefreshArcana(data,game,b,i,s,target,cm,allies);
  if (e.rules?.heal_ally_after_attack) {
    const t=game.party.map((member,index)=>({member,index}))
      .filter(({member,index})=>member.hp>0&&!isPetrified(b,index)&&!b.allies[index].statuses.curse)
      .sort((left,right)=>left.member.hp/maxHp(data,left.member)-right.member.hp/maxHp(data,right.member))[0]?.index;
    if (t!=null) {
      const amount=scaledDirectHealing(data,game,b,i,s,e.rules.heal_ally_after_attack,cm);
      const healed=healAlly(data,game,b,t,receivedSpellHealing(data,b,game.party[t],amount));
      a.advancedAction.disciplineHeal=healed;
      if(healed)log(b,`${game.party[t].name}のHPが ${healed} 回復`);
    }
  }
  if (e.rules?.discipline_party_barrier)
    for (const t of allies()) grantProtection(data,game,b,i,t,s,{stat:'res',...e.rules.discipline_party_barrier},battleStats(data,game,b,i),cm);
  if (e.jump_landing) {
    const rate=ruleNumber(data,m,'landing_heal');
    if (rate>0) healAlly(data,game,b,i,maxHp(data,m)*rate);
    if (e.rules?.discipline_landing_cut) grantMasterEffect(b,i,s.id,{
      values:{cut:e.rules.discipline_landing_cut.rate},remaining:e.rules.discipline_landing_cut.turns});
  }
  if(a.advancedAction.stagecraftOutcome){
    const ps=passiveRules(data,m), outcome=a.advancedAction.stagecraftOutcome;
    if(outcome.won){
      const rate=stagecraftValue(ps,'winMomentum');
      if(rate)a.stagecraftMomentum=rate;
    }else{
      const rate=stagecraftValue(ps,'failureMp'), maximum=maxMp(data,m);
      if(rate)deliverBattleMp(b,{kind:'generation',recipient:m,maximum,request:Math.ceil(maximum*rate)});
    }
  }
  if(e.rules?.ticket_heal)a.comebackTickets=Math.max(0,(a.comebackTickets??0)-1);
  if(e.rules?.gamble){
    if(a.advancedAction.gambleFailed){
      if(e.rules.ultimate_ticket)a.comebackTickets=Math.min(2,(a.comebackTickets??0)+1);
      const rate=ruleNumber(data,m,'gamble_miss_heal');
      if(rate&&m.hp>0)healAlly(data,game,b,i,maxHp(data,m)*rate);
    }
    if(a.advancedAction.gambleWon){
      const rate=ruleNumber(data,m,'gamble_win_crit');
      if(rate)a.winCrit={rate,remaining:2,grantedClock:b.actionClock};
    }
  }
  recordPreparation(b,i,s,preparationBefore);
  if (e.rules?.move_blessing) {
    const blessing = ownedBlessing(b,i,action.sourceTarget);
    const moved = { ...blessing, shield: Math.min(blessing.shield,masterShieldRoom(data,game,b,target,'blessing')), grantedClock:b.actionClock };
    delete b.allies[action.sourceTarget].masterEffects.blessing;
    delete b.allies[target].masterEffects.blessing;
    if (moved.shield>0) b.allies[target].masterEffects.blessing=moved;
    log(b, `${game.party[target].name}へ加護を移した`);
  }
  if (supportBefore) {
    const after=supportSnapshot(data,game,b);
    a.advancedAction.effectiveSupport=supportImproved(supportBefore,after);
    recordSelfSupport(b,i,supportBefore,after,s);
  }
}

// ---------------- 基本職の構造化された追加効果 ----------------
// 時間の更新だけを支援の成功として数えず、実際の改善を比較する。
function supportSnapshot(data, game, b) {
  return game.party.map((member, index) => {
    const ally = b.allies[index], stats = battleStats(data, game, b, index);
    const effects = Object.values(ally.masterEffects ?? {});
    return { hp: member.hp, statuses: Object.keys(ally.statuses),
      shield: effects.reduce((sum,effect)=>sum+Math.max(0,effect.shield??0),0) + Math.max(0,ally.buffs.barrier?.[0]??0),
      regeneration: effects.reduce((sum,effect)=>sum+(effect.regen?.amount??0),0),
      values: [...playerAbilityKeys(data, b).map(key=>stats[key]), stats.crit, stats.evasion,
        ...b.enemies.map((enemy,target)=>enemy.hp>0 && ally.distance?.remaining>0 && ally.distance.target===target ? ally.distance.evasion : 0),
        ...['cut','pcut','mcut'].map(key=>masterBuff(data,game,b,index,key)+bval(ally.buffs,key)+bval(b.partyBuffs,key))],
      statusChances: [...data.statusEffects.keys()].map(id=>allyStatusChance(data,game,b,index,id,1,stats)) };
  });
}
function supportImproved(before, after) {
  return after.some((next,index)=>{
    const old=before[index];
    return next.hp>old.hp || next.shield>old.shield || next.regeneration>old.regeneration
      || old.statuses.some(id=>!next.statuses.includes(id))
      || next.values.some((value,i)=>value>old.values[i]+1e-8)
      || next.statusChances.some((chance,i)=>chance<old.statusChances[i]-1e-8);
  });
}
function magicProtectionBase(data, game, b, actor) {
  const member = game.party[actor];
  return battleStats(data, game, b, actor).mag + spellPower(data, member);
}
function cureWithKagura(data, game, b, actor) {
  // 慈愛と大祓は通常の神楽の上書き枠とは別に持続する。
  const active = b.allies.some((ally, i) => game.party[i].hp > 0 &&
    Object.values(ally.masterEffects).some(effect => effect.source === actor && effect.remaining > 0 &&
      (effect.supportKagura || ['V2-shrine_maiden-A11', 'V2-shrine_maiden-U01'].includes(effect.skillId))));
  if (!active) return;
  let best;
  for (const [target, ally] of b.allies.entries()) {
    if (game.party[target].hp <= 0 || ally.statuses.petrify) continue;
    for (const id of Object.keys(ally.statuses)) {
      if (!isGeneralAilment(id)) continue;
      const priority = STATUS_URGENCY[id] ?? 0;
      if (!best || priority > best.priority) best = {target, id, priority};
    }
  }
  if (best) masterCure(data, game, b, actor, best.target, [best.id], 1, 1);
}
function masterCure(data, game, b, actor, target, ids, cm, limit = Infinity) {
  const before = Object.keys(b.allies[target].statuses).length;
  cureAlly(data, game, b, target, status => ids.includes(status.id) && chance(b, cm), limit);
  if (Object.keys(b.allies[target].statuses).length < before) {
    const rate = ruleNumber(data, game.party[actor], 'cure_heal_frac');
    if (rate) healAlly(data, game, b, target, maxHp(data, game.party[target]) * rate);
  }
}
function masterInspect(data, game, b, target, count) {
  const enemy = b.enemies[target];
  if (!enemy) return;
  const known = new Set(enemyAffinityDiscovery(game,enemy)?.elements ?? []);
  const candidates = [...new Set([...(enemy.strongWeak ?? []), ...(enemy.weak ?? []), ...(enemy.resist ?? []), ...(enemy.immune ?? []), ...data.elements.keys()])]
    .filter(id => !known.has(id));
  const selected = candidates.slice(0, Math.max(0, count));
  learnMonsterElements(game, enemy, selected);
  learnMonsterHp(game, enemy);
  log(b, `${enemy.name}のHP：${enemy.hp}/${enemy.maxHp}`);
  log(b, selected.length ? `${enemy.name}の${selected.map(id => data.elements.get(id)?.name ?? id).join('・')}相性を見極めた` : '調査済みの相性に新しい情報はなかった');
}
/** 盗めた品物。レア素材を持つ敵からは data の割合でレア素材、それ以外は通常素材。 */
export function stealableIds(data, enemy) {
  if (enemy?.bountyUniqueMaterial||!specialStealable(enemy)) return [];
  if (enemy && Object.hasOwn(enemy, 'dropRefreshStealMaterial')) {
    return enemy.dropRefreshStealMaterial ? [enemy.dropRefreshStealMaterial] : [];
  }
  if (enemy && Object.hasOwn(enemy, 'map1Essence')) return enemy.map1Essence ? [enemy.map1Essence] : [];
  return monsterStealIds(data, data.monsters.get(enemy?.monsterId), activeRewardProfile(enemy));
}
export function stolenItem(data, b, enemy) {
  const ids = stealableIds(data, enemy);
  const commonId = enemy.dropRefreshStealMaterial ?? enemy.map1Essence ?? data.monsters.get(enemy.monsterId)?.materialCommon;
  const common = ids.includes(commonId) ? commonId : null;
  const rare = ids.find(id => id !== common) ?? null;
  if (rare && (!common || chance(b, Math.max(0, Math.min(1, Number(data.balance.loot?.steal_rare_share ?? 0)))))) return rare;
  return common;
}
function masterSteal(data, game, b, actor, target, rule, cm) {
  const enemy = b.enemies[target];
  if (!enemy || enemy.stolen) { log(b, 'すでに盗んでいる'); return; }
  if (!stealableIds(data, enemy).length) { log(b, '盗める物を持っていない'); return; }
  const rate = Math.min(data.basicJobRules?.caps?.status_rate ?? .95, rule.rate + ruleNumber(data, game.party[actor], 'steal_rate'));
  if (!chance(b, rate * cm)) { log(b, '盗めなかった'); return; }
  const id = stolenItem(data, b, enemy);
  enemy.stolen = true;
  (b.stolen ??= []).push(id);
  log(b, `${data.materials.get(id).name}を盗んだ`);
  for (const passive of passiveRules(data, game.party[actor])) if (passive.steal_success_buff) {
    const { turns, ...values } = passive.steal_success_buff;
    grantMasterEffect(b, actor, passive.skill.id, { values, remaining: turns });
  }
}
export function masterCleanseEnemy(enemy, count) {
  const keys = Object.keys(enemy?.buffs ?? {}).filter(key => !key.startsWith('permanent:'))
    .sort((left, right) => enemy.buffs[right][1] - enemy.buffs[left][1] || left.localeCompare(right));
  for (const key of keys.slice(0, count)) delete enemy.buffs[key];
  return Math.min(count, keys.length);
}
function applyMasterAttackAfter(data, game, b, actor, target, skill, cm, result) {
  applyMysticAttackAfter(data, game, b, actor, target, skill, cm, result);
  const rules = skill?.effect?.rules;
  if (!skill?.effect.master || !rules || !b.enemies[target]) return;
  const enemy = b.enemies[target];
  if (rules.legendFirst?.drain && result.landed && result.dealt>0)
    healAlly(data,game,b,actor,result.dealt*rules.legendFirst.drain);
  if (rules.cleanse_defense && result.landed) {
    const keys = Object.entries(enemy.buffs ?? {}).map(([key,state],index)=>({key,state,index}))
      .filter(({key,state})=>['def','pcut','cut'].includes(key) && Array.isArray(state) && state[0] > 0 && state[1] > 0)
      .sort((a,c)=>a.state[1]-c.state[1] || a.index-c.index).slice(0,rules.cleanse_defense.count);
    for (const {key} of keys) delete enemy.buffs[key];
    if (keys.length) log(b, `${enemy.name}の防御強化を崩した`);
  }
  if (rules.cleanse_buffs && (!rules.cleanse_buffs.requires_damage || result.landed && result.damage > 0)) {
    const n = masterCleanseEnemy(enemy, rules.cleanse_buffs.count);
    if(n&&f2(skill)==='V2-pirate-A07')b.allies[actor].f2Boost=true;
    if(!n&&f2(skill)==='V2-pirate-A07'&&b.round===1&&result.landed)enemy.flagOpening={owner:actor,until:b.round+1};
    if(n&&f2(skill)==='V2-paladin-A04'&&b.allies[actor].masterEffects.blessing?.shield)healAlly(data,game,b,actor,maxHp(data,game.party[actor])*.05);
    if (n) log(b, `${enemy.name}の強化を解除した`);
  }
  if (rules.remove_attack_buffs && result.landed && result.damage > 0) {
    const keys=Object.entries(enemy.buffs??{}).map(([key,state],index)=>({key,state,index}))
      .filter(({key,state})=>['str','spd','crt'].includes(key) && Array.isArray(state) && state[0]>0 && state[1]>0)
      .sort((a,c)=>a.state[1]-c.state[1]||a.index-c.index).slice(0,rules.remove_attack_buffs);
    for(const {key} of keys)delete enemy.buffs[key];
    if(keys.length)log(b,`${enemy.name}の攻撃強化を解除した`);
  }
  if (!result.landed || result.damage <= 0) return;
  if (rules.steal) masterSteal(data, game, b, actor, target, rules.steal, cm);
  if (enemy.hp <= 0) return;
  if (rules.take_enemy_buff) {
    const stolen = Object.entries(enemy.buffs ?? {}).find(([key, value]) => !key.startsWith('permanent:')
      && Array.isArray(value) && value[0] > 0 && value[1] > 0);
    if (stolen) {
      const [key, [value, turns]] = stolen;
      delete enemy.buffs[key];
      grantMasterEffect(b, actor, `${skill.id}:stolen`, { values: { [key]: value }, remaining: turns });
      log(b, `${enemy.name}の強化を奪った`);
    }
  }
  if(rules.garden?.beastFear && gardenBeast(b.allies[actor])) {
    const fear=rules.garden.beastFear;
    applyAttackStatuses(data,game,b,actor,target,{st:['fear',fear.rate],status_turns:fear.turns},cm);
  }
  let after = rules.attack_after;
  if(after?.requiresBeast&&!gardenBeast(b.allies[actor]))after=undefined;
  const n=f2(skill),who=b.allies[actor];
  if(n==='V2-pirate-A04'&&b.round<=1)after={...after,rate:.90};
  if(n==='V2-pirate-A05'&&b.round<=1)after={...after,rate:1};
  if(n==='V2-knight-A07'&&who.masterCover)after={...after,rate:after.rate+.10};
  if(n==='V2-monk-A06'&&who.f2Weapon&&who.f2Weapon!==skill.id&&who.lastWeaponTarget===target)after={...after,debuff:{...after.debuff,spd:.10}};
  if(after&&enemy.flagOpening?.until>=b.round&&enemy.flagOpening.owner!==actor){
    after={...after,rate:Math.min(1,after.rate+.10)};delete enemy.flagOpening;
  }
  if (after && chance(b, enemyStatusChance(data, enemy, b.round, 'statdown', after.rate * cm))) {
    if(n==='V2-dark_knight-A07')healAlly(data,game,b,actor,maxHp(data,game.party[actor])*.05);
    for (const [key, value] of Object.entries(after.debuff ?? {})) {
      // 技能ごとに保持して異なる防御崩しは共通上限内で合算する。
      enemy.masterDebuffs ??= {};
      putMasterDebuff(b,enemy,skill.id,`${skill.id}:${key}`,key,value,after.turns);
      if(n==='V2-alchemist-A09'&&enemy.masterDebuffs[skill.id+':'+key])enemy.masterDebuffs[skill.id+':'+key].f2Reaction=true;
    }
    log(b, `${enemy.name}の能力を崩した`);
  }
}
function applyMasterSkillRules(data, game, b, actor, skill, target, cm, action = {}) {
  const member = game.party[actor], ally = b.allies[actor], effect = skill.effect, rules = effect.rules ?? {};
  const living = game.party.map((m, i) => i).filter(i => game.party[i].hp > 0 && !isPetrified(b, i));
  if (rules.soul_bounty_mark && b.enemies[target]?.hp>0)
    ally.soulMark={target,turns:rules.soul_bounty_mark};
  if (rules.soul_bounty_party_accuracy && b.enemies[ally.soulMark?.target]?.hp>0)
    for (const t of living) grantMasterEffect(b,t,skill.id,{source:actor,soulAccuracy:{target:ally.soulMark.target,
      rate:rules.soul_bounty_party_accuracy.rate*cm},remaining:rules.soul_bounty_party_accuracy.turns});
  if (rules.soul_aim) ally.soulAim=1+(rules.soul_aim-1)*cm;
  if (rules.soul_self_poison && !ally.statuses.toxic) {
    const old=ally.statuses.poison;
    ally.statuses.poison={turns:Math.max(4,old?.turns??0),n:1,potency:1,actor};
    log(b,member.name+'は苦行で自ら毒を受けた');
  }
  if (rules.soul_ghost) ally.soulGhost={turns:rules.soul_ghost.turns,clock:b.actionClock,
    rate:rules.soul_ghost.bonus*cm};
  const order=rules.tactics_order;
  const previewEffect=(who,key,value,remaining=1,untilDirect=true)=>grantMasterEffect(b,who,`${skill.id}:${key}`,{
    [key]:value,remaining,untilDirect,source:actor});
  if (rules.tactics_designate && b.enemies[target]?.hp>0) {
    const r=rules.tactics_designate;
    ally.tacticsTarget={target,turns:r.turns,targetOpportunities:Boolean(r.taunt),
      damage:(r.damage??0)*cm,cut:(r.cut??0)*cm,clock:b.actionClock};
    if (r.taunt) inflictByActor(data,game,b,actor,target,['taunt',r.taunt],cm,true,true);
  }
  if (rules.tactics_target_edges && ally.tacticsTarget)
    Object.assign(ally.tacticsTarget,{edge:rules.tactics_target_edges.rate*cm,
      edgeTurns:rules.tactics_target_edges.turns,edgeClock:b.actionClock});
  if (rules.tactics_evasion_counter) previewEffect(actor,'tacticsEvadeCounter',rules.tactics_evasion_counter*cm,3,false);
  if (rules.tactics_shield_counter) {
    ally.masterCounter={f2Guard:true,m:rules.tactics_shield_counter*cm,direct:true,once:true,untilHit:true};
    delete ally.masterCounterUsed;
  }
  if (rules.tactics_aim) previewEffect(actor,'tacticsAim',rules.tactics_aim*cm);
  if (rules.tactics_status_crit) previewEffect(actor,'tacticsStatusCrit',rules.tactics_status_crit*cm);
  if (order) {
    const targets=skill.kind==='party_buff'?living:living.includes(target)?[target]:[];
    const boost=key=>ruleNumber(data,member,key);
    for (const t of targets) {
      const guard=order.type==='guard'||order.type==='partyGuard';
      const value=order.rate*cm*(1+boost('tactics_order_bonus')+boost('f2Order')+(guard?boost('tactics_guard_bonus'):0)
        +(b.allies[t].lastOpportunityRound!==b.round?boost('tactics_unacted_order_bonus'):0));
      const apply=(key,val)=>previewEffect(t,key,val,order.turns??1,!order.turns);
      if (order.type==='speed'||order.type==='ultimate') b.allies[t].tacticsNextSpeed=Math.max(b.allies[t].tacticsNextSpeed??0,
        order.type==='speed'?value:order.speed*cm);
      if (order.type==='damage') apply('tacticsDamage',value);
      if (order.type==='guard') apply('tacticsGuard',value);
      if (order.type==='exploit') apply('tacticsExploit',value);
      if (order.type==='decisive') apply('tacticsDecisive',value);
      if (order.type==='ultimate') apply('tacticsUltimate',value);
      if (['partyDamage','partyGuard','dex','mag'].includes(order.type))
        grantMasterEffect(b,t,skill.id,{values:{[{partyDamage:'support_dmg',partyGuard:'cut',dex:'dex',mag:'mag'}[order.type]]:value},
          remaining:order.turns,source:actor});
    }
  }
  const targets = skill.kind === 'party_buff' || effect.tgt === 'all' ? living : skill.kind === 'self_buff' ? [actor]
    : ['ally_buff', 'heal', 'cure', 'mp_give'].includes(skill.kind) ? [living.includes(target) ? target : actor] : [];
  const song = songSkill(skill);
  const passives = passiveRules(data, member);
  const songCount = new Set(Object.values(ally.masterEffects ?? {}).filter(e => e.song && e.skillId !== skill.id).map(e => e.skillId)).size;
  let support = 1, songMagicSupport = 0;
  if (song) {
    support += passives.reduce((sum, p) => sum + (p.instrument?.song ?? 0) + (p.song_power ?? 0) + (p.song_combo && songCount >= p.song_combo.count ? p.song_combo.rate : 0), 0);
    const formula = data.basicJobRules?.song_support ?? {};
    const mag = battleStats(data, game, b, actor).mag;
    songMagicSupport = (formula.mag_scale ?? .2) * mag / (mag + (formula.mag_divisor ?? 100));
    support += songMagicSupport;
  }
  if (skill.kind === 'party_buff') support *= (weaponTraits(data, member.equip?.weapon, b).party_buff_mul ?? 1)
    * (1 + Math.min(.5, battleAffix(data,member, 'PARTY_BUFF_POWER') / 100));
  const duration = (effect.turns ?? rules.regen?.turns ?? 1) + (song ? ruleNumber(data, member, 'song_extend') : 0);
  if (Object.keys(effect.buff ?? {}).length || rules.regen || rules.mp_save) for (const t of targets) {
    const values = Object.fromEntries(Object.entries(effect.buff ?? {}).map(([key, value]) => [key, value * support * cm]));
    const regen = rules.regen;
    const healBonus = 1 + (memberMods(data, member).healp ?? 0) + battleAffix(data,member, 'HEAL_POWER') / 100;
    let amount = 0;
    if (regen) {
      if (!regen.frac && usesMndHealing(data,b))
        amount = modernHealingStrength(data,game,b,actor,skill) * regen.m * (support-songMagicSupport) * cm;
      else
        amount = (regen.frac ? maxHp(data,game.party[t])*regen.frac : magicProtectionBase(data,game,b,actor)*regen.m) * support * cm * healBonus*stoneHealFactor(b,actor,skill);
    }
    grantMasterEffect(b, t, skill.id, { values, f2:f2(skill)??null, source: actor, skillId: skill.id, song, remaining: duration, ...(rules.calm_removable?{calmRemovable:true}:{}),
      ...(regen ? { regen: { amount, trigger: regen.trigger } } : {}), ...(rules.mp_save ? { mpSave: rules.mp_save } : {}) });
  }
  // Explicit authoring contract: after a valid attack action, once on the
  // user, independent of how many targets/hits connected. Shares the existing
  // buff stack, action-clock and save representation.
  const attackSelf = rules.attack_self_buff;
  if (attackSelf && skill.kind === 'attack' && member.hp > 0 && !isPetrified(b, actor)) {
    const entries = Object.entries(attackSelf.values ?? {});
    const supported = [...playerAbilityKeys(data, b), ...(playerSupport(b)?['eva','crt','hit']:[])];
    if (entries.length && entries.every(([key, value]) => supported.includes(key)
        && Number.isFinite(value) && value > 0)
        && Number.isSafeInteger(attackSelf.turns) && attackSelf.turns > 0) {
      grantMasterEffect(b, actor, `${skill.id}:attack-self`, {
        values:Object.fromEntries(entries.map(([key, value]) => [key, value * cm])),
        remaining:attackSelf.turns, source:actor, skillId:skill.id,
      });
    }
  }
  if (rules.cover && (rules.cover.target !== 'selected' || target !== actor)) { const key=rules.cover.target==='all'?'masterUltimateCover':'masterCover'; ally[key]={...rules.cover,targetIndex:target,remaining:rules.cover.turns,grantedClock:b.actionClock}; }
  if (rules.next_direct_cut) grantMasterEffect(b,actor,skill.id,{values:{cut:rules.next_direct_cut*cm},remaining:1,expire:'start',consumeDirect:true,skillId:skill.id});
  if (rules.counter) ally.masterCounter = { ...rules.counter, ...(rules.counter.direct?{m:rules.counter.m*cm}:{}), remaining: rules.counter.turns, grantedClock: b.actionClock, skillId: skill.id,
    ...(rules.counter.targeted ? {target} : {}) };
  if (rules.status_resist) for (const t of targets.length ? targets : [actor]) grantMasterEffect(b, t, skill.id, { statusResist: {...rules.status_resist}, remaining: rules.status_resist.turns });
  if (rules.next_mp_save) grantMasterEffect(b, actor, `${skill.id}:mp`, { nextMpSave: rules.next_mp_save, remaining: rules.next_mp_save.turns });
  if (rules.next_damage) {
    // 自発攻撃限定の準備は正答係数も他の準備効果と同じように反映する。
    const nextDamage = rules.next_damage.voluntaryOnly
      ? {...rules.next_damage, rate: rules.next_damage.rate * cm} : rules.next_damage;
    grantMasterEffect(b, actor, `${skill.id}:damage`, { nextDamage, remaining: nextDamage.turns });
  }
  if (rules.inspect && chance(b, cm)) masterInspect(data, game, b, target, rules.inspect.count);
  if (rules.steal && skill.kind === 'utility') masterSteal(data, game, b, actor, target, rules.steal, cm);
  if (rules.party_target_damage && b.enemies[target] && chance(b, cm)) {
    const rule = rules.party_target_damage;
    b.enemies[target].masterMarks ??= {};
    b.enemies[target].masterMarks[skill.id] = { rate: rule.rate, turns: rule.turns };
    masterInspect(data, game, b, target, rule.inspect ?? 1);
    log(b, `${b.enemies[target].name}への狩猟を解禁した`);
  }
  if (rules.trap && b.enemies[target]) {
    const trap = rules.trap;
    const selected=[target,...livingEnemies(b).filter(t=>t!==target)].slice(0,trap.targets??1);
    for(const target of selected){
    b.masterTraps=(b.masterTraps??[]).filter(t=>t.actor!==actor||t.target!==target);
    while(b.masterTraps.filter(t=>t.actor===actor).length >= trap.limit_total) b.masterTraps.splice(b.masterTraps.findIndex(t=>t.actor===actor),1);
    const traps = b.masterTraps;
    const own = traps.filter(x => x.actor === actor);
    if (own.filter(x => x.target === target).length >= (trap.limit_per_target ?? 1) || own.length >= (trap.limit_total ?? 2)) log(b, 'これ以上は罠を設置できない');
    else {
      traps.push({ actor, target, cm, skill: { ...skill, kind: 'attack', elements: [trap.element], effect: { ...effect, rules: { no_weapon_power: true }, tags: ['trap'], base: trap.base ?? 'phys', m: trap.m, element: trap.element, st: trap.st, status_turns: trap.status_turns, hits: [1] } } });
      log(b, `${b.enemies[target].name}へ罠を仕掛けた`);
    }}
  }
  if (rules.shield) for (const t of targets) {
    const value = receivedShieldAmount(data,game,b,t,skill.id,generatedShieldAmount(data,b,member,magicProtectionBase(data, game, b, actor) * rules.shield.m * cm));
    if (!value) continue;
    grantMasterEffect(b, t, skill.id, { values: {}, shield: value, remaining: rules.shield.turns, source: actor });
    log(b, `${game.party[t].name}へ防護を付与した`);
  }
  if (rules.blessing) for (const t of targets) {
    grantBlessing(data,game,b,actor,t,skill,battleStats(data,game,b,actor),cm);
    log(b, `${game.party[t].name}へ加護を付与した`);
  }
  if (rules.next_hp_cost) grantMasterEffect(b,actor,skill.id,{nextHpCost:rules.next_hp_cost,remaining:rules.next_hp_cost.turns});
  if (rules.calm) {
    const previous=ally.anger??0;
    ally.anger=0;
    delete ally.masterEffects[rules.calm.remove];
    if (previous>0) healAlly(data,game,b,actor,Math.floor(maxHp(data,member)*rules.calm.heal*cm));
  }
  if (rules.refresh_calm) {
    ally.anger=0;
    for(const [key,effect] of Object.entries(ally.masterEffects))if(effect.calmRemovable)delete ally.masterEffects[key];
  }
  if (rules.after_lifesteal) grantMasterEffect(b,actor,skill.id,{lifesteal:rules.after_lifesteal.rate,remaining:rules.after_lifesteal.turns});
  if (rules.after_weapon_buff) grantMasterEffect(b,actor,skill.id,{weaponDamage:rules.after_weapon_buff.damage*cm,
    values:rules.after_weapon_buff.values
      ? Object.fromEntries(Object.entries(rules.after_weapon_buff.values).map(([k,v])=>[k,v*cm]))
      : {cut:-rules.after_weapon_buff.received*cm},remaining:rules.after_weapon_buff.turns});
  if (rules.revive && skill.kind !== 'revive') {
    const dead = game.party.map((m, i) => i).filter(i => game.party[i].hp <= 0 && !isPetrified(b, i));
    const selected = dead.includes(target) ? target : dead[0];
    if (selected != null) {
      game.party[selected].hp = Math.max(1, Math.floor(maxHp(data, game.party[selected]) * rules.revive.frac * cm));
      recordRecovery(b, 'ally', selected, game.party[selected].hp);
      log(b, `${game.party[selected].name}が起き上がった`);
    }
  }
  if (rules.steal_buffs) {
    const count = b.enemies.reduce((sum, enemy) => sum + (enemy.hp > 0 ? masterCleanseEnemy(enemy, rules.steal_buffs.count) : 0), 0);
    if (count) for (const t of living) grantMasterEffect(b, t, `${skill.id}:mp`, { nextMpSave: { tag: 'active', rate: rules.steal_buffs.next_mp_save }, remaining: effect.turns ?? 2 });
    if (count) log(b, '敵の強化を奪い、味方の次の技能を支えた');
  }
  if (rules.encourage && living.includes(target)) {
    masterCure(data, game, b, actor, target, encourageCureIds, cm);
    grantMasterEffect(b, target, skill.id, {
      nextDamage: { direct: true, rate: rules.encourage.rate * cm }, remaining: rules.encourage.turns,
    });
  }
  if (rules.song_end?.heal) {
    const owned = b.allies.flatMap((_, t) => ownedSongs(b, actor, t)).sort(([, a], [, c]) => a.grantedClock - c.grantedClock);
    const songId = action.songId??owned[0]?.[1].skillId;
    if (songId) {
      for (const unit of b.allies) for (const [key, applied] of Object.entries(unit.masterEffects ?? {})) {
        if (applied.song && applied.source === actor && applied.skillId === songId) delete unit.masterEffects[key];
      }
      ally.advancedAction.endedSong=songId;
      const amount=scaledDirectHealing(data, game, b, actor, skill, rules.song_end.heal, cm);
      for(const t of living)basicJobHealing(data,game,b,actor,t,amount);
      applySongFinale(data, game, b, actor, (t, hp) => healAlly(data, game, b, t, hp));
    }
  } else if (rules.song_end) for (const t of living) {
    const owned = ownedSongs(b, actor, t).sort(([, a], [, c]) => a.remaining - c.remaining || a.grantedClock - c.grantedClock);
    if (!owned.length) continue;
    for (const [key] of owned.slice(0, rules.song_end.max_songs ?? owned.length)) delete b.allies[t].masterEffects[key];
    grantMasterEffect(b, t, `${skill.id}:mp`, { nextMpSave: { tag: 'active', rate: rules.song_end.next_mp_save }, remaining: rules.song_end.turns });
  }
  applyTacticalRules(data, game, b, actor, skill, target, cm, action, battleStats(data, game, b, actor));
  applySpecialistRules(data,game,b,actor,skill,target,cm);
  applyPursuitJumpRules(data,game,b,actor,skill,target,cm,action);
  applyFirearmSeaArcaneRules(data,game,b,actor,skill,cm,living);
  applyArcaneSkillRules(data,game,b,actor,skill,target,cm,action,living);
  applyCompanionSkillRules(data,game,b,actor,skill,target,cm,action,living);
  applyCommandSkillRules(data,game,b,actor,skill,target,cm,action,living);
  applyMysticSkillRules(data,game,b,actor,skill,target,cm,living);
}
function grantOrder(b,target,type,rate,owner,extra={}){
  b.allies[target].strategistOrder={type,rate,source:owner,remaining:2,grantedClock:b.actionClock,...extra};
}
function putDecoy(data,game,b,owner,target,mult){
  const member=game.party[owner],stats=battleStats(data,game,b,owner);
  const base=Math.floor(10+.5*member.lv+stats.res);
  const maximum=Math.max(1,Math.min(Math.floor(maxHp(data,game.party[target])*.25),
    Math.floor(base*mult*(1+ruleNumber(data,member,'decoy_hp')))));
  b.allies[owner].decoy={target,hp:maximum,maxHp:maximum,remaining:2,uses:2,placedClock:b.actionClock};
}
function applyCommandSkillRules(data,game,b,actor,skill,target,cm,action,living){
  const rule=skill.effect.rules??{},ally=b.allies[actor],member=game.party[actor];
  if(skill.job==='strategist'){
    if(rule.order){const order=rule.order;
      grantOrder(b,target,order.type,Math.min(.70,(order.rate+(order.type==='guard'
        ?ruleNumber(data,member,'order_guard_bonus'):ruleNumber(data,member,'order_damage_bonus')))*cm),actor,
        {enemy:order.enemy?action.secondaryTarget:null,mpSave:order.mpSave??0});}
    if(rule.orders_party)for(const t of action.targets??[])grantOrder(b,t,'damage',
      (rule.orders_party.rate+ruleNumber(data,member,'order_damage_bonus'))*cm,actor);
    if(rule.order_speed){const queued=b.queue.find(u=>u.side==='ally'&&u.i===target);
      if(queued){queued.spd=(queued.spd??battleStats(data,game,b,target).spd)*(1+rule.order_speed*cm);
        b.queue=b.queue.map((u,j)=>({...u,queueIndex:j})).sort((x,y)=>(y.spd??0)-(x.spd??0)||x.queueIndex-y.queueIndex)
          .map(({queueIndex,...u})=>u);}}
    if(rule.order_front){const index=b.queue.findIndex(u=>u.side==='ally'&&u.i===target);
      if(index>=0)b.queue.unshift(...b.queue.splice(index,1));ally.orderFrontRound=b.round;}
    if(rule.analyze_accuracy)for(const t of living)(b.allies[t].analysisMarks??={})[target]={rate:rule.analyze_accuracy*cm,
      remaining:2,grantedClock:b.actionClock};
    if(rule.orders_ultimate)for(const t of living)b.allies[t].strategistUltimate={damage:rule.orders_ultimate.damage*cm,
      guard:rule.orders_ultimate.guard*cm,remaining:2,grantedClock:b.actionClock};
  }
  if(skill.job==='jester'){
    if(rule.decoy)putDecoy(data,game,b,actor,target,rule.decoy.m*cm);
    if(rule.decoy_move&&ally.decoy){ally.decoy.target=target;ally.decoy.maxHp=Math.min(ally.decoy.maxHp,
      Math.max(1,Math.floor(maxHp(data,game.party[target])*.25)));
      ally.decoy.hp=Math.min(ally.decoy.hp,ally.decoy.maxHp);}
    if(rule.decoy_repair&&ally.decoy){ally.decoy.hp=Math.min(ally.decoy.maxHp,ally.decoy.hp+Math.floor(ally.decoy.maxHp*rule.decoy_repair*cm));
      ally.decoyRepaired=true;}
    if(rule.smoke_evasion)for(const t of living)grantMasterEffect(b,t,skill.id,{values:{eva:rule.smoke_evasion*cm},remaining:1,source:actor});
    if(rule.decoy_lure)b.enemies[target].decoyLure={owner:actor,rate:Math.min(.90,(rule.decoy_lure+
      ruleNumber(data,member,'lure_bonus'))*cm),remaining:1};
    if(rule.decoy_ultimate)putDecoy(data,game,b,actor,action.secondaryTarget,1.30*cm);
  }
  if(skill.job==='gambler'&&rule.insurance)ally.insurance={rate:rule.insurance,remaining:2,grantedClock:b.actionClock};
  if(skill.job==='gambler'&&rule.gambler_shield){
    const amount=receivedShieldAmount(data,game,b,actor,skill.id,generatedShieldAmount(data,b,member,(10+.5*member.lv+battleStats(data,game,b,actor).res)
      *rule.gambler_shield*cm));
    grantMasterEffect(b,actor,skill.id,{shield:amount,remaining:2,source:actor});
  }
}
// 追加19〜21職の一時資源。いずれも battle の JSON に含まれ、町には持ち越さない。
function mysticPassive(data, member, id) {
  return passiveRules(data, member).find(rule => rule.skill.id === id)?.mystic;
}
function mysticMagic(skill) {
  return skill?.kind === 'attack' && skill.effect?.base === 'mag'
    && !masterTags(skill).some(tag => ['reaction','trap','followup'].includes(tag));
}
function mysticSingleElement(skill) {
  return mysticMagic(skill) && !skill.effect.rules?.mystic?.elements?.length;
}
function clearMysticState(b, actor) {
  const ally = b.allies[actor];
  for (const key of ['soul','ghost','seals','lastPolarity','mysticNext','mysticDark','mysticGuard']) delete ally[key];
  for (const unit of b.allies) if (unit.masterEffects?.kagura?.source === actor) delete unit.masterEffects.kagura;
}
function mysticSkillBlock(b, actor, skill) {
  const r = skill.effect?.rules?.mystic;
  if (!r) return '';
  const a = b.allies[actor];
  if (r.requiresSoul && (a.soul ?? 0) < r.requiresSoul) return '魂が足りない';
  if (r.requiresSeal && (a.seals ?? 0) < r.requiresSeal) return '調和符が足りない';
  if (r.requiresGhost && (!a.ghost?.remaining || !a.ghost.charges)) return '亡霊がいない';
  return '';
}
function payMysticCosts(b, actor, skill) {
  const r = skill.effect?.rules?.mystic;
  if (!r) return;
  const a = b.allies[actor];
  const soul = r.consumeSoulUpTo ? Math.min(r.consumeSoulUpTo, a.soul ?? 0) : r.consumeSoul ?? 0;
  const seals = r.consumeSealUpTo ? Math.min(r.consumeSealUpTo, a.seals ?? 0) : r.consumeSeal ?? 0;
  a.soul = (a.soul ?? 0) - soul;
  a.seals = (a.seals ?? 0) - seals;
  a.advancedAction.soulSpent = soul;
  a.advancedAction.sealsSpent = seals;
  if (r.ghostChargeCost && a.ghost) {
    a.ghost.charges -= r.ghostChargeCost;
    if (!a.ghost.charges) delete a.ghost;
  }
}
function mysticDamageBonus(data, game, b, actor, skill, elements) {
  if (!mysticMagic(skill) || skill.isFinal) return 0;
  const a = b.allies[actor], member = game.party[actor];
  const element = skill.effect?.element;
  let bonus = 0;
  if (skill.id === 'necromancer_A06') bonus += mysticPassive(data, member, 'necromancer_P04')?.bonus ?? 0;
  if (mysticSingleElement(skill) && element === 'dark') bonus += a.mysticDark?.bonus ?? 0;
  if (mysticSingleElement(skill) && ['light','dark'].includes(element)) {
    bonus += a.mysticNext?.bonus ?? 0;
    if (a.lastPolarity && a.lastPolarity !== element) bonus += mysticPassive(data, member, 'onmyoji_P01')?.bonus ?? 0;
  }
  if (mysticSingleElement(skill) && elements.includes('light')) {
    bonus += Math.max(0, ...b.allies.map((unit, index) =>
      unit.masterEffects?.kagura?.source === index
        ? mysticPassive(data, game.party[index], 'shrine_maiden_P05')?.bonus ?? 0 : 0));
  }
  return bonus;
}
function mysticCut(data, game, b, target, magic, elements) {
  const a = b.allies[target], member = game.party[target];
  let cut = magic && a.ghost?.remaining ? mysticPassive(data, member, 'necromancer_P03')?.cut ?? 0 : 0;
  if (elements.some(id => ['light','dark'].includes(id))) cut += a.mysticGuard?.cut ?? 0;
  return cut;
}
function applyMysticAttackAfter(data, game, b, actor, target, skill, cm, result) {
  const r = skill?.effect?.rules?.mystic, dealt = result.dealt ?? result.damage;
  if (!result.landed || dealt <= 0) return;
  const a = b.allies[actor], member = game.party[actor], enemy = b.enemies[target];
  if (r?.grantSoul && !a.advancedAction?.soulGranted) {
    a.soul = Math.min(3, (a.soul ?? 0) + 1);
    a.advancedAction.soulGranted = true;
  }
  if (r?.drainRate) healAlly(data, game, b, actor, Math.min(dealt * r.drainRate, maxHp(data, member) * r.healCapMaxHp));
  if (r?.removeEnemyBuffs && enemy.hp > 0) masterCleanseEnemy(enemy, r.count);
  if (r?.statDebuff && enemy.hp > 0 && chance(b, enemyStatusChance(data, enemy, b.round, 'statdown', r.statDebuff.rate * cm))) {
    enemy.masterDebuffs ??= {};
    const key = skill.id + ':' + r.statDebuff.stat;
    const previous = enemy.masterDebuffs[key];
    if (!previous || previous.value <= r.statDebuff.value)
      enemy.masterDebuffs[key] = { stat:r.statDebuff.stat, value:r.statDebuff.value,
        turns:Math.max(previous?.turns ?? 0, r.statDebuff.turns ?? r.turns ?? 2) };
  }
  if ((member.job === 'onmyoji' || member.learned?.some(id=>id.startsWith('onmyoji_')))
    && mysticSingleElement(skill) && !skill.isFinal && ['light','dark'].includes(skill.effect.element)) {
    const element = skill.effect.element;
    const alternated = a.lastPolarity && a.lastPolarity !== element;
    if (alternated && !r?.noSameActionSealGain && !r?.noSealGain) a.seals = Math.min(2, (a.seals ?? 0) + 1);
    a.lastPolarity = element;
    if (alternated) {
      const guard = mysticPassive(data, member, 'onmyoji_P05');
      if (guard) a.mysticGuard = { cut:guard.cut, remaining:2, grantedClock:b.actionClock };
    }
  }
}
function mysticCureIds(data, b, target, rule) {
  const status = b.allies[target].statuses;
  return Object.keys(status).filter(id => mysticCureStatus(data, id, rule))
    .sort((left,right) => (status[left].turns ?? 0) - (status[right].turns ?? 0) || left.localeCompare(right));
}

function mysticCure(data, game, b, actor, target, rule, cm) {
  const status = b.allies[target].statuses;
  const removed = mysticCureIds(data, b, target, rule).slice(0, Math.max(1, Math.floor((rule.cureCount ?? rule.count ?? 1) * cm)));
  for (const id of removed) {
    delete status[id];
    game.party[target].persist = (game.party[target].persist ?? []).filter(value => value !== id);
    if (game.party[target].persistState) delete game.party[target].persistState[id];
  }
  if (removed.length && b.allies[actor].advancedAction) b.allies[actor].advancedAction.curedAlly = true;
  if (removed.length && !rule.preventNextStatus) {
    const healing = mysticPassive(data, game.party[actor], 'shrine_maiden_P01');
    if (healing) healAlly(data, game, b, target, maxHp(data, game.party[target]) * healing.bonus);
  }
  return removed.length;
}
function mysticShield(data, game, b, actor, target, rate, skillId, cm) {
  const member = game.party[actor], base = Math.floor(10 + .5 * member.lv + battleStats(data,game,b,actor).res);
  const amount = receivedShieldAmount(data,game,b,target,skillId,generatedShieldAmount(data,b,member,base*rate*cm));
  if (amount) grantMasterEffect(b,target,skillId,{shield:amount,remaining:2,source:actor});
}
function applyMysticSkillRules(data,game,b,actor,skill,target,cm,living) {
  const r = skill.effect.rules?.mystic;
  if (!r) return;
  const a = b.allies[actor], member = game.party[actor], effects = a.masterEffects;
  if (skill.id === 'necromancer_A02' || skill.id === 'necromancer_U01') {
    const ghost = r.afterGhost ?? { charges:r.ghostCharges, turns:r.turns };
    a.ghost = { charges:ghost.charges, remaining:ghost.turns, grantedClock:b.actionClock };
  }
  if (skill.id === 'necromancer_A07') {
    const enemy = b.enemies[target];
    if (enemy?.hp>0 && chance(b,enemyStatusChance(data,enemy,b.round,'statdown',r.statDebuff.rate*cm))) {
      enemy.masterDebuffs ??= {};
      enemy.masterDebuffs[skill.id] = {stat:'res',value:r.statDebuff.value,turns:r.turns};
    }
  }
  if (['necromancer_A08','onmyoji_A03','shrine_maiden_A07'].includes(skill.id)) {
    const bonus = skill.id === 'onmyoji_A03' ? mysticPassive(data,member,'onmyoji_P03')?.bonus ?? 0 : 0;
    mysticShield(data,game,b,actor,target,r.guard*(1+bonus),skill.id,cm);
  }
  if (skill.id === 'onmyoji_U01') for (const t of living) mysticShield(data,game,b,actor,t,
    r.shieldBaseRate+(a.advancedAction?.sealsSpent??0)*r.bonusPerSeal,skill.id,cm);
  if (skill.id === 'onmyoji_A07') a.mysticNext = {bonus:r.bonus*cm,remaining:r.turns,grantedClock:b.actionClock};
  if (['onmyoji_A08','shrine_maiden_A02'].includes(skill.id)) mysticCure(data,game,b,actor,target,r,cm);
  if (skill.id === 'shrine_maiden_A06' || skill.id === 'shrine_maiden_U01')
    for (const t of living) mysticCure(data,game,b,actor,t,
      skill.id === 'shrine_maiden_A06' ? {...r,count:r.cureCount} : r,cm);
  if (r.kagura) {
    for (const unit of b.allies) delete unit.masterEffects?.kagura;
    const mastery = mysticPassive(data,member,'shrine_maiden_P03');
    const rate = (r.rate ?? r.regen ?? r.cut ?? 0) *
      (mastery && ['regeneration','protection'].includes(r.kagura) ? 1+mastery.bonus : 1)*cm;
    for (const t of living) grantMasterEffect(b,t,'kagura',{
      source:actor,skillId:skill.id,kaguraKind:r.kagura,remaining:r.turns,
      ...(r.kagura === 'prevention' ? {statusResist:{multiplicative:true,statuses:r.statuses,rate}} : {}),
      ...(r.kagura === 'regeneration' ? {regen:{amount:maxHp(data,game.party[t])*rate,trigger:'end'}} : {}),
      ...(r.kagura === 'protection' ? {values:{cut:rate}} : {}),
    });
  }
  if (skill.id === 'shrine_maiden_A09') for (const t of living.filter(t=>t!==actor)) {
    const targetMember=game.party[t];
    deliverBattleMp(b,{kind:'generation',recipient:targetMember,maximum:maxMp(data,targetMember),
      request:Math.max(0,shrineOfferingRecovery(data,targetMember,r))});
  }
  if (skill.id === 'shrine_maiden_U01') for (const t of living)
    grantMasterEffect(b,t,skill.id,{source:actor,remaining:r.preventNextStatus.turns,preventCharges:1});
  if (a.advancedAction?.soulSpent && !skill.isFinal) {
    const echo = mysticPassive(data,member,'necromancer_P05');
    if (echo) a.mysticDark={bonus:echo.bonus,remaining:echo.turns,grantedClock:b.actionClock};
  }
}
function summonCompanion(data,game,b,actor,turns,ultimate=false){
  const ally=b.allies[actor],member=game.party[actor],stats=battleStats(data,game,b,actor);
  const base=Math.floor(10+maxHp(data,member)*.10+stats.str*.25);
  const maximum=Math.max(1,Math.min(Math.floor(maxHp(data,member)*.30),
    Math.floor(base*(1+ruleNumber(data,member,'companion_hp')))));
  if(ultimate&&ally.companion?.hp>0){ally.companion.hp=ally.companion.maxHp;return;}
  ally.companion={hp:ultimate?Math.max(1,Math.floor(maximum*.5)):maximum,maxHp:maximum,
    remaining:turns,grantedClock:b.actionClock,guard:null};
}
function summonPuppet(data,game,b,actor,turns,ultimate=false){
  const ally=b.allies[actor],member=game.party[actor],stats=battleStats(data,game,b,actor);
  const base=Math.floor(10+stats.def*.8);
  const maximum=Math.max(1,Math.min(Math.floor(maxHp(data,member)*.30),
    Math.floor(base*(1+ruleNumber(data,member,'puppet_hp')))));
  if(ultimate&&ally.puppet?.hp>0){ally.puppet.hp=ally.puppet.maxHp;ally.puppet.stance='attack';
    ally.puppet.remaining=Math.max(ally.puppet.remaining,turns);return;}
  ally.puppet={hp:ultimate?Math.max(1,Math.floor(maximum*.5)):maximum,maxHp:maximum,
    remaining:turns,grantedClock:b.actionClock,stance:'attack',guard:null};
}
function applyCompanionSkillRules(data,game,b,actor,skill,target,cm,action,living){
  if(!['beastmaster','puppeteer','dancer'].includes(skill.job))return;
  const rule=skill.effect.rules??{},ally=b.allies[actor],member=game.party[actor];
  if(rule.companion_summon)summonCompanion(data,game,b,actor,rule.companion_summon.turns);
  if(rule.companion_guard&&ally.companion)ally.companion.guard={target,remaining:rule.companion_guard.turns,
    placedClock:b.actionClock};
  if(rule.companion_repair&&ally.companion){ally.companionRepairs=(ally.companionRepairs??0)+1;
    ally.companion.hp=Math.min(ally.companion.maxHp,ally.companion.hp+
      Math.floor(ally.companion.maxHp*rule.companion_repair.rate*cm));}
  if(rule.party_next_cut)for(const t of living)grantMasterEffect(b,t,`${skill.id}:cut`,{
    values:{cut:rule.party_next_cut*cm},source:actor,remaining:1});
  if(rule.puppet_summon)summonPuppet(data,game,b,actor,rule.puppet_summon.turns);
  if(rule.puppet_stance&&ally.puppet)ally.puppet.stance=rule.puppet_stance;
  if(rule.puppet_guard&&ally.puppet)ally.puppet.guard={target,remaining:rule.puppet_guard.turns,
    placedClock:b.actionClock};
  if(rule.puppet_repair&&ally.puppet){ally.puppetRepairs=(ally.puppetRepairs??0)+1;
    ally.puppet.hp=Math.min(ally.puppet.maxHp,ally.puppet.hp+
      Math.floor(ally.puppet.maxHp*rule.puppet_repair.rate*cm));}
  if(rule.puppet_quick_stance&&ally.puppet){ally.puppet.stance=action.element;
    ally.puppetQuick={bonus:rule.puppet_quick_stance.bonus*cm,remaining:rule.puppet_quick_stance.turns,
      grantedClock:b.actionClock};}
  if(rule.puppet_shield){
    const def=battleStats(data,game,b,actor).def;
    const base=Math.floor(10+.5*member.lv+def);
    const bonus=ally.puppetQuick?.bonus??0;
    for(const t of living){const amount=receivedShieldAmount(data,game,b,t,skill.id,
      generatedShieldAmount(data,b,member,base*rule.puppet_shield.m*(1+bonus)*cm));
      if(amount>0)grantMasterEffect(b,t,skill.id,{shield:amount,source:actor,remaining:rule.puppet_shield.turns});
    }
    if(ally.puppetQuick)delete ally.puppetQuick;
  }
  if(rule.puppet_attack&&ally.puppetQuick)delete ally.puppetQuick;
  if(rule.puppet_slow&&b.enemies[target]?.hp>0&&chance(b,enemyStatusChance(data,b.enemies[target],b.round,'statdown',rule.puppet_slow.rate*cm))){
    b.enemies[target].masterDebuffs??={};b.enemies[target].masterDebuffs[skill.id]={stat:'spd',
      value:rule.puppet_slow.value,turns:rule.puppet_slow.turns};
  }
  const step=1+ruleNumber(data,member,'step_bonus');
  if(rule.dance_spd)for(const t of living)grantMasterEffect(b,t,skill.id,{values:{spd:rule.dance_spd*step*cm},
    source:actor,remaining:rule.dance_spd_turns??1});
  if(rule.dance_evasion)grantMasterEffect(b,target,skill.id,{values:{eva:rule.dance_evasion*step*cm},
    source:actor,remaining:1});
  if(rule.dance_next_damage)for(const t of living)grantMasterEffect(b,t,`${skill.id}:damage`,{
    nextDamage:{tag:'',direct:rule.dance_direct_followup === true,rate:(rule.dance_next_damage+(ally.advancedAction?.rhythmSpent??0)*(rule.rhythm_bonus??0))*cm},
    source:actor,remaining:2});
  if(rule.dance_ultimate){
    for(const t of living){
      const id=Object.keys(b.allies[t].statuses).filter(key=>danceCureIds.includes(key))
        .sort((a,c)=>(b.allies[t].statuses[a].turns??0)-(b.allies[t].statuses[c].turns??0)||a.localeCompare(c))[0];
      if(id)cureAlly(data,game,b,t,status=>status.id===id);
      grantMasterEffect(b,t,`${skill.id}:damage`,{nextDamage:{tag:'',direct:rule.dance_direct_followup === true,rate:.10*cm},source:actor,remaining:2});
    }
    for(const e of livingEnemies(b))inflictByActor(data,game,b,actor,e,['charm',.35],cm);
  }
}
function arcanaElementPart(data, member, skill, element) {
  if(!skill||masterTags(skill).some(t=>['reaction','trap','followup'].includes(t))) return 0;
  return passiveRules(data,member).reduce((sum,p)=>{
    const rule=p.arcana_part;
    return sum+(rule?.elements.includes(element)&&(!rule.magic||skill.effect.base==='mag')?rule.rate:0);
  },0);
}
const arcanaAmpTarget=enemy=>Boolean(enemy?.hp>0&&['poison','toxic'].some(id=>enemy.statuses?.[id]&&!enemy.statuses[id].arcanaAmplified));
const arcanaCureIds=(data,ally,rule)=>Object.keys(ally?.statuses??{}).filter(id=>{
  const status = data.statusEffects.get(id);
  return status && arcanaCureStatus(status, rule);
});
const arcanaSinglePolarity=elements=>elements?.length===1&&['light','dark'].includes(elements[0])?elements[0]:null;
function arcanaSkillPower(data,game,b,i,skill,action,spentMp){
  if(skill.skillRefreshVersion!==6)return skill;
  const member=game.party[i], ally=b.allies[i], effect={...skill.effect}, rules={...effect.rules};
  if(rules.arcana_trinity){
    if(action.element==='fire')return skillWithSelectedElement({...skill,effect},'fire');
    return {...skill,kind:action.element==='earth'?'party_buff':'heal_all',effect:{...effect,m:2.5,
      rules:{...rules,...(action.element==='earth'?{arcana_barrier:{m:2.1,turns:3,all:true}}:{})}}};
  }
  if(rules.refresh_familiar_command){
    if(--ally.familiar.uses===0)delete ally.familiar;
    effect.m*=1+ruleNumber(data,member,'refresh_familiar_power');
  }
  if(rules.refresh_spend_familiar)delete ally.familiar;
  const polarity=arcanaSinglePolarity(skill.elements);
  const alternate=polarity&&['light','dark'].includes(ally.arcanaLastMagic)&&ally.arcanaLastMagic!==polarity;
  if(rules.arcana_alternate&&alternate) effect.m*=rules.arcana_alternate;
  const prep=ally.arcanaPrep, summon=masterTags(skill).includes('summon')&&spentMp>0&&!skill.isFinal;
  if(prep?.kind==='prescription'&&masterTags(skill).includes('prescription')&&!skill.isFinal){
    if(['heal','heal_all'].includes(skill.kind)) effect.m*=prep.m;
    if(rules.regen)rules.regen={...rules.regen,m:rules.regen.m*prep.m};
    if(rules.arcana_cure)rules.arcana_cure={...rules.arcana_cure,limit:rules.arcana_cure.limit+1};
  }
  if(summon){
    const over=passiveRules(data,member).reduce((sum,p)=>sum+(p.arcana_overcast?.power??0),0);
    const factor=(1+ruleNumber(data,member,'arcana_summon_power')+over)*(prep?.kind==='summon'?prep.m:1);
    if(effect.m!=null)effect.m*=factor;
    if(rules.arcana_barrier)rules.arcana_barrier={...rules.arcana_barrier,m:rules.arcana_barrier.m*factor};
  }
  return {...skill,effect:{...effect,rules}};
}
function applyRefreshArcana(data,game,b,i,skill,target,cm,allies){
  if(skill.skillRefreshVersion!==6)return;
  const rules=skill.effect.rules??{}, ally=b.allies[i], member=game.party[i];
  const living=allies().filter(t=>!isPetrified(b,t));
  if(rules.arcana_prep)ally.arcanaPrep={...rules.arcana_prep,m:1+(rules.arcana_prep.m-1)*cm,clock:b.actionClock};
  if(rules.arcana_cure)for(const t of skill.kind==='heal_all'?living:[target]){
    const before=arcanaCureIds(data,b.allies[t],rules.arcana_cure);
    if(before.length)masterCure(data,game,b,i,t,before,cm,rules.arcana_cure.limit);
    if(before.some(id=>!b.allies[t].statuses[id])){
      const rate=ruleNumber(data,member,'arcana_cure_speed');
      if(rate>0)grantMasterEffect(b,i,skill.id+':speed',{values:{spd:rate},remaining:1,skillId:skill.id,source:i});
    }
  }
  if(rules.arcana_prevent)for(const t of skill.kind==='heal_all'?living:[target]){
    const rate=rules.arcana_prevent.rate*(1+ruleNumber(data,member,'arcana_prevent_power'))*cm;
    grantMasterEffect(b,t,skill.id,{statusResist:{statuses:[...data.statusEffects.keys()],rate},remaining:rules.arcana_prevent.turns,skillId:skill.id,source:i});
  }
  if(rules.arcana_barrier)for(const t of rules.arcana_barrier.all?living:[target])
    arcaneShield(data,game,b,i,t,skill,rules.arcana_barrier.m*(1+ruleNumber(data,member,'arcana_protection'))*cm,rules.arcana_barrier.turns);
  if(rules.arcana_poison_amp)for(const id of ['poison','toxic']){
    const st=b.enemies[target].statuses[id];
    if(st&&!st.arcanaAmplified){const delta=st.stoneDot?.bonus??0;st.potency=((st.potency??1)-delta)*(1+rules.arcana_poison_amp*cm)+delta;st.arcanaAmplified=true;}
  }
  if(rules.arcana_banish)for(const t of living){
    const effects=b.allies[t].masterEffects??{}, buff=b.allies[t].buffs;
    const key=Object.keys(buff).find(k=>k.startsWith('down:')&&buff[k]?.[0]>0);
    if(key)delete buff[key];
    else for(const [id,e] of Object.entries(effects)){
      const down=Object.keys(e.values??{}).find(k=>k.startsWith('down:')&&e.values[k]>0);
      if(down){delete e.values[down];if(!Object.keys(e.values).length&&!e.shield&&!e.regen)delete effects[id];break;}
    }
  }
  const summonCut=ruleNumber(data,member,'arcana_summon_cut');
  if(summonCut>0 && (masterTags(skill).includes('summon')||rules.arcana_trinity))
    grantMasterEffect(b,i,skill.id+':guard',{values:{cut:summonCut},remaining:1,source:i,skillId:skill.id});
}

function arcaneShield(data,game,b,actor,target,skill,rate,turns){
  const stats=battleStats(data,game,b,actor),formula=data.basicJobRules.protection;
  const base=Math.floor(formula.base+formula.per_level*game.party[actor].lv+formula.stat_scale*stats.res);
  const amount=receivedShieldAmount(data,game,b,target,skill.id,generatedShieldAmount(data,b,game.party[actor],base*rate));
  if(amount>0)grantMasterEffect(b,target,skill.id,{skillId:skill.id,source:actor,shield:amount,remaining:turns});
}
function arcaneFamiliar(data,game,b,actor,skill,rule,cm,mode){
  const member=game.party[actor],passive=passiveRules(data,member).find(p=>p.familiar_on_summon)?.familiar_on_summon;
  const mag=battleStats(data,game,b,actor).mag,spell=spellPower(data,member)+(rule.refresh?0:scytheSpellPower(data,member));
  const refreshPower=rule.refresh?1+ruleNumber(data,member,'refresh_familiar_power'):1;
  b.allies[actor].familiar={mode,uses:rule.charges,remaining:rule.turns,grantedClock:b.actionClock,
    skillId:skill.id,cm,power:mag+spell,m:rule.power*refreshPower+(rule.refresh?0:passive?.powerAdd??0),
    ...(rule.refresh?{refresh:true,elements:rule.elements,damage:rule.damage,status:rule.status}:{}),
    mischiefRate:.7+(passive?.statusRateAdd??0),mischiefBonus:passive?.statusRateAdd??0};
}
function arcaneMark(data,game,b,actor,target,skill,rule,cm){
  const enemy=b.enemies[target];if(!enemy?.hp)return;
  const power=rule.power??0,extra=rule.variant==='bitter'?ruleNumber(data,game.party[actor],'bitter_mark_power'):0;
  const stats=battleStats(data,game,b,actor);
  const next={variant:rule.variant,skillId:skill.id,source:actor,remaining:rule.turns,uses:rule.charges,
    grantedEnemyClock:b.enemyActionClock??0,cm,power:stats.mag+spellPower(data,game.party[actor]),
    m:power+extra,status:rule.status??null,
    ...(rule.statusCountFutureActions ? { statusCountFutureActions:true } : {}),
    ...(rule.physicalAttackOnly ? { physicalAttackOnly:true } : {}),
    statRate:(memberMods(data,game.party[actor]).stat_rate??0)+battleAffix(data,game.party[actor],'STATUS_RATE')/100};
  enemy.curseMarks??={};const old=enemy.curseMarks[actor];
  if(old?.variant===next.variant&&old.m*old.cm>next.m*next.cm)return;
  if(old?.variant===next.variant&&old.m*old.cm===next.m*next.cm)next.remaining=Math.max(old.remaining,next.remaining);
  enemy.curseMarks[actor]=next;
}
function applyArcaneSkillRules(data,game,b,actor,skill,target,cm,action,living){
  const rules=skill.effect.rules??{},ally=b.allies[actor],state=ally.advancedAction;
  if(rules.field||rules.after_field){
    const rule=rules.field??rules.after_field,element=rules.field?.element??skill.effect.element;
    const old=b.field,next={element,rate:rule.rate,remaining:rule.turns,source:actor,skillId:skill.id,grantedClock:b.actionClock};
    if(old?.element===element&&old.rate>next.rate){} else {
      if(old?.element===element&&old.rate===next.rate)next.remaining=Math.max(old.remaining,next.remaining);
      b.field=next;
    }
  }
  if(rules.field_guard){
    const field=activeField(game,b);
    for(const t of living)grantMasterEffect(b,t,skill.id,{skillId:skill.id,source:actor,party:true,
      fieldGuard:{element:field.element,rate:rules.field_guard.snapshotFieldSourceCut*cm},remaining:rules.field_guard.turns});
  }
  if(rules.release_field && state.releasedField)grantMasterEffect(b,actor,skill.id,{skillId:skill.id,
    conditionalMagic:{elements:[state.releasedField.element],rate:rules.release_field.nextMagicDamage.rate*cm},
    remaining:rules.release_field.nextMagicDamage.turns});
  if(rules.familiar||rules.after_familiar)arcaneFamiliar(data,game,b,actor,skill,rules.familiar??rules.after_familiar,
    cm,rules.familiar&&!rules.familiar.refresh?action.element:'pursuit');
  if(rules.familiar_mode&&ally.familiar)ally.familiar.mode=action.element;
  if(rules.familiar_shield)arcaneShield(data,game,b,actor,actor,skill,rules.familiar_shield.power*cm,rules.familiar_shield.turns);
  if(rules.release_familiar&&state.releasedFamiliar>0)grantMasterEffect(b,actor,skill.id,{skillId:skill.id,
    conditionalMagic:{elements:['none','fire','ice','wind','earth','thunder','water','light','dark'],
      rate:Math.min(rules.release_familiar.nextMagicDamage.cap,
        state.releasedFamiliar*rules.release_familiar.nextMagicDamage.perCharge)*cm},
    remaining:rules.release_familiar.nextMagicDamage.turns});
  if(rules.curse_mark){
    const targets=(action.targets??[target]).slice(0,rules.curse_mark.targetLimit??1);
    for(const t of targets)arcaneMark(data,game,b,actor,t,skill,rules.curse_mark,cm);
  }
  if(rules.hex_debuff && b.enemies[target]?.hp>0){
    const rule=rules.hex_debuff,enemy=b.enemies[target];
    if(chance(b,enemyStatusChance(data,enemy,b.round,'statdown',rule.rate*cm))){
      enemy.masterDebuffs??={};const key=skill.id+':str',old=enemy.masterDebuffs[key];
      if(!old||old.value<=rule.value)enemy.masterDebuffs[key]={stat:'str',value:rule.value,turns:Math.max(old?.turns??0,rule.turns)};
      log(b,enemy.name+'のSTRが下がった');
    }
  }
  if(rules.release_curse&&state.releasedMark)grantMasterEffect(b,actor,skill.id,{skillId:skill.id,
    conditionalMagic:{elements:rules.release_curse.nextMagicDamage.elements,
      rate:rules.release_curse.nextMagicDamage.rate*cm},remaining:rules.release_curse.nextMagicDamage.turns});
  if(rules.after_curse)for(const t of state.primaryDamageTargets??[])
    if(b.enemies[t]?.hp>0)arcaneMark(data,game,b,actor,t,skill,rules.after_curse,cm);
  if(rules.after_party_shield)for(const t of living)
    arcaneShield(data,game,b,actor,t,skill,rules.after_party_shield.power*cm,rules.after_party_shield.turns);
}

export { curedBy };

function cureAlly(data, game, b, j, pred, limit = Infinity) {
  const a = b.allies[j];
  let cured = 0;
  for (const id of Object.keys(a.statuses).sort((x,y)=>(STATUS_URGENCY[y]??0)-(STATUS_URGENCY[x]??0))) {
    if (cured >= limit) break;
    const st = data.statusEffects.get(id);
    if (st && pred(st)) { delete a.statuses[id]; cured += 1; }
  }
  const action = b.allies[b.voluntaryActor]?.advancedAction;
  if (cured && action) action.curedAlly = true;
  const m = game.party[j];
  m.persist = (m.persist ?? []).filter((id) => a.statuses[id]);
  for (const id of Object.keys(m.persistState ?? {})) if (!a.statuses[id]) delete m.persistState[id];
  log(b, cured ? `${m.name}の状態異常が治った` : `${m.name}には効果がなかった`);
}

// ---------------- 道具 ----------------
function doItem(data, game, b, i, it, target, cm) {
  if(!it){log(b,'この道具は廃止されました。');return;}
  const m = game.party[i];
  if (it?.effect === 'escape' && (b.allies[i].beast || fleeRate(data, game, b, i) <= 0)) { log(b, 'この戦闘からは逃げられない'); return; }
  if (it?.effect === 'inspect_weakness' && !enemyCanAct(b.enemies[target] ?? { hp: 0 })) { log(b, '調べられる敵がいない'); return; }
  if (it.alchemyV2 && it.target === 'enemy' && !enemyCanAct(b.enemies[target] ?? {hp:0})) { log(b,'対象がいない'); return; }
  if (!game.items[it.id]) { log(b, `${it.name}を持っていない`); return; }
  const preserve = partyPassive(data, game, b, 'save');
  if (!(preserve > 0 && chance(b, preserve))) game.items[it.id] -= 1;
  if (game.items[it.id] <= 0) delete game.items[it.id];
  log(b, `${m.name}は${it.name}を使った`);
  cm *= 1 + (memberMods(data, m).itemp ?? 0); // 薬の知識
  const one = game.party[target] ? target : i;
  const alive = game.party.map((x, j) => j).filter((j) => canAct(game, b, j));
  const [elOrGroup, num] = String(it.valueText ?? '').split(':');
  const turns = (it.turns ?? 1) + 1;
  switch (it.effect) {
    case 'alchemy_buff': {
      for (const j of alive) putAlchemyEffect(b.allies[j],it.alchemyV2.key,it.value/100*cm,4,j===i,b);
      log(b,it.name+'の強化効果');break;
    }
    case 'alchemy_debuff': {
      const enemy=b.enemies[target];
      if(chance(b,enemyStatusChance(data,enemy,b.round,'statdown',1))) {
        putAlchemyEffect(enemy,it.alchemyV2.key,it.value/100*cm,4,false,b);
        log(b,enemy.name+'の'+it.alchemyV2.key.toUpperCase()+'が低下した');
      } else log(b,'しかし効果がなかった');
      break;
    }
    case 'alchemy_attack': {
      const el=it.alchemyV2.key, key=isPhysicalElement(el)?'def':'res';
      for(const e of it.target==='enemies'?livingEnemies(b):[target]){
        const enemy=b.enemies[e], em=elementMul(data,enemy,el);
        const df=enemy[key]*redesignStatModifier(data,b,enemy,key);
        const damage=Math.max(0,Math.round(it.value*cm*em*defenseFactor(df)*between(b,f(data,'ally_rand'))));
        hitEnemy(data,game,b,i,e,damage,{em,elements:[el],landed:true,allowKillEffects:false});
      }
      break;
    }
    case 'inspect_weakness': {
      const enemy = b.enemies[target];
      learnMonsterHp(game, enemy);
      const entry = enemyAffinityDiscovery(game,enemy);
      const known = new Set(entry?.elements ?? []);
      const weaknesses = [...new Set([...(enemy.strongWeak ?? []), ...(enemy.weak ?? [])])];
      const allKnown = monsterUnlocks(data.monsters.get(enemy.monsterId) ?? enemy, (enemy.redesignDerived?0:game.catalog?.defeats?.[enemy.monsterId]??0)).elements;
      const selected = allKnown || entry?.scanned || enemy.revealed ? undefined : weaknesses.find(id => !known.has(id));
      log(b, `${enemy.name}のHP：${enemy.hp}/${enemy.maxHp}`);
      if (selected) {
        learnMonsterElements(game, enemy, [selected]);
        log(b, `${enemy.name}の弱点：${data.elements.get(selected)?.name ?? selected}`);
      } else {
        log(b, weaknesses.length ? '弱点はすべて判明済み' : 'この敵に弱点はない');
      }
      break;
    }
    case 'escape': b.result = 'fled'; log(b, '煙に紛れて逃げ切った！'); break;
    case 'heal_hp': log(b, `HPが ${healAlly(data, game, b, one, it.value * cm)} 回復`); break;
    case 'heal_hp_pct': log(b, `HPが ${healAlly(data, game, b, one, maxHp(data, game.party[one]) * it.value / 100 * cm)} 回復`); break;
    case 'heal_hp_all': for (const j of alive) healAlly(data, game, b, j, it.value * cm); log(b, '味方全員のHPが回復した'); break;
    case 'heal_hp_all_pct': for (const j of alive) healAlly(data, game, b, j, maxHp(data, game.party[j]) * it.value / 100 * cm); log(b, '味方全員のHPが回復した'); break;
    case 'heal_mp': case 'heal_mp_pct': {
      const t = game.party[one];
      const mx = maxMp(data, t);
      const v = Math.round((it.effect === 'heal_mp' ? it.value : mx * it.value / 100) * cm);
      const before = t.mp;
      t.mp = Math.min(mx, t.mp + v);
      recordRecovery(b, 'ally', one, t.mp - before, 'MP');
      log(b, `${t.name}のMPが ${v} 回復`);
      break;
    }
    case 'revive_pct': {
      const t = game.party[one];
      if (t.hp > 0 || isPetrified(b, one)) { log(b, 'しかし効果がなかった'); break; }
      t.hp = Math.max(1, Math.round(maxHp(data, t) * it.value / 100 * cm));
      recordRecovery(b, 'ally', one, t.hp);
      log(b, `${t.name}が起き上がった`);
      break;
    }
    case 'cure_status':
      // 治せるのは status_effects.csv の cure 列にこの道具の名前があるもの
      cureAlly(data, game, b, one, (st) => curedBy(st, it.name));
      break;
    case 'receive_heal': {
      // target が allies の薬は味方全員に効く。同じ薬を重ねても値は足さず、残りターンを戻すだけ。
      const targets = it.target === 'allies' ? alive : [one];
      for (const j of targets) putBuff(b.allies[j].buffs, 'receive_heal', it.value / 100 * cm, turns);
      log(b, targets.length > 1 ? '味方全員が受けるHP回復量が増えた' : `${game.party[one].name}が受けるHP回復量が増えた`);
      break;
    }
    default:
      if (it.effect.startsWith('buff_')) {
        const k = it.effect.slice(5);
        const targets = it.target === 'allies' ? alive : [one];
        for (const j of targets) putBuff(b.allies[j].buffs, k, it.value / 100 * cm, turns);
        log(b, targets.length > 1 ? '味方全員の力が上がった' : `${game.party[one].name}の力が上がった`);
      } else log(b, 'しかし何も起こらなかった');
  }
}

// ---------------- 逃げる ----------------
function doFlee(data, game, b, correct, actor) {
  const p = fleeRate(data, game, b, actor);
  if (chance(b, correct ? p : p / 2)) { b.result = 'fled'; log(b, 'うまく逃げ切った！'); } else log(b, '逃げられなかった！');
}

// ---------------- 敵の番 ----------------
export const ENEMY_TACTIC_NAMES = Object.freeze({ heal: '回復術', ward: '自己強化', disrupt: '弱体化' });

const ENEMY_CHARGE_CUES = new Map([
  ['iron_worm_strike', '地中に潜った'],
]);

function enemyChargeCue(skill) {
  return ENEMY_CHARGE_CUES.get(skill?.id) ?? (skill?.magic ? '魔力を集めている' : '力をためている');
}

/** 行動予告の描写と、発動時に使う技名を返す。 */
export function enemyIntent(data, enemy, round) {
  if (enemy.rare) return {sweep:false,warning:false,power:0,mp:0,cue:'',label:'逃走・特殊行動'};
  if (enemy.skillProfile?.version === 2) {
    const charge = enemy.redesignCharge;
    return { sweep: false, warning: Boolean(charge), power: 1, mp: 0,
      cue: charge ? enemyChargeCue(charge.skill) : '', label: '通常攻撃' };
  }
  const rule = data.balance.boss_patterns ?? {};
  const every = Math.max(2, Number(enemy.sweepEvery ?? rule.sweep_every ?? 3));
  if (enemy.skillProfile) {
    const skill = enemy.skillProfile.skills.find(s => s.sweep);
    const enabled = rule.enabled !== false && (enemy.boss || enemy.bounty) && skill && enemySkillAllowed(enemy,skill,round);
    const enraged = enemy.enragedSweep;
    const interval = current => current >= (enraged?.round ?? Infinity) ? enraged.every ?? every : every;
    const sweep = Boolean(enabled && round > 0 && round % interval(round) === 0 && enemy.sweepUsedRound !== round);
    const warning = Boolean(!sweep && enabled && round > 0 && (round + 1) % interval(round + 1) === 0);
    const strengthened = sweep && enraged && round >= enraged.round;
    return {
      sweep, warning, mp: sweep ? skill.mp : 0,
      power: sweep ? skill.power * (strengthened ? enraged.power : 1) : 1,
      skill: sweep ? skill : null,
      label: sweep ? (strengthened ? `強化・${skill.name}` : skill.name) : '通常攻撃',
      cue: sweep || warning ? enemyChargeCue(skill) : '',
    };
  }
  const sweepMp = Number(rule.sweep_mp ?? 4);
  const enabled = rule.enabled !== false && enemy.boss && (enemy.mp ?? Infinity) >= sweepMp;
  const locked = enemy.statuses?.fear || (enemy.magicRate >= 0.5 ? enemy.statuses?.silence : enemy.statuses?.seal);
  const sweep = Boolean(enabled && !locked && round > 0 && round % every === 0 && enemy.sweepUsedRound !== round);
  const warning = Boolean(enabled && !locked && round > 0 && (round + 1) % every === 0);
  const element = enemy.attackElement;
  const elementName = element ? data.elements.get(element)?.name ?? element : '';
  return { sweep, warning, mp: sweep ? sweepMp : 0, power: sweep ? Number(rule.sweep_power ?? 0.65) : 1,
    label: sweep ? `全体${elementName || '強'}攻撃` : '通常攻撃',
    cue: sweep || warning ? enemyChargeCue() : '' };
}

function finishEnemyTurn(enemy, data, b) {
  if(enemy.statuses.fear)enemy.statuses.fear.turns=enemyStatusDuration('fear',enemy.boss,false,enemy.statuses.fear.turns);
  tickAlchemyEffects(enemy);
  tickStatuses(data, b, enemy, enemy.name);
  tick(enemy.debuffs);
  if (enemy.buffs) tick(enemy.buffs);
  if(!enemy.buffs?.barrier)delete enemy.redesignLufelisGuarder;
  for (const collection of ['masterDebuffs', 'masterMarks']) for (const [key, state] of Object.entries(enemy[collection] ?? {})) {
    if (!Number.isInteger(state.roundThrough) && --state.turns <= 0) delete enemy[collection][key];
  }
  if (enemy.baseMaxHp && !Object.keys(enemy.statuses).some((id) => data.statusEffects.get(id)?.kind === 'maxhp_down')) {
    enemy.maxHp = enemy.baseMaxHp;
    delete enemy.baseMaxHp;
  }
}

function finishArcaneEnemy(data,game,b,index,{performed=false,magic=false,physical=false,physicalAttack=false,attack=false}={},tickRound=true){
  const enemy=b.enemies[index];
  let room=enemy.gardenDotRoom??Math.max(1,Math.round(enemy.maxHp*f(data,'dot_tick_cap')));
  if(tickRound) delete enemy.gardenDotRoom;
  if(tickRound) for(const [source,mark] of Object.entries(enemy.gardenMarks??{})) {
    const actor=Number(source);
    if(enemy.hp>0 && game.party[actor]?.hp>0) {
      const res=enemy.res*redesignStatModifier(data,b,enemy,'res');
      const amount=Math.min(room,Math.max(0,Math.round(mark.amount*elementMul(data,enemy,'dark')*defenseFactor(res))));
      if(amount) hitEnemy(data,game,b,actor,index,amount,{prefix:'苦呪印が発動！',elements:['dark'],allowKillEffects:false});
      room-=amount;
    }
    if(--mark.remaining<=0 || enemy.hp<=0 || !(game.party[actor]?.hp>0)) delete enemy.gardenMarks[source];
  }
  for(const [owner,mark] of Object.entries(enemy.curseMarks??{})){
    const actor=Number(owner),ready=performed && enemy.hp>0 && mark.uses>0
      && arcaneReactionAllowed(game,b,actor) && b.allies[actor].counteredEnemyClock!==b.enemyActionClock;
    const matches=mark.variant==='bitter'||mark.variant==='binding'&&(mark.physicalAttackOnly?physicalAttack:physical)||mark.variant==='silencing'&&magic;
    if(ready&&matches){
      mark.uses--;
      let effective=false;
      if(mark.variant==='bitter'){
        const before=enemy.hp, damage=indirectMagicDamage(data,b,enemy,mark.power*mark.m*mark.cm);
        hitEnemy(data,game,b,actor,index,damage,{prefix:'苦呪印の反応！',elements:['none'],allowKillEffects:false});
        effective=enemy.hp<before;
      }else{
        const id=mark.status.id,existed=Boolean(enemy.statuses[id]);
        const applied=inflictEnemy(data,game,b,index,[id,mark.status.rate],mark.cm,mark.statRate??0,{actor});
        if(applied&&enemy.statuses[id])
          enemy.statuses[id].turns=enemy.boss&&CONTROL_KINDS.has(data.statusEffects.get(id)?.kind)
            ?Math.min(1,mark.status.turns):mark.status.turns;
        if(applied&&mark.statusCountFutureActions&&enemy.statuses[id])enemy.statuses[id].turns++;
        if(id==='fear'&&enemy.statuses[id])enemy.statuses[id].turns=enemyStatusDuration(id,enemy.boss,false,enemy.statuses[id].turns);
        effective=applied&&!existed;
      }
      if(effective && b.allies[actor].curseBuffRound!==b.round){
        const bonus=passiveRules(data,game.party[actor]).find(p=>p.after_effective_curse)?.after_effective_curse;
        if(bonus){
          b.allies[actor].curseBuffRound=b.round;
          grantMasterEffect(b,actor,'hexer_P01',{skillId:'hexer_P01',values:bonus.values,remaining:bonus.turns});
        }
      }
    }
    if((tickRound&&--mark.remaining<=0)||mark.uses<=0||enemy.hp<=0)delete enemy.curseMarks[owner];
  }
  if(tickRound) finishEnemyTurn(enemy,data,b);
}
function industryAnalyzed(data,game,enemy) {
  if(!enemy)return false;
  const id=enemy.monsterId;
  return Boolean(enemy.industryAnalyzed || enemyAffinityDiscovery(game,enemy)?.scanned
    || id&&monsterUnlocks(data.monsters.get(id)??enemy,(enemy.redesignDerived?0:game.catalog?.defeats?.[id]??0)).elements);
}
function industryScan(data,game,b,index,mode) {
  const enemy=b.enemies[index];if(!(enemy?.hp>0))return;
  const showElements=mode==='both'||mode==='elemental';
  if(showElements){
    enemy.industryAnalyzed=true;
    learnMonsterElements(game,enemy,[...data.elements.keys()].filter(e=>e!=='none'),true);
    if(enemy.monsterId)enemyAffinityDiscovery(game,enemy).industryElements=true;
    const labels=ids=>ids.map(id=>data.elements.get(id)?.name??id).join('・')||'なし';
    log(b,`${enemy.name}の弱点：${labels([...new Set([...(enemy.strongWeak??[]),...enemy.weak])])}／耐性：${labels(enemy.resist)}／無効：${labels(enemy.immune??[])}`);
  }
  if(mode==='both'||mode==='statuses'){
    const labels=Object.keys(enemy.statusAffinity??{}).map(id=>[id,enemyStatusTier(data,enemy,id)]).filter(([,tier])=>tier!=='〇')
      .map(([id,tier])=>`${data.statusEffects.get(id)?.name??id}${tier}`).join('・')||'なし';
    learnMonsterStates(game,enemy);
    log(b,`${enemy.name}の異常耐性：${labels}`);
  }
}
function erodeIndustry(data,b,index,element,rate,base,turns,source,skillId) {
  const enemy=b.enemies[index];
  if(!(enemy?.hp>0)||enemy.immune?.includes(element)
    ||!chance(b,enemyStatusChance(data,enemy,b.round,'statdown',base)))return false;
  const states=enemy.industryResists??={},key=element+':'+source;
  const through=skillRoundThrough(b,skillId,'debuff',turns);
  if(through===null)states[key]={element,rate,remaining:turns};
  else {
    const old=states[key];
    if(!old||rate>old.rate)states[key]={element,rate,...roundState(b,through)};
    else if(rate===old.rate){
      old.roundThrough=Math.max(old.roundThrough??-1,through);
      old.remaining=Math.max(old.remaining,through-b.round+1);
    }
  }
  return true;
}
function runIndustry(data,game,b,i,s,target,cm,action,allies,spentMp,afterPaidMp) {
  const r=industryRule(s);if(!r)return;
  const m=game.party[i],a=b.allies[i];
  const read=key=>ruleNumber(data,m,key);
  resolveIndustrySupport(b,i,s,target,action,cm,{
    read,allies:()=>allies().filter(t=>!isPetrified(b,t)),
    enemies:()=>livingEnemies(b),analyzed:t=>industryAnalyzed(data,game,b.enemies[t]),
    scan:(t,mode)=>industryScan(data,game,b,t,mode),maxHp:()=>maxHp(data,m),
    erode:(t,el,rate,base,turns)=>{
      const applied=erodeIndustry(data,b,t,el,rate,base,turns,i,s.id);
      const label=data.elements.get(el)?.name ?? el;
      if(b.enemies[t])log(b,`${b.enemies[t].name}の${label}耐性が${applied?'下がった':'下がらなかった'}`);
    },
    grant:(t,effect)=>grantMasterEffect(b,t,s.id,{...effect,source:i,skillId:s.id}),
    repair:power=>Math.floor(modernHealingStrength(data,game,b,i,s)*power),
    shield:(t,power,element,turns)=>{
      grantProtection(data,game,b,i,t,s,{stat:'res',m:power,turns},battleStats(data,game,b,i),1);
      const effect=b.allies[t].masterEffects?.[s.id];
      if(effect?.grantedClock===b.actionClock){effect.shieldScope={scope:'element',element};if(f2(s)==='V2-archaeologist-A04')effect.f2Analyzed=true;}
    },
  });
  if(r.repairHit&&a.advancedAction?.actualDamage>0){
    const machine=industryMachine(a);
    if(machine)machine.hp=Math.min(machine.maxHp,machine.hp+Math.floor(machine.maxHp*r.repairHit*cm*(1+read('industry_repair_bonus'))));
  }
  if(r.erosion&&s.kind==='attack')for(const t of a.advancedAction?.primaryHitTargets??[])
    for(const el of r.elements)erodeIndustry(data,b,t,el,r.erosion*cm,r.rate*cm,r.turns,i,s.id);
  if (a.advancedAction?.actualDamage>0&&s.effect.base==='mag'&&r.elements?.length>1&&spentMp>0) {
    const maximum=maxMp(data,m), limit=Math.ceil(maximum*read('industry_refund'));
    const gained=Math.min(maximum-m.mp, limit, Math.max(0,spentMp-Math.max(0,m.mp-afterPaidMp)));
    if(gained>0){m.mp+=gained;log(b,`${m.name}は反応からMPを${gained}回収した`);}
  }
}
function industryMachineRound(data,game,b){
  for(const [i,member] of game.party.entries()){
    const machine=industryMachine(b.allies[i]), target=livingEnemies(b)[0];
    if(!machine||member.hp<=0||target==null||isPetrified(b,i))continue;
    const r={formula:true,elements:['blunt']};
    const proxy={id:'industry-machine-volley',kind:'attack',elements:['blunt'],effect:{base:'phys',master:true,element:'blunt',
      m:machineBase.volley*(1+(machine.mode==='attack'?machine.modeBonus:0)+(machine.overdrive?.rate??0)+ruleNumber(data,member,'industry_machine_followup')),
      tags:['reaction','physical','machine'],rules:{industry:r,attack_reference:{weights:{str:1},equipment:['common',0]}}}};
    const hit=attackDamage(data,game,b,i,target,proxy,1,{reaction:true});
    hitEnemy(data,game,b,i,target,hit.damage,{...hit,prefix:'機械の自動攻撃！',allowKillEffects:false});
  }
}
function absorbCompanionGuard(data,game,b,target,damage,{magic=false,e,element}={}){
  const reactions=playerReactions(b), options=[];
  if(reactions&&(!(damage>0)||b.playerCoverActionClock===(b.enemyActionClock??0)))return damage;
  for(let owner=0;owner<game.party.length;owner++){
    if(game.party[owner].hp<=0||reactions&&(!reactionActorAvailable(game,b,owner)||isAirborne(b,owner)))continue;
    for(const kind of ['companion','puppet','machine']){
      const unit=b.allies[owner][kind],ownerState=b.allies[owner];
      let guard=unit?.guard, automatic=false;
      if(kind==='puppet'&&unit?.stagecraft&&activeDevice(unit)) {
        const authored=unit.stagecraftGuard;
        const rescue=stagecraftValue(passiveRules(data,game.party[owner]),'rescue');
        const selected=authored?.target===target&&authored.remaining>0;
        automatic=!selected;
        const mayGuard=reactions?canPlayerCover(b,owner,automatic):ownerState.coverRound!==b.round||!(ownerState.normalCoverCount>0);
        if(mayGuard && (selected || rescue>0 && game.party[target].hp<=battleMaxHp(data,game,b,target)*rescue))
          guard={target,remaining:1,placedClock:authored?.placedClock??unit.placedClock};
      }
      if(!unit?.hp||!guard?.remaining||guard.target!==target||guard.usedClock===b.enemyActionClock
        ||!reactions&&unit.horizon&&b.allies[owner].horizonCoverRound===b.round
        ||reactions&&!canPlayerCover(b,owner,automatic))continue;
      options.push({owner,kind,unit,guard,automatic});
    }
    const decoy=b.allies[owner].decoy;
    if(decoy?.hp>0&&decoy.remaining>0&&decoy.uses>0&&decoy.target===target&&decoy.usedClock!==b.enemyActionClock)
      options.push({owner,kind:'decoy',unit:decoy,guard:{placedClock:decoy.placedClock},automatic:false});
  }
  if(!options.length||!reactions&&industryGuardActive(b)&&b.industryGuardRound===b.round)return damage;
  if(!reactions&&industryGuardActive(b))b.industryGuardRound=b.round;
  const chosen=options.sort((a,c)=>(reactions?Number(a.automatic)-Number(c.automatic):0)||c.guard.placedClock-a.guard.placedClock||c.owner-a.owner)[0];
  if(reactions)recordPlayerCover(b,chosen.owner,chosen.automatic);
  if(chosen.unit.horizon){
    const reduction=Math.min(.70,ruleNumber(data,game.party[chosen.owner],'horizon_pet_guard_cut'));
    const covered=Math.min(damage,Math.floor(chosen.unit.hp/(1-reduction)));
    chosen.unit.hp-=Math.max(1,Math.round(covered*(1-reduction)));
    if(!reactions)b.allies[chosen.owner].horizonCoverRound=b.round;
    log(b,`${game.party[chosen.owner].name}の相棒が${covered}ダメージを引き受けた`);
    if(chosen.unit.hp<=0)delete b.allies[chosen.owner].companion;
    return damage-covered;
  }
  const staged=chosen.unit.stagecraft;
  const cut=staged?0:chosen.kind==='decoy'?0:chosen.kind==='machine'?0:ruleNumber(data,game.party[chosen.owner],chosen.kind==='companion'?'companion_cover_cut':'puppet_cover_cut');
  const incoming=Math.max(1,Math.round(damage*(1-Math.min(.70,cut))));
  const stageCut=staged&&chosen.kind==='puppet'?Math.min(.70,(chosen.unit.stance==='guard' ? puppetGuard.cut : 0)
    +(magic?0:stagecraftValue(passiveRules(data,game.party[chosen.owner]),'puppetPhysicalCut'))+(chosen.unit.stagecraftEmpower?.guardCut??0)):0;
  const deviceReduction=staged?stageCut:chosen.kind==='machine'&&chosen.unit.mode==='guard'?(chosen.unit.modeBonus??0):0;
  const absorbed=Math.min(incoming,Math.floor(chosen.unit.hp/(1-deviceReduction)));
  chosen.unit.hp-=Math.min(chosen.unit.hp,Math.max(1,Math.round(absorbed*(1-deviceReduction)*(chosen.unit.f2Protect?.8:1))));
  delete chosen.unit.f2Protect;
  if(chosen.kind==='decoy'){
    chosen.unit.usedClock=b.enemyActionClock;if(!staged)chosen.unit.uses--;
    const owner=game.party[chosen.owner],record=b.allies[chosen.owner];
    if(absorbed>0&&(record.decoyMpTriggers??0)<3){
      const recovered=Math.max(0,Math.min(maxMp(data,owner)-owner.mp,ruleNumber(data,owner,'decoy_mp_gain')));
      if(battleCombatGeneration(data,b)!==DEX_COMBAT||recovered>0){
        record.decoyMpTriggers=(record.decoyMpTriggers??0)+1;
        owner.mp=Math.min(maxMp(data,owner),owner.mp+recovered);
      }
    }
  }else if(staged&&!reactions){
    const ownerState=b.allies[chosen.owner];
    if(ownerState.coverRound!==b.round){ownerState.coverRound=b.round;ownerState.normalCoverCount=0;ownerState.coverCount=0;}
    ownerState.coverCount=(ownerState.coverCount??0)+1;
    ownerState.normalCoverCount=(ownerState.normalCoverCount??0)+1;
  }else if(!staged) chosen.guard.usedClock=b.enemyActionClock;
  log(b,`${game.party[chosen.owner].name}の${chosen.kind==='companion'?'相棒':chosen.kind==='puppet'?'人形':chosen.kind==='machine'?'装置':'囮'}が${game.party[target].name}への${absorbed}ダメージを引き受けた`);
  if(chosen.unit.hp<=0)delete b.allies[chosen.owner][chosen.kind];
  if(chosen.kind==='decoy'&&chosen.unit.uses<=0)delete b.allies[chosen.owner].decoy;
  return chosen.kind==='machine'?Math.max(0,Math.round((incoming-absorbed)*(1-[0,.10,.15,.20][passiveRules(data,game.party[chosen.owner]).find(x=>x.skill.id==='machinist_P04')?.trio?.level??0]))):incoming-absorbed;
}
function finishCompanionEnemyAction(b){
  for(const ally of b.allies)for(const kind of ['companion','puppet','machine']){
    const unit=ally[kind],guard=unit?.guard;
    if(playerReactions(b)&&(unit?.horizon||unit?.industry))continue;
    if(guard&&--guard.remaining<=0)delete unit.guard;
  }
  for(const ally of b.allies)if(ally.decoy&&!ally.decoy.stagecraft&&--ally.decoy.remaining<=0)delete ally.decoy;
}
// A single enemy-source status attempt also used by non-recursive reactions.
function enemyStatusOnAlly(data,game,b,e,t,{id:attackStatus,rate:attackStatusRate,turns},ts=battleStats(data,game,b,t),redesigned=true) {
  const target=game.party[t],ta=b.allies[t];
  if (!target||target.hp<=0)return false;
      const st = data.statusEffects.get(attackStatus);
      if (attackStatus === 'statdown' && chance(b, allyStatusChance(data, game, b, t, 'statdown', attackStatusRate, ts))) {
        for (const key of playerAbilityKeys(data, b)) putBuff(ta.buffs, 'down:' + key, OLD_DOWN_RATE, 3);
        log(b, target.name + 'の能力が下がった');
      }
      if (st) {
        if(st.id==='poison'&&ta.statuses.toxic)return false;
        const inflicted = chance(b, allyStatusChance(data, game, b, t, st.id, statusBaseRateFor(data,st.id,attackStatusRate), ts))
          && !supportPrevented(data,game,b,t,st.id,(j,rate)=>healAlly(data,game,b,j,maxHp(data,game.party[j])*rate),msg=>log(b,msg));
        consumeStatusPreparation(b, t, st.id);
         if (inflicted && !ta.statuses[st.id] && ta.masterEffects?.shrine_maiden_U01?.preventCharges && st.id !== 'petrify') {
           delete ta.masterEffects.shrine_maiden_U01;
           log(b, `${target.name}の予防札が${st.name}を防いだ`);
         } else if (inflicted) {
          if(st.id==='toxic')delete ta.statuses.poison;
          const cur = ta.statuses[st.id];
          const duration=Number.isInteger(turns)&&turns>0 ? turns : st.turns;
          const battleOnly=st.persists&&duration!==st.turns;
          if (cur && st.kind === 'dot') { cur.n = 1; cur.turns = duration; }
          // A short authored effect must not downgrade an existing persistent instance.
          else if (!(battleOnly && cur && !cur.battleOnly)) ta.statuses[st.id] = { turns: duration, n: st.id==='toxic' ? Math.min(3,cur?.n??1) : 1, ...(st.id==='taunt'?{actor:e}:{}), ...(battleOnly ? {battleOnly:true} : {}) };
          if(st.id==='poison'&&ta.statuses.poison)delete ta.statuses.poison.extraBPoisonFrom;
          // Every successful application (including passive and special effects) updates provenance.
          if((st.id==='burn'&&b.enemies.some(u=>u.redesignBossPlacement==='E118'))||(st.id==='freeze'&&b.enemies.some(u=>u.redesignBossPlacement==='E064')))recordBossEnemyStatus(b,e,null,t,[st.id]);
          if(redesigned)(ta.redesignStatusClock??={})[st.id]=b.redesignPlayerActions??0;
          if (st.persists && !battleOnly && !target.persist.includes(st.id)) {
            target.persist.push(st.id);
            if (st.kind === 'maxhp_down') target.hp = Math.min(target.hp, maxHp(data, target));
          }
          log(b, `${target.name}は${st.name}になった`);
          return true;
        }
      }
  return false;
}

function endEnemyRedesignAction(data,game,b) {
  strongExpansionNoticeTransitions(b,message=>log(b,message));
  let reflected=0;
  if(b.enemySpecialState) {
    const actionId=b.enemySpecialState.actionId;
    endSpecialCover(b,actionId);
    settleEnemySpecials(b,{actionId,log:message=>log(b,message)});
    reflected=flushEnemyReflection(b,actionId,(actor,amount)=>{
      if(game.party[actor]?.hp>0)damageAlly(data,game,b,actor,amount,game.party[actor].name+'に反射！');
    });
    b.enemySpecialState.actionId++;
  }
  if(!b.enemies.some(enemy=>enemy.redesignPassives?.length))return;
  const idx=enemy=>typeof enemy==='number'?enemy:b.enemies.indexOf(enemy);
  passiveEndAction(b,game,{
    maxPlayerHp:actor=>maxHp(data,game.party[actor]),reflected:reflected>0,
    damagePlayer:(actor,amount,enemy)=>{
      const index=idx(enemy);
      if(game.party[actor]?.hp>0&&amount>0)damageAlly(data,game,b,actor,amount,
        (b.enemies[index]?.name??'敵')+'の反応！ '+game.party[actor].name+'に',
        index>=0?{side:'enemy',i:index,direct:false}:undefined);
    },
    counterPlayer:(actor,enemy,magic,power,options={})=>{
      const index=idx(enemy),source=b.enemies[index],target=game.party[actor];
      if(!source||!target||target.hp<=0||source.hp<=0&&!options.death)return;
      const stats=battleStats(data,game,b,actor);
      if(!magic&&source.statuses?.blind&&chance(b,statusValueFor(data,'blind','enemy')))return;
      // 反撃は固有の技を使わないため、命中補正なし。
      if(chance(b,effectiveEvasion(stats.evasion,0,f(data,'evasion_cap'))))return;
      const el=options.element??(magic?'none':source.attackElement??'none');
      const armorStar=slot=>target.equip?.[slot]?gearDef(data,target.equip[slot])?.star:1;
      const armorFactor=source.gearGapStar?armorStarFactor(source.gearGapStar,armorStar('body'),armorStar('head'),armorStar('arm')):1;
      const burn=!magic&&source.statuses?.burn?BURN_STR_DOWN.enemy:0;
      const atk=armorFactor*source[magic?'mag':'str']*power*redesignStatModifier(data,b,source,magic?'mag':'str',burn)*(source.statuses?.fear?.turns>0?.8:1);
      const a=b.allies[actor];
      const cut=bval(b.partyBuffs,'cut')+bval(a.buffs,'cut')+(magic?0:bval(a.buffs,'pcut'))
        +(memberMods(data,target).damage_cut??0)+battleAffix(data,target,magic?'MAGIC_CUT':'PHYS_CUT')/100
        +masterBuff(data,game,b,actor,'cut')+masterBuff(data,game,b,actor,magic?'mcut':'pcut')
        +masterCutBonus(data,game,b,actor,magic,index,[el])+tacticsCut(b,actor,index,key=>ruleNumber(data,target,key))
        +mysticCut(data,game,b,actor,magic,[el])+readGuardCut(b,actor,magic,[el])+civicIncomingCut(data,game,b,actor,index)
        +natureIncomingCut(data,game,b,actor)+legendaryIncomingCut(data,game,b,actor,el)+finalIncomingCut(data,game,b,actor,[el]);
      const raw=evaluate(f(data,'enemy_damage'),{atk,df:magic?stats.res:stats.def,r:between(b,f(data,'enemy_rand'))});
      const factor=Math.max(f(data,'minimum_damage_share'),(1-Math.min(f(data,'damage_cut_cap'),cut))*allyElementMultiplier(data,game,b,actor,el,magic)*speciesDamageFactor(data,target,source));
      const amount=Math.min(options.maxShare?maxHp(data,target)*options.maxShare:Infinity,raw*factor*(1-(activeCommandGuard(b,actor)?.cut??0)));
      if(amount>0)damageAlly(data,game,b,actor,amount,source.name+'の反応！ '+target.name+'に',{side:'enemy',i:index,direct:true,magic,element:el});
    },
    statusPlayer:(actor,id,rate,enemy)=>enemyStatusOnAlly(data,game,b,idx(enemy),actor,{id,rate}),
    recoverEnemy:(enemy,amount)=>{
      const index=idx(enemy),unit=b.enemies[index];
      if(!unit||has(unit,'noheal',data))return 0;
      const healed=Math.min(unit.maxHp-unit.hp,Math.max(0,Math.round(amount)));
      if(healed>0){unit.hp+=healed;recordRecovery(b,'enemy',index,healed);}
      return healed;
    },
  });
  recordSeenEnemyPassives(game,b);
}
function recordSeenEnemyPassives(game,b){
  for(const enemy of b.enemies) for(const id of enemy.redesignPassiveSeen??[]) {
    const p=enemy.redesignPassives?.find(p=>p.id===id);
    if(p)learnMonsterPassive(game,enemy,p);
  }
}

function enemyTurn(data, game, b, e, onEnemyAction, charge=null,redesignExtra=false,redesignPrep=false) {
  const enemy = b.enemies[e];
  if (usesSkillRefresh(data, game)) enemy.lastOpportunityRound = b.round;
  if (enemy.statuses.fear) enemy.statuses.fear.turns = enemyStatusDuration('fear',enemy.boss,false,enemy.statuses.fear.turns);
  const announce = name => onEnemyAction?.(e, name);
  const observe = skill => {if(!enemy.redesignDerived)learnMonsterAction(game, enemy, skill);};
  if(!charge)beginIndividualExtraOpportunity(b,e);
  if(enemy.redesignCharge&&!charge&&!enemy.skillProfile?.allowBasicWhileCharging)return;
  const multi = enemyActionCount(enemy) > 1||redesignExtra||b.queue.some(u=>u.side==='enemy'&&u.i===e&&u.redesignExtra);
  const first = !multi || enemy.multiActionEffects?.round !== b.round;
  if (multi && first) enemy.multiActionEffects = { round: b.round };
  const roundEffects = multi ? enemy.multiActionEffects : {};
  if(first)specialBeforeEnemyTurn(b,e);
  if (first&&(!enemy.redesignCover?.remaining||enemy.redesignCover.expiresRound<b.round)) delete enemy.redesignCover;
  const redesigned=enemy.skillProfile?.version===2||Boolean(enemy.redesignSpecial||enemy.redesignSummonEffect);
  const cancelCharge=()=>{if(charge){recordBossChoice(b,e,charge.skill,{charge:true});log(b, `${enemy.name}の構えが崩れた`);}};
  const trapBlocked = ['sleep','freeze','stun','petrify'].some(id=>enemy.statuses[id]);
  b.enemyActionClock = (b.enemyActionClock ?? 0) + 1;
  let resolvedSkill=charge?.skill??null;
  const finish=(intent={})=>{
    finishBossChoice(b,e,resolvedSkill,{performed:Boolean(intent.performed),charge:!!charge,log:message=>log(b,message)});
    // 次の枠まで持続効果を保つ。ため開始・解放時はその巡の最後の有効枠。
    const tickRound = !multi || Boolean(charge || enemy.redesignCharge)
      || !b.queue.some(unit => unit.side === 'enemy' && unit.i === e);
    finishCompanionEnemyAction(b);
    if (multi && tickRound) enemy.gardenDotRoom = roundEffects.dotRoom ?? 0;
    finishArcaneEnemy(data,game,b,e,intent,tickRound);
    if (!tickRound) return;
    finishCivicEnemy(b,e);finishTacticsEnemy(b,e);finishSoulEnemy(b,e);finishIndustryEnemy(enemy);
    const doom=enemy.statuses.doom;
    if (enemy.hp>0&&doom?.soulTargetCountdown&&--doom.turns<=0) {
      delete enemy.statuses.doom;
      enemy.hp=0;cancelCharge();log(b,enemy.name+'に死の宣告が下った');
    }
  };
  snapshotCloneDefense(b);
  // 罠は対象の行動機会に一度発動。反撃や資源蓄積を再帰させない。
  const triggered = (b.masterTraps ?? []).filter(trap => trap.target === e);
  b.masterTraps = (b.masterTraps ?? []).filter(trap => trap.target !== e);
  for (const trap of triggered) {
    if(!specialBeforeHit(b,e,b.enemySpecialState?.actionId))break;
    if (game.party[trap.actor]?.hp <= 0 || enemy.hp <= 0) continue;
    const result = attackDamage(data, game, b, trap.actor, e, trap.skill, trap.cm);
    hitEnemy(data, game, b, trap.actor, e, result.damage, { ...result, prefix: '仕掛け罠！' });
    if (result.landed && result.damage > 0) applyAttackStatuses(data, game, b, trap.actor, e, trap.skill.effect, trap.cm);
  }
  // A trap can destroy a gauge or trigger revival before the enemy acts.
  // The interrupted opportunity cannot become a free action for the new phase.
  if(enemy.hp<=0||!specialBeforeHit(b,e,b.enemySpecialState?.actionId)){cancelCharge();return;}
  enemy.maxMp ??= enemyMpCapacity(enemy.lv, enemy.boss);
  enemy.mp ??= enemy.maxMp;
  // 複数の継続ダメージを合わせた上限。特化は強いが割合ダメージだけの即殺を防ぐ。
  let dotRoom=roundEffects.dotRoom??(enemy.stepDotRound===b.round?enemy.stepDotRoom:Math.max(1,Math.round(enemy.maxHp*f(data,'dot_tick_cap'))));
  const gardenMarkPresent=Object.keys(enemy.gardenMarks??{}).length>0;
  if(gardenMarkPresent) enemy.gardenDotRoom=dotRoom;
  for (const [id, state] of Object.entries(enemy.statuses)) {
    const st = data.statusEffects.get(id);
    if (START_DOT.has(st?.kind) && !roundEffects.startDots?.includes(id)) {
      (roundEffects.startDots ??= []).push(id);
      const desired = Math.round(enemy.maxHp * statusValueFor(data,id,'enemy') * (enemy.boss ? f(data, 'boss_dot_mul') : 1)
        * (id==='toxic' ? Math.min(3,state.n??1) : 1) * enemyDotPotency(data,game,state));
      const dealt = Math.min(enemy.hp, dotRoom, desired);
      if (dealt > 0) recordHit(b, 'enemy', e, dealt, state.actor == null ? undefined : { side: 'ally', i: state.actor });
      enemy.hp = Math.max(0, enemy.hp - dealt);
      dotRoom -= dealt;
      if(gardenMarkPresent) enemy.gardenDotRoom=dotRoom;
      if (st.kind === 'dot_rising') state.n = Math.min(3, (state.n ?? 1) + 1);
      if (dealt > 0) log(b, `${enemy.name}は${st.name}で ${dealt}のダメージ`);
      if (enemy.hp <= 0) {
        const special=specialOnHpLoss(b,e,{actionId:b.enemySpecialState?.actionId,log:message=>log(b,message)});
        if(special.transition||special.revived){
          roundEffects.dotRoom=dotRoom;
          enemy.stepDotRoom=dotRoom;enemy.stepDotRound=b.round;
          return;
        }
        const owner = game.party[state.actor];
        if (owner) {
          owner.mp = Math.min(maxMp(data, owner), owner.mp + (memberMods(data, owner).kill_mp ?? 0));
          spreadPoison(data, game, b, state.actor, enemy);
        }
        break;
      }
    }
  }
  roundEffects.dotRoom = dotRoom;
  enemy.stepDotRoom=dotRoom;enemy.stepDotRound=b.round;
  if (first) { updateMp(data, enemy.statuses, enemy, enemy.maxMp, enemy.mpRegen ?? 0, 'enemy'); passiveBeforeEnemyAction(b,enemy); }
  if (first && enemy.regen && enemy.hp > 0 && !enemy.statuses.petrify && !has(enemy, 'noheal', data)) {
    const before = enemy.hp;
    enemy.hp = Math.min(enemy.maxHp, Math.round(enemy.hp + enemy.maxHp * enemy.regen));
    recordRecovery(b, 'enemy', b.enemies.indexOf(enemy), enemy.hp - before);
  }
  const blocked = enemy.hp > 0 && (blockedAction(data, b, enemy) || (trapBlocked ? {name:'行動不能'} : null));
  const skip = bountyActionBlock(data, enemy, blocked, trapBlocked);
  if (enemy.hp <= 0 || skip) {
    if(!charge)invalidateBossOpportunity(b,e);passiveEnemyActionBlocked(b,enemy);cancelCharge();cancelEnemySpecialPending(b,e,{log:message=>log(b,message)});
    if (skip?.id==='paralysis' && enemy.buffs?.coreOutput) {
      delete enemy.buffs.coreOutput;
      log(b,`${enemy.name}の炉心出力が0になった`);
    }
    if (skip && enemy.boss) enemy.controlGuardUntil = b.round + 1;
    log(b, skip ? enemy.name + 'は' + skip.name + 'で動けない' : enemy.name + 'を倒した！');
    // スタンなど「1行動だけ」の効果は追加枠まで拘束しない。
    if (multi && skip) for (const id of Object.keys(enemy.statuses)) {
      const st = data.statusEffects.get(id);
      if (st?.kind === 'skip_once') {
        delete enemy.statuses[id];
        log(b, enemy.name + 'の' + st.name + 'が治った');
      }
    }
    finish();
    return;
  }

  // An interrupted charge still owns this round's action opportunity.
  // Apply the ordinary start/finish effects; only the offensive execution is cancelled.
  if (charge && chargeForbidden(enemy,charge.skill)) {
    cancelCharge();
    finish();
    return;
  }

  // 希少種にも通常の行動時ダメージを適用する。拘束で行動しない場合はここへ達しない。
  const applyBleed=()=>{
    const bleed = data.statusEffects.get(statusOfKind(enemy, 'dot_on_action', data));
    if (bleed && !roundEffects.bleed) {
      roundEffects.bleed = true;
      const state = enemy.statuses[bleed.id];
      const damage = Math.min(enemy.hp, dotRoom, Math.max(1, Math.round(enemy.maxHp * statusValueFor(data,bleed.id,'enemy') * enemyDotPotency(data,game,state)
        * (enemy.boss ? f(data, 'boss_dot_mul') : 1))));
      if (damage > 0) {
        enemy.hp -= damage;
        recordHit(b, 'enemy', e, damage, state.actor == null ? undefined : { side:'ally', i:state.actor });
        log(b, `${enemy.name}は出血で ${damage}のダメージ`);
      }
      roundEffects.dotRoom = dotRoom-damage;
      if(gardenMarkPresent) enemy.gardenDotRoom=dotRoom-damage;
      if(enemy.hp===0){
        const special=specialOnHpLoss(b,e,{actionId:b.enemySpecialState?.actionId,log:message=>log(b,message)});
        if(special.transition||special.revived)return true;
      }
      const owner = game.party[state.actor];
      if (enemy.hp === 0 && owner) {
        owner.mp = Math.min(maxMp(data, owner), owner.mp + (memberMods(data, owner).kill_mp ?? 0));
        spreadPoison(data, game, b, state.actor, enemy);
      }
    }
  };

  if (enemy.rare) {
    if(applyBleed())return;
    if (enemy.hp<=0) { finish(); return; }
    const action=rareTurn(enemy,p=>chance(b,p));
    const rareKind = {
      '逃げ出した！':'escape', '傷を癒やした！':'heal', '身をひるがえした！':'buff',
      '守りを切り替えた！':'buff', '勢いをつけた！':'buff', '守りを固めた！':'buff',
    }[action];
    if (rareKind) observe({name:action,kind:rareKind,targets:'self'});
    announce(action);
    log(b,enemy.name+'は'+action);
    finish();
    return;
  }
  const forced = forcedAction(data, b, enemy);
  const forcedTargets = forced ? livingEnemies(b).filter((i) => i !== e || forced.kind === 'random_target')
    .map((i) => ({ side: 'enemy', i })) : null;
  if (forced?.kind === 'random_target') {
    game.party.forEach((_, i) => { if (canAct(game, b, i) && (enemy.sureHit || !isAirborne(b,i))) forcedTargets.push({ side: 'ally', i }); });
  }
  if (forcedTargets?.length === 0) {
    if(!charge)invalidateBossOpportunity(b,e);passiveEnemyActionBlocked(b,enemy);cancelCharge();cancelEnemySpecialPending(b,e,{log:message=>log(b,message)});finish();
    return;
  }
  if(applyBleed())return;
  let forcedMagic=false;
  if (forced && enemy.hp > 0) {
    const target = pick(b, forcedTargets);
    const magic = forced.kind === 'charm' && (enemy.mp ?? 0) >= 2 && chance(b, enemy.magicRate);
    forcedMagic=magic;
    if (magic) enemy.mp -= 2;
    const victim = target.side === 'ally' ? battleStats(data, game, b, target.i) : b.enemies[target.i];
    const damage = Math.max(1, Math.round((magic ? enemy.mag : enemy.str) * f(data, 'confused_self_hit') * 100 / (100 + (magic ? victim.res : victim.def))));
    const name = forced.name + 'による攻撃';
    announce(name);
    const prefix = enemy.name + 'の' + name + '！ ';
    if (target.side === 'enemy') hitEnemy(data, game, b, null, target.i, damage, { prefix });
    else damageAlly(data, game, b, target.i, damage * speciesDamageFactor(data, game.party[target.i], enemy), prefix + game.party[target.i].name + 'に');
    if (enemy.boss) enemy.controlGuardUntil = b.round + 1;
  }
  if (forced || enemy.hp <= 0) {
    if(!charge)invalidateBossOpportunity(b,e);passiveEnemyActionBlocked(b,enemy);cancelCharge();cancelEnemySpecialPending(b,e,{log:message=>log(b,message)});
    finish({performed:enemy.hp>0,magic:forcedMagic,physical:!forcedMagic,physicalAttack:!forcedMagic});
    return;
  }

  const alive = game.party.map((x, j) => j).filter((j) => game.party[j].hp > 0);
  if (!alive.length) { finish(); return; }
  const intent = redesigned ? {sweep:false,power:1} : enemyIntent(data, enemy, b.round);
  if (multi && intent.sweep) enemy.sweepUsedRound = b.round;
  const eligibleV2=alive.filter(i=>(enemy.sureHit||!isAirborne(b,i))&&!b.allies[i].statuses?.petrify);
  if (redesigned && advanceRedesignPhase(enemy)) log(b,`${enemy.name}の戦い方が変わった`);
  // highestAttack on a friendly enemy target uses its actual current attack
  // stats, just as targeting a player does, not its HP ratio.
  const enemyAttackValue = unit => Math.max(...['str','mag'].map(key=>unit[key]
    * redesignStatModifier(data,b,unit,key,key==='str'&&unit.statuses.burn ? BURN_STR_DOWN.enemy : 0)
    * (unit.statuses.fear ? .8 : 1)));
  const specialSkill=!charge&&!redesignExtra?specialActionChoice(b,e):null;
  if(specialSkill) {
    recordBossChoice(b,e,specialSkill);spendEnemySkill(enemy,specialSkill,b.round);announce(specialSkill.name);observe(specialSkill);
    performEnemySpecial(b,e,specialSkill,{log:message=>log(b,message),onPredationMark:target=>recordIndividualExtraPredationMark(b,target),applyStatus:(id,rate)=>{
      const candidates=eligibleV2.filter(t=>!b.allies[t].statuses[id]);
      if(candidates.length)enemyStatusOnAlly(data,game,b,e,pick(b,candidates),{id,rate});
    }});
    finish({performed:true,magic:specialSkill.magic,physical:!specialSkill.magic});return;
  }
  let options=redesigned&&!charge&&enemy.skillProfile?redesignChoices(data,game,b,e,eligibleV2,maxHp,enemyAttackValue,u=>u.str*redesignStatModifier(data,b,u,'str',u.statuses.burn?BURN_STR_DOWN.enemy:0)):[];
  if((enemy.redesignCharge&&!charge)||redesignExtra)options=options.filter(x=>x.skill.basic||(!redesignExtra&&(extraBChargeSkillAllowed(b,enemy,x.skill)||enemy.skillProfile?.allowedWhileCharging?.includes(x.skill.name)))).map(x=>redesignExtra?{...x,skill:{...x.skill,targets:1}}:x);
  options=options.filter(x=>specialSkillAvailable(b,e,x.skill)&&passiveEnemySkillAllowed(b,enemy,x.skill))
    .map(x=>({...x,skill:specialSkillVariant(b,e,passiveEnemySkillVariant(b,enemy,x.skill))}));
  if(enemy.redesignPassives?.length)options=options.map(x=>({...x,skill:{...x.skill,priority:passiveEnemyPriority(b,enemy,x.skill)??x.skill.priority}}));
  options=passiveForcedChoice(b,enemy,options)??bossChoicePolicy(b,e,options,{individualPolicy:(bb,ii,oo)=>individualExtraPolicy(bb,ii,oo,individualChoicePolicy)});
  options=strongExpansionOptions(data,b,e,options);
  const priority=options.filter(x=>x.skill.priority>0&&(!x.skill.priorityOnce||!enemy.redesignPrioritiesUsed?.[x.skill.id])).sort((a,c)=>a.skill.priority-c.skill.priority)[0];
  const weightedOptions=options.filter(x=>x.skill.weight>0);
  const selected=priority??(weightedOptions.length?weighted(b,weightedOptions,x=>x.skill.weight):null);
  const choices = !redesigned&&!intent.sweep ? enemySkillChoices(data,enemy,b.enemies,b.round) : [];
  let skill = redesigned?(charge?.skill??selected?.skill):intent.skill ?? (choices.length ? weighted(b,choices,s=>s.weight) : null);
  if(redesignPrep)skill=passiveSlotSkill(b,enemy,skill,{slot:2});
  if(redesigned&&!skill){invalidateBossOpportunity(b,e);announce('待機');log(b,enemy.name+'は様子を見ている');finish();return;}
  function v2Targets(option){
    const count=skill.targets==='all'?eligibleV2.length:skill.targets;
    const pool=[...(option?.targets??eligibleV2)];
    const locked=passiveEnemyTarget(b,enemy,skill);
    if(skill.selector==='highestMagic')pool.sort((a,c)=>battleStats(data,game,b,c).mag-battleStats(data,game,b,a).mag||a-c);
    if(skill.selector==='highestPhysical')pool.sort((a,c)=>battleStats(data,game,b,c).str-battleStats(data,game,b,a).str||a-c);
    if(skill.selector==='highestAttack')pool.sort((a,c)=>{const x=battleStats(data,game,b,a),y=battleStats(data,game,b,c);return Math.max(y.str,y.mag)-Math.max(x.str,x.mag)||a-c;});
    const targets=[];
    const taunter=enemy.statuses.taunt?.actor;
    if((count===1||(enemy.limitSweepPerRound&&skill.basic&&!skill.selector)||(skill.ordinary&&count>1&&!skill.selector))&&!skill.showTarget&&pool.includes(taunter)&&!['sleep','freeze','petrify','stun','paralysis'].some(id=>b.allies[taunter].statuses[id]))targets.push(taunter);
    if(!targets.length&&locked!=null&&pool.includes(locked))targets.push(locked);
    while(targets.length<count&&pool.some(i=>!targets.includes(i))){
      const available=pool.filter(i=>!targets.includes(i));
      targets.push(skill.selector?available[0]:weighted(b,available,i=>1+bval(b.allies[i].buffs,'taunt')*f(data,'taunt_weight')));
    }
    return targets;
  }
  if(redesigned&&charge&&skill)skill=bossChargeResolutionSkill(b,e,passiveEnemySkillVariant(b,enemy,skill,{resolving:true}),charge.targets,eligibleV2);
  resolvedSkill=skill;
  if(redesigned&&skill)recordBossChoice(b,e,skill,{charge:!!charge});
  if(redesigned&&skill&&!charge){recordIndividualExtraEnemySkill(b,e,skill);recordOrdinarySkill(enemy,skill,b.round);if(selected===priority&&skill.priorityOnce)(enemy.redesignPrioritiesUsed??={})[skill.id]=true;}
  if(enemy.skillProfile?.strongExpansion&&skill.kind==='strongPrepare'){
    spendEnemySkill(enemy,skill,b.round);observe(skill);announce(skill.name);
    strongExpansionPrepared(enemy,skill,b.round,message=>log(b,message));
    if(skill.specialPrepare){const p=enemy.skillProfile.special;learnMonsterPassive(game,enemy,{name:p.name,description:p.description});}
    finish({performed:true});return;
  }
  if(redesigned&&skill.kind==='charge'&&!charge){
    const targets=v2Targets(selected);bossRecordEnemyTargets(b,e,skill,targets);
    if(selected===priority&&skill.priorityOnce)(enemy.redesignPrioritiesUsed??={})[skill.id]=true;
    if (skill.outputCost) {
      const remaining=enemy.buffs.coreOutput[0]-skill.outputCost;
      if(remaining>0)enemy.buffs.coreOutput[0]=remaining;
      else delete enemy.buffs.coreOutput;
    }
    spendEnemySkill(enemy,skill,b.round);specialSkillPerformed(b,e,skill,{log:message=>log(b,message)});enemy.redesignChargeReadyRound=b.round+skill.cooldown+1;
    enemy.redesignCharge = { round: b.round + 1, skill, targets };
    const cue = enemyChargeCue(skill);
    announce(cue);
    log(b, `${enemy.name}は${cue}`);
    finish();
    return;
  }
  if(redesigned&&skill.kind==='cover'){
    spendEnemySkill(enemy,skill,b.round);enemy.lastSkillId=skill.id;
    enemy.redesignCover={target:selected.friend,expiresRound:b.round+1,...(skill.coverHits?{remaining:skill.coverHits}:{})};
    observe(skill);announce(skill.name);log(b,enemy.name+'は'+b.enemies[selected.friend].name+'を守る構えを取った');finish({performed:true,physical:true});return;
  }
  if(redesigned)intent.sweep=skill.targets==='all'||Number(skill.targets)>1;
  if(redesigned&&enemy.limitSweepPerRound&&intent.sweep) enemy.sweepUsedRound=b.round;
  if (skill) {
    if(!charge){spendEnemySkill(enemy,skill,b.round);specialSkillPerformed(b,e,skill,{log:message=>log(b,message)});}
    enemy.lastSkillId = skill.id;
    strongExpansionPerformed(enemy,skill,b.round,message=>log(b,message));
    if (skill.kind === 'heal') {
      const friend = redesigned?b.enemies[selected.friend]:enemyHealTarget(data,b.enemies);
      const amount = Math.min(friend.maxHp-friend.hp,Math.max(1,Math.round(friend.maxHp*skill.rate)));
      friend.hp += amount;
      recordRecovery(b, 'enemy', b.enemies.indexOf(friend), amount);
      log(b,`${enemy.name}の${skill.name}！ ${friend.name}のHPが${amount}回復した`);
    } else if (redesigned && skill.kind === 'speedDisrupt') {
      const [target]=v2Targets(selected);
      if(target!=null&&chance(b,allyStatusChance(data,game,b,target,'statdown',1,battleStats(data,game,b,target)))){
        extraCGravityResult(b,e,target);
        log(b,`${game.party[target].name}は次の巡だけ行動が遅くなる`);
      }
    } else if (redesigned && skill.kind === 'resource') {
      const buffs=(enemy.buffs??={});
      // 数値は出力で、行動ごとに消費せず、解除可能な強化として保存する。
      const output=Math.min(2,(buffs.coreOutput?.[0]??0)+skill.resourceDelta);
      buffs.coreOutput=[output,9999];
      log(b,`${enemy.name}の炉心出力 ${output}/2`);
    } else if (redesigned && skill.kind === 'barrier') {
      const ally=b.enemies[selected.friend];
      const hp=Math.max(1,Math.round(ally.maxHp*skill.rate));
      const previousBarrier=ally.buffs?.barrier;
      putBuff(ally.buffs ??={},'barrier',hp,skill.turns+Number(ally===enemy));
      if(previousBarrier!==ally.buffs.barrier){delete ally.redesignLufelisGuarder;extraCBarrierSetup(b,e,skill,selected.friend);}
      log(b,`${enemy.name}の${skill.name}！ ${ally.name}に障壁${hp} HP`);
    } else if (skill.kind === 'buff') {
      const ally=redesigned?b.enemies[selected.friend]:enemyBuffTarget(enemy,skill,b.enemies);
      if (redesigned&&skill.excludeBuff&&ally.buffs)delete ally.buffs[skill.excludeBuff];
      putBuff(ally.buffs ??= {},skill.stat,skill.rate,redesigned?(skill.turns??3)+Number(ally===enemy):3);
      log(b,`${enemy.name}の${skill.name}！ ${ally.name}の${ {str:'攻撃力',mag:'魔力',def:'防御力',res:'魔法防御',spd:'素早さ'}[skill.stat]}が上がった`);
    }
    if(skill.kind==='reflect')performEnemySpecial(b,e,skill,{log:message=>log(b,message)});
    if (skill.kind !== 'attack' && skill.kind !== 'charge') {
      if(redesigned)passiveAfterEnemySkill(b,enemy,skill,{hitTargets:[],dealt:0,magic:skill.magic,resolving:!!charge});
      observe({...skill, targets: skill.targets ?? skill.target ??
        (skill.kind === 'heal' ? 'enemySide' : 'self')});
      announce(skill.name);
      finish({performed:true,magic:skill.magic,physical:!skill.magic});
      return;
    }
    if (redesigned||!intent.sweep) intent.power = skill.power;
  }
  if (!enemy.skillProfile && !intent.sweep && enemy.tactics && (enemy.mp ?? 0) >= 3 && !enemy.statuses.silence && !enemy.statuses.fear) {
    const friend = enemy.tactics === 'heal' && b.enemies.find((unit) => enemyCanAct(unit) && !unit.statuses.curse && unit.hp <= unit.maxHp * 0.55);
    const ward = enemy.tactics === 'ward' && !enemy.buffs?.str && b.round % 3 === 1;
    const disrupt = enemy.tactics === 'disrupt' && b.round % 3 === 2;
    if (friend || ward || disrupt) {
      const name = ENEMY_TACTIC_NAMES[enemy.tactics];
      observe({name, kind: ward ? 'buff' : disrupt ? 'debuff' : 'heal',
        targets: ward ? 'self' : disrupt ? 1 : 'enemySide',
        stat: ward || disrupt ? 'str' : undefined});
      announce(name);
      enemy.mp -= 3;
      if (ward) {
        putBuff(enemy.buffs ??= {}, 'str', 0.25, 3);
        if (enemy.lastWeakElement) {
          putBuff(enemy.buffs, 'guard:' + enemy.lastWeakElement, 1, 3);
          log(b, enemy.name + 'は' + (data.elements.get(enemy.lastWeakElement)?.name ?? enemy.lastWeakElement) + 'への守りを固めた');
        } else log(b, enemy.name + 'は力を高めた');
      } else if (disrupt) {
        const index = pick(b, alive);
        if (chance(b, allyStatusChance(data, game, b, index, 'statdown', 1))) {
          putBuff(b.allies[index].buffs, 'down:str', 0.25, 3);
          log(b, enemy.name + 'の妨害で' + game.party[index].name + 'の力が下がった');
        } else log(b, game.party[index].name + 'は妨害を防いだ');
      } else {
        const before = friend.hp;
        friend.hp = Math.min(friend.maxHp, friend.hp + Math.round(friend.maxHp * 0.2));
        recordRecovery(b, 'enemy', b.enemies.indexOf(friend), friend.hp - before);
        log(b, enemy.name + 'は' + friend.name + 'を回復した');
      }
      finish({performed:true,magic:true});
      return;
    }
  }
  if (intent.warning) log(b, `${enemy.name}は${intent.cue}`);
  if (!skill && intent.sweep && Number.isFinite(enemy.mp)) enemy.mp -= intent.mp;
  if (intent.sweep&&!redesigned) log(b, `${enemy.name}の${intent.label}！`);
  const tauntedBy = enemy.statuses.taunt?.actor;
  const eligible=alive.filter(index=>enemy.sureHit || !isAirborne(b,index));
  const tauntValid = eligible.includes(tauntedBy) && !['sleep', 'freeze', 'petrify', 'stun', 'paralysis'].some(id => b.allies[tauntedBy].statuses[id]);
  const lure=enemy.decoyLure,decoy=lure&&b.allies[lure.owner]?.decoy;
  const lured=!intent.sweep&&!intent.targetFixed&&decoy?.hp>0&&eligible.includes(decoy.target)
    &&chance(b,Math.min(.90,enemyStatusChance(data,enemy,b.round,'taunt',lure.rate,true)))?decoy.target:null;
  if(lure)delete enemy.decoyLure;
  const targets = redesigned?(charge?(skill.targets==='all'?eligibleV2:bossChargeResolutionTargets(b,e,skill,charge.targets.filter(i=>eligibleV2.includes(i))).slice(0,Number(skill.targets)||charge.targets.length)):v2Targets(selected)):intent.sweep ? alive : eligible.length ? [lured??(tauntValid ? tauntedBy : weighted(b, eligible, (j) => 1 + bval(b.allies[j].buffs, 'taunt') * f(data, 'taunt_weight')))] : [];
  if(redesigned&&!charge&&targets.length===1&&lured!=null&&selected.targets.includes(lured))targets[0]=lured;
  if(redesigned&&!charge)bossRecordEnemyTargets(b,e,skill,targets);
  const namedAttack = redesigned?skill.name:intent.sweep ? intent.label : skill?.name;
  if (!targets.length) {
    // ため技の予告や中断は記録しない。発動して届かなかった技は観測済み。
    if (skill) observe({...skill, name:namedAttack ?? skill.name, targets:skill.targets ?? (intent.sweep ? 'all' : 1)});
    else observe({name:namedAttack ?? '通常攻撃',kind:'attack',basic:!intent.sweep,
      element:enemy.attackElement,targets:intent.sweep ? 'all' : 1,status:enemy.status});
    announce(namedAttack ?? '通常攻撃');
    log(b,`${enemy.name}の攻撃は届かなかった`);
    finish();
    return;
  }
  const actionMagic = skill ? skill.magic : chance(b, enemy.magicRate) && !enemy.statuses.silence && (intent.sweep || (enemy.mp ?? Infinity) >= 2);
  if (!skill && actionMagic && !intent.sweep && Number.isFinite(enemy.mp)) enemy.mp -= 2;
  const attackElement = skill ? skill.element : enemy.attackElement;
  const magicName = actionMagic ? `${data.elements.get(attackElement)?.name ?? ''}魔法` : null;
  const actionName = namedAttack ?? magicName ?? '通常攻撃';
  observe(skill ? {...skill, name:actionName, magic:actionMagic, targets:skill.targets ?? (intent.sweep ? 'all' : 1)} :
    {name:actionName, kind:'attack', basic:!intent.sweep, magic:actionMagic,
      element:attackElement, targets:intent.sweep ? 'all' : 1, status:enemy.status});
  announce(actionName);
  const singleIncoming=!intent.sweep&&(skill?.targets==null||Number(skill.targets)===1);
  const attackStatuses=redesigned?(skill.ailments??[]):[{id:skill?skill.status:enemy.status,rate:skill?skill.statusRate:enemy.statusRate}].filter(x=>x.id);
  const stanceReactions = [], gearReactions = [];
  let redesignDealt=0;const redesignHitTargets=[];
  const actionPassiveMultiplier=targets.length&&redesigned?passiveAttackMultiplier(b,enemy,skill,{targetHp:game.party[targets[0]].hp,targetMaxHp:maxHp(data,game.party[targets[0]]),first,extra:redesignExtra}):1;
  const reactions=playerReactions(b);
  const chainedTargets=new Set();
  for (const original of targets) {
    const coverEligible=!chainedTargets.has(original)&&!intent.sweep&&(!reactions||targets.length===1);
    if (!enemy.sureHit && isAirborne(b,original)) {log(b,`${game.party[original].name}は空中で攻撃を避けた`);continue;}
    let t = original;
    let cover = 1;
    const bt = data.balance.battle;
    const magic = actionMagic;
    const industryGuardSlot=reactions||!industryGuardActive(b)||b.industryGuardRound!==b.round;
    const masterCover = coverEligible && industryGuardSlot ? masterCoverTarget(data, game, b, original, magic) : null;
    if (masterCover && (reactions||b.allies[masterCover.actor].horizonCoverRound!==b.round) && chance(b, masterCover.rate)) {
      t = masterCover.actor;
      if(reactions)recordPlayerCover(b,t,masterCover.automatic);
      else {
        if(industryGuardActive(b))b.industryGuardRound=b.round;
        if(b.horizonMpBudget)b.allies[t].horizonCoverRound=b.round;
      }
      onMasterCover(data, game, b, t);
      finalOnCover(b,t);
      log(b, `${game.party[t].name}が${game.party[original].name}をかばった！`);
    }
    const coverRate = (j) => Math.min(0.9, Math.max(!data.basicJobRules && game.party[j].job === 'knight' ? bt.knight_cover_rate : 0, memberMods(data, game.party[j]).cover ?? 0));
    const knight = coverEligible && industryGuardSlot && alive.find((j) => (reactions?canPlayerCover(b,j,true)&&reactionActorAvailable(game,b,j):b.allies[j].horizonCoverRound!==b.round) && j !== t && !isAirborne(b,j) && coverRate(j) > 0 && canAct(game, b, j)
      && !has(b.allies[j], 'skip_until_hit', data) && !has(b.allies[j], 'skip_once', data));
    if (!masterCover && knight !== false && knight != null && chance(b, coverRate(knight))) {
      t = knight; cover = 1 - bt.knight_cover_cut;
      if(reactions)recordPlayerCover(b,t,true);
      else {
        if(industryGuardActive(b))b.industryGuardRound=b.round;
        if(b.horizonMpBudget)b.allies[t].horizonCoverRound=b.round;
      }
      log(b, `${game.party[t].name}がかばった！`);
    }
    const target = game.party[t];
    if (target.hp <= 0) continue;
    const ta = b.allies[t];
    const extraCut=incomingExpansion(b,t,e,skill?.displayHits);
    const ts = battleStats(data, game, b, t);
    if(reactions)prepareReactionRound(b,ta);
    else if (ta.counterRound !== b.round) { ta.counterRound = b.round; ta.counterCount = 0; }
    const sharedCounterCap = data.basicJobRules?.caps?.counter_per_round ?? Infinity;
    const sureHit=Boolean(enemy.sureHit);
    const shadow=cloneDefense(b,t,{single:!intent.sweep,sureHit});
    if (shadow.substitute) {log(b,`${target.name}は影替わりで攻撃を防いだ`);continue;}
    if (!sureHit && !magic && enemy.statuses.blind && chance(b, statusValueFor(data,'blind','enemy'))) { log(b, `${enemy.name}の攻撃ははずれた`); if(redesigned)recordIndividualExtraEnemyHit(b,e,skill,t,{landed:false,evaded:false});continue; }
    for(const [k,v] of Object.entries(ta.masterEffects))if(v.f2==='V2-assassin-A07')delete ta.masterEffects[k];
    const canEvade = !sureHit && !has(ta, 'noevade_noflee', data);
    const hitBonus = sureHit ? 0 : enemySkillHitBonus(enemy, skill, magic);
    const missRates = enemyAttackMissRates(canEvade
      ? ts.evasion + (ta.decoy?.hp>0?ruleNumber(data,target,'f2Decoy'):0) + targetedEvasion(b, t, e) + shadow.evasion + tacticsEvasion(b,t,e)
      : 0, hitBonus, f(data, 'evasion_cap'));
    // 拘束等で回避できなくても、大振りの技固有の空振りは起こりうる。必中は従来どおり両方を無視。
    const avoidRoll = !sureHit && (canEvade || missRates.miss > 0) ? rand(b) : 1;
    if (avoidRoll < missRates.miss) {
      log(b, `${enemy.name}の攻撃ははずれた`);
      if(redesigned){recordRedesignEnemyHit(b,e,skill,t,{landed:false,damage:0});recordIndividualExtraEnemyHit(b,e,skill,t,{landed:false,damage:0,evaded:false});}
      continue;
    }
    if (avoidRoll < missRates.total) {
      log(b, `${target.name}はひらりとかわした`);
      if(redesigned){recordRedesignEnemyHit(b,e,skill,t,{landed:false,damage:0});recordIndividualExtraEnemyHit(b,e,skill,t,{landed:false,damage:0,evaded:true});}
      recordEvasion(b, t);
      const retaliation = Math.min(f(data, 'evade_counter_cap'), battleAffix(data,target, 'EVA_COUNTER') / 100);
      const activeEvadeCounter=tacticsEvadeCounter(b,t);
      if(Object.values(ta.masterEffects).some(v=>v.f2==='V2-monk-A05'))ta.f2Boost=true;
      const skillCounter=Math.max(...passiveRules(data,target).map(r=>(r.evasion_counter??0)+(f2(r.skill)==='V2-ninja-P06'&&ta.clones?.length?.4:0)),activeEvadeCounter);
      (reactions&&activeEvadeCounter>0?stanceReactions:gearReactions).push(() => {
      if (enemy.hp > 0 && canAct(game, b, t) &&
        (reactions ? reactionActorAvailable(game,b,t)&&!isAirborne(b,t)&&canPlayerCounter(b,t,!(activeEvadeCounter>0))
          : ta.evadeCounterRound !== b.round && ta.counterCount < sharedCounterCap)
        && (skillCounter>0 || !magic && retaliation > 0 && chance(b, retaliation))) {
        if(reactions)recordPlayerCounter(b,t,!(activeEvadeCounter>0));
        else {
          ta.evadeCounterRound = b.round;
          ta.counterCount += 1;
          ta.counteredEnemyClock=b.enemyActionClock;
        }
        // 回避反撃は敵の行動ごとの反応。初撃・技能準備・追撃・吸収・MP回復を呼び出さない。
        const r = attackDamage(data, game, b, t, e, null,
          counterScale(data,game,b,t,e)*(skillCounter || f(data, 'evade_counter_power')) * (1 + (memberMods(data, target).counter_power ?? 0)),{reaction:true});
        hitEnemy(data, game, b, t, e, r.damage, { ...r, prefix: `${target.name}の回避反撃！${describeHit(r)}`, ...(reactions?{allowKillEffects:false,playerReaction:true}:{}) });
      }
      });
      if (enemy.hp <= 0) break;
      continue;
    }
    const burn = !magic && enemy.statuses.burn ? 1 - (BURN_STR_DOWN.enemy) : 1;
    const armorStar = slot => target.equip?.[slot] ? gearDef(data, target.equip[slot])?.star : 1;
    const armorFactor = enemy.gearGapStar
      ? armorStarFactor(enemy.gearGapStar, armorStar('body'), armorStar('head'), armorStar('arm')) : 1;
    const atk = armorFactor * (magic ? enemy.mag : enemy.str) * (chainedTargets.has(original) ? .45 : intent.power) * (redesigned?conditionalPower(skill,ta,b,enemy)*extraBConditionalPower(b,enemy,skill,ta):1)*actionPassiveMultiplier
      * redesignStatModifier(data,b,enemy,magic?'mag':'str',1-burn)
      * (enemy.statuses.fear ? 0.8 : 1);
    const penetration=redesigned?Math.max(0,Math.min(.9,skill.penetration??0)):0;
    const df = (magic ? ts.res : ts.def)*(1-penetration);

    const armedCounter=ta.masterCounter??ta.stance?.counter;
    const counterStance = (!magic||armedCounter?.direct) && !isAirborne(b,t) && armedCounter && !ta.masterCounterUsed
      && (armedCounter.target == null || armedCounter.target === e) ? armedCounter : null;
    const incomingElements = Array.isArray(attackElement) ? attackElement : String(attackElement ?? '').split('|');
    const orderCut=!intent.sweep&&t===original?Math.max(ta.strategistOrder?.type==='guard'?ta.strategistOrder.rate:0,
      ta.strategistUltimate?.guard??0):0;
    for (const effect of Object.values(ta.masterEffects ?? {})) if (effect.consumeDirect) effect.consumedClock = b.enemyActionClock;
    const opt = readCombatFormula(b);
    const splitIncoming = opt?.enemySplit === true && opt.affinityMode !== 'legacy';
    // One-shot guards are consumed once, not per element (nor by the comparison without a guard).
    const legendCut = splitIncoming ? legendaryIncomingCut(data,game,b,t,null) : null;
    const defenseCut = (typeMagic, elements) => {
      const gearCut = battleAffix(data,target, typeMagic ? 'MAGIC_CUT' : 'PHYS_CUT') / 100
        + (typeMagic?legendValue(data,target,'magicCut'):0);
      const sovereignCut=typeMagic||!usesSkillRefresh(data,target)||target.skillRefreshVersion<15?0:sovereignEffects(ta,'sovereignPhysicalCut')+
        Math.max(0,...game.party.map((f,j)=>f.hp>0&&!isPetrified(b,j)?sovereignMax(passiveRules(data,f),'partyPhysicalCut'):0));
      const uniqueCut=bossIncomingCut(bossPassiveEffects(data,target),{magic:typeMagic,elements,single:singleIncoming,guarding:Boolean(activeCommandGuard(b,t)),covering:t!==original,hp:target.hp,maxHp:maxHp(data,target)});
      return uniqueCut+extraCut+sovereignCut+bval(b.partyBuffs, 'cut') + bval(ta.buffs, 'cut')
        + (memberMods(data, target).damage_cut ?? 0) + gearCut + (typeMagic ? 0 : bval(ta.buffs, 'pcut'))
        + masterBuff(data, game, b, t, 'cut') + masterBuff(data, game, b, t, typeMagic ? 'mcut' : 'pcut')
        + masterCutBonus(data, game, b, t, typeMagic, e, splitIncoming ? elements : undefined) + tacticsCut(b,t,e,key=>ruleNumber(data,target,key))
        + (soulCondition(b,t,e,'bounty_mark')?ruleNumber(data,target,'soul_bounty_cut'):0)
        + (industryAnalyzed(data,game,enemy)?ruleNumber(data,target,'industry_mark_cut'):0)
        + mysticCut(data, game, b, t, typeMagic, elements)
        + (counterStance?.cut ?? 0) + readGuardCut(b, t, typeMagic, elements)
        + (masterCover && t !== original ? (masterCover.cover.cut ?? 0) + ruleNumber(data, game.party[t], 'cover_damage_cut') : 0)+orderCut+civicIncomingCut(data,game,b,t,e)+natureIncomingCut(data,game,b,t)
        +(splitIncoming ? legendCut+legendaryElementCut(data,target,elements[0]) : legendaryIncomingCut(data,game,b,t,elements[0]))+finalIncomingCut(data,game,b,t,elements);
    };
    const guardCut = activeCommandGuard(b,t)?.cut ?? 0;
    const speciesFactor = speciesDamageFactor(data, target, enemy);
    const ratio = (cut, resist) => Math.max(f(data,'minimum_damage_share'),
      cover * (1 - Math.min(f(data,'damage_cut_cap'), cut)) * resist * speciesFactor);
    const fieldFactor = elements => activeField(game,b) && elements.includes(b.field.element) ? 1+b.field.rate : 1;
    const variance = between(b, f(data, 'enemy_rand'));
    const beforeHp = target.hp;
    const guardAppliedForAction = () => battleCombatGeneration(data,b)===DEX_COMBAT ? ta.swordGuardApplied : 0;
    let dmg, plainDmg, shieldParts;
    if (splitIncoming) {
      const independent=Boolean(enemy.skillProfile?.redesignOrdinary||enemy.redesignBossPlacement||enemy.redesignIndividual);
      const cuts = new Map(normalizeAttackElements(incomingElements).map(el=>[el,defenseCut(independent?magic:!isPhysicalElement(el),[el])]));
      const factor = (el,physical,guardReduction) =>
        evaluate(f(data, 'enemy_damage'), { atk: 1, df: Math.max(0, independent?df:(physical ? ts.def : ts.res)), r: variance })
        * ratio(cuts.get(el)-guardReduction,allyElementMultiplier(data,game,b,t,el,independent?magic:!physical))*fieldFactor([el]);
      const calc=guardReduction=>splitDamage(atk,incomingElements,(el,physical)=>factor(el,physical,guardReduction));
      dmg=calc(0)*(1-guardCut);
      if(Object.values(ta.masterEffects??{}).some(effect=>effect.shieldScope))
        shieldParts=normalizeAttackElements(incomingElements).map(el=>({element:el,magic:independent?magic:!isPhysicalElement(el),
          share:factor(el,isPhysicalElement(el),0)}));
      const guardApplied = guardAppliedForAction();
      if (guardApplied) {
        plainDmg = calc(guardApplied) * (1 - guardCut);
        if (plainDmg <= dmg) delete ta.swordGuardApplied;
      }
    } else {
      const accumulatedCut = defenseCut(magic, incomingElements);
      const ecut = allyElementMultiplier(data, game, b, t, attackElement, magic);
      dmg = evaluate(f(data, 'enemy_damage'), { atk, df, r: variance }) * ratio(accumulatedCut, ecut) * (1 - guardCut) * fieldFactor(incomingElements);
      const guardApplied = guardAppliedForAction();
      if (guardApplied && ratio(accumulatedCut-guardApplied, ecut) <= ratio(accumulatedCut, ecut)) delete ta.swordGuardApplied;
    }
    if(orderCut>0){if(ta.strategistOrder?.type==='guard')delete ta.strategistOrder;
      if(ta.strategistUltimate)delete ta.strategistUltimate.guard;}
    if(t!==original&&Object.values(ta.masterEffects).some(v=>v.f2==='V2-knight-A05'))dmg*=.95;
    if(ta.tacticsTarget?.target===e&&Object.values(ta.masterEffects).some(v=>v.f2==='V2-gladiator-A06'))dmg*=.85;
    const remaining=coverEligible&&t===original ? absorbCompanionGuard(data,game,b,t,dmg,{magic,e,element:attackElement}) : dmg;
    if(remaining>0){
      let parts;
      if(shieldParts?.length){
        const amount=Math.max(1,Math.round(remaining)),total=shieldParts.reduce((sum,x)=>sum+x.share,0);
        let assigned=0,prior=0;
        parts=shieldParts.map(({element,magic,share},idx)=>{
          prior+=share;const through=idx===shieldParts.length-1?amount:Math.round(amount*prior/total);
          const damage=through-assigned;assigned=through;return {element,magic,damage};
        });
      }
      damageAlly(data,game,b,t,remaining,`${enemy.name}の${skill?.name??magicName??'攻撃'}！ ${target.name}に`,
        {side:'enemy',i:e,direct:true,element:attackElement??'none',magic,parts,...(skill?.displayHits ? {displayHits:skill.displayHits} : {})});
    }
    if (target.hp < beforeHp) {
      (ta.hurtBy??={})[e]=b.round;
      redesignDealt+=beforeHp-target.hp;redesignHitTargets.push(t);
      if(enemy.skillProfile?.redesignOrdinary)(enemy.ordinaryHitsRound??={})[t]=b.round;
      noteDuelHit(game, b, t, e);
      const amount=ruleNumber(data,target,'hit_weapon_next');
      if(amount>0)ta.hitWeaponNext=amount;
    }
    if(redesigned){recordRedesignEnemyHit(b,e,skill,t,{landed:true,damage:Math.max(0,beforeHp-target.hp)});
      if(beforeHp>target.hp){const chain=bossChainTargets(b,e,skill,original,t,eligibleV2,targets,game);if(chain.length){const j=pick(b,chain);chainedTargets.add(j);targets.push(j);}}
    }
    legendaryAfterDamage(data,game,b,t,beforeHp);
    if (masterCover && t !== original) {
      if(target.hp<beforeHp)onMasterCover(data,game,b,t,true);
      if(remaining>0)legendOnCover(data,game,b,t,masterCover.cover);
      if(target.hp<beforeHp || battleCombatGeneration(data,b)===DEX_COMBAT&&remaining>0&&ta.heroCover)
        legendaryOnCover(data,game,b,t,true);
    }
    for (const id of Object.keys(ta.statuses)) if (data.statusEffects.get(id)?.kind === 'skip_until_hit') delete ta.statuses[id];
    if (target.hp <= 0) {if(redesigned)recordIndividualExtraEnemyHit(b,e,skill,t,{landed:true,damage:Math.max(0,beforeHp-target.hp)});continue;}
    const counter = Math.min(1, bval(ta.buffs, 'counter') + Math.min(f(data, 'counter_affix_cap'), battleAffix(data,target, 'COUNTER') / 100));
    // 反撃から追撃・吸収・追加状態異常は発生しない。
    const statusApplied=[];
    for(const ailment of (chainedTargets.has(original)?[]:attackStatuses))if(enemyStatusOnAlly(data,game,b,e,t,ailment,ts,redesigned))statusApplied.push(ailment.id);
    if(redesigned){recordIndividualExtraEnemyHit(b,e,skill,t,{landed:true,damage:Math.max(0,beforeHp-target.hp),statusApplied});extraBStatusApplied(b,e,skill,t,statusApplied);extraCStatusResult(b,e,skill,t,statusApplied);if(enemy.redesignBossPlacement==='E064'&&statusApplied.includes('freeze'))recordBossEnemyStatus(b,e,skill,t,['freeze']);}
    if (redesigned && !chainedTargets.has(original) && skill.targetDebuff && dmg>0) {
      const debuff=skill.targetDebuff;
      if(chance(b,allyStatusChance(data,game,b,t,'statdown',debuff.chance,ts))){
        grantMasterEffect(b,t,'enemy:'+skill.id,{values:{['down:'+debuff.stat]:debuff.rate},remaining:debuff.turns,label:'素早さ低下'});
        log(b,`${target.name}の素早さが下がった`);
      }
    }
    if (dmg>0) consumeTacticsGuard(b,t);
    stanceReactions.push(() => {
    if (enemy.hp > 0 && counterStance && (!counterStance.direct||target.hp<beforeHp) && canAct(game, b, t)
      && !['sleep', 'freeze', 'stun', 'petrify', 'paralysis', 'confusion', 'charm'].some(id => ta.statuses[id])) {
      if (reactions ? canPlayerCounter(b,t,false)
        : (ta.counterCount ?? 0) < Math.min(sharedCounterCap, counterStance.limit ?? 1)) {
        if(reactions)recordPlayerCounter(b,t,false);
        else {
          if (ta.counterRound !== b.round) { ta.counterRound = b.round; ta.counterCount = 0; }
          ta.counterCount = (ta.counterCount ?? 0) + 1;
          ta.counteredEnemyClock=b.enemyActionClock;
        }
        const bonus=ta.stance?.mode==='guard'?ruleNumber(data,target,'guard_counter_bonus'):0;
        const skill = { id: 'reaction', kind: 'attack', elements: counterStance.element ? [counterStance.element] : [],
          effect: { master: true, base: 'weapon', m: counterScale(data,game,b,t,e)*counterStance.m*(1+bonus)*(f2(data.skills.get(counterStance.skillId))==='V2-samurai-A05'&&ta.stance?.mode==='guard'?1.3:1)*(counterStance.f2Sword&&!['sword','katana'].includes(gearDef(data,target.equip.weapon)?.kind)?.9:1), element: counterStance.element, hits: [1], tags: ['reaction'] } };
        const result = attackDamage(data, game, b, t, e, skill, 1,{reaction:Boolean(reactions)});
        hitEnemy(data, game, b, t, e, result.damage, { ...result, prefix: `${target.name}の反撃！`, ...(reactions?{allowKillEffects:false,playerReaction:true}:{}) });
        if(reactions&&counterStance.once) { ta.masterCounterUsed = true; delete ta.masterCounter; }
      }
    }
    if (!reactions&&counterStance?.once && (!counterStance.direct||target.hp<beforeHp)) { ta.masterCounterUsed = true; delete ta.masterCounter; }
    });
    gearReactions.push(() => {
    if (!magic && !isAirborne(b,t) && enemy.hp > 0 && canAct(game,b,t)
      && (reactions?reactionActorAvailable(game,b,t)&&canPlayerCounter(b,t,true)
          : ta.counterCount < sharedCounterCap && (!counterStance || ta.counterCount < (counterStance.limit ?? 1))) && chance(b, counter)) {
      if(reactions)recordPlayerCounter(b,t,true);
      else {
        ta.counterCount += 1;
        ta.counteredEnemyClock=b.enemyActionClock;
      }
      const r = attackDamage(data, game, b, t, e, null, counterScale(data,game,b,t,e)*f(data, 'counter_power') * (1 + (memberMods(data, target).counter_power ?? 0)),{reaction:true});
      hitEnemy(data, game, b, t, e, r.damage, { ...r, prefix: `${target.name}の反撃！${describeHit(r)}`, ...(reactions?{allowKillEffects:false,playerReaction:true}:{}) });
    }
    });
    if (enemy.hp <= 0) break;
  }
  if (redesigned&&skill.drain&&redesignDealt>0&&enemy.hp>0&&!has(enemy,'noheal',data)) {
    const used=enemy.ordinaryDrainUses??0;
    if(used<(skill.drain.maxUses??Infinity)) {
      const recovered=Math.min(enemy.maxHp-enemy.hp,Math.floor(redesignDealt*skill.drain.rate),Math.floor(enemy.maxHp*skill.drain.maxHpRate));
      if(recovered>0){enemy.hp+=recovered;enemy.ordinaryDrainUses=used+1;recordRecovery(b,'enemy',e,recovered);log(b,enemy.name+'はHPを'+recovered+'回復した');}
    }
  }
  if(redesigned&&skill.afterSelfDebuff){const d=skill.afterSelfDebuff;putBuff(enemy.debuffs,d.stat??'def',d.rate,d.turns??2);}
  if(redesigned&&charge)specialChargeResolved(b,e,skill);
  if(redesigned){passiveEnemyAttackHit(b,enemy,skill,redesignDealt);passiveAfterEnemySkill(b,enemy,skill,{hitTargets:redesignHitTargets,dealt:redesignDealt,magic:actionMagic,resolving:!!charge});}
  // 全体・複数打撃の途中で治療を割り込ませない。構え→加護→装備の優先順。
  for (const react of stanceReactions) react();
  resolveBrokenBlessings(data,game,b,{
    heal:(actor,amount)=>{const healed=healAlly(data,game,b,actor,amount);if(healed)log(b,`${game.party[actor].name}の加護が砕け、HPが${healed}回復した`);},
    canReact:actor=>canAct(game,b,actor)&&!isAirborne(b,actor)&&!['sleep','freeze','stun','paralysis','confusion','charm'].some(id=>b.allies[actor].statuses[id]),
    react:(actor,target,counter)=>{
      const skill={id:'blessing_reaction',kind:'attack',elements:[counter.element],effect:{master:true,base:counter.base,m:counter.m,
        element:counter.element,tags:['reaction','qigong'],rules:{no_weapon_power:true},hits:[1]}};
      const result=attackDamage(data,game,b,actor,target,skill,1,{reaction:Boolean(reactions)});
      hitEnemy(data,game,b,actor,target,result.damage,{...result,prefix:`${game.party[actor].name}の加護が反照した！`,...(reactions?{allowKillEffects:false,playerReaction:true}:{})});
    },
  });
  for (const react of gearReactions) react();
  for (const ally of b.allies) for (const [key,effect] of Object.entries(ally.masterEffects ?? {}))
    if (effect.consumeDirect && effect.consumedClock === b.enemyActionClock) delete ally.masterEffects[key];
  finishReadGuards(b);
  finish({performed:true,magic:actionMagic,physical:!actionMagic,physicalAttack:!actionMagic,attack:true});
}

// ---------------- 戦闘のあと ----------------
/**
 * 戦闘間では状態IDと残りターン・段階を保存する。一時効果は戦闘オブジェクト内だけに置く。
 */
export function finishBattle(data, game, b) {
  for (const enemy of b.enemies) delete enemy.stoneLockUntil;
  game.party.forEach((m, i) => {
    const ally = b.allies[i];
    m.persist = Object.keys(ally.statuses).filter(id => carriesBetweenBattles(data, id, ally.statuses[id]));
    m.persistState = Object.fromEntries(m.persist.map((id) => [id, { ...ally.statuses[id] }]));
    ally.statuses = structuredClone(m.persistState);
    ally.buffs = {};
    ally.masterEffects = {};
    clearTrio(b,i);
    clearCivic(b,i);
    clearNature(b,i);
    clearLegendary(b,i,true);
    clearFinal(b,i,true);
    delete ally.familiar;
    delete ally.companion;
    delete ally.puppet;
    delete ally.puppetQuick;
    delete ally.decoy;
    delete ally.strategistOrder;
    delete ally.strategistUltimate;
    delete ally.analysisMarks;
    delete ally.insurance;
    delete ally.winCrit;
    clearMysticState(b, i);
    ally.rhythm=0;
    ally.lastDance=null;
    ally.anger = 0;
    resetTacticalState(ally);
    delete ally.advancedAction;
    delete ally.masterCover;
    delete ally.masterCounter;
    ally.imbue = null;
    if (m.hp > maxHp(data, m)) m.hp = maxHp(data, m);
    if (ultimateRules(data).carry_over === false) m.ultimateGauge = 0;
  });
  b.partyBuffs = {};
  delete b.field;
  for(const enemy of b.enemies){delete enemy.curseMarks;delete enemy.gardenMarks;}
  delete b.gardenMealQueue;
  b.delayed = [];
  return b.result;
}

// C案では敵の数や★に関係なく、その戦闘の最上位区分を一度だけ支給する。
const dungeonAp = { normal:12, strong:18, midboss:24, boss:36, bounty:36 };

export function expeditionBattleAp(data, enemies) {
  if (!(data.skillRefresh?.version >= 15)) return null;
  return Math.max(0, ...enemies.map(enemy => dungeonAp[dropRefreshRole(data,enemy)] ?? dungeonAp.normal));
}

/** 勝ったときの経験値（戦闘不能者も含む1人あたり）と AP */
export function battleRewards(data, game, b, {
  dungeonId, dungeonXpRates = data.balance.rewards.overlevel_dungeon_xp,
  levelBasedXp = usesLevelBasedExpeditionXp(data, dungeonId),
  campaignXpBalance = true,
  collectionXpRate = collectionExpeditionXpRate(data,dungeonId),
} = {}) {
  const originalEnemies=specialRewardEnemies(b,{mode:'basic'});
  const special=rareDefeat(specialRewardEnemies(b,{mode:'defeats'}));
  const extraAp=special?.rare.reward==='ap' ? rareRewards(special.star).ap : 0;
  const enemies=originalEnemies.filter(e=>!e.rare);
  const fixed = fixedBattleRewards(data, enemies, dungeonId);
  const R = data.balance.rewards;
  const dungeon = data.dungeons?.get(dungeonId);
  const dungeonRank = dungeon?.rank;
  // Only an encounter containing this dungeon's actual boss uses the boss rate.
  // Midbosses, elites and bounties keep the ordinary rate; training and arena
  // rewards without a dungeonId keep their existing rules.
  const isDungeonBoss = Boolean(dungeon?.bossId && enemies.some(e =>
    e.boss && !e.bounty && e.monsterId === dungeon.bossId));
  const rates = R.dungeon_xp_multipliers?.[dungeonRank];
  const dungeonXpMultiplier = levelBasedXp ? 1 : (isDungeonBoss ? rates?.boss : undefined) ?? rates?.normal ?? 1;
  const dungeonMaxLevel = !levelBasedXp && dungeonRank > 0 && dungeonXpRates?.length ? levelBand(dungeonRank, 'boss')[1] : null;
  // 旧APに個体値はないため、混成戦では未設定の敵の分だけ旧APを一度加算する。
  // 固定値を持つボス・賞金首は、未設定の取り巻きの旧ボス加算に含めない。
  const legacy = fixed ? enemies.filter((_, i) => !fixed[i]) : enemies;
  const isLegacyBoss = e => e.boss && (!fixed || !e.bounty);
  const legacyAp = !legacy.length ? 0 : legacy.some(isLegacyBoss) ? R.ap_per_boss_battle : R.ap_per_battle;
  const encounterAp = dungeon && levelBasedXp ? expeditionBattleAp(data, enemies) : null;
  const ap = encounterAp ?? ((fixed?.reduce((sum, r) => sum + (r?.ap ?? 0), 0) ?? 0) + legacyAp);
  const enemyXp = levelBasedXp
    ? enemies.map(enemy => levelBasedEnemyXp(data, enemy, dungeonId, {game, campaignBalance:campaignXpBalance})) : null;
  const xpRate = levelBasedXp && usesLevelBasedExpeditionXp(data,dungeonId) ? collectionXpRate : 1;
  const xp = game.party.map((m, i) => {
    let sum = 0;
    for (const [index, e] of enemies.entries()) {
      const overlevel = evaluate(f(data, 'overlevel'), { Lv: m.lv, enemyLv: e.lv });
      if (enemyXp) {
        const { underlevel_step, underlevel_cap } = R.level_based_xp;
        const higherLevelBonus = Math.min(underlevel_cap, underlevel_step * Math.max(0, e.lv - m.lv));
        sum += enemyXp[index] * overlevel * (1 + higherLevelBonus);
        continue;
      }
      let x = fixed?.[index]?.exp ?? evaluate(f(data, 'xp_per_enemy'), { enemyLv: e.lv }) * (isLegacyBoss(e) ? f(data, 'boss_xp_mul') : 1);
      // Only fixed, non-bounty XP on an eligible encounter. The multiplier
      // was saved at encounter start, so old mid-battle saves stay unchanged.
      if (fixed?.[index]&&!e.bounty && b.forestGateExperienceMultiplier>1 && b.forestGateExperienceMultiplier<=2)
        x=Math.round(x*b.forestGateExperienceMultiplier);
      if (e.eliteId && !(e.bounty && fixed?.[index] && activeRewardProfile(e))) {
        x *= savedPrefixReward(e.eliteId);
      }
      sum += x * overlevel;
    }
    const boost=equipmentRate(data,m,'EXP')+equipmentRate(data,m,'経験値');
    const cap=data.affixV2?.registry.get('EXP')?.cap/100;
    const levelsOverDungeon = dungeonMaxLevel === null ? 0 : m.lv - dungeonMaxLevel;
    const dungeonRate = levelsOverDungeon > 0
      ? dungeonXpRates[Math.min(levelsOverDungeon, dungeonXpRates.length) - 1] : 1;
    const baseXp = Math.round(sum * dungeonRate * dungeonXpMultiplier * (1+(memberMods(data,m).xp??0)+(affixBattleV2(data,b)?Math.min(cap,boost):boost)));
    // D案: apply to the already rounded world expedition reward; learning is
    // still applied at settlement. Legacy, arena and training retain their rates.
    return xpRate === 1 ? baseXp : Math.round(baseXp * xpRate);
  });
  return { xp, ap: game.party.map((m, i) => (canAct(game, b, i) ? ap + extraAp : 0)) };
}





// Choices are derived again at execution time, before spending any resources.
const perk=(data,m,job)=>{
  const id='V2-'+job+'-P90';
  return m?.loadout?.passives?.includes(id)?passiveRules(data,m).find(r=>r.skill.id===id)?.expansion??0:0;
};
const hasReservation=(b,t)=>b.allies[t].jump||b.allies[t].landingReady||
  b.horizonForecasts?.some(r=>r.actor===t||r.target===t)||b.dawn?.some(r=>r.owner===t);
const canReceive=(g,b,t)=>g.party[t]?.hp>0&&!isPetrified(b,t);
const pendingAlly=(b,t)=>b.queue.some(u=>u.side==='ally'&&u.i===t);
const volleyCost=(data,m,unit)=>Math.ceil(unit.maxHp*.25*(1-ruleNumber(data,m,'industry_machine_cost')));
function poisonAdvance(data,g,b,e,rate){
  const x=b.enemies[e],state=x?.statuses.poison;
  if(!state||x.hp<=0||x.statuses.toxic||!(state.turns>0))return 0;
  const cap=Math.max(1,Math.round(x.maxHp*f(data,'dot_tick_cap')));
  const room=x.stepDotRound===b.round?x.stepDotRoom:cap;
  return Math.min(x.hp,room,Math.round(x.maxHp*statusValueFor(data,'poison','enemy')*(x.boss?f(data,'boss_dot_mul'):1)*enemyDotPotency(data,g,state)*rate));
}
function expandedMpSave(b,i,s){
  const a=b?.allies[i];if(!a||s.isFinal)return 0;
  let rate=0;
  if(a.shadowSave&&['V2-ninja-A04','V2-ninja-A05'].includes(s.id))rate+=a.shadowSave;
  if(a.healSave&&s.kind==='heal'&&s.id!=='V2-white_mage-A90'&&s.effect.tgt!=='all')rate+=.2;
  if(a.nextSong&&songSkill(s)&&s.id!==a.nextSong.id&&!b.allies.some(x=>x.masterEffects?.[s.id]?.source===i))rate+=a.nextSong.rate;
  if(b.spoils?.until>=b.round&&b.spoils.owner!==i&&s.kind==='attack')rate+=b.spoils.rate;
  return rate;
}
function expandedBlock(data,g,b,i,s){
  const a=b.allies[i],m=g.party[i];
  switch(s.id){
    case 'V2-berserker-A90':return a.anger>=2?'':'怒気が2段階必要です';
    case 'V2-samurai-A90':return a.stance?.mode==='attack'?'':'攻めの構えが必要です';
    case 'V2-gladiator-A90':return b.enemies[a.tacticsTarget?.target]?.hp>0?'':'生存している敵を指名してください';
    case 'V2-spellblade-A90':return allySeaEnchant(a)?'':'武器に紋が必要です';
    case 'V2-puppeteer-A90':return a.puppet?.stance==='attack'&&a.puppet.hp>Math.ceil(a.puppet.maxHp*.25)?'':'攻撃型の人形と耐久が必要です';
    case 'V2-machinist-A90':return industryMachine(a)&&a.machine.hp>volleyCost(data,m,a.machine)?'':'作業機と耐久が必要です';
    case 'V2-demon_lord-A90':return a.echoMp>0?'':'直前にMPを払う攻撃魔法が必要です';
    case 'V2-sword_saint-A90':return a.legendChain?.count>=2?'':'同じ武器技を2回以上続けてください';
    case 'V2-sage-A90':if(!a.bridgeElement)return '六元素の基礎か転じる術の直後に使用できます';break;
    case 'V2-strategist-A90':if(b.swappedRound===b.round)return 'この巡は交換済みです';break;
  }
  if(design(s)?.extra&&expandedChoices(data,g,b,i,s)?.length===0)return '条件を満たす対象がいません';
  return '';
}
export function expandedChoices(data,g,b,i,s){
  if(!s?.f2Plan)return null;
  const a=b.allies[i],id=s.id,rule=s.effect.rules??{};
  const opts=[],option=(label,fields={},complete=false)=>opts.push({label,fields,complete});
  const allies=g.party.flatMap((_,t)=>canReceive(g,b,t)?[t]:[]);
  const foes=livingEnemies(b),name=t=>g.party[t].name,enemy=t=>b.enemies[t].name+'（'+(t+1)+'）';
  const pair=(list,fn)=>{for(const t of list)for(const u of list)if(t!==u)fn(t,u);};
  const ready=allies.filter(t=>pendingAlly(b,t));
  switch(id){
    case 'V2-white_mage-A90':case 'V2-dancer-A90':
      pair(allies,(target,secondaryTarget)=>option(name(target)+(s.kind==='heal'?' 60% ／ ':' 防御 ／ ')+name(secondaryTarget)+(s.kind==='heal'?' 40%':' 力'),{target,secondaryTarget},true));break;
    case 'V2-strategist-A90':
      pair(ready.filter(t=>t!==i&&!hasReservation(b,t)),(target,secondaryTarget)=>{
        if(target<secondaryTarget)option(name(target)+' ⇄ '+name(secondaryTarget),{target,secondaryTarget},true);
      });break;
    case 'V2-onmyoji-A90':
      pair(foes,(target,secondaryTarget)=>option(enemy(target)+' 封印 ／ '+enemy(secondaryTarget)+' 沈黙',{target,secondaryTarget},true));break;
    case 'V2-shrine_maiden-A90':{
      const cures=ready.flatMap(t=>['sleep','paralysis','confusion'].filter(k=>aStatus(t,k)).map(k=>({t,k})));
      function aStatus(t,k){return b.allies[t].statuses[k];}
      const title=({t,k})=>name(t)+' '+data.statusEffects.get(k).name+'解除（残り'+(Object.keys(b.allies[t].statuses).filter(x=>x!==k).map(x=>data.statusEffects.get(x)?.name).join('・')||'なし')+'）';
      for(const x of cures){
        option(title(x),{target:x.t,cure:x.k},true);
        for(const y of cures)if(y.t>x.t)option(title(x)+' ／ '+title(y),{target:x.t,cure:x.k,secondaryTarget:y.t,cure2:y.k},true);
      }break;
    }
    case 'V2-druid-A90':
      for(const target of allies)for(const [seed,v] of Object.entries(b.allies[target].masterEffects)){
        if(v.regen&&v.source===i&&v.remaining>0){
          const count=Math.min(2,v.remaining),amount=masterRegenAmount(data,g,b,target,v)*count;
          const heal=has(b.allies[target],'noheal',data)?0:Math.min(battleMaxHp(data,g,b,target)-g.party[target].hp,Math.round(amount));
          option(name(target)+' '+(data.skills.get(v.skillId??seed)?.name??'継続回復')+' HP＋'+heal+'／残り'+(v.remaining-count)+'回',{target,seed},true);
        }
      }break;
    case 'V2-apothecary-A90':
      for(const target of foes){
        const dmg=poisonAdvance(data,g,b,target,rule.expansion);
        if(dmg>0)option(enemy(target)+' 毒 '+dmg,{target},true);
      }break;
    case 'V2-saint-A90':
      for(const [target,p] of g.party.entries())if(p.hp===0&&!b.dawn?.some(r=>r.target===target||r.owner===i))option(p.name+' 次巡に蘇生',{target},true);break;
    case 'V2-gladiator-A90':{
      const target=a.tacticsTarget?.target;
      if(!foes.includes(target))return [];
      option(enemy(target)+'のみ',{target},true);
      for(const t of foes)if(t!==target&&a.hurtBy?.[t]===b.round-1)option(enemy(target)+' → '+enemy(t),{target,secondaryTarget:t},true);
      break;
    }
    case 'V2-sage-A90':
      for(const secondaryTarget of allies)if(secondaryTarget!==i&&!b.allies[secondaryTarget].bridge)
        option(name(secondaryTarget)+' に'+data.elements.get(a.bridgeElement)?.name+'を渡す',{secondaryTarget});
      break;
    case 'V2-bard-A09':{
      const songs=new Set(b.allies.flatMap((_,t)=>ownedSongs(b,i,t).map(([,v])=>v.skillId)));
      for(const songId of songs)option((data.skills.get(songId)?.name??songId)+'を終えて全体回復',{songId,target:i},true);
      break;
    }
    default:return null;
  }
  return opts.map(o=>({...o,cost:battleSkillMp(data,g.party[i],s,{battle:b,actor:i})}));
}
function validateChoice(data,g,b,i,s,action){
  // 更新前の予約済み分岐は、誤った効果・消費量で実行せず選び直せるようにする。
  if(action.variant)return 'この効果の選択は廃止されました。スキルを選び直してください';
  const choices=expandedChoices(data,g,b,i,s);
  if(!choices)return '';
  const valid=choices.find(o=>Object.entries(o.fields).every(([k,v])=>
    k==='target'&&s.id==='V2-bard-A09'||JSON.stringify(v)===JSON.stringify(action[k])));
  if(!valid&&s.id==='V2-bard-A09'&&!action.songId)return '';
  if(!valid)return '選択した対象を再確認してください';
  if(valid.cost>g.party[i].mp)return 'MPが足りません';
  return '';
}

function runExpandedSupport(data,g,b,i,s,act,cm) {
  const a=b.allies[i],m=g.party[i],t=act.target,u=act.secondaryTarget;
  const rate=s.effect.rules?.expansion;
  if(!design(s)?.extra||s.kind==='attack')return false;
  switch(s.id){
    case 'V2-white_mage-A90':{
      const total=scaledDirectHealing(data,g,b,i,s,rate,cm);
      for(const [k,part]of [[t,.6],[u,.4]])basicJobHealing(data,g,b,i,k,Math.round(total*part));
      break;
    }
    case 'V2-paladin-A90':
      grantBlessing(data,g,b,i,t,{...s,effect:{rules:{blessing:{m:rate,turns:3}}}},battleStats(data,g,b,i),cm);break;
    case 'V2-ascetic-A90':a.multiGuard={rate:rate*cm};break;
    case 'V2-onmyoji-A90':
      for(const [k,id]of [[t,'seal'],[u,'silence']])applyAttackStatuses(data,g,b,i,k,{st:[id,rate],status_turns:3},cm,true);
      break;
    case 'V2-shrine_maiden-A90':
      for(const [k,id]of [[t,act.cure],[u,act.cure2]])if(k!=null)masterCure(data,g,b,i,k,[id],cm,1);
      break;
    case 'V2-druid-A90':{
      const effects=b.allies[t].masterEffects,v=effects[act.seed],count=Math.min(2,v.remaining);
      healAlly(data,g,b,t,masterRegenAmount(data,g,b,t,v)*count*cm);
      v.remaining-=count;if(!v.remaining)delete effects[act.seed];break;
    }
    case 'V2-dancer-A90':
      for(const [k,key]of [[t,'def'],[u,'str']])grantMasterEffect(b,k,s.id,{values:{[key]:rate*cm},source:i,remaining:1,skillId:s.id,highestOnly:true});
      a.supportDanceGroup='support';break;
    case 'V2-strategist-A90':{
      const pos=k=>b.queue.findIndex(x=>x.side==='ally'&&x.i===k);
      const x=pos(t),y=pos(u);
      [b.queue[x],b.queue[y]]=[b.queue[y],b.queue[x]];
      b.swappedRound=b.round;break;
    }
    case 'V2-apothecary-A90':{
      const e=b.enemies[t],damage=Math.min(e.hp,Math.max(1,Math.round(poisonAdvance(data,g,b,t,rate)*cm)));
      if(e.stepDotRound!==b.round)e.stepDotRoom=Math.max(1,Math.round(e.maxHp*f(data,'dot_tick_cap')));
      e.stepDotRound=b.round;e.stepDotRoom-=damage;
      if(e.multiActionEffects?.round===b.round)e.multiActionEffects.dotRoom=e.stepDotRoom;
      if(e.gardenDotRoom!=null)e.gardenDotRoom=Math.min(e.gardenDotRoom,e.stepDotRoom);
      if(--e.statuses.poison.turns<=0)delete e.statuses.poison;
      recordHit(b,'enemy',t,damage,{side:'ally',i});e.hp-=damage;
      log(b,e.name+'に毒で'+damage+'のダメージ');break;
    }
    case 'V2-saint-A90':
      (b.dawn??=[]).push({owner:i,target:t,round:b.round+1,rate:Math.min(1,rate*cm+ruleNumber(data,m,'f2Revive'))});break;
    default:return false;
  }
  return true;
}
function expandAttack(data,g,b,i,s,act,correct){
  if(!s.f2Plan||s.effect.jump_landing)return s;
  const a=b.allies[i],m=g.party[i],e={...s.effect},r=e.rules={...e.rules};
  switch(s.id){
    case 'V2-berserker-A90':{
      const spent=Math.ceil(a.anger/2);
      if(correct){a.anger-=spent;e.m*=1+.34*spent;}
      break;
    }
    case 'V2-samurai-A90':r.stance={mode:'guard',turns:3,values:{cut:.15},counter:{m:.4,element:'slash',direct:true}};break;
    case 'V2-assassin-A90':if(b.enemies[act.target]?.statuses.sleep){e.m=r.sleepPower;e.defign=.40;}break;
    case 'V2-puppeteer-A90':a.puppet.hp-=Math.ceil(a.puppet.maxHp*.25);r.stagecraft={puppetAttack:true};break;
    case 'V2-machinist-A90':a.machine.hp-=volleyCost(data,m,a.machine);r.industry={needsMachine:true,formula:true};break;
    case 'V2-demon_lord-A90':e.m+=.03*Math.min(30,a.echoMp);r.sea_formula=true;break;
    case 'V2-sword_saint-A90':if(a.legendChain.count===3)e.m=r.thirdPower;delete a.legendChain;break;
    case 'V2-sage-A90':
      e.element=a.bridgeElement;s={...s,elements:[e.element]};
      b.allies[act.secondaryTarget].bridge=e.element;break;
  }
  return {...s,effect:e};
}
function giveMaxShield(data,g,b,t,key,rate,turns,i){
  const effects=b.allies[t].masterEffects;
  const shield=receivedShieldAmount(data,g,b,t,key,maxHp(data,g.party[t])*rate);
  if(!shield||shield<=(effects[key]?.shield??0))return false;
  grantMasterEffect(b,t,key,{source:i,remaining:turns,shield});
  return true;
}
function lowestAlive(data,g,filter=()=>true){
  const ratio=t=>g.party[t].hp/maxHp(data,g.party[t]);
  return g.party.flatMap((m,t)=>m.hp>0&&filter(t)?[t]:[]).sort((x,y)=>ratio(x)-ratio(y)||x-y)[0];
}

function afterExpandedAttack(data,g,b,i,s,hits,normal) {
  const m=g.party[i],a=b.allies[i],state=a.advancedAction;
  if(!state||b.voluntaryActor!==i||s?.effect.rules?.proxy_attack||masterTags(s).some(t=>['trap','reaction','followup'].includes(t)))return;
  const single=s?.effect.tgt!=='all'&&s?.effect.tgt!=='random';
  const primary=hits.filter(h=>h.damage>0);
  if(primary.length)state.hitExpanded=true;
  if(normal||s?.kind==='attack')a.attackedRound=b.round;
  for(const h of primary){
    const e=b.enemies[h.target];
    if(s?.id==='V2-thief-A90'&&e.lastOpportunityRound!==b.round)
      e.stepSignal={owner:i,round:b.round,points:s.effect.rules.expansion};
    if(h.killed){
      state.bodyKill=true;
      for(const [owner,round]of Object.entries(e.witnesses??{})){
        if(+owner!==i&&round===b.round&&g.party[owner].hp>0)b.allies[owner].witness={until:b.round+1,except:h.target};
      }
    }else if(single&&perk(data,m,'executioner'))(e.witnesses??={})[i]=b.round;
  }
  if(!primary.length)return;
  if(s?.id==='V2-white_mage-A07'&&g.party.every(p=>p.hp>maxHp(data,p)*.5))state.earnHeal=true;
  if(s?.id==='V2-necromancer-A01'&&state.fullSoul)giveMaxShield(data,g,b,i,'soulReserve',.06,2,i);
  if(s?.id==='V2-summoner-A02'){
    const t=lowestAlive(data,g);
    if(t!=null&&a.f2Prev==='V2-summoner-A03')giveMaxShield(data,g,b,t,'earthPact',.06,2,i);
    if(t!=null&&a.f2Prev==='V2-summoner-A04')healAlly(data,g,b,t,maxHp(data,g.party[t])*.06);
  }
  if(s?.id==='V2-hero-A01'&&state.bodyKill&&!a.savedFriend){
    const t=lowestAlive(data,g,k=>k!==i&&state.criticalFriends?.includes(k)&&g.party[k].hp<=.3*maxHp(data,g.party[k]));
    if(t!=null&&giveMaxShield(data,g,b,t,'rescueSlash',.08,1,i))a.savedFriend=true;
  }
  if(!single||!weaponSkill(s))return;
  if(a.prayers&&gearDef(data,m.equip.weapon)?.kind==='spear'){
    const heal=perk(data,m,'warrior_monk');
    if(heal)for(const [k,p]of g.party.entries())if(p.hp>0)healAlly(data,g,b,k,heal*maxHp(data,p));
  }
  if(b.commandRound!==b.round&&!(s.id==='V2-overlord-A01'&&!a.f2Acted)){
    const team=b.allies.flatMap((x,k)=>k!==i&&x.attackedRound===b.round?[k]:[]);
    if(team.length>=3){
      const shield=perk(data,m,'overlord'),t=lowestAlive(data,g,k=>team.includes(k));
      if(shield&&t!=null&&giveMaxShield(data,g,b,t,'rearCommand',shield,1,i))b.commandRound=b.round;
    }
  }
}

function finishExpanded(data,g,b,i,s,act,correct) {
  const a=b.allies[i],m=g.party[i],state=a.advancedAction;
  if(!state?.executed)return;
  if(b.spoils&&b.spoils.owner!==i)delete b.spoils;
  if(state.bodyKill&&b.spoilsRound!==b.round){
    const rate=perk(data,m,'pirate');
    if(rate&&!b.spoils){b.spoils={owner:i,until:b.round+1,rate};b.spoilsRound=b.round;}
  }
  if(state.bodyKill&&weaponSkill(s)&&a.comboStage>=1&&perk(data,m,'monk')&&passiveRules(data,m).some(x=>x.combo))
    a.keepCombo={stage:a.comboStage,id:s.id};
  else delete a.keepCombo;
  delete a.shadowSave;
  delete a.bridge;
  a.healSave=!!state.earnHeal;
  a.nextSong=state.endedSong?{id:state.endedSong,rate:perk(data,m,'bard')}:null;
  a.lossId=state.stagecraftOutcome?.won===false&&state.hitExpanded&&correct&&!state.followupBet&&!s?.isFinal?s.id:null;
  a.prayers=false;
  if(['V2-warrior_monk-A05','V2-warrior_monk-A07'].includes(s?.id)&&canReceive(g,b,act.target)){
    a.prayers=a.prayerTarget!=null&&a.prayerTarget!==act.target;
    a.prayerTarget=act.target;
  }else delete a.prayerTarget;
  a.lastWeaponTarget=weaponSkill(s)?act.target:null;
  a.bridgeElement=['V2-sage-A01','V2-sage-A03'].includes(s?.id)?act.element:null;
  a.echoMp=s?.kind==='attack'&&s.effect.base==='mag'&&!s.isFinal&&!s.effect.rules?.proxy_attack&&s.id!=='V2-demon_lord-A90'&&state.mpPaid>0
    ?state.mpPaid/(1+(data.balance.mp_rules?.skill_mp_per_lv??0)*(m.lv-1)):0;
  if(b.dawn)b.dawn=b.dawn.filter(r=>g.party[r.target].hp===0);
}

function incomingExpansion(b,t,e,displayed){
  const a=b.allies[t],clock=b.enemyActionClock;
  if(a.incoming?.clock!==clock){
    let cut=0;
    for(const key of ['shardGuard','riposte']){
      const v=a[key];
      if(v?.enemy===e&&v.until>=b.round&&clock>v.after){cut+=v.rate??.30;delete a[key];}
    }
    if(a.bloodGuard){cut+=.25;delete a.bloodGuard;}
    a.incoming={clock,cut,multi:a.multiGuard?.rate??0,index:0};
    delete a.multiGuard;
  }
  const state=a.incoming;
  // Some attacks are a single damage roll displayed as multiple equal parts.
  const portion=state.index++?1:1-1/Math.max(1,displayed??1);
  return state.cut+portion*state.multi;
}
function counterScale(data,g,b,t,e){
  const rate=perk(data,g.party[t],'knight');
  if(!rate)return 1;
  b.allies[t].riposte={enemy:e,until:b.round+1,after:b.enemyActionClock,rate};
  return .8;
}
