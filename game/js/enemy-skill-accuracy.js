import {strongEnemyDesigns} from './strong-enemy-expansion-data.js';
import { displaySignedPoints } from './ui-number-format.js';
import { effectiveEvasion } from './weapon-combat-v6.js';

// B案 (2026-12-31): fixed percentage points, only these 35 authored skills.
// Use enemy ID + authored name: placement restore can change a generated skill ID.
// Normal attacks, magic, unrelated enemies and derived actors never inherit a fixed bonus.
export const ENEMY_SKILL_HIT_POINTS = Object.freeze({
  "bog_zombie|打撃の重撃": -5,
  "eq3_shadow_scout|影縫いの矢": 5,
  "eq3_spark_golem|打撃の重撃": -5,
  "goblin|力まかせの一撃": -10,
  "m03_002|鉄塊落とし": -10,
  "map13_chronom|秒針の狙撃": 10,
  "map13_merx|遺刻の狙い": 5,
  "map14_garone|禁庫の照準": 10,
  "map14_orti|雷文の狙撃": 10,
  "map14_rapia|氷羽の狙撃": 10,
  "map14_tonia|雷章の狙撃": 10,
  "map15_kelva|鋼針狙撃": 10,
  "map15_rivet|釘の乱射": -5,
  "map15_rivet|鉄釘狙撃": 10,
  "map16_regna|天雷の狙撃": 10,
  "map17_boldor|丸太の大振り": -10,
  "map17_celegriff|風の狙撃": 10,
  "map17_ragnia|水鏡の狙撃": 10,
  "map17_teranos|棘の狙撃": 10,
  "map19_gald|照準射撃": 10,
  "map19_margo|鉄塊落とし": -10,
  "map19_sein|急所突き": 10,
  "map19_serik|一点穿ち": 10,
  "map19_valt|狙い撃ち": 10,
  "map20_arachno|狙い突き": 5,
  "map20_nexa|星間狙撃": 10,
  "map4_bounty_kaized|打撃の重撃": -5,
  "map4_bounty_obsidurn|打撃の重撃": -5,
  "map4_cloud_zeon|星角の狙撃": 10,
  "map5_auto_trixel|自律精密射撃": 20,
  "map6_dargo|断岩の重鎚": -5,
  "map6_gorad|白嶽の大振り": -10,
  "map6_pilra|嘴針の狙い撃ち": 10,
  "mud_slime|打撃の重撃": -5,
  "rock_troll|岩腕振り下ろし": -10,
});

const expansionHitPoints = new Map(strongEnemyDesigns.flatMap(d=>d.skills.filter(s=>s.strongHitPoints).map(s=>[d.id+'|'+s.name,s.strongHitPoints])));

function physicalSpecial(skill) {
  return skill && !skill.basic && !skill.magic && skill.type !== 'magic'
    && (skill.kind === 'attack' || skill.kind === 'charge');
}

export function fixedEnemySkillHitPoints(enemy, skill) {
  if (!enemy || enemy.redesignDerived || !physicalSpecial(skill)) return 0;
  const key = (enemy.monsterId ?? enemy.id) + '|' + skill.name;
  // MAP4's reviewed tactics rename the same heavy action for Obsidurn.
  // The approved base-master name and the current battle name are one skill.
  const canonical = key === 'map4_bounty_obsidurn|黒晶の重撃'
    ? 'map4_bounty_obsidurn|打撃の重撃' : key;
  return expansionHitPoints.get(key) ?? (Object.hasOwn(ENEMY_SKILL_HIT_POINTS, canonical) ? ENEMY_SKILL_HIT_POINTS[canonical] : 0);
}

// The existing conditional modifier (e.g. Zenrak S20) is a fraction on the
// executed skill. Keep it independent from the immutable fixed-point master.
export function conditionalEnemySkillHitPoints(skill) {
  return physicalSpecial(skill) && Number.isFinite(skill.physicalHitBonus)
    ? Math.round(skill.physicalHitBonus * 100) : 0;
}

export function enemySkillHitBonus(enemy, skill, magic = Boolean(skill?.magic)) {
  if (magic || !physicalSpecial(skill)) return 0;
  const conditional = Number.isFinite(skill.physicalHitBonus) ? skill.physicalHitBonus : 0;
  return fixedEnemySkillHitPoints(enemy, skill) / 100 + conditional;
}

// Preserve the existing cap and single random roll. A negative skill bonus
// can cause an inherent miss even at evasion=0; that part is not a dodge and
// must not trigger defender's evasion counters or enemy's on-evasion setup.
export function enemyAttackMissRates(evasion, hitBonus, cap) {
  const total = effectiveEvasion(evasion, hitBonus, cap);
  const miss = Math.min(total, Math.max(0, -hitBonus));
  return { total, miss };
}

export function enemyHitPointsLabel(points) {
  return Number.isFinite(points) && points !== 0
    ? displaySignedPoints(points, '%', { plus:'＋', minus:'−' }) : '';
}
