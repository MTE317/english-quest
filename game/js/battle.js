Warning: truncated output (original token count: 80491)
Total output lines: 5065

import {
  arcanaCureStatus, curedBy, danceCureIds, encourageCureIds, mysticCureStatus, universalCureStatus,
} from './skill-cure-targets.js';
import {legendFirst,legendValue,legendTarget,legendTargetBlock,legendBlock,firstLegendMpSave,firstLegendMpCost,
  legendDamage,legendFinish,legendOnCover,runLegendFirst} from './legend-first-skill-refresh.js';
import {industryRule,industryMachine,repairable,industryGuardActive,industryTargetBlock,transformIndustry,industryDamage,industryPart,industryPartyDamage,industryPartyAccuracy,resolveIndustrySupport,industryAffinity,finishIndustryEnemy} from './industry-skill-refresh.js';
import {soulCondition,soulSkillMultiplier,soulOutgoingBonus,beginSoulAction,finishSoulEnemy,grantSoul,canGhostStrike} from './soul-skill-refresh.js';
import {horizonRule,horizonChoices,horizonTarget,horizonBlock,horizonTargetBlock,horizonAtRound,horizonAtAlly,
  horizonThrift,horizonPartyMpSave,horizonMpSave,horizonOpportunityDone,horizonAttackBonus,runHorizon} from './horizon-skill-refresh.js';
import {tacticsOffense,tacticsCut,tacticsEvasion,tacticsEvadeCounter,consumeTacticsGuard,tacticsAttackSpent,consumeTacticsHeal,finishTacticsEnemy} from './tactics-skill-refresh.js';
import { applySupportSkill, supportElementAffinity, supportElementPart, supportEntry, supportFieldResist,
  supportMpRate, supportPrevented, supportRule, supportSkillBlock, supportSkillPower, supportStatusRate,
  supportTargetBlock } from './support-skill-refresh.js';
import { battleMpBudgetActive, deliverBattleMp, generationBudgetBlock } from './battle-mp-budget.js';
import { refreshSkillAvailable, usesSkillRefresh } from './skill-refresh.js';
import { applyGardenSkill, gardenBeast, gardenBlock, gardenMaxHp, gardenRule, gardenTargetKind, gardenValue, usefulGardenTarget } from './garden-skill-refresh.js';
import { applySovereignSupport, sovereignRule, sovereignTarget, sovereignValue, sovereignMax, sovereignEffects, sovereignSupportBlock, sovereignMagicAction, sovereignMagic, sovereignWeapon } from './sovereign-skill-refresh.js';
import { activeDevice, applyStagecraft, directStagecraftAttack, stagecraftBlock, stagecraftRoll, stagecraftRule, stagecraftTarget, stagecraftTargetBlock, stagecraftValue } from './stagecraft-skill-refresh.js';
import { readCombatFormula, normalizeAttackElements, weaponSkillElements, weaponSkillShares, affinityAverage, splitAffinityLabel, splitDamage, isPhysicalElement, defenseFactor, referenceEquipment, attackReference } from './combat-formula.js';
import { activeOnHitStacking, combinedNormalBleed, normalOnHitRates, ON_HIT_STACKING_GENERATION } from './on-hit-status.js?v=status-after-mnd-1';
import { definitionForInstance, individualWeaponRules, weaponCategoryTraits } from './individual-equipment.js?v=status-after-mnd-1';
import { affixBattleV2, affixBattleLimit, equipmentRate, cappedEquipmentRate, generatedShieldAmount, receivedSpellHealing } from './affix-combat-v2.js?v=status-after-mnd-1';
import { AFFIX_V2, randomOnHitCandidate } from './affix-rulebook-v2.js?v=status-after-mnd-1';
import { DEX_COMBAT, usesMndHealing, battleCombatGeneration, memberCombatGeneration, normalizedFleeBase, stagedWeaponBalance, weaponAbilityContribution } from './combat-rulebook.js?v=mnd-healing-1';
import { skillEquipmentBlock } from './skill-equipment.js?v=shield-skills-1';
import { equipmentTier } from './equipment-scaling.js?v=rarity-release-1';
import { activeRewardProfile, fixedBattleRewards, monsterStealIds, snapshotRewardProfile } from './monster-rewards.js?v=status-after-mnd-1';
import { redesignChoices, redesignCoverFor, chargeForbidden, conditionalPower, advanceRedesignPhase } from './enemy-actions-v2.js?v=enemy-tactics-map5-1';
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
import { trioItems, trioResourceChoices, trioModeChoices, trioBlock, trioTargetBlock, apothecaryEffectTargetBlock, apothecaryEffectTargets, clearTrio, finishTrioOpportunity, runTrio } from './trio-combat.js?v=status-after-mnd-1';
import { natureResources, natureBlock, natureTargetBlock, natureMpSave, natureEvasion, natureIncomingCut,
  natureAttackBonus, clearNature, finishNature, runNature } from './nature-combat.js?v=status-after-mnd-1';
import { legendaryTarget, legendaryBlock, legendaryTargetBlock, legendaryMpSave, legendaryAttackBonus, legendaryAccuracy,
 legendaryAttackUsed, legendaryIncomingCut, legendaryElementCut, legendaryAfterDamage, legendaryOnCover, legendaryOnHit,
 clearLegendary, finishLegendaryOpportunity, runLegendary } from './legendary-combat.js?v=status-after-mnd-1';
import {finalTarget,finalBlock,finalTargetBlock,finalMpSave,finalDamageMultiplier,finalIncomingCut,finalBeforeFatal,
 finalOnKO,finalOnHit,finalOnCover,clearFinal,finishFinalOpportunity,runFinal} from './legendary-final-combat.js?v=status-after-mnd-1';
import { civicItems, civicBlock, civicTargetBlock, clearCivic, finishCivicOpportunity, finishCivicEnemy,
  civicIncomingCut, civicAttackBonus, civicOnHit, runCivic } from './civic-combat.js?v=status-after-mnd-1';
import { weaponHands } from './dual-wield.js?v=dual-wield-1';
import { computeStats, mndHealingBase, equipmentHealingBonus, dexWeaponReference, commonWeaponSupport, gearDef, weaponPower, spellPower, scytheSpellPower, maxHp, maxMp, gearEffects, affixSum, memberCanAct, offhandWeapon } from './character.js?v=status-after-mnd-1';
import { actionSkills, ultimateSkill, memberMods, effectiveSkill } from './growth.js?v=status-after-mnd-1';
import { monsterUnlocks } from './monster-catalog.js?v=guild-points-1';
import { encounterMonsters, learnMonsterHp, learnMonsterElements, learnMonsterStates, hitEffectiveness, knownMonsterAffinities } from './monster-knowledge.js?v=battle-affinity-preview-1';
import { masterTags, weaponSkill, songSkill, healingSkill, weaponAllowed, passiveRules, ruleNumber, matchesTag,
  applySongFinale, scopeMatches, masterCondition, grantProtection, masterDamageBonus, masterCritBonus, masterEvasionBonus, masterCutBonus, grantMasterEffect, masterBuff, masterMpSave,
  masterHealingBonus, masterStatusResist, masterStatusMultiplier, beginMasterAction, startMasterOpportunity, finishMasterOpportunity,
  masterCoverTarget, onMasterCover, hpPayment, spendHpPayment, ownedBlessing, advancedSkillBlock, advancedTargetBlock, payAdvancedCosts,
  masterShieldRoom, grantBlessing, absorbMasterShields, resolveBrokenBlessings,
  activeDuel, tacticalDefIgnore, prepareDuelAttack, targetedEvasion, readGuardCut, finishReadGuards,
  consumeStatusPreparation, clearDefeatedTacticalTargets, resetTacticalState, duelVictory, noteDuelHit, applyTacticalRules,
  directMagic, cloneCount, snapshotCloneDefense, cloneDefense, specialistAccuracy, specialistCrit,
  notePrimaryKill, recordSelfSupport, applySpecialistRules,
  activeMark, preparePursuitAttack, pursuitAccuracy, conditionalTargetCrit, pursuitDefIgnore, pursuitStatusBonus,
  recordPrimaryHits, preparationSnapshot, recordPreparation, applyPursuitJumpRules, isAirborne, landingAction,
  applyFirearmSeaArcaneRules, activeField, ownCurseMark } from './job-combat.js?v=status-after-mnd-1';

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
const weaponTraits = (data, gear, subject) => weaponCategoryTraits(data, gear && data.weaponTypes.get(gearDef(data, gear).kind), subject);

/** スキルの st にある名前で、status_effects.csv にないもの（sim と同じ扱い） */
// Keep legacy intrinsic lookup semantics. V2 always resolves the same final instance values as the field UI.
const battleAffix = (data, member, key, includeFixed = null) => affixSum(member,key,data,{includeFixed:includeFixed != null});
const battleGearEffects = (data, member, gear) => gearEffects(gear,
  gear.effectSchema === AFFIX_V2 ? definitionForInstance(data,gear) : null, data, member);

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
const STATUS_TIERS = Object.freeze({ '★': 2, '◎': 1.5, '〇': 1, '△': 0.5, '×': 0 });

/** 全状態異常・弱体の味方側付与率。耐性100%は完全無効。 */
export function allyStatusChance(data, game, b, i, id, rate, stats = battleStats(data, game, b, i)) {
  const st = data.statusEffects.get(id);
  const group = st?.group ?? '弱体化';
  const resist = clamp(stats.statusResist + battleAffix(data,game.party[i], `STATUS_RES:${id}`) / 100
    + bval(b.partyBuffs, 'sres:すべて') + bval(b.incenseBuffs ?? {}, 'sres:すべて')
    + bval(b.partyBuffs, 'sres:' + group) + bval(b.incenseBuffs ?? {}, 'sres:' + group) + partyPassive(data, game, b, 'party_sres')
    + masterStatusResist(data, game, b, i, id), 0, f(data, 'status_resist_cap'));
  if (st && memberMods(data, game.party[i]).nopoison && st.kind.startsWith('dot') && st.cure.includes('毒消し')) return 0;
  const shrine = mysticPassive(data, game.party[i], 'shrine_maiden_P04');
  const extra = shrine && b.allies[i].masterEffects?.kagura ? 1 - shrine.rate : 1;
  return clamp(rate * (1 - resist) * masterStatusMultiplier(data, game, b, i, id) * extra
    * (1 - clamp(bval(b.partyBuffs, 'immune'), 0, 1)), 0, 1);
}

/** 敵側の状態異常・能力弱体の共通付与率。 */
export function enemyStatusChance(data, enemy, round, id, rate, control = false) {
  let p = rate * (STATUS_TIERS[enemy.statusAffinity?.[id]] ?? 1);
  if (enemy.boss) {
    if (f(data, 'boss_status_immune').includes(id)) return 0;
    if (control) {
      if ((enemy.controlGuardUntil ?? 0) >= round && enemy.controlGuardUntil > 0) return 0;
      p *= f(data, 'boss_control_mul') * 0.5 ** (enemy.statusHits?.[id] ?? 0);
    } else p *= f(data, 'boss_status_mul');
  }
  return clamp(p, 0, f(data, 'status_rate_cap'));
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
 * @param opts { lv, dungeonId, boss, eliteId }
 */
const enemyMpCapacity = (level, boss) => Math.max(4, Math.round(6 + level * 0.6)) * (boss ? 2 : 1);

export function makeEnemy(data, monsterId, { lv, dungeonId = null, boss = false, eliteId = null } = {}) {
  const m = data.monsters.get(monsterId);
  if (!m) throw new Error(`monsters.csv に ${monsterId} がない`);
  const dg = dungeonId ? data.dungeons.get(dungeonId) : null;
  const star = dg?.rank ?? m.rank;
  const placement = dg?.worldKey && data.encounterStatsByStar?.get(star)?.get(monsterId);
  const fixed = placement ?? m.fixedStats;
  if (fixed) {
    lv = fixed.level;
    boss = boss || m.isBoss;
    eliteId = eliteId && m.eliteEligible && !boss ? 'elite' : null;
    if (placement && eliteId) lv = Math.max(lv, star * 10 - 2);
  }
  const elite = !fixed && eliteId ? data.elitePrefixes.find((e) => e.id === eliteId) : null;
  const em = elite?.mods ?? { muls: {}, other: {} };
  const E = data.balance.enemy;
  const muls = {
    hp_mul: m.hpMul * (em.muls.hp_mul ?? 1), atk_mul: m.atkMul * (em.muls.atk_mul ?? 1),
    def_mul: m.defMul * (em.muls.def_mul ?? 1), res_mul: m.resMul * (em.muls.res_mul ?? 1), spd_mul: m.spdMul * (em.muls.spd_mul ?? 1),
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
    monsterId, name: elite ? `${elite.prefix}${m.name}` : m.name, icon: m.icon, lv, boss, eliteId,
    statusAffinity: m.statusAffinity, tactics: m.tactics, buffs: {},
    skillProfile: m.skillProfile ? structuredClone(m.skillProfile) : undefined,
    types: m.types, weak: m.weak, resist: m.resist, strongWeak: m.strongWeak, immune: m.immune, magicRate: m.magicRate,
    status: elite?.mods.status?.id ?? m.status, statusRate: elite?.mods.status?.rate ?? m.statusRate,
    attackElement: elite?.mods.element ?? m.attackElement,
    evasion: em.other.eva ?? 0, regen: em.other.regen ?? 0,
    hp: maxHpV, maxHp: maxHpV, str: atk, mag: atk,
    def: evaluate(f(data, 'enemy_def'), env), res: evaluate(f(data, 'enemy_res'), env), spd: evaluate(E.spd, env),
    statuses: {}, debuffs: {}, statusHits: {}, revealed: false, controlGuardUntil: 0,
  };
  if (fixed) {
    for (const key of ['hp','mp','str','mag','def','res','spd']) {
      enemy[key] = Math.round(fixed[key] * (eliteId ? data.monsterElites.statMultipliers[key] : 1) * 100) / 100;
    }
    enemy.hp = Math.round(enemy.hp); enemy.mp = Math.round(enemy.mp);
    enemy.maxHp = enemy.hp; enemy.maxMp = enemy.mp; enemy.statsVersion = 1;
    enemy.baseStats = { ...fixed, level: lv };
    if (placement) {
      enemy.star = star;
      if (enemy.skillProfile && !data.encounterStatPreview) enemy.skillProfile.level = lv; // keep the authored tactics unchanged in the versioned preview
    }
  }
  if (dungeonId && data.worldRoutes?.version === 2 && !data.worldRoutes.legacyMap1Encounter
    && data.worldRoutes.nodes.some(node=>node.id === dungeonId)) {
    const profile = snapshotRewardProfile(data, monsterId);
    if (profile) enemy.rewardProfile = profile;
  }
  return enemy;
}

// ---------------- 戦闘を始める ----------------
/**
 * @param enemies makeEnemy で作った敵の配列
 * @param seed 乱数の種（整数）
 */
export function createBattle(data, game, { enemies, seed = Date.now(), canFlee = true, firstBattle = false, healingRulesGeneration = game.healingRulesGeneration, onHitStackingGeneration = activeOnHitStacking(data), horizonMpBudget = null } = {}) {
  encounterMonsters(game, enemies);
  const b = {
    ...(usesSkillRefresh(data,game)&&game.skillRefreshVersion>=11&&horizonMpBudget?{horizonMpBudget:structuredClone(horizonMpBudget)}:{}),
    ...(usesSkillRefresh(data, game)
      ? { combatFormula: { mode: 'split', equipmentElements: 'C50' } } : {}),
    ...(game.affixRulesGeneration === AFFIX_V2 ? { affixRulesGeneration:AFFIX_V2 } : {}),
    ...(onHitStackingGeneration === ON_HIT_STACKING_GENERATION ? { onHitStackingGeneration } : {}),
    ...(individualWeaponRules(data,game) ? { individualWeaponRules:true } : {}),
    ...(usesMndHealing(data, { healingRulesGeneration }) ? { healingRulesGeneration } : {}),
    v: 1, rng: seed >>> 0, round: 0, queue: [], turn: null, result: null, canFlee, firstBattle,
    allies: game.party.map((m) => ({
      statuses: Object.fromEntries((m.persist ?? []).filter((id) => data.statusEffects.has(id) && id !== 'stun' && id !== 'taunt').map((id) => [id, { turns: data.statusEffects.get(id).turns, n: 1, ...m.persistState?.[id],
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
      const shield=Math.min(masterShieldRoom(data,game,b,i),Math.floor(maxHp(data,member)*rule.rate));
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
  return b;
}

function log(b, text) {
  b.log.push(text);
  if (b.log.length > 40) b.log.splice(0, b.log.length - 40);
}

// 演出用の命中情報は処理中だけ集め、セーブには入れない。
const hitCollectors = new WeakMap();
const recoveryCollectors = new WeakSet();

export function collectBattleHits(b, advance, { recoveries = false } = {}) {
  if (recoveries) recoveryCollectors.add(b);
  const hits = [];
  hitCollectors.set(b, hits);
  try {
    advance();
    return hits;
  } finally {
    hitCollectors.delete(b);
    recoveryCollectors.delete(b);
  }
}

function recordHit(b, side, i, damage, source, effectiveness = 'normal') {
  if (damage > 0 || effectiveness === 'immune') hitCollectors.get(b)?.push({ target: { side, i }, source, damage, effectiveness });
}

function recordRecovery(b, side, i, amount, resource = 'HP') {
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

export function battleStats(data, game, b, i) {
  const m = game.party[i];
  const st = computeStats(data, m, battleCombatGeneration(data, b));
  const a = b.allies[i];
  const down = Boolean(a.statuses.statdown);
  for (const k of playerAbilityKeys(data, b)) {
    const buff = bval(b.partyBuffs, k) + bval(a.buffs, k) + masterBuff(data, game, b, i, k)
      + (k==='mag'?a.legendForm?.mag??0:0)
      + (k === 'res' && b.round <= 3 ? partyPassive(data, game, b, 'start_res') : 0);
    const debuff = bval(a.buffs, 'down:' + k) + masterBuff(data, game, b, i, 'down:' + k) + (down ? OLD_DOWN_RATE : 0)
      + (k === 'str' && has(a, 'dot_strdown', data) ? OLD_DOWN_RATE : 0);
    st[k] *= statModifier(data, buff, debuff);
  }
  st.crit = Math.min(f(data, 'crit_cap'), st.crit + bval(a.buffs, 'crt') + masterBuff(data, game, b, i, 'crt') + masterCritBonus(data, game, b, i));
  st.evasion = Math.min(f(data, 'evasion_cap'), st.evasion + bval(b.partyBuffs, 'eva') + bval(a.buffs, 'eva') + masterBuff(data, game, b, i, 'eva') + masterEvasionBonus(data, game, b, i) + natureEvasion(data,game,b,i));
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
  bval(enemy.debuffs, key) + Object.values(enemy.masterDebuffs ?? {}).filter(e => e.stat === key).reduce((sum, e) => sum + e.value, 0)
    + (enemy.statuses.statdown ? OLD_DOWN_RATE : 0));

function startRound(data, game, b) {
  b.round += 1;
  if(b.allies.some(industryMachine))industryMachineRound(data,game,b);
  for(const q of b.gardenMealQueue??[]) if(q.round===b.round && canAct(game,b,q.actor))
    for(const [i,m] of game.party.entries()) if(m.hp>0&&!isPetrified(b,i)) healAlly(data,game,b,i,q.amount);
  if(b.gardenMealQueue) b.gardenMealQueue=b.gardenMealQueue.filter(q=>q.round>b.round);
  if(b.horizonForecasts?.length)horizonAtRound(data,game,b,horizonContext(data,game,b));
  const units = [];
  game.party.forEach((m, i) => {
    if (m.hp <= 0) return;
    let spd = battleStats(data, game, b, i).spd * (1 + (b.round === 1 ? (affixBattleV2(data,b)?cappedEquipmentRate(data,m,'FIRST_SPD'):equipmentRate(data,m,'FIRST_SPD')) + ruleNumber(data, m, 'first_spd') + ruleNumber(data,m,'tactics_first_speed') + (game.skillRefreshVersion>=9?gardenValue(passiveRules(data,m),'openingSpeed'):0) : 0));
    if (b.allies[i].tacticsNextSpeed) {spd *= 1 + b.allies[i].tacticsNextSpeed; delete b.allies[i].tacticsNextSpeed;}
    if (b.round === 1 && memberMods(data, m).first) spd += 1e6; // 早撃ち：1ターン目は必ず先に動く
    units.push({ side: 'ally', i, spd });
  });
  b.enemies.forEach((e, i) => {
    if (enemyCanAct(e)) units.push({ side: 'enemy', i, spd: e.spd * statModifier(data, bval(e.buffs ?? {}, 'spd'), enemyStatDebuff(data, e, 'spd'), e.boss) });
  });
  for (const u of units) u.spd *= between(b, f(data, 'turn_rand'));
  units.sort((x, y) => y.spd - x.spd);
  b.queue = units.map(({ side, i, spd }) => ({ side, i, spd }));
}

function endRound(data, game, b, onEnemyAction) {
  // 時間差の攻撃
  for (const d of b.delayed) {
    d.turns -= 1;
    if (d.turns === 0 && enemyCanAct(b.enemies[d.target])) {
      hitEnemy(data, game, b, d.actor, d.target, d.damage, { ...d, prefix: '刻印が発動！' });
    }
  }
  b.delayed = b.delayed.filter((d) => d.turns > 0);
  for (const [i, m] of game.party.entries()) {
    if (m.hp > 0 && expireDoom(data, b, b.allies[i], m.name)) koAlly(game, b, i);
    // 石化などで行動列から外れた場合も一巡を一機会として期限を進める。
    if (b.allies[i].lastOpportunityRound !== b.round) {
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
  for(const [i,enemy] of b.enemies.entries()){
    const charge=enemy.redesignCharge;
    if(!charge||charge.round>b.round)continue;
    delete enemy.redesignCharge;
    if(checkEnd(game,b))break;
    if(!enemyCanAct(enemy)||chargeForbidden(enemy,charge.skill)) {log(b, `${enemy.name}の構えが崩れた`);continue;}
    enemyTurn(data,game,b,i,onEnemyAction,charge);
  }
  tick(b.partyBuffs);
  for (const a of b.allies) tick(a.buffs);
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
    log(b, b.enemies.some((enemy) => enemy.hp > 0) ? '残りの敵はすべて石化した！' : '敵をすべて倒した！');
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
      if (enemyCanAct(b.enemies[u.i])) enemyTurn(data, game, b, u.i, onEnemyAction);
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
    }
    tickStatuses(data, b, a, m.name);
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
    if (st) log(b, name + 'の' + st.name + 'が治った');
  }
}

function blockedAction(data, b, unit) {
  let skip = null;
  for (const id of Object.keys(unit.statuses)) {
    const st = data.statusEffects.get(id);
    if (!st) continue;
    if (['skip_until_hit', 'skip_once', 'petrify'].includes(st.kind)) skip = st;
    if (st.kind === 'skip_chance' && chance(b, st.value)) skip = st;
  }
  return skip;
}

function forcedAction(data, b, unit) {
  const charm = statusOfKind(unit, 'charm', data);
  if (charm) return data.statusEffects.get(charm);
  const confusion = data.statusEffects.get(statusOfKind(unit, 'random_target', data));
  return confusion && chance(b, confusion.value) ? confusion : null;
}

function updateMp(data, statuses, resources, maximum, regen) {
  if (!Number.isFinite(resources.mp) || !Number.isFinite(maximum)) return;
  const leak = data.statusEffects.get(statusOfKind({ statuses }, 'mp_drain', data));
  if (leak) resources.mp = Math.max(0, resources.mp - Math.max(1, Math.round(maximum * leak.value)));
  if (resources.hp > 0 && !statuses.petrify && regen > 0) {
    resources.mp = Math.min(maximum, resources.mp + Math.round(maximum * regen));
  }
}

function allyTurnStart(data, game, b, i) {
  const m = game.party[i];
  const a = b.allies[i];
  const mx = maxHp(data, m);
  const statuses = a.statuses;
  if(b.horizonForecasts?.length)horizonAtAlly(data,game,b,i,horizonContext(data,game,b));
  horizonPartyMpSave(data,game,b);
  startMasterOpportunity(data, game, b, i, masterContext(data, game, b));
  for (const [id, state] of Object.entries(statuses)) {
    const st = data.statusEffects.get(id);
    if (!START_DOT.has(st?.kind)) continue;
    damageAlly(data, game, b, i, mx * st.value * (state.n ?? 1), m.name + 'は' + st.name + 'で');
    if (st.kind === 'dot_rising') state.n = (state.n ?? 1) + 1;
    if (m.hp <= 0) break;
  }
  const mods = memberMods(data, m);
  updateMp(data, statuses, m, maxMp(data, m), bval(a.buffs, 'mp_regen') + bval(b.partyBuffs, 'mp_regen'));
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
  if (bleed) damageAlly(data, game, b, i, maxHp(data, m) * bleed.value, m.name + 'は出血で');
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

function damageAlly(data, game, b, i, amount, prefix, source) {
  const m = game.party[i];
  let dmg = Math.max(1, Math.round(amount));
  if (source?.side === 'enemy') {
    dmg = absorbMasterShields(b, i, dmg, source, absorbed => log(b, `${m.name}の防護が${absorbed}のダメージを防いだ`));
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
    const personal=sovereignValue(passiveRules(data,m),'selfWard');
    if(ward||personal>0&&!a.sovereignPersonalSpent){
      if(ward){delete a.masterEffects[ward];if(e.sovereignWard)b.sovereignWardUsed=true;}
      else a.sovereignPersonalSpent=true;
      m.hp=Math.max(1,Math.floor(maxHp(data,m)*(e?.sovereignWard??(ward?0:personal))));
      log(b,`${m.name}は致命傷を耐えた`);return;
    }
  }
  if(m.hp<=0&&finalBeforeFatal(data,game,b,i,source)){log(b,`${m.name}は命の護符で踏みとどまった！`);return;}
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
  delete b.allies[i].masterCounter;
  b.allies[i].normalSkillReady = false;
  log(b, `${m.name}は倒れた`);
}
export const battleMaxHp=(data,game,b,i)=>gardenMaxHp(maxHp(data,game.party[i]),b.allies[i]);
function healAlly(data, game, b, i, amount, overhealRate = 0, shieldCaster = null) {
  const m = game.party[i];
  if (m.hp <= 0) return 0;
  if (has(b.allies[i], 'noheal', data)) { log(b, `${m.name}は呪いで回復できない`); return 0; }
  amount *= 1 + Math.max(0, bval(b.allies[i].buffs, 'receive_heal'));
  const before = m.hp;
  const maximum = battleMaxHp(data,game,b,i);
  m.hp = Math.min(maximum, Math.round(m.hp + amount));
  if (overhealRate > 0) {
    const excess = Math.max(0, Math.round(amount) - (m.hp - before));
    const old = bval(b.allies[i].buffs, 'barrier');
    const barrier=shieldCaster ? generatedShieldAmount(data,b,shieldCaster,excess*overhealRate):excess*overhealRate;
    const shield = Math.min(Math.floor(maximum * f(data, 'overheal_shield_hp_cap')), Math.floor(barrier),masterShieldRoom(data,game,b,i)+old);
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
  const reduction = Math.min(cap, battleAffix(data,member, 'MP_SAVE') / 100
    + (neutralMagic ? memberMods(data, member).neutral_magic_mp_save ?? 0 : 0)
    + sovereignMp + master.rate + supportMpRate(data,member,skill,battle) + natureMpSave(data,member,skill,battle,actor)
    + legendaryMpSave(data,member,skill,battle,actor)
    + finalMpSave(data,member,skill,battle,actor)
    + horizonMpSave(data,member,skill,battle,actor)+firstLegendMpSave(data,member,skill,battle,actor));
  if(skill.id==='druid_A07'&&actor!=null&&battle?.allies[actor]?.beast)return 0;
  const weaponSkill = skill.kind === 'attack' && (skill.effect?.base ?? 'weapon') === 'weapon';
  const weaponMul = weaponSkill ? weaponTraits(data, member.equip?.weapon, battle??member).weapon_skill_mp_mul ?? 1 : 1;
  const multiplier = Math.max(1 - cap, (1 - reduction) * weaponMul);
  const base = skill.mp * (1 + rate * (member.lv - 1));
  let value = Math.ceil(base * multiplier);
  if (master.minimum > 0) {
    const floor = Math.ceil(base * (1 - cap));
    const costWithMinimumSaving = Math.max(floor, Math.ceil(base * weaponMul) - master.minimum);
    value = Math.min(value, costWithMinimumSaving);
  }
  if (skill.mp>0&&!skill.isFinal&&masterTags(skill).includes('summon')) {
    const rate=passiveRules(data,member).reduce((a,p)=>Math.max(a,p.arcana_overcast?.cost??0),0);
    if(rate>0)value+=Math.ceil(value*rate);
  }
  return skill.mp > 0 && !skill.isFinal ? firstLegendMpCost(data,member,skill,battle,actor,Math.max(data.basicJobRules?.rounding?.minimum_mp ?? 1, value)) : value;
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

// 現行世代で、怒気がない鎮心や、治療対象がない強行突破では手番を消費しない。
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
  if (battleCombatGeneration(data,b)!==DEX_COMBAT || !temple5HealingActions.has(skill.id)) return '';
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
  if (battleCombatGeneration(data,b)!==DEX_COMBAT || !merchantPreciseAllies.has(skill.id)) return '';
  const m=game.party[target],a=b.allies[i];
  if (!m?.hp || isPetrified(b,target)) return '生存している対象を選んでください';
  if (skill.id==='merchant_A01' && (a.supply??0)<3 && (a.supplyGained??0)<3) return '';
  if (skill.id==='merchant_A01'||skill.id==='merchant_A04')
    return masterShieldRoom(data,game,b,target,skill.id)>0 ? '' : '防護が上限に達している';
  return m.hp<maxHp(data,m) && !has(b.allies[target],'noheal',data) ? '' : 'HPを回復できない';
}
function temple6SupportBlock(data,game,b,i,skill) {
  if (skill.job!=='merchant' || battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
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
  if (battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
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
  if (skill.id!=='jester_A09' || battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
  const enemy=b.enemies[target];
  if (!enemyCanAct(enemy??{hp:0})) return '生存している敵を選んでください';
  if (enemy.statusAffinity?.taunt==='×'||enemy.boss&&f(data,'boss_status_immune').includes('taunt'))
    return '囮の誘導が効かない敵';
  return '';
}
function temple7SupportBlock(data,game,b,i,skill) {
  if (battleCombatGeneration(data,b)!==DEX_COMBAT) return '';
  const a=b.allies[i],m=game.party[i];
  if (skill.id==='jester_A07' && a.decoy?.hp>0 && a.decoy.hp>=a.decoy.maxHp) return '囮の耐久が満タン';
  if (skill.id==='gambler_A07' && a.comebackTickets>0) {
    const barrier = battleAffix(data,m,'OVERHEAL_SHIELD')>0 && masterShieldRoom(data,game,b,i)+bval(a.buffs,'barrier')>0;
    if (has(a,'noheal',data) || m.hp>=maxHp(data,m)&&!barrier) return 'HPを回復できない';
  }
  if (skill.id==='gambler_A03') {
    const ultimate=ultimateSkill(data,m);
    const eligible=ultimate && !(ultimateRules(data).once_per_battle && a.once.includes(ultimate.id))
      ? [...knownSkills(data,m),ultimate]:knownSkills(data,m);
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

function skillBlock(data, game, b, i, s) {
  const m = game.party[i];
  const a = b.allies[i];
  const equipmentReason = skillEquipmentBlock(data, m, s);
  if (equipmentReason) return equipmentReason;
  const fundingReason=isMpTransfer(s) ? mpTransferFundingBlock(data, game, b, i, s) : '';
  if (fundingReason) return fundingReason;
  const finaleReason = songEndBlock(game, b, i, s);
  if (finaleReason) return finaleReason;
  const shrineReason = shrineNoEffectBlock(data, game, b, i, s) || berserkerNoEffectBlock(data, b, i, s)
    || supportSkillBlock(data,game,b,i,s,supportContext);
  if (shrineReason) return shrineReason;
  const tacticsReason=temple4NoEffectBlock(data,game,b,s) || weaponSetupBlock(data,game,b,i,s) || temple5NoEffectBlock(data,game,b,s) || asceticNoEffectBlock(data,game,b,i,s);
  if (tacticsReason) return tacticsReason;
  const supportReason=temple7SupportBlock(data,game,b,i,s);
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
  const civicReason = civicBlock(data, game, b, i, s) || temple6SupportBlock(data,game,b,i,s);
  if (civicReason) return civicReason;
  const natureReason = natureBlock(data,game,b,i,s);
  if (natureReason) return natureReason;
  const legendaryReason = legendaryBlock(data,game,b,i,s) || legendaryNoEffectBlock(data,game,b,i,s);
  if (legendaryReason) return legendaryReason;
  const finalReason=finalBlock(data,game,b,i,s);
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

const BATTLE_ITEM_EFFECTS = ['heal_hp', 'heal_hp_pct', 'heal_hp_all', 'heal_hp_all_pct', 'heal_mp', 'heal_mp_pct', 'revive_pct', 'cure_status',
  'receive_heal', 'buff_str', 'buff_mag', 'buff_def', 'buff_res', 'buff_spd', 'buff_crt', 'escape', 'inspect_weakness'];
// 香（属性よけ・状態異常よけ）は戦闘の外で使い、数戦のあいだ効く（dungeon.js の useIncense）。
export const INCENSE_EFFECTS = Object.freeze(['resist_elem_all', 'resist_status_all']);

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
function skillMpBoost(data, game, b, actor, skill) {
  if (skill.isFinal || skill.kind !== 'attack' || skill.effect.base !== 'mag') return null;
  const member = game.party[actor];
  const boost = passiveRules(data, member).find(rule => rule.mp_boost)?.mp_boost;
  if (!boost || boost.mp_ratio == null) return boost;
  return { ...boost, mp: Math.ceil(skillMp(data, member, skill, { battle: b, actor }) * boost.mp_ratio) };
}

export function actionOptions(data, game, b, i) {
  const entry = s => {
    const boost = skillMpBoost(data, game, b, i, s);
    const targetReasons = s.effect.rules?.move_mark ? Object.fromEntries(b.enemies.map((_,index)=>[index,activeMark(game,b,i)?.target===index?'現在の標的と別の敵を選ぶ':''])) : s.kind === 'utility' && s.effect.rules?.steal ? Object.fromEntries(b.enemies.map((enemy, index) => {
      return [index, enemy.stolen ? 'すでに盗んでいる' : stealableIds(data, enemy).length ? '' : '盗める物を持っていない'];
    })) : {};
    // 実行時に対象ごとに確かめる条件は、メニューの段階でも示して押せないようにする（答えた後に失敗させない）。
    if (battleCombatGeneration(data,b) === DEX_COMBAT && temple4EnemyTargets.has(s.id))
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
    if (['archaeologist_A05', 'archaeologist_A08'].includes(s.id)) Object.assign(targetReasons, Object.fromEntries(b.enemies.map((enemy, index) => [index, enemy.civicMarks?.[i] ? '' : '鑑定印がない'])));
    const industryRepairReasons=industryRule(s)?.repair?Object.fromEntries(game.party.map((m,j)=>[j,m.hp>0&&repairable(b.allies[j])?'':'耐久が減った随伴物がいない'])):null;
    const allyTargetReasons = industryRepairReasons??( s.id === 'merchant_A03' || isMpTransfer(s) ? Object.fromEntries(game.party.map((_, index) => [index,
      mpTransferTargetBlock(data, game, b, i, index)])) : {});
    if(stagecraftRule(s)?.decoyMove) for(let t=0;t<game.party.length;t++) allyTargetReasons[t]=stagecraftTargetBlock(b,i,s,t,canAct(game,b,t));
    if(legendTarget(s)==='ally') for(let t=0;t<game.party.length;t++) allyTargetReasons[t]=legendTargetBlock(data,game,b,i,s,t);
    if(gardenRule(s)?.cultivate) for(let t=0;t<game.party.length;t++) allyTargetReasons[t]=usefulGardenTarget(b,s,t)?'':'継続回復中ではない';
    if(s.effect.rules?.blessing?.refresh)for(let target=0;target<game.party.length;target++){
      allyTargetReasons[target]=b.allies[target].masterEffects?.blessing?.shield?'':'更新対象の加護がない';
    }
    if (s.id === 'shrine_maiden_A02' && battleCombatGeneration(data, b) === DEX_COMBAT)
      Object.assign(allyTargetReasons, Object.fromEntries(game.party.map((_, index) => [index,
        shrineCureTargetBlock(data, game, b, index, s)])));
    if (s.kind !== 'revive') Object.assign(allyTargetReasons, apothecaryEffectTargets(data, game, b, s));
    const temple5Heal = temple5HealingActions.has(s.id) && battleCombatGeneration(data,b)===DEX_COMBAT;
    if (temple5Heal) Object.assign(allyTargetReasons,Object.fromEntries(game.party.map((_,index)=>
      [index,temple5AllyTargetBlock(data,game,b,s,index)])));
    const tacticsTarget = ['onmyoji_A03','onmyoji_A08','strategist_A03','strategist_A07'].includes(s.id)
      && battleCombatGeneration(data, b) === DEX_COMBAT;
    if (tacticsTarget) Object.assign(allyTargetReasons,Object.fromEntries(game.party.map((_,index)=>
      [index,temple4AllyTargetBlock(data,game,b,index,s)])));
    const merchantTarget=merchantPreciseAllies.has(s.id) && battleCombatGeneration(data,b)===DEX_COMBAT;
    if (merchantTarget) {
      Object.assign(allyTargetReasons,Object.fromEntries(game.party.map((_,target)=>
        [target,merchantEffectTarget(data,game,b,i,s,target)])));
    }
    if (s.id==='jester_A09' && battleCombatGeneration(data,b)===DEX_COMBAT)
      Object.assign(targetReasons,Object.fromEntries(b.enemies.map((_,index)=>[index,jesterLureBlock(data,b,s,index)])));
    const legendaryAlly=legendaryAllyChecks.has(s.id)&&battleCombatGeneration(data,b)===DEX_COMBAT;
    if(legendaryAlly) for(let t=0;t<game.party.length;t++) allyTargetReasons[t]=legendaryUsefulAlly(data,game,b,i,s,t);
    if(battleCombatGeneration(data,b)===DEX_COMBAT&&legendaryEnemyChecks.has(s.job)
        && (legendaryTarget(s)==='enemy'||finalTarget(s)==='enemy'))
      for(let t=0;t<b.enemies.length;t++) targetReasons[t]=b.enemies[t]?.hp>0?'':'生存中の敵を選ぶ';
    if(sovereignTarget(s)==='ally') for(let t=0;t<game.party.length;t++) allyTargetReasons[t]=sovereignBattleBlock(data,game,b,i,s,t);
    const noTarget = Object.keys(targetReasons).length && b.enemies.every((enemy, index) => enemy.hp <= 0 || targetReasons[index]);
    if (supportRule(s) && s.effect.tgt==='single' && !['attack','debuff','status'].includes(s.kind))
      game.party.forEach((_,t)=>{allyTargetReasons[t]=supportTargetBlock(data,game,b,i,s,t,supportContext);});
    const noAlly = Object.keys(allyTargetReasons).length && game.party.every((member, index) => member.hp <= 0 || b.allies[index].statuses?.petrify || allyTargetReasons[index]);
    const steal = s.kind === 'utility' && s.effect.rules?.steal;
    let elements = s.effect.rules?.choose_element ?? s.effect.rules?.choose_mode ?? s.effect.choose_element ?? [];
    // 今と同じ使い魔の型・皿の味は選べない（選ぶと実行時に失敗する）。
    if (s.effect.rules?.familiar_mode) elements = elements.filter(mode => mode !== b.allies[i].familiar?.mode);
    if (s.id==='summoner_A07' && battleCombatGeneration(data,b) === DEX_COMBAT) elements = elements.filter(mode=>mode!==b.allies[i].contract?.element);
    if (s.id === 'machinist_A04') elements = trioModeChoices(data,b,i,s);
    if (s.id === 'cook_A06') elements = elements.filter(taste => taste !== b.allies[i].dish?.taste);
    // 錬金術師：中和障壁は反応槽にある属性だけ、反応組み替えは先頭と別の属性だけ選べる。
    if (s.id === 'alchemist_A07') elements = elements.filter(element => (b.allies[i].reagents ?? []).some(x => x.element === element));
    if (battleCombatGeneration(data,b)===DEX_COMBAT && ['sage_A04','sage_A07','sage_A08','sage_A09'].includes(s.id))
      elements=elements.filter(element=>element!==b.allies[i].sageMemory?.element);
    if (s.id === 'alchemist_A08') elements = elements.filter(element => b.allies[i].reagents?.[0]?.element !== element);
    const noMode = elements.length === 0 && (s.effect.rules?.choose_element ?? s.effect.rules?.choose_mode ?? s.effect.choose_element ?? []).length > 0;
    return { skill: s, reason: sovereignBattleBlock(data,game,b,i,s) || skillBlock(data, game, b, i, s) || (noTarget ? (steal ? '盗める物を持つ敵がいない' : Object.values(targetReasons).find(Boolean) ?? '選べる敵がいない') : '')
      || (noAlly && !supportRule(s) && !tacticsTarget && !temple5Heal && !merchantTarget && !legendaryAlly && !sovereignTarget(s) ? 'MPを渡せる味方がいない' : '') || (noMode ? '選べる型がない' : ''), targetReasons, allyTargetReasons, boost: boost ? { mp: boost.mp, bonus: boost.damage } : null,
      hpCost: hpPayment(data,game,b,i,s), optionalBlessing: Boolean(s.effect.rules?.optional_blessing && ownedBlessing(b,i)),
      optionalClone: Boolean(s.effect.rules?.optional_clone && cloneCount(b.allies[i])),
      optionalCourage: s.id==='hero_A05' && (b.allies[i].heroCourage??0)>0,
      optionalHaki: s.id==='overlord_A08' && (b.allies[i].overlordHaki??0)>0,
      itemChoices: trioItems(data, game, s),
      civicItems: civicItems(data, game, s),
      natureChoices: [...natureResources(b,i,s,data),...trioResourceChoices(data,b,i,s),...horizonChoices(game,b,i,s)],
      elements };
  };
  const skills = knownSkills(data, game.party[i]).map(entry);
  const ultimate = ultimateSkill(data, game.party[i]);
  const items = Object.entries(game.items ?? {}).filter(([, n]) => n > 0).map(([id, count]) => {
    const item = data.items.get(id);
    const ok = item && BATTLE_ITEM_EFFECTS.includes(item.effect);
    if (item?.effect === 'escape' && (b.allies[i].beast || fleeRate(data, game, b, i) <= 0)) return { item, count, reason: '逃げられない' };
    return { item, count, reason: ok ? '' : INCENSE_EFFECTS.includes(item.effect) ? '香は戦闘の外で焚く' : '戦闘では使えない' };
  }).filter((x) => x.item);
  const flee = fleeRate(data, game, b, i);
  return { landing: landingAction(b,i), skills, ultimate: ultimate ? { ...entry(ultimate), gauge: game.party[i].ultimateGauge ?? 0, max: ultimateRules(data).gauge_max ?? 100 } : null,
    items, flee: { rate: flee, reason: b.allies[i].beast ? '獣化中は使えない' : flee > 0 ? '' : '逃げられない' } };
}

/** 行動の対象の選び方：'enemy'（敵1体）/ 'enemies'（敵全体）/ 'ally'（味方1人）/ 'ko_ally'（倒れた味方）/ 'allies' / 'self' / 'none' */
export function targetKind(data, action, member = null, battle = null) {
  if (action.type === 'item' && data.items.get(action.itemId)?.effect === 'escape') return 'none';
  if (action.type === 'attack') return 'enemy';
  if (action.type === 'landing') return 'enemy';
  if (action.type === 'flee' || action.type === 'redesignGuard') return 'none';
  if (action.type === 'item') {
    const it = data.items.get(action.itemId);
    if (it.effect === 'revive_pct') return 'ko_ally';
    if (it.effect === 'inspect_weakness') return 'enemy';
    return it.target === 'ally' ? 'ally' : 'allies';
  }
  const s = member ? effectiveSkill(data, member, data.skills.get(action.skillId)) : data.skills.get(action.skillId);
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
  const equipped = skill.isFinal ? member.loadout?.ultimate === skill.id : member.loadout?.actions?.includes(skill.id);
  if (!equipped) return { blocked: 'スキルを装備してください' };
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
  if (p.action.type === 'skill') {
    const authored = data.skills.get(p.action.skillId);
    if (!authored) { b.pending = null; return { blocked: 'このスキルは使えない' }; }
    const skill = effectiveSkill(data, m, authored, { generation:battleCombatGeneration(data, b) });
    const selected = refreshSkillAction(data, game, b, i, skill, p.action);
    const reason = selected.blocked || legendTargetBlock(data,game,b,i,skill,p.action.target) || horizonBlock(data,game,b,i,skill)
      || horizonTargetBlock(data,game,b,i,skill,p.action,skillMp(data,m,skill,{battle:b,actor:i}))
      || skillEquipmentBlock(data, m, skill) || songEndBlock(game, b, i, skill)
      || shrineNoEffectBlock(data, game, b, i, skill) || berserkerNoEffectBlock(data, b, i, skill)
      || ((skill.id === 'elementalist_A07' || skill.id === 'elementalist_A08') && battleCombatGeneration(data,b) === DEX_COMBAT
        ? advancedSkillBlock(data,game,b,i,skill) : '')
      || (skill.id === 'shrine_maiden_A02' && battleCombatGeneration(data, b) === DEX_COMBAT
        ? shrineCureTargetBlock(data, game, b, p.action.target, skill) : '')
      || apothecaryEffectTargetBlock(data, game, b, skill, p.action.target)
      || stagecraftTargetBlock(b,i,skill,p.action.target,game.party[p.action.target]?.hp>0&&!isPetrified(b,p.action.target))
      || (gardenRule(skill)?.cultivate && !usefulGardenTarget(b,skill,p.action.target)?'継続回復中ではない':'')
      || preparationTargetBlock(data, game, b, i, skill) || temple3PendingBlock(data, game, b, i, skill, p.action)
      || temple4AllyTargetBlock(data, game, b, p.action.target, skill)
      || temple4SelectedEnemyBlock(data,b,skill,p.action.target) || weaponSetupBlock(data,game,b,i,skill)
      || temple4PendingBlock(data,game,b,i,skill,p.action)
      || temple5PendingBlock(data,game,b,i,skill,p.action)
      || temple6Pending(data,game,b,i,skill,p.action)
      || temple7Pending(data,game,b,i,skill,p.action)
      || temple7SupportPending(data,game,b,i,skill,p.action)
      || legendaryPending(data,game,b,i,skill,p.action)
      || (battleCombatGeneration(data,b) === DEX_COMBAT && skill.job==='strategist'
        ? (skill.id==='strategist_A08' && !(b.enemies[p.action.target]?.hp>0) ? '生存している敵を選んでください'
          : advancedSkillBlock(data,game,b,i,skill) || advancedTargetBlock(data,game,b,i,skill,p.action.target,p.action)) : '')
      || (skill.id==='merchant_A03' ? generationBudgetBlock(b) : '')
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
  beginMasterAction(data, game, b, i, chosenSkill);
  if (!chosenSkill && usesSkillRefresh(data,m) && m.skillRefreshVersion>=10) beginSoulAction(b,i,null);
  const horizonActor=usesSkillRefresh(data,m)&&m.skillRefreshVersion>=11;
  b.voluntaryActor=i;
  if(horizonActor)b.horizonActionActor=i;
  if (act.type === 'redesignGuard') {
    a.redesignGuard={through:b.round+1,cut:.4*cm};a.advancedAction.executed=true;log(b,m.name+'は防御した');
  } else if (act.type === 'attack') {
    a.advancedAction.selectedNormal=true;
    const beast=a.beast?{id:'druid_beast_attack',kind:'attack',elements:['blunt'],effect:{master:true,base:'phys',element:'blunt',m:.75,rules:{nature_beast:true,nature_normal_attack:true}}}:null;
    const thrift=horizonThrift(data,m);
    doAttack(data, game, b, i, beast, act.target,cm*(1-(thrift?.penalty??0)), { selectedNormal:true });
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
    const weaponType=game.party[i].equip?.weapon?.id;
    if(act.type==='attack'&&correct&&soActual.actualDamage>0&&['staff','tome','rod','wand','instrument','fan'].some(w=>weaponType?.startsWith(w+'_'))){
      const maximum=maxMp(data,m),request=Math.floor(maximum*sovereignValue(ownPassives,'magicWeaponMp'));
      if(request>0)deliverBattleMp(b,{kind:'generation',recipient:m,maximum,request});
    }
    if(rally||r?.ultimateRally)for(let j=0;j<game.party.length;j++){
      if(!canAct(game,b,j))continue;
      if(rally)grantMasterEffect(b,j,'V2-overlord-P04',{sovereignWeaponDamage:rally,remaining:1,source:i,grantedClock:b.actionClock});
      if(r?.ultimateRally)grantMasterEffect(b,j,chosenSkill.id,{sovereignWeaponDamage:r.ultimateRally*cm,
        sovereignNextPen:r.ultimatePen*cm,remaining:3,source:i,grantedClock:b.actionClock});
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
  delete b.voluntaryActor;
  if(horizonActor){delete b.horizonActionActor;horizonOpportunityDone(b,i);}
  const performed = a.advancedAction?.executed;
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
  finishMasterOpportunity(data, game, b, i, masterContext(data, game, b), chosenSkill ?? (act.type === 'attack' ? null : { kind: 'utility', effect: {} }));
  finishTrioOpportunity(b,i);
  finishCivicOpportunity(data,game,b,i);
  finishNature(data,game,b,i,natureContext(data,game,b,i));
  finishLegendaryOpportunity(b,i,chosenSkill,performed,data);
  finishFinalOpportunity(data,game,b,i,chosenSkill,performed);
  if (performed && correct && act.type !== 'flee' && !chosenSkill?.isFinal) gainUltimate(data, m, ultimateRules(data).gain_correct ?? 20);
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
      defenseFactor(physical?defense.def:defense.res) * allyElementMultiplier(data,game,b,victim.i,id,!physical),profile.…30491 tokens truncated…AttackStatuses(data,game,b,actor,target,{st:['fear',fear.rate],status_turns:fear.turns},cm);
  }
  const after = rules.attack_after;
  if (after && chance(b, enemyStatusChance(data, enemy, b.round, 'statdown', after.rate * cm))) {
    for (const [key, value] of Object.entries(after.debuff ?? {})) {
      // 技能ごとに保持して異なる防御崩しは共通上限内で合算する。
      enemy.masterDebuffs ??= {};
      const old = enemy.masterDebuffs[`${skill.id}:${key}`];
      if (!old || value > old.value) enemy.masterDebuffs[`${skill.id}:${key}`] = { stat: key, value, turns: after.turns };
      else if (value === old.value) old.turns = Math.max(old.turns, after.turns);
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
  if (rules.soul_self_poison) {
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
    if (r.taunt) inflictByActor(data,game,b,actor,target,['taunt',r.taunt],cm);
  }
  if (rules.tactics_target_edges && ally.tacticsTarget)
    Object.assign(ally.tacticsTarget,{edge:rules.tactics_target_edges.rate*cm,
      edgeTurns:rules.tactics_target_edges.turns,edgeClock:b.actionClock});
  if (rules.tactics_evasion_counter) previewEffect(actor,'tacticsEvadeCounter',rules.tactics_evasion_counter*cm,3,false);
  if (rules.tactics_shield_counter) {
    ally.masterCounter={m:rules.tactics_shield_counter*cm,direct:true,once:true,untilHit:true};
    delete ally.masterCounterUsed;
  }
  if (rules.tactics_aim) previewEffect(actor,'tacticsAim',rules.tactics_aim*cm);
  if (rules.tactics_status_crit) previewEffect(actor,'tacticsStatusCrit',rules.tactics_status_crit*cm);
  if (order) {
    const targets=skill.kind==='party_buff'?living:living.includes(target)?[target]:[];
    const boost=key=>ruleNumber(data,member,key);
    for (const t of targets) {
      const guard=order.type==='guard'||order.type==='partyGuard';
      const value=order.rate*cm*(1+boost('tactics_order_bonus')+(guard?boost('tactics_guard_bonus'):0)
        +(b.allies[t].lastOpportunityRound!==b.round?boost('tactics_unacted_order_bonus'):0));
      const apply=(key,val)=>previewEffect(t,key,val,order.turns??1,!order.turns);
      if (order.type==='speed'||order.type==='ultimate') b.allies[t].tacticsNextSpeed=Math.max(b.allies[t].tacticsNextSpeed??0,
        order.type==='speed'?value:order.speed*cm);
      if (order.type==='damage') apply('tacticsDamage',value);
      if (order.type==='guard') apply('tacticsGuard',value);
      if (order.type==='exploit') apply('tacticsExploit',value);
      if (order.type==='decisive') apply('tacticsDecisive',value);
      if (order.type==='ultimate') apply('tacticsUltimate',value);
      if (['partyDamage','partyGuard','dex'].includes(order.type))
        grantMasterEffect(b,t,skill.id,{values:{[{partyDamage:'support_dmg',partyGuard:'cut',dex:'dex'}[order.type]]:value},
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
        amount = (regen.frac ? maxHp(data,game.party[t])*regen.frac : magicProtectionBase(data,game,b,actor)*regen.m) * support * cm * healBonus;
    }
    grantMasterEffect(b, t, skill.id, { values, source: actor, skillId: skill.id, song, remaining: duration, ...(rules.calm_removable?{calmRemovable:true}:{}),
      ...(regen ? { regen: { amount, trigger: regen.trigger } } : {}), ...(rules.mp_save ? { mpSave: rules.mp_save } : {}) });
  }
  // Explicit authoring contract: after a valid attack action, once on the
  // user, independent of how many targets/hits connected. Shares the existing
  // buff stack, action-clock and save representation.
  const attackSelf = rules.attack_self_buff;
  if (attackSelf && skill.kind === 'attack' && member.hp > 0 && !isPetrified(b, actor)) {
    const entries = Object.entries(attackSelf.values ?? {});
    const supported = playerAbilityKeys(data, b);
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
  if (rules.next_damage) grantMasterEffect(b, actor, `${skill.id}:damage`, { nextDamage: rules.next_damage, remaining: rules.next_damage.turns });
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
    const value = Math.max(0,Math.floor(Math.min(masterShieldRoom(data,game,b,t,skill.id), generatedShieldAmount(data,b,member,magicProtectionBase(data, game, b, actor) * rules.shield.m * cm))));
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
    const songId = owned[0]?.[1].skillId;
    if (songId) {
      for (const unit of b.allies) for (const [key, applied] of Object.entries(unit.masterEffects ?? {})) {
        if (applied.song && applied.source === actor && applied.skillId === songId) delete unit.masterEffects[key];
      }
      const amount = scaledDirectHealing(data, game, b, actor, skill, rules.song_end.heal, cm);
      for (const t of living) basicJobHealing(data, game, b, actor, t, amount);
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
  applyPursuitJumpRules(data,game,b,actor,skill,target,cm);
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
    const amount=Math.min(masterShieldRoom(data,game,b,actor,skill.id),Math.floor(generatedShieldAmount(data,b,member,(10+.5*member.lv+battleStats(data,game,b,actor).res)
      *rule.gambler_shield*cm)));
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
  if (removed.length && !rule.preventNextStatus) {
    const healing = mysticPassive(data, game.party[actor], 'shrine_maiden_P01');
    if (healing) healAlly(data, game, b, target, maxHp(data, game.party[target]) * healing.bonus);
  }
  return removed.length;
}
function mysticShield(data, game, b, actor, target, rate, skillId, cm) {
  const member = game.party[actor], base = Math.floor(10 + .5 * member.lv + battleStats(data,game,b,actor).res);
  const amount = Math.max(0, Math.floor(Math.min(masterShieldRoom(data,game,b,target,skillId),generatedShieldAmount(data,b,member,base*rate*cm))));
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
    for(const t of living){const amount=Math.min(masterShieldRoom(data,game,b,t,skill.id),
      Math.floor(generatedShieldAmount(data,b,member,base*rule.puppet_shield.m*(1+bonus)*cm)));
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
      rules:{...rules,...(action.element==='earth'?{arcana_barrier:{m:1.8,turns:3,all:true}}:{})}}};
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
    if(st&&!st.arcanaAmplified){st.potency=(st.potency??1)*(1+rules.arcana_poison_amp*cm);st.arcanaAmplified=true;}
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
  const amount=Math.min(masterShieldRoom(data,game,b,target,skill.id),Math.floor(generatedShieldAmount(data,b,game.party[actor],base*rate)));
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
  for (const id of Object.keys(a.statuses)) {
    if (cured >= limit) break;
    const st = data.statusEffects.get(id);
    if (st && pred(st)) { delete a.statuses[id]; cured += 1; }
  }
  const m = game.party[j];
  m.persist = (m.persist ?? []).filter((id) => a.statuses[id]);
  for (const id of Object.keys(m.persistState ?? {})) if (!a.statuses[id]) delete m.persistState[id];
  log(b, cured ? `${m.name}の状態異常が治った` : `${m.name}には効果がなかった`);
}

// ---------------- 道具 ----------------
function doItem(data, game, b, i, it, target, cm) {
  const m = game.party[i];
  if (it?.effect === 'escape' && (b.allies[i].beast || fleeRate(data, game, b, i) <= 0)) { log(b, 'この戦闘からは逃げられない'); return; }
  if (it?.effect === 'inspect_weakness' && !enemyCanAct(b.enemies[target] ?? { hp: 0 })) { log(b, '調べられる敵がいない'); return; }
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
    case 'inspect_weakness': {
      const enemy = b.enemies[target];
      learnMonsterHp(game, enemy);
      const entry = game.catalog?.affinities?.[enemy.monsterId];
      const known = new Set(entry?.elements ?? []);
      const weaknesses = [...new Set([...(enemy.strongWeak ?? []), ...(enemy.weak ?? [])])];
      const allKnown = monsterUnlocks(data.monsters.get(enemy.monsterId) ?? enemy, game.catalog?.defeats?.[enemy.monsterId] ?? 0).elements;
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

export function enemyChargeTargetLabel(enemy, party) {
  const charge=enemy.redesignCharge;
  if (!charge?.skill.showTarget) return '';
  return charge.skill.targets==='all' ? '全体' : charge.targets.map(i=>party[i]?.name).filter(Boolean).join('・');
}

function enemyChargeCue(skill) {
  return ENEMY_CHARGE_CUES.get(skill?.id) ?? (skill?.magic ? '魔力を集めている' : '力をためている');
}

/** 行動予告の描写と、発動時に使う技名を返す。 */
export function enemyIntent(data, enemy, round) {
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
    const sweep = Boolean(enabled && round > 0 && round % interval(round) === 0);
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
  const sweep = Boolean(enabled && !locked && round > 0 && round % every === 0);
  const warning = Boolean(enabled && !locked && round > 0 && (round + 1) % every === 0);
  const element = enemy.attackElement;
  const elementName = element ? data.elements.get(element)?.name ?? element : '';
  return { sweep, warning, mp: sweep ? sweepMp : 0, power: sweep ? Number(rule.sweep_power ?? 0.65) : 1,
    label: sweep ? `全体${elementName || '強'}攻撃` : '通常攻撃',
    cue: sweep || warning ? enemyChargeCue() : '' };
}

function finishEnemyTurn(enemy, data, b) {
  tickStatuses(data, b, enemy, enemy.name);
  tick(enemy.debuffs);
  if (enemy.buffs) tick(enemy.buffs);
  for (const collection of ['masterDebuffs', 'masterMarks']) for (const [key, state] of Object.entries(enemy[collection] ?? {})) {
    if (--state.turns <= 0) delete enemy[collection][key];
  }
  if (enemy.baseMaxHp && !Object.keys(enemy.statuses).some((id) => data.statusEffects.get(id)?.kind === 'maxhp_down')) {
    enemy.maxHp = enemy.baseMaxHp;
    delete enemy.baseMaxHp;
  }
}

function finishArcaneEnemy(data,game,b,index,{performed=false,magic=false,physical=false,physicalAttack=false}={}){
  const enemy=b.enemies[index];
  let room=enemy.gardenDotRoom??Math.max(1,Math.round(enemy.maxHp*f(data,'dot_tick_cap')));
  delete enemy.gardenDotRoom;
  for(const [source,mark] of Object.entries(enemy.gardenMarks??{})) {
    const actor=Number(source);
    if(enemy.hp>0 && game.party[actor]?.hp>0) {
      const res=enemy.res*statModifier(data,bval(enemy.buffs??{},'res'),enemyStatDebuff(data,enemy,'res'),enemy.boss);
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
        const applied=inflictEnemy(data,b,index,[id,mark.status.rate],mark.cm,mark.statRate??0,{actor});
        if(applied&&enemy.statuses[id])
          enemy.statuses[id].turns=enemy.boss&&CONTROL_KINDS.has(data.statusEffects.get(id)?.kind)
            ?Math.min(1,mark.status.turns):mark.status.turns;
        if(applied&&mark.statusCountFutureActions&&enemy.statuses[id])enemy.statuses[id].turns++;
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
    if(--mark.remaining<=0||mark.uses<=0||enemy.hp<=0)delete enemy.curseMarks[owner];
  }
  finishEnemyTurn(enemy,data,b);
}
function industryAnalyzed(data,game,enemy) {
  if(!enemy)return false;
  const id=enemy.monsterId;
  return Boolean(enemy.industryAnalyzed || game.catalog?.affinities?.[id]?.scanned
    || id&&monsterUnlocks(data.monsters.get(id)??enemy,game.catalog?.defeats?.[id]??0).elements);
}
function industryScan(data,game,b,index,mode) {
  const enemy=b.enemies[index];if(!(enemy?.hp>0))return;
  const showElements=mode==='both'||mode==='elemental';
  if(showElements){
    enemy.industryAnalyzed=true;
    learnMonsterElements(game,enemy,[...data.elements.keys()].filter(e=>e!=='none'),true);
    if(enemy.monsterId)game.catalog.affinities[enemy.monsterId].industryElements=true;
    const labels=ids=>ids.map(id=>data.elements.get(id)?.name??id).join('・')||'なし';
    log(b,`${enemy.name}の弱点：${labels([...new Set([...(enemy.strongWeak??[]),...enemy.weak])])}／耐性：${labels(enemy.resist)}／無効：${labels(enemy.immune??[])}`);
  }
  if(mode==='both'||mode==='statuses'){
    const labels=Object.entries(enemy.statusAffinity??{}).filter(([,tier])=>tier!=='〇')
      .map(([id,tier])=>`${data.statusEffects.get(id)?.name??id}${tier}`).join('・')||'なし';
    learnMonsterStates(game,enemy);
    log(b,`${enemy.name}の異常耐性：${labels}`);
  }
}
function erodeIndustry(data,b,index,element,rate,base,turns,source) {
  const enemy=b.enemies[index];if(!(enemy?.hp>0)||enemy.immune?.includes(element))return;
  if(chance(b,enemyStatusChance(data,enemy,b.round,'statdown',base)))
    (enemy.industryResists??={})[element+':'+source]={element,rate,remaining:turns};
}
function runIndustry(data,game,b,i,s,target,cm,action,allies,spentMp,afterPaidMp) {
  const r=industryRule(s);if(!r)return;
  const m=game.party[i],a=b.allies[i];
  const read=key=>ruleNumber(data,m,key);
  resolveIndustrySupport(b,i,s,target,action,cm,{
    read,allies:()=>allies().filter(t=>!isPetrified(b,t)),
    enemies:()=>livingEnemies(b),analyzed:t=>industryAnalyzed(data,game,b.enemies[t]),
    scan:(t,mode)=>industryScan(data,game,b,t,mode),maxHp:()=>maxHp(data,m),
    erode:(t,el,rate,base,turns)=>erodeIndustry(data,b,t,el,rate,base,turns,i),
    grant:(t,effect)=>grantMasterEffect(b,t,s.id,{...effect,source:i,skillId:s.id}),
    repair:power=>Math.floor(modernHealingStrength(data,game,b,i,s)*power),
    shield:(t,power,element,turns)=>{
      grantProtection(data,game,b,i,t,s,{stat:'res',m:power,turns},battleStats(data,game,b,i),1);
      const effect=b.allies[t].masterEffects?.[s.id];
      if(effect?.grantedClock===b.actionClock)effect.shieldScope={scope:'element',element};
    },
  });
  if(r.repairHit&&a.advancedAction?.actualDamage>0){
    const machine=industryMachine(a);
    if(machine)machine.hp=Math.min(machine.maxHp,machine.hp+Math.floor(machine.maxHp*r.repairHit*cm*(1+read('industry_repair_bonus'))));
  }
  if(r.erosion&&s.kind==='attack')for(const t of a.advancedAction?.primaryHitTargets??[])
    for(const el of r.elements)erodeIndustry(data,b,t,el,r.erosion*cm,r.rate*cm,r.turns,i);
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
      m:.4*(1+(machine.mode==='attack'?machine.modeBonus:0)+(machine.overdrive?.rate??0)+ruleNumber(data,member,'industry_machine_followup')),
      tags:['reaction','physical','machine'],rules:{industry:r,attack_reference:{weights:{str:1},equipment:['common',0]}}}};
    const hit=attackDamage(data,game,b,i,target,proxy,1,{reaction:true});
    hitEnemy(data,game,b,i,target,hit.damage,{...hit,prefix:'機械の自動攻撃！',allowKillEffects:false});
  }
}
function absorbCompanionGuard(data,game,b,target,damage,{magic=false}={}){
  const options=[];
  for(let owner=0;owner<game.party.length;owner++){
    if(game.party[owner].hp<=0)continue;
    for(const kind of ['companion','puppet','machine']){
      const unit=b.allies[owner][kind],ownerState=b.allies[owner];
      let guard=unit?.guard;
      if(kind==='puppet'&&unit?.stagecraft&&activeDevice(unit)) {
        const mayGuard=ownerState.coverRound!==b.round||!(ownerState.normalCoverCount>0);
        const authored=unit.stagecraftGuard;
        const rescue=stagecraftValue(passiveRules(data,game.party[owner]),'rescue');
        if(mayGuard && (authored?.target===target && authored.remaining>0 || rescue>0 && game.party[target].hp<=battleMaxHp(data,game,b,target)*rescue))
          guard={target,remaining:1,placedClock:authored?.placedClock??unit.placedClock};
      }
      if(!unit?.hp||!guard?.remaining||guard.target!==target||guard.usedClock===b.enemyActionClock
        ||unit.horizon&&b.allies[owner].horizonCoverRound===b.round)continue;
      options.push({owner,kind,unit,guard});
    }
    const decoy=b.allies[owner].decoy;
    if(decoy?.hp>0&&decoy.remaining>0&&decoy.uses>0&&decoy.target===target&&decoy.usedClock!==b.enemyActionClock)
      options.push({owner,kind:'decoy',unit:decoy,guard:{placedClock:decoy.placedClock}});
  }
  if(!options.length||industryGuardActive(b)&&b.industryGuardRound===b.round)return damage;
  if(industryGuardActive(b))b.industryGuardRound=b.round;
  const chosen=options.sort((a,c)=>c.guard.placedClock-a.guard.placedClock||c.owner-a.owner)[0];
  if(chosen.unit.horizon){
    const reduction=Math.min(.70,ruleNumber(data,game.party[chosen.owner],'horizon_pet_guard_cut'));
    const covered=Math.min(damage,Math.floor(chosen.unit.hp/(1-reduction)));
    chosen.unit.hp-=Math.max(1,Math.round(covered*(1-reduction)));
    b.allies[chosen.owner].horizonCoverRound=b.round;
    log(b,`${game.party[chosen.owner].name}の相棒が${covered}ダメージを引き受けた`);
    if(chosen.unit.hp<=0)delete b.allies[chosen.owner].companion;
    return damage-covered;
  }
  const staged=chosen.unit.stagecraft;
  const cut=staged?0:chosen.kind==='decoy'?0:chosen.kind==='machine'?0:ruleNumber(data,game.party[chosen.owner],chosen.kind==='companion'?'companion_cover_cut':'puppet_cover_cut');
  const incoming=Math.max(1,Math.round(damage*(1-Math.min(.70,cut))));
  const stageCut=staged&&chosen.kind==='puppet'?Math.min(.70,(chosen.unit.stance==='guard' ? .30 : 0)
    +(magic?0:stagecraftValue(passiveRules(data,game.party[chosen.owner]),'puppetPhysicalCut'))+(chosen.unit.stagecraftEmpower?.guardCut??0)):0;
  const deviceReduction=staged?stageCut:chosen.kind==='machine'&&chosen.unit.mode==='guard'?(chosen.unit.modeBonus??0):0;
  const absorbed=Math.min(incoming,Math.floor(chosen.unit.hp/(1-deviceReduction)));
  chosen.unit.hp-=Math.min(chosen.unit.hp,Math.max(1,Math.round(absorbed*(1-deviceReduction))));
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
  }else if(staged){
    const ownerState=b.allies[chosen.owner];
    if(ownerState.coverRound!==b.round){ownerState.coverRound=b.round;ownerState.normalCoverCount=0;ownerState.coverCount=0;}
    ownerState.coverCount=(ownerState.coverCount??0)+1;
    ownerState.normalCoverCount=(ownerState.normalCoverCount??0)+1;
  }else chosen.guard.usedClock=b.enemyActionClock;
  log(b,`${game.party[chosen.owner].name}の${chosen.kind==='companion'?'相棒':chosen.kind==='puppet'?'人形':chosen.kind==='machine'?'装置':'囮'}が${game.party[target].name}への${absorbed}ダメージを引き受けた`);
  if(chosen.unit.hp<=0)delete b.allies[chosen.owner][chosen.kind];
  if(chosen.kind==='decoy'&&chosen.unit.uses<=0)delete b.allies[chosen.owner].decoy;
  return chosen.kind==='machine'?Math.max(0,Math.round((incoming-absorbed)*(1-[0,.10,.15,.20][passiveRules(data,game.party[chosen.owner]).find(x=>x.skill.id==='machinist_P04')?.trio?.level??0]))):incoming-absorbed;
}
function finishCompanionEnemyAction(b){
  for(const ally of b.allies)for(const kind of ['companion','puppet','machine']){
    const guard=ally[kind]?.guard;
    if(guard&&--guard.remaining<=0)delete ally[kind].guard;
  }
  for(const ally of b.allies)if(ally.decoy&&!ally.decoy.stagecraft&&--ally.decoy.remaining<=0)delete ally.decoy;
}
function enemyTurn(data, game, b, e, onEnemyAction, charge=null) {
  const enemy = b.enemies[e];
  if (usesSkillRefresh(data, game)) enemy.lastOpportunityRound = b.round;
  const announce = name => onEnemyAction?.(e, name);
  if(enemy.redesignCharge&&!charge)return;
  delete enemy.redesignCover;
  const redesigned=enemy.skillProfile?.version===2;
  const cancelCharge=()=>{if(charge)log(b, `${enemy.name}の構えが崩れた`);};
  const trapBlocked = ['sleep','freeze','stun','petrify'].some(id=>enemy.statuses[id]);
  b.enemyActionClock = (b.enemyActionClock ?? 0) + 1;
  const finish=(intent={})=>{finishCompanionEnemyAction(b);finishArcaneEnemy(data,game,b,e,intent);finishCivicEnemy(b,e);finishTacticsEnemy(b,e);finishSoulEnemy(b,e);finishIndustryEnemy(enemy);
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
    if (game.party[trap.actor]?.hp <= 0 || enemy.hp <= 0) continue;
    const result = attackDamage(data, game, b, trap.actor, e, trap.skill, trap.cm);
    hitEnemy(data, game, b, trap.actor, e, result.damage, { ...result, prefix: '仕掛け罠！' });
    if (result.landed && result.damage > 0) applyAttackStatuses(data, game, b, trap.actor, e, trap.skill.effect, trap.cm);
  }
  if(enemy.hp<=0){cancelCharge();return;}
  enemy.maxMp ??= enemyMpCapacity(enemy.lv, enemy.boss);
  enemy.mp ??= enemy.maxMp;
  // 複数の継続ダメージを合わせた上限。特化は強いが割合ダメージだけの即殺を防ぐ。
  let dotRoom = Math.max(1, Math.round(enemy.maxHp * f(data, 'dot_tick_cap')));
  const gardenMarkPresent=Object.keys(enemy.gardenMarks??{}).length>0;
  if(gardenMarkPresent) enemy.gardenDotRoom=dotRoom;
  for (const [id, state] of Object.entries(enemy.statuses)) {
    const st = data.statusEffects.get(id);
    if (START_DOT.has(st?.kind)) {
      const desired = Math.round(enemy.maxHp * st.value * (enemy.boss ? f(data, 'boss_dot_mul') : 1)
        * (state.n ?? 1) * (state.potency ?? 1) * (1 + (game.party[state.actor]?.skillRefreshVersion>=9 ? gardenValue(passiveRules(data,game.party[state.actor]),'dotPower') : 0)));
      const dealt = Math.min(enemy.hp, dotRoom, desired);
      if (dealt > 0) recordHit(b, 'enemy', e, dealt, state.actor == null ? undefined : { side: 'ally', i: state.actor });
      enemy.hp = Math.max(0, enemy.hp - dealt);
      dotRoom -= dealt;
      if(gardenMarkPresent) enemy.gardenDotRoom=dotRoom;
      if (st.kind === 'dot_rising') state.n = Math.min(3, (state.n ?? 1) + 1);
      if (dealt > 0) log(b, `${enemy.name}は${st.name}で ${dealt}のダメージ`);
      if (enemy.hp <= 0) {
        const owner = game.party[state.actor];
        if (owner) {
          owner.mp = Math.min(maxMp(data, owner), owner.mp + (memberMods(data, owner).kill_mp ?? 0));
          spreadPoison(data, game, b, state.actor, enemy);
        }
        break;
      }
    }
  }
  updateMp(data, enemy.statuses, enemy, enemy.maxMp, enemy.mpRegen ?? 0);
  if (enemy.regen && enemy.hp > 0 && !enemy.statuses.petrify && !has(enemy, 'noheal', data)) {
    const before = enemy.hp;
    enemy.hp = Math.min(enemy.maxHp, Math.round(enemy.hp + enemy.maxHp * enemy.regen));
    recordRecovery(b, 'enemy', b.enemies.indexOf(enemy), enemy.hp - before);
  }
  const skip = enemy.hp > 0 && (blockedAction(data, b, enemy) || (trapBlocked ? {name:'行動不能'} : null));
  if (enemy.hp <= 0 || skip) {
    cancelCharge();
    if (skip?.id==='paralysis' && enemy.buffs?.coreOutput) {
      delete enemy.buffs.coreOutput;
      log(b,`${enemy.name}の炉心出力が0になった`);
    }
    if (skip && enemy.boss) enemy.controlGuardUntil = b.round + 1;
    log(b, skip ? enemy.name + 'は' + skip.name + 'で動けない' : enemy.name + 'を倒した！');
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
    finish();
    return;
  }
  const bleed = data.statusEffects.get(statusOfKind(enemy, 'dot_on_action', data));
  if (bleed) {
    const state = enemy.statuses[bleed.id];
    const damage = Math.min(enemy.hp, dotRoom, Math.max(1, Math.round(enemy.maxHp * bleed.value * (state.potency ?? 1)
      * (enemy.boss ? f(data, 'boss_dot_mul') : 1))));
    if (damage > 0) {
      enemy.hp -= damage;
      recordHit(b, 'enemy', e, damage);
      log(b, `${enemy.name}は出血で ${damage}のダメージ`);
    }
    if(gardenMarkPresent) enemy.gardenDotRoom=dotRoom-damage;
    const owner = game.party[state.actor];
    if (enemy.hp === 0 && owner) {
      owner.mp = Math.min(maxMp(data, owner), owner.mp + (memberMods(data, owner).kill_mp ?? 0));
      spreadPoison(data, game, b, state.actor, enemy);
    }
  }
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
    else damageAlly(data, game, b, target.i, damage, prefix + game.party[target.i].name + 'に');
    if (enemy.boss) enemy.controlGuardUntil = b.round + 1;
  }
  if (forced || enemy.hp <= 0) {
    cancelCharge();
    finish({performed:enemy.hp>0,magic:forcedMagic,physical:!forcedMagic,physicalAttack:!forcedMagic});
    return;
  }

  const alive = game.party.map((x, j) => j).filter((j) => game.party[j].hp > 0);
  if (!alive.length) { finish(); return; }
  const intent = redesigned ? {sweep:false,power:1} : enemyIntent(data, enemy, b.round);
  const eligibleV2=alive.filter(i=>(enemy.sureHit||!isAirborne(b,i))&&!b.allies[i].statuses?.petrify);
  if (redesigned && advanceRedesignPhase(enemy)) log(b,`${enemy.name}の戦い方が変わった`);
  const options=redesigned&&!charge?redesignChoices(data,game,b,e,eligibleV2,maxHp):[];
  const priority=options.filter(x=>x.skill.priority>0&&(!x.skill.priorityOnce||!enemy.redesignPrioritiesUsed?.[x.skill.id])).sort((a,c)=>a.skill.priority-c.skill.priority)[0];
  const weightedOptions=options.filter(x=>x.skill.weight>0);
  const selected=priority??(weightedOptions.length?weighted(b,weightedOptions,x=>x.skill.weight):null);
  const choices = !redesigned&&!intent.sweep ? enemySkillChoices(data,enemy,b.enemies,b.round) : [];
  const skill = redesigned?(charge?.skill??selected?.skill):intent.skill ?? (choices.length ? weighted(b,choices,s=>s.weight) : null);
  if(redesigned&&!skill){announce('待機');log(b,enemy.name+'は様子を見ている');finish();return;}
  function v2Targets(option){
    const count=skill.targets==='all'?eligibleV2.length:skill.targets;
    const pool=[...(option?.targets??eligibleV2)];
    if(skill.selector==='highestAttack')pool.sort((a,c)=>{const x=battleStats(data,game,b,a),y=battleStats(data,game,b,c);return Math.max(y.str,y.mag)-Math.max(x.str,x.mag)||a-c;});
    const targets=[];
    const taunter=enemy.statuses.taunt?.actor;
    if(count===1&&!skill.showTarget&&pool.includes(taunter)&&!['sleep','freeze','petrify','stun','paralysis'].some(id=>b.allies[taunter].statuses[id]))targets.push(taunter);
    while(targets.length<count&&pool.some(i=>!targets.includes(i))){
      const available=pool.filter(i=>!targets.includes(i));
      targets.push(skill.selector?available[0]:weighted(b,available,i=>1+bval(b.allies[i].buffs,'taunt')*f(data,'taunt_weight')));
    }
    return targets;
  }
  if(redesigned&&skill.kind==='charge'&&!charge){
    const targets=v2Targets(selected);
    if(selected===priority&&skill.priorityOnce)(enemy.redesignPrioritiesUsed??={})[skill.id]=true;
    if (skill.outputCost) {
      const remaining=enemy.buffs.coreOutput[0]-skill.outputCost;
      if(remaining>0)enemy.buffs.coreOutput[0]=remaining;
      else delete enemy.buffs.coreOutput;
    }
    spendEnemySkill(enemy,skill,b.round);enemy.redesignChargeReadyRound=b.round+skill.cooldown+1;
    enemy.redesignCharge = { round: b.round + 1, skill, targets };
    const cue = enemyChargeCue(skill);
    announce(cue);
    const targetLabel=enemyChargeTargetLabel(enemy,game.party);
    log(b, `${enemy.name}は${cue}${targetLabel ? `（対象：${targetLabel}）` : ''}`);
    finish();
    return;
  }
  if(redesigned&&skill.kind==='cover'){
    spendEnemySkill(enemy,skill,b.round);enemy.lastSkillId=skill.id;
    enemy.redesignCover={target:selected.friend,expiresRound:b.round+1};
    announce(skill.name);log(b,enemy.name+'は'+b.enemies[selected.friend].name+'を守る構えを取った');finish({performed:true,physical:true});return;
  }
  if(redesigned)intent.sweep=skill.targets==='all'||Number(skill.targets)>1;
  if (skill) {
    if(!charge)spendEnemySkill(enemy,skill,b.round);
    enemy.lastSkillId = skill.id;
    if (skill.kind === 'heal') {
      const friend = redesigned?b.enemies[selected.friend]:enemyHealTarget(data,b.enemies);
      const amount = Math.min(friend.maxHp-friend.hp,Math.max(1,Math.round(friend.maxHp*skill.rate)));
      friend.hp += amount;
      recordRecovery(b, 'enemy', b.enemies.indexOf(friend), amount);
      log(b,`${enemy.name}の${skill.name}！ ${friend.name}のHPが${amount}回復した`);
    } else if (redesigned && skill.kind === 'resource') {
      const buffs=(enemy.buffs??={});
      // 数値は出力で、行動ごとに消費せず、解除可能な強化として保存する。
      const output=Math.min(2,(buffs.coreOutput?.[0]??0)+skill.resourceDelta);
      buffs.coreOutput=[output,9999];
      log(b,`${enemy.name}の炉心出力 ${output}/2`);
    } else if (redesigned && skill.kind === 'barrier') {
      const ally=b.enemies[selected.friend];
      const hp=Math.max(1,Math.round(ally.maxHp*skill.rate));
      putBuff(ally.buffs ??={},'barrier',hp,skill.turns+Number(ally===enemy));
      log(b,`${enemy.name}の${skill.name}！ ${ally.name}に障壁${hp} HP`);
    } else if (skill.kind === 'buff') {
      const ally=redesigned?b.enemies[selected.friend]:enemyBuffTarget(enemy,skill,b.enemies);
      if (redesigned&&skill.excludeBuff&&ally.buffs)delete ally.buffs[skill.excludeBuff];
      putBuff(ally.buffs ??= {},skill.stat,skill.rate,redesigned?(skill.turns??3)+Number(ally===enemy):3);
      log(b,`${enemy.name}の${skill.name}！ ${ally.name}の${ {str:'攻撃力',mag:'魔力',def:'防御力',res:'魔法防御',spd:'素早さ'}[skill.stat]}が上がった`);
    }
    if (skill.kind !== 'attack' && skill.kind !== 'charge') {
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
      announce(ENEMY_TACTIC_NAMES[enemy.tactics]);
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
  const targets = redesigned?(charge?(skill.targets==='all'?eligibleV2:charge.targets.filter(i=>eligibleV2.includes(i))):v2Targets(selected)):intent.sweep ? alive : eligible.length ? [lured??(tauntValid ? tauntedBy : weighted(b, eligible, (j) => 1 + bval(b.allies[j].buffs, 'taunt') * f(data, 'taunt_weight')))] : [];
  if(redesigned&&!charge&&targets.length===1&&lured!=null&&selected.targets.includes(lured))targets[0]=lured;
  const namedAttack = redesigned?skill.name:intent.sweep ? intent.label : skill?.name;
  if (!targets.length) {
    announce(namedAttack ?? '通常攻撃');
    log(b,`${enemy.name}の攻撃は届かなかった`);
    finish();
    return;
  }
  const actionMagic = skill ? skill.magic : chance(b, enemy.magicRate) && !enemy.statuses.silence && (intent.sweep || (enemy.mp ?? Infinity) >= 2);
  if (!skill && actionMagic && !intent.sweep && Number.isFinite(enemy.mp)) enemy.mp -= 2;
  const attackElement = skill ? skill.element : enemy.attackElement;
  const magicName = actionMagic ? `${data.elements.get(attackElement)?.name ?? ''}魔法` : null;
  announce(namedAttack ?? magicName ?? '通常攻撃');
  const attackStatuses=redesigned?(skill.ailments??[]):[{id:skill?skill.status:enemy.status,rate:skill?skill.statusRate:enemy.statusRate}].filter(x=>x.id);
  const stanceReactions = [], gearReactions = [];
  for (const original of targets) {
    if (!enemy.sureHit && isAirborne(b,original)) {log(b,`${game.party[original].name}は空中で攻撃を避けた`);continue;}
    let t = original;
    let cover = 1;
    const bt = data.balance.battle;
    const magic = actionMagic;
    const industryGuardSlot=!industryGuardActive(b)||b.industryGuardRound!==b.round;
    const masterCover = !intent.sweep && industryGuardSlot ? masterCoverTarget(data, game, b, original, magic) : null;
    if (masterCover && b.allies[masterCover.actor].horizonCoverRound!==b.round && chance(b, masterCover.rate)) {
      t = masterCover.actor;
      if(industryGuardActive(b))b.industryGuardRound=b.round;
      if(b.horizonMpBudget)b.allies[t].horizonCoverRound=b.round;
        onMasterCover(data, game, b, t);
        finalOnCover(b,t);
      log(b, `${game.party[t].name}が${game.party[original].name}をかばった！`);
    }
    const coverRate = (j) => Math.min(0.9, Math.max(!data.basicJobRules && game.party[j].job === 'knight' ? bt.knight_cover_rate : 0, memberMods(data, game.party[j]).cover ?? 0));
    const knight = !intent.sweep && industryGuardSlot && alive.find((j) => b.allies[j].horizonCoverRound!==b.round && j !== t && !isAirborne(b,j) && coverRate(j) > 0 && canAct(game, b, j)
      && !has(b.allies[j], 'skip_until_hit', data) && !has(b.allies[j], 'skip_once', data));
    if (!masterCover && knight !== false && knight != null && chance(b, coverRate(knight))) {
      t = knight; cover = 1 - bt.knight_cover_cut;
      if(industryGuardActive(b))b.industryGuardRound=b.round;
      if(b.horizonMpBudget)b.allies[t].horizonCoverRound=b.round;
      log(b, `${game.party[t].name}がかばった！`);
    }
    const target = game.party[t];
    if (target.hp <= 0) continue;
    const ta = b.allies[t];
    const ts = battleStats(data, game, b, t);
    if (ta.counterRound !== b.round) { ta.counterRound = b.round; ta.counterCount = 0; }
    const sharedCounterCap = data.basicJobRules?.caps?.counter_per_round ?? Infinity;
    const sureHit=Boolean(enemy.sureHit);
    const shadow=cloneDefense(b,t,{single:!intent.sweep,sureHit});
    if (shadow.substitute) {log(b,`${target.name}は影替わりで攻撃を防いだ`);continue;}
    if (!sureHit && !magic && enemy.statuses.blind && chance(b, data.statusEffects.get('blind').value)) { log(b, `${enemy.name}の攻撃ははずれた`); continue; }
    if (!sureHit && !has(ta, 'noevade_noflee', data) && chance(b, Math.min(f(data, 'evasion_cap'), ts.evasion + targetedEvasion(b, t, e) + shadow.evasion + tacticsEvasion(b,t,e)))) {
      log(b, `${target.name}はひらりとかわした`);
      const retaliation = Math.min(f(data, 'evade_counter_cap'), battleAffix(data,target, 'EVA_COUNTER') / 100);
      const skillCounter=Math.max(ruleNumber(data,target,'evasion_counter'),tacticsEvadeCounter(b,t));
      gearReactions.push(() => {
      if (enemy.hp > 0 && canAct(game, b, t) && ta.evadeCounterRound !== b.round
        && ta.counterCount < sharedCounterCap && (skillCounter>0 || !magic && retaliation > 0 && chance(b, retaliation))) {
        ta.evadeCounterRound = b.round;
        ta.counterCount += 1;
        ta.counteredEnemyClock=b.enemyActionClock;
        // 回避反撃は一巡一回。初撃・技能準備・追撃・吸収・MP回復を呼び出さない。
        const r = attackDamage(data, game, b, t, e, null,
          (skillCounter || f(data, 'evade_counter_power')) * (1 + (memberMods(data, target).counter_power ?? 0)),{reaction:true});
        hitEnemy(data, game, b, t, e, r.damage, { ...r, prefix: `${target.name}の回避反撃！${describeHit(r)}` });
      }
      });
      if (enemy.hp <= 0) break;
      continue;
    }
    const burn = !magic && enemy.statuses.burn ? 1 - OLD_DOWN_RATE : 1;
    const atk = (magic ? enemy.mag : enemy.str) * intent.power * (redesigned?conditionalPower(skill,ta):1)
      * statModifier(data, bval(enemy.buffs ?? {}, magic ? 'mag' : 'str'),
        enemyStatDebuff(data, enemy, magic ? 'mag' : 'str') + (1 - burn), enemy.boss)
      * (enemy.statuses.fear ? 0.8 : 1);
    const df = magic ? ts.res : ts.def;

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
      return sovereignCut+bval(b.partyBuffs, 'cut') + bval(ta.buffs, 'cut')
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
    const guardCut = ta.redesignGuard?.through >= b.round ? ta.redesignGuard.cut : 0;
    const ratio = (cut, resist) => Math.max(f(data,'minimum_damage_share'),
      cover * (1 - Math.min(f(data,'damage_cut_cap'), cut)) * resist);
    const fieldFactor = elements => activeField(game,b) && elements.includes(b.field.element) ? 1+b.field.rate : 1;
    const variance = between(b, f(data, 'enemy_rand'));
    const beforeHp = target.hp;
    const guardAppliedForAction = () => battleCombatGeneration(data,b)===DEX_COMBAT ? ta.swordGuardApplied : 0;
    let dmg, plainDmg, shieldParts;
    if (splitIncoming) {
      const cuts = new Map(normalizeAttackElements(incomingElements).map(el=>[el,defenseCut(!isPhysicalElement(el),[el])]));
      const factor = (el,physical,guardReduction) =>
        evaluate(f(data, 'enemy_damage'), { atk: 1, df: Math.max(0, physical ? ts.def : ts.res), r: variance })
        * ratio(cuts.get(el)-guardReduction,allyElementMultiplier(data,game,b,t,el,!physical))*fieldFactor([el]);
      const calc=guardReduction=>splitDamage(atk,incomingElements,(el,physical)=>factor(el,physical,guardReduction));
      dmg=calc(0)*(1-guardCut);
      if(Object.values(ta.masterEffects??{}).some(effect=>effect.shieldScope))
        shieldParts=normalizeAttackElements(incomingElements).map(el=>({element:el,magic:!isPhysicalElement(el),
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
    const remaining=!intent.sweep&&t===original ? absorbCompanionGuard(data,game,b,t,dmg,{magic}) : dmg;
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
      noteDuelHit(game, b, t, e);
      const amount=ruleNumber(data,target,'hit_weapon_next');
      if(amount>0)ta.hitWeaponNext=amount;
    }
    legendaryAfterDamage(data,game,b,t,beforeHp);
    if (masterCover && t !== original) {
      if(target.hp<beforeHp)onMasterCover(data,game,b,t,true);
      if(remaining>0)legendOnCover(data,game,b,t,masterCover.cover);
      if(target.hp<beforeHp || battleCombatGeneration(data,b)===DEX_COMBAT&&remaining>0&&ta.heroCover)
        legendaryOnCover(data,game,b,t,true);
    }
    for (const id of Object.keys(ta.statuses)) if (data.statusEffects.get(id)?.kind === 'skip_until_hit') delete ta.statuses[id];
    if (target.hp <= 0) continue;
    const counter = Math.min(1, bval(ta.buffs, 'counter') + Math.min(f(data, 'counter_affix_cap'), battleAffix(data,target, 'COUNTER') / 100));
    // 反撃から追撃・吸収・追加状態異常は発生しない。
    for(const {id:attackStatus,rate:attackStatusRate,turns} of attackStatuses) {
      const st = data.statusEffects.get(attackStatus);
      if (attackStatus === 'statdown' && chance(b, allyStatusChance(data, game, b, t, 'statdown', attackStatusRate, ts))) {
        for (const key of playerAbilityKeys(data, b)) putBuff(ta.buffs, 'down:' + key, OLD_DOWN_RATE, 3);
        log(b, target.name + 'の能力が下がった');
      }
      if (st) {
        const inflicted = chance(b, allyStatusChance(data, game, b, t, st.id, attackStatusRate, ts))
          && !supportPrevented(data,game,b,t,st.id,(j,rate)=>healAlly(data,game,b,j,maxHp(data,game.party[j])*rate),msg=>log(b,msg));
        consumeStatusPreparation(b, t, st.id);
         if (inflicted && !ta.statuses[st.id] && ta.masterEffects?.shrine_maiden_U01?.preventCharges && st.id !== 'petrify') {
           delete ta.masterEffects.shrine_maiden_U01;
           log(b, `${target.name}の予防札が${st.name}を防いだ`);
         } else if (inflicted) {
          const cur = ta.statuses[st.id];
          const duration=Number.isInteger(turns)&&turns>0 ? turns : st.turns;
          const battleOnly=st.persists&&duration!==st.turns;
          if (cur && st.kind === 'dot') { cur.n = Math.min(3, cur.n + 1); cur.turns = duration; }
          // A short authored effect must not downgrade an existing persistent instance.
          else if (!(battleOnly && cur && !cur.battleOnly)) ta.statuses[st.id] = { turns: duration, n: 1, ...(battleOnly ? {battleOnly:true} : {}) };
          if(redesigned)(ta.redesignStatusClock??={})[st.id]=b.redesignPlayerActions??0;
          if (st.persists && !battleOnly && !target.persist.includes(st.id)) {
            target.persist.push(st.id);
            if (st.kind === 'maxhp_down') target.hp = Math.min(target.hp, maxHp(data, target));
          }
          log(b, `${target.name}は${st.name}になった`);
        }
      }
    }
    if (redesigned && skill.targetDebuff && dmg>0) {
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
      if (ta.counterRound !== b.round) { ta.counterRound = b.round; ta.counterCount = 0; }
      if ((ta.counterCount ?? 0) < Math.min(sharedCounterCap, counterStance.limit ?? 1)) {
        ta.counterCount = (ta.counterCount ?? 0) + 1;
        ta.counteredEnemyClock=b.enemyActionClock;
        const bonus=ta.stance?.mode==='guard'?ruleNumber(data,target,'guard_counter_bonus'):0;
        const skill = { id: 'reaction', kind: 'attack', elements: counterStance.element ? [counterStance.element] : [],
          effect: { master: true, base: 'weapon', m: counterStance.m*(1+bonus), element: counterStance.element, hits: [1], tags: ['reaction'] } };
        const result = attackDamage(data, game, b, t, e, skill, 1);
        hitEnemy(data, game, b, t, e, result.damage, { ...result, prefix: `${target.name}の反撃！` });
      }
    }
    if (counterStance?.once && (!counterStance.direct||target.hp<beforeHp)) { ta.masterCounterUsed = true; delete ta.masterCounter; }
    });
    gearReactions.push(() => {
    if (!magic && !isAirborne(b,t) && enemy.hp > 0 && canAct(game,b,t) && ta.counterCount < sharedCounterCap
      && (!counterStance || ta.counterCount < (counterStance.limit ?? 1)) && chance(b, counter)) {
      ta.counterCount += 1;
      ta.counteredEnemyClock=b.enemyActionClock;
      const r = attackDamage(data, game, b, t, e, null, f(data, 'counter_power') * (1 + (memberMods(data, target).counter_power ?? 0)),{reaction:true});
      hitEnemy(data, game, b, t, e, r.damage, { ...r, prefix: `${target.name}の反撃！${describeHit(r)}` });
    }
    });
    if (enemy.hp <= 0) break;
  }
  // 全体・複数打撃の途中で治療を割り込ませない。構え→加護→装備の優先順。
  for (const react of stanceReactions) react();
  resolveBrokenBlessings(data,game,b,{
    heal:(actor,amount)=>{const healed=healAlly(data,game,b,actor,amount);if(healed)log(b,`${game.party[actor].name}の加護が砕け、HPが${healed}回復した`);},
    canReact:actor=>canAct(game,b,actor)&&!isAirborne(b,actor)&&!['sleep','freeze','stun','paralysis','confusion','charm'].some(id=>b.allies[actor].statuses[id]),
    react:(actor,target,counter)=>{
      const skill={id:'blessing_reaction',kind:'attack',elements:[counter.element],effect:{master:true,base:counter.base,m:counter.m,
        element:counter.element,tags:['reaction','qigong'],rules:{no_weapon_power:true},hits:[1]}};
      const result=attackDamage(data,game,b,actor,target,skill,1);
      hitEnemy(data,game,b,actor,target,result.damage,{...result,prefix:`${game.party[actor].name}の加護が反照した！`});
    },
  });
  for (const react of gearReactions) react();
  for (const ally of b.allies) for (const [key,effect] of Object.entries(ally.masterEffects ?? {}))
    if (effect.consumeDirect && effect.consumedClock === b.enemyActionClock) delete ally.masterEffects[key];
  finishReadGuards(b);
  finish({performed:true,magic:actionMagic,physical:!actionMagic,physicalAttack:!actionMagic});
}

// ---------------- 戦闘のあと ----------------
/**
 * 戦闘間では状態IDと残りターン・段階を保存する。一時効果は戦闘オブジェクト内だけに置く。
 */
export function finishBattle(data, game, b) {
  game.party.forEach((m, i) => {
    const ally = b.allies[i];
    m.persist = Object.keys(ally.statuses).filter((id) => id !== 'stun' && id !== 'taunt' && data.statusEffects.has(id) && !ally.statuses[id].battleOnly);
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

/** 勝ったときの経験値（戦闘不能者も含む1人あたり）と AP */
export function battleRewards(data, game, b, { dungeonId } = {}) {
  const fixed = fixedBattleRewards(data, b.enemies, dungeonId);
  const R = data.balance.rewards;
  // 旧APに個体値はないため、混成戦では未設定の敵の分だけ旧APを一度加算する。
  // 固定値を持つボス・賞金首は、未設定の取り巻きの旧ボス加算に含めない。
  const legacy = fixed ? b.enemies.filter((_, i) => !fixed[i]) : b.enemies;
  const isLegacyBoss = e => e.boss && (!fixed || !e.bounty);
  const legacyAp = !legacy.length ? 0 : legacy.some(isLegacyBoss) ? R.ap_per_boss_battle : R.ap_per_battle;
  const ap = (fixed?.reduce((sum, r) => sum + (r?.ap ?? 0), 0) ?? 0) + legacyAp;
  const xp = game.party.map((m, i) => {
    let sum = 0;
    for (const [index, e] of b.enemies.entries()) {
      let x = fixed?.[index]?.exp ?? evaluate(f(data, 'xp_per_enemy'), { enemyLv: e.lv }) * (isLegacyBoss(e) ? f(data, 'boss_xp_mul') : 1);
      // Only fixed, non-bounty XP on an eligible encounter. The multiplier
      // was saved at encounter start, so old mid-battle saves stay unchanged.
      if (fixed?.[index]&&!e.bounty && b.forestGateExperienceMultiplier>1 && b.forestGateExperienceMultiplier<=2)
        x=Math.round(x*b.forestGateExperienceMultiplier);
      if (e.eliteId && !(e.bounty && fixed?.[index] && activeRewardProfile(e))) {
        x *= data.elitePrefixes.find((p) => p.id === e.eliteId)?.rewardMul ?? 1;
      }
      x *= evaluate(f(data, 'overlevel'), { Lv: m.lv, enemyLv: e.lv });
      sum += x;
    }
    const boost=equipmentRate(data,m,'EXP')+equipmentRate(data,m,'経験値');
    const cap=data.affixV2?.registry.get('EXP')?.cap/100;
    return Math.round(sum*(1+(memberMods(data,m).xp??0)+(affixBattleV2(data,b)?Math.min(cap,boost):boost)));
  });
  return { xp, ap: game.party.map((m, i) => (canAct(game, b, i) ? ap : 0)) };
}



