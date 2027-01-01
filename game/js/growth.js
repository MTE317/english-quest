import {fixedEquipmentRun} from './fixed-equipment-acquisition.js?v=loot-search-1';
import {equippedMagicStones} from './magic-stone-state.js';
import {magicStoneCatalog} from './magic-stone-catalog.js';
import { materialCleanupActive } from "./material-cleanup.js?v=loot-search-1";
import {resolveF2} from './f2.js';
import { equippedUltimateIds, ultimateSlotLimit } from './ultimate-slots.js?v=ultimate-rarity-2';
import { equipmentWeight, usesEquipmentWeight } from './equipment-weight.js?v=gear12-1';
import { rankForFacilityLevel } from './facilities.js';
import { jobMaterials } from './job-materials.js?v=loot-search-1';
import { arenaJobsActive } from './arena-jobs.js?v=inheritance-gates-2';
import { goldJobUnlockActive, rankJobCandidates, rankJobOffering } from './temple.js?v=town-recovery-1';
import { retuneSkill } from './skill-rulebook.js?v=mnd-healing-1';
import { skillEquipmentBlock, applyShieldBonus } from './skill-equipment.js?v=shield-skills-1';
import { availableAp, spendAp, normalizeAp, hasVisitedJob } from './ap.js?v=step9-save-1';
import { refreshSkillAvailable, skillRefreshVersion } from './skill-refresh.js';
// 成長：共通AP・技能の修得と強化・装備枠・ジョブチェンジ。
// data に数として書かれていないものは GROWTH_FORMULAS に置く（docs/requests.md で依頼済み）。
import { gearDef, aptitudeMul, unequip, maxHp, maxMp, affixSum, reconcileOffhand, equipRecommended, equipmentRequiredLevel, SLOTS } from './character.js?v=collection-xp-d-1';

export const GROWTH_FORMULAS = Object.freeze({
  action_capacity: 10, // 通常スキルの枠（スキルの cost の合計。sim の cap_a）
  passive_capacity: 10, // パッシブの枠（sim の cap_p）
});

// ---------------- 文で書かれた効果を読む（common_tree.csv の effect、job_mastery.csv の bonus_all_jobs） ----------------
const BONUS_PATTERNS = [
  [/最大HP\+(\d+(?:\.\d+)?)%|^HP\+(\d+(?:\.\d+)?)%/, (v) => ({ hp: v })],
  [/^MP\+(\d+(?:\.\d+)?)%/, (v) => ({ mp: v })],
  [/STRとMAG\+(\d+(?:\.\d+)?)%/, (v) => ({ str: v, mag: v })],
  [/^(STR|DEX|MAG|DEF|RES|SPD|LUK)\+(\d+(?:\.\d+)?)%/, (v, m) => ({ [m[1].toLowerCase()]: Number(m[2]) / 100 })],
  [/MP(?:最大の)?(\d+(?:\.\d+)?)%回復|MP回復(\d+(?:\.\d+)?)%/, (v) => ({ mp_regen: v })],
  [/鍛錬の経験値・AP\+(\d+(?:\.\d+)?)%/, (v) => ({ training: v })],
  [/状態異常にかける確率\+(\d+(?:\.\d+)?)%/, (v) => ({ stat_rate: v })],
  [/状態異常-(\d+(?:\.\d+)?)%/, (v) => ({ sres: v })],
  [/(?:素材|エッセンス抽選率)\+(\d+(?:\.\d+)?)%/, (v) => ({ drop: v })],
  [/通常枠\+(\d+)/, (v, m) => ({ cap_action: Number(m[1]) })],
  [/パッシブ枠\+(\d+)/, (v, m) => ({ cap_passive: Number(m[1]) })],
  [/回復量\+(\d+(?:\.\d+)?)%/, (v) => ({ healp: v })],
  [/会心率\+(\d+(?:\.\d+)?)%/, (v) => ({ crt: v })],
  [/会心ダメージ\+(\d+(?:\.\d+)?)%/, (v) => ({ crit_dmg: v })],
  [/弱点へのダメージ\+(\d+(?:\.\d+)?)%/, (v) => ({ weak_all: v })],
  [/道具の効果\+(\d+(?:\.\d+)?)%/, (v) => ({ itemp: v })],
];
/** 「最大HP+5%」→ { hp: 0.05 }。読めない文は {} */
export function parseBonusText(text) {
  for (const [re, fn] of BONUS_PATTERNS) {
    const m = re.exec(String(text ?? '').trim());
    if (m) {
      const num = Number(m.slice(1).find((x) => x != null && /^\d/.test(x)));
      return fn(num / 100, m);
    }
  }
  return {};
}

// ---------------- スキルツリー ----------------
export function jobSkills(data, jobId, member) {
  return [...data.skills.values()].filter((s) => s.job === jobId && refreshSkillAvailable(data, member, s))
    .sort((a, b) => a.path.localeCompare(b.path) || a.stage - b.stage);
}
/** 習得は明示的な記録だけで判定する。ジョブ経験やAP0では自動習得しない。 */
export function isLearned(member, skill) {
  return Boolean(skill && (member.learned ?? []).includes(skill.id));
}
/** 無料習得廃止前のセーブに限り、既得の初期スキルを明示的な習得記録へ移す。 */
export function migrateInitialSkills(data, member) {
  if (member.skillAcquisitionVersion === 1) return;
  const retired = new Set(data.balance?.content_updates?.retired_initial_skills ?? []);
  const learned = new Set(member.learned ?? []);
  for (const skill of data.skills?.values() ?? []) {
    if (retired.has(skill.id) && (skill.job === 'common' || hasVisitedJob(member, skill.job))) learned.add(skill.id);
  }
  member.learned = [...learned];
  member.skillAcquisitionVersion = 1;
}
/** 同じ枝の一つ前の段階。習得判定と詳細表示で共有する。 */
export function skillPrerequisite(data, skill) {
  const explicit = skill?.effect?.prerequisites;
  if (explicit) return explicit.length ? data.skills.get(explicit[0].id) : undefined;
  if (data.jobsById.get(skill.job)?.tier === 'base') return undefined;
  return jobSkills(data, skill.job).find((candidate) => candidate.path === skill.path && candidate.stage === skill.stage - 1);
}

export function refreshUltimateTraining(data, member, skill) {
  if (!skill.isFinal || !skill.skillRefreshVersion) return null;
  const { minimumAp, minimumSkills } = data.skillRefresh.ultimate;
  const learned = jobSkills(data, skill.job, member).filter(candidate => !candidate.isFinal && isLearned(member, candidate));
  const invested = learned.reduce((total, candidate) => total + candidate.apToLearn + candidate.effect.levels
    .slice(0, learnedSkillLevel(member, candidate) - 1).reduce((cost, level) => cost + level.ap, 0), 0);
  const hasPassive = learned.some(candidate => candidate.kind === 'passive');
  const hasActive = learned.some(candidate => candidate.kind !== 'passive');
  return {
    invested, minimumAp, count: learned.length, minimumSkills, hasActive, hasPassive,
    met: invested >= minimumAp && learned.length >= minimumSkills && hasActive && hasPassive,
    text: `${data.jobsById.get(skill.job).name}の技能にAP ${invested}/${minimumAp}・アクティブとパッシブを含む${minimumSkills}種（${learned.length}種修得）`,
  };
}
/** 覚えられるか → 理由（覚えられるなら ''） */
export function learnBlock(data, member, skill) {
  if (!skill || !refreshSkillAvailable(data, member, skill)) return 'そのスキルはない';
  if (isLearned(member, skill)) return '覚えている';
  if (skill.job !== 'common' && !hasVisitedJob(member, skill.job)) return '先にこのジョブへ転職してください';
  if (skill.isFinal) {
    const refresh = refreshUltimateTraining(data, member, skill);
    if (refresh) {
      if (!refresh.met) return refresh.text;
    } else {
      const required = data.basicJobRules?.ultimate?.required_skills ?? 10;
      const count = jobSkills(data, skill.job, member).filter((s) => !s.isFinal && !s.effect?.optional_mastery && isLearned(member, s)).length;
      if (count < required) return `この職の奥義以外を${required}種類修得（${count}/${required}）`;
    }
  }
  if (Array.isArray(skill.effect?.prerequisites)) {
    for (const prerequisite of skill.effect.prerequisites) {
      const prev = data.skills.get(prerequisite.id);
      if (!prev || learnedSkillLevel(member, prev) < prerequisite.level) {
        return `「${prev?.name ?? prerequisite.id}」${prev && skillMaxLevel(prev)>1?`Lv${prerequisite.level}`:""}を修得`;
      }
    }
  } else {
    const prev = skillPrerequisite(data, skill);
    if (prev && !isLearned(member, prev)) return `「${prev.name}」を覚える`;
  }
  const ap = availableAp(data, member);
  if (ap < skill.apToLearn) return `AP が ${ap} / ${skill.apToLearn}`;
  return '';
}
/** AP を使って覚える。装着はスキル装備画面で行う。 */
export function learnSkill(data, member, skillId) {
  const s = data.skills.get(skillId);
  const block = learnBlock(data, member, s);
  if (block) throw new Error(block);
  spendAp(data, member, s.apToLearn);
  member.learned = [...(member.learned ?? []), s.id];
  if (isJobMastered(data, member, s.job)) {
    member.masteredJobs ??= [];
    if (!member.masteredJobs.includes(s.job)) member.masteredJobs.push(s.job);
  }
}

/** 習得後、空いている枠へ自動セットする。セットできなくても習得は維持する。 */
export function learnAndEquipSkill(data, member, skillId) {
  learnSkill(data, member, skillId);
  const skill = data.skills.get(skillId);
  const reason = equipBlock(data, member, skill);
  if (reason) return `${skill.name}を習得しました。自動セットできませんでした：${reason}。スキル装備画面でセットを変更してください。`;
  equipSkill(data, member, skillId);
  return `${skill.name}を習得し、自動でセットしました。`;
}

// ---------------- 技能レベル（修得した最高Lvで常に発動） ----------------
export function skillMaxLevel(skill) { return 1 + (skill.effect?.levels?.length ?? 0); }
export function learnedSkillLevel(member, skill) {
  if (!isLearned(member, skill)) return 0;
  const level = member.skillLevels?.[skill.id];
  return Number.isInteger(level) ? Math.max(1, Math.min(skillMaxLevel(skill), level)) : 1;
}
export function usedSkillLevel(member, skill) {
  return Math.max(1, learnedSkillLevel(member, skill));
}
/** 元データを変更せず、指定キャラの使用Lvから毎回組み立てる。二重適用しない。 */
export function effectiveSkill(data, member, skill, { level: requestedLevel, generation } = {}) {
  const base = data.skills.get(skill.id) ?? skill;
  const level = requestedLevel == null ? usedSkillLevel(member, base)
    : Math.min(skillMaxLevel(base), Math.max(1, requestedLevel));
  const upgrade = base.effect?.levels?.[level - 2];
  const current = !base.effect?.levels ? skill : !upgrade ? base
    : { ...base, mp: upgrade.mp ?? base.mp, effect: { ...base.effect, ...upgrade.effect }, level };
  return applyShieldBonus(data, member, resolveF2(retuneSkill(data, member, current, level, generation),level));
}
export function upgradeSkillBlock(data, member, skill) {
  const level = learnedSkillLevel(member, skill);
  if (!level) return 'まだ覚えていない';
  const next = skill.effect.levels?.[level - 1];
  if (!next) return 'これ以上強化できない';
  const ap = availableAp(data, member);
  return ap < next.ap ? `AP が ${ap} / ${next.ap}` : '';
}
export function upgradeSkill(data, member, skillId) {
  const skill = data.skills.get(skillId);
  if (!skill) throw new Error('そのスキルはない');
  const reason = upgradeSkillBlock(data, member, skill);
  if (reason) throw new Error(reason);
  const level = learnedSkillLevel(member, skill);
  spendAp(data, member, skill.effect.levels[level - 1].ap);
  member.skillLevels ??= {};
  member.skillLevels[skillId] = level + 1;
  // 装着し直さず、次の行動から強化したLvを使う。
}
/** 旧呼出元用の互換関数。発動Lvは選択できず、最高Lvだけを受け付ける。 */
export function setSkillUseLevel(data, member, skillId, level) {
  const skill = data.skills.get(skillId);
  if (!skill || level !== learnedSkillLevel(member, skill)) {
    throw new Error('技能は修得済みの最高Lvで発動します');
  }
  delete member.skillUseLevels;
}
/** 不明ID/不正なLvを除外。旧セーブは未指定=Lv1、既得のAPや装着は触らない。 */
export function normalizeSkillLevels(data, member) {
  delete member.skillUseLevels;
  for (const key of ['skillLevels']) {
    if (!member[key]) continue;
    const clean = {};
    for (const [id, value] of Object.entries(member[key])) {
      const skill = data.skills.get(id);
      if (!skill || !isLearned(member, skill) || skillMaxLevel(skill) === 1 || !Number.isInteger(value) || value < 1) continue;
      clean[id] = Math.min(value, skillMaxLevel(skill));
    }
    member[key] = clean;
  }
}

// ---------------- スキルの枠（ほかのジョブのスキルも持ち出せる） ----------------
const isPassive = (s) => s.kind === 'passive';

/** 修得・装着は武器に縛らず、発動時だけ装備条件を確かめる。 */
export function skillWeaponBlock(data, member, skill) {
  return skillEquipmentBlock(data, member, effectiveSkill(data, member, skill));
}

/** 既存セーブを含め、アクティブとパッシブをスキル種別どおりに必ず分離する。 */
function normalizeLoadout(data, member) {
  const current = member.loadout ?? { actions: [], passives: [] };
  // 新しい専用枠の選択を、旧形式の通常枠に混ざった奥義より優先する。
  const ids = [...equippedUltimateIds(member), ...(current.actions ?? []), ...(current.passives ?? [])].filter(Boolean);
  const actions = [];
  const passives = [];
  const ultimate = [];
  const cap = capacity(data, member);
  const used = { actions: 0, passives: 0 };
  for (const id of ids) {
    const skill = data.skills.get(id);
    if (!isLearned(member, skill) || !refreshSkillAvailable(data, member, skill)) continue;
    if (skill.isFinal) {
      if (!ultimate.includes(id) && ultimate.length < ultimateSlotLimit(data)) ultimate.push(id);
      continue;
    }
    const key = isPassive(skill) ? 'passives' : 'actions';
    const list = key === 'passives' ? passives : actions;
    const cost=slotCost(list,skill);
    if (!list.includes(id) && !conflict(list,id) && used[key] + cost <= cap[key]) {
      list.push(id);
      used[key] += cost;
    }
  }
  member.loadout = { actions, passives, ultimate };
  return member.loadout;
}

export function ensureLoadout(data, member) {
  if (member.loadout) return normalizeLoadout(data, member);
  // はじめて：今のジョブの覚えているスキルを入るだけつける
  member.loadout = { actions: [], passives: [], ultimate: [] };
  for (const s of jobSkills(data, member.job, member)) if (isLearned(member, s) && !equipBlock(data, member, s)) equipSkill(data, member, s.id);
  return member.loadout;
}
const sharedCures = ['V2-white_mage-A10','V2-white_mage-A13'];
function slotCost(ids,s) {
  return sharedCures.includes(s?.id)&&ids.some(id=>sharedCures.includes(id)) ? 0 : s?.cost??0;
}
function conflict(ids,id) {
  const pair=['V2-alchemist-P01','V2-alchemist-P90'];
  return pair.includes(id)&&ids.some(x=>pair.includes(x)&&x!==id);
}
export function capacity(data, member) {
  if (data.commonPassivesRetired) return { actions: 15, passives: 15 };
  const m = commonMods(data, member);
  const refresh = skillRefreshVersion(member) ? data.skillRefresh?.capacity : null;
  return {
    actions: (refresh?.actions ?? data.basicJobRules?.capacity?.actions ?? GROWTH_FORMULAS.action_capacity) + (m.cap_action ?? 0),
    passives: (refresh?.passives ?? data.basicJobRules?.capacity?.passives ?? GROWTH_FORMULAS.passive_capacity) + (m.cap_passive ?? 0),
  };
}
export function usedCapacity(data, member) {
  const lo = normalizeLoadout(data, member);
  const sum = (ids) => ids.reduce((a,id,i)=>a+slotCost(ids.slice(0,i),data.skills.get(id)),0);
  return { actions: sum(lo.actions), passives: sum(lo.passives) };
}
/** 枠につけられるか → 理由 */
export function equipBlock(data, member, skill) {
  if (!skill || !refreshSkillAvailable(data, member, skill)) return 'そのスキルはない';
  const lo = normalizeLoadout(data, member);
  if (skill.isFinal) {
    if (lo.ultimate.includes(skill.id)) return 'つけている';
    if (!isLearned(member, skill)) return '覚えていない';
    return lo.ultimate.length >= ultimateSlotLimit(data) ? `奥義は${ultimateSlotLimit(data)}つまで装備できます` : '';
  }
  const list = isPassive(skill) ? lo.passives : lo.actions;
  if (list.includes(skill.id)) return 'つけている';
  if (!isLearned(member, skill)) return '覚えていない';
  const cap = capacity(data, member);
  const used = usedCapacity(data, member);
  const key = isPassive(skill) ? 'passives' : 'actions';
  if(conflict(list,skill.id))return '安定反応と安定配合は同時に装備できません';
  if (used[key] + slotCost(list,skill) > cap[key]) return `枠が足りない（${used[key]} + ${skill.cost} > ${cap[key]}）`;
  return '';
}
export function equipSkill(data, member, skillId) {
  const s = data.skills.get(skillId);
  member.loadout = member.loadout ?? { actions: [], passives: [], ultimate: [] };
  const block = equipBlock(data, member, s);
  if (block) throw new Error(block);
  if (s.isFinal) member.loadout.ultimate.push(s.id);
  else (isPassive(s) ? member.loadout.passives : member.loadout.actions).push(s.id);
}
export function unequipSkill(data, game, member, skillId) {
  if (!member.loadout) return;
  member.loadout.actions = (member.loadout.actions ?? []).filter((x) => x !== skillId);
  member.loadout.passives = (member.loadout.passives ?? []).filter((x) => x !== skillId);
  member.loadout.ultimate = equippedUltimateIds(member).filter(id => id !== skillId);
  return reconcileOffhand(data, game, member);
}
export function unequipAllSkills(data, game, member) {
  member.loadout = { actions: [], passives: [], ultimate: [] };
  return reconcileOffhand(data, game, member);
}

/** 戦闘で使えるスキル（つけている通常スキル） */
export function actionSkills(data, member) {
  const lo = ensureLoadout(data, member);
  return lo.actions.map((id) => data.skills.get(id)).filter(Boolean).map((skill) => effectiveSkill(data, member, skill));
}

/** 奥義は通常アクティブ容量とは別枠。継承後も同じLvで使える。 */
export function ultimateSkills(data, member) {
  const lo = ensureLoadout(data, member);
  return lo.ultimate.map(id => data.skills.get(id)).filter(Boolean).map(skill => effectiveSkill(data, member, skill));
}

// ---------------- 共通ツリー ----------------
export function commonApCost(node) { return node.apToLearn; }
export const isCommonRetired = (node) => node.kind === 'retired';
export function visibleCommonPassives(data, member) {
  const previous = new Set(member.common ?? []);
  return data.commonTree.filter(node => !isCommonRetired(node) || previous.has(node.id));
}
export function commonBlock(data, member, node) {
  if (data.commonPassivesRetired || !node) return 'その共通パッシブはない';
  if (isCommonRetired(node)) return '習得受付終了';
  if ((member.common ?? []).includes(node.id)) return '覚えている';
  if (member.lv < node.level) return `Lv${node.level}から`;
  if (availableAp(data, member) < commonApCost(node)) return 'APが足りない';
  return '';
}
export function learnCommon(data, member, nodeId) {
  const node = data.commonTree.find((n) => n.id === nodeId);
  const block = commonBlock(data, member, node);
  if (block) throw new Error(block);
  spendAp(data, member, commonApCost(node));
  member.common = [...(member.common ?? []), node.id];
}
function commonMods(data, member) {
  const out = {};
  for (const id of member.common ?? []) {
    const node = data.commonTree.find((n) => n.id === id);
    if (node && !isCommonRetired(node)) add(out, parseBonusText(node.effect));
  }
  return out;
}

// ---------------- ジョブを極める ----------------
export function isJobMastered(data, member, jobId) {
  if ((member.masteredJobs ?? []).includes(jobId)) return true;
  const skills = jobSkills(data, jobId, member).filter(s => !s.effect?.optional_mastery);
  return skills.length > 0 && skills.every((s) => isLearned(member, s));
}

// ---------------- まとめた補正（パッシブ・共通ツリー・ジョブを極めたボーナス） ----------------
function add(out, mods) {
  for (const [k, v] of Object.entries(mods)) {
    if (typeof v === 'number') out[k] = (out[k] ?? 0) + v;
    else if (Array.isArray(v)) out[k] = [...(out[k] ?? []), v];
    else out[k] = v;
  }
}
/**
 * キャラの補正の合計。数の補正は足し、wdmg / edmg / tdmg は [[対象, 値], ...] にまとめる
 */


export function memberMods(data, member, affix = (key, options) => affixSum(member, key, data, options)) {
  const out = {};
  if (!data.skills) return out;
  for (const id of member.loadout?.passives ?? []) {
    const skill = data.skills.get(id);
    if (!isLearned(member, skill) || !refreshSkillAvailable(data, member, skill)) continue;
    const resolved = effectiveSkill(data, member, skill);
    if (skillEquipmentBlock(data, member, resolved)) continue;
    const mod = resolved.effect.mod ?? {};
    for (const [k, v] of Object.entries(mod)) {
      if (['wdmg', 'edmg', 'tdmg', 'status_count_damage'].includes(k)) out[k] = [...(out[k] ?? []), v];
      else if (typeof v === 'number') out[k] = (out[k] ?? 0) + v;
    }
  }
  if (!data.commonPassivesRetired) add(out, commonMods(data, member));
  out.regen = (out.regen ?? 0) + affix('REGEN', {includeFixed:false}) / 100;
  if (affix('ENDURE', {includeFixed:false}) > 0) out.endure = 1;
  // マスター状態は実績用。装着枠の外から常時能力を加算しない。
  return out;
}

// ---------------- ジョブチェンジ（神殿） ----------------
/** 転職先は基本職とパーティーで解放済みの職。旧ルールのデータではランク解放も扱う。 */
export function availableJobs(data, game) {
  const unlocked = new Set(game.unlockedJobs ?? []);
  if (!goldJobUnlockActive(data)) for (const job of rankJobCandidates(data, game)) {
    if (!rankJobOffering(data, job.id)) unlocked.add(job.id);
  }
  return data.jobs.filter(job => job.skillsReady !== false && (job.tier === 'base' || unlocked.has(job.id)));
}

export function jobChangeFee(data, member, jobId) {
  if(materialCleanupActive(data))return 0;
  if (hasVisitedJob(member, jobId)) return 0;
  const prices = data.balance?.job_change;
  if (arenaJobsActive(data) || goldJobUnlockActive(data)) return prices.gold_unlock.first_fee;
  const unlock = data.jobUnlocks?.get(jobId);
  if (unlock?.method && unlock.method !== '初期') return prices?.first_fee ?? 0;
  const templeLevel = Number(unlock?.temple_level ?? 1);
  const unlockRank = rankForFacilityLevel(data, templeLevel)?.id;
  return prices?.first_fee_by_unlock_rank?.[unlockRank] ?? prices?.first_fee ?? 0;
}

/** Enumerate at most 31 removal plans without changing equipment or fees. */
export function jobWeightPlan(data, m, jobId) {
  const before = equipmentWeight(data, m);
  const target = equipmentWeight(data, m, m.equip, jobId);
  if (!target) return null;
  if (target.ok) return { before, target, after: target, removed: [], blocked: [] };
  const slots = ['weapon','offhand','head','body','arm'].filter(slot => m.equip[slot]);
  const ids = [...(m.loadout?.actions ?? []), ...(m.loadout?.passives ?? []), ...equippedUltimateIds(m)].filter(Boolean);
  const skills = [...new Set(ids)].map(id=>data.skills.get(id)).filter(Boolean)
    .filter(s=>!skillWeaponBlock(data,m,s));
  const options = [];
  for (let bits=1; bits<(1<<slots.length); bits++) {
    const drop = slots.filter((_,i)=>bits & (1<<i));
    if (drop.includes('weapon') && m.equip.offhand && !drop.includes('offhand')) continue;
    if (drop.some(slot=>m.equipmentLocks?.[slot])) continue;
    const equip={...m.equip,...Object.fromEntries(drop.map(slot=>[slot,null]))};
    const after=equipmentWeight(data,m,equip,jobId);
    if (!after.ok) continue;
    const probe={...m,job:jobId,equip};
    const blocked=skills.filter(s=>skillWeaponBlock(data,probe,s)).map(s=>s.name);
    options.push({ before,target,after,blocked,removed:drop.map(slot=>{
      const gear=m.equip[slot];
      return {slot,uid:gear.uid,name:gearDef(data,gear).name};
    }) });
  }
  options.sort((a,b)=>Number(a.removed.some(x=>x.slot==='weapon'))-Number(b.removed.some(x=>x.slot==='weapon'))
    || a.blocked.length-b.blocked.length || a.removed.length-b.removed.length || b.after.total-a.after.total);
  return options[0] ?? { before,target,after:null,blocked:[],removed:[] };
}

/** 旧シミュレーション・既存の低レベル呼出元用。町の転職は changeJobAndRecommend を使う。 */
export function changeJob(data, game, index, jobId, {removeUids = [], materials} = {}) {
  const m = game.party[index];
  if (!availableJobs(data, game).some((j) => j.id === jobId)) throw new Error('そのジョブはまだ選べない');
  if (m.job === jobId) throw new Error('今のジョブと同じ');
  const fee = jobChangeFee(data, m, jobId);
  if (fee > 0 && (game.gold ?? 0) < fee) throw new Error('転職に必要なゴールドが足りません。');
  const payment = jobMaterials(data, game, m, jobId, materials);
  if (payment && !payment.ready) throw Error('転職に必要な魔素またはエッセンスが足りません。');
  const plan = jobWeightPlan(data, m, jobId);
  if (plan?.target.ok === false) {
    const approved = plan.removed.map(x=>x.uid);
    if (!plan.after || approved.length !== removeUids.length || approved.some((uid,i)=>removeUids[i]!==uid))
      throw new Error(`${plan.target.reason}。先に装備を外すか、転職時の解除内容を確認してください。`);
  } else if (removeUids.length) throw new Error('装備が変わっています。転職の内容を選び直してください。');
  normalizeAp(data, m);
  m.job = jobId;
  for (const {slot} of plan?.removed ?? []) unequip(data, game, m, slot);
  if (!m.visitedJobs.includes(jobId)) m.visitedJobs.push(jobId);
  for (const slot of ['offhand', 'weapon', 'head', 'body', 'arm']) {
    const g = m.equip[slot];
    if (g && !usesEquipmentWeight(m) && aptitudeMul(data, jobId, gearDef(data, g)) == null) unequip(data, game, m, slot);
  }
  ensureLoadout(data, m);
  reconcileOffhand(data, game, m);
  m.hp = Math.min(m.hp, maxHp(data, m));
  m.mp = Math.min(m.mp, maxMp(data, m));
  for (const {id, need} of payment?.costs ?? []) {
    game.storage.materials[id] -= need;
    if (!game.storage.materials[id]) delete game.storage.materials[id];
  }
  if (fee > 0) game.gold -= fee;
  return fee;
}

/** 現在の装備は保存互換で使えても、転職後の再装備には必要Lvがかかる。 */
export function jobChangeEquipmentLevelWarnings(data, member) {
  return SLOTS.flatMap(slot => {
    const gear = member.equip?.[slot];
    if (!gear) return [];
    const def = gearDef(data, gear), required = equipmentRequiredLevel(def, data);
    return member.lv < required ? [{ slot, uid: gear.uid, name: def.name, required }] : [];
  });
}

/** 町の転職：全8枠を返却し、新職用のおまかせ装備と料金を一体で確定する。 */
export function changeJobAndRecommend(data, game, index, jobId, materials) {
  const original = game.party[index];
  if (!original) throw new Error('転職する仲間がいません。');
  // 料金・ジョブ・装備はすべて作業コピーで処理し、途中の失敗を反映しない。
  const draft = structuredClone(game);
  const member = draft.party[index];
  const { hp, mp } = member;
  // A dedicated magic stone requires an explicit return transaction, so job
  // change must keep its exact main weapon or require the player to detach it.
  const keepWeapon=fixedEquipmentRun(draft)&&equippedMagicStones(draft,member.id)
    .some(s=>magicStoneCatalog.item(s.itemId)?.group!=='all') ? member.equip.weapon : null;
  const returned = SLOTS.map(slot => member.equip[slot]).filter(g=>g&&g!==keepWeapon);
  const pool = [...draft.storage.gear, ...returned];
  if (new Set(pool.map(gear => gear.uid)).size !== pool.length)
    throw new Error('装備の識別情報が重複しています。');
  draft.storage.gear = pool;
  member.equip = Object.fromEntries(SLOTS.map(slot => [slot, slot==='weapon'?keepWeapon:null]));
  if (keepWeapon && equipmentWeight(data,member,member.equip,jobId)?.ok===false)
    throw Error('転職先の重量上限を超える主武器です。先に専用魔石を外してください。');
  delete member.equipmentLocks; // 枠の固定だけ解除。装備個体の保護は維持。
  const fee = changeJob(data, draft, index, jobId, {materials});
  // 一時的に裸になったことでHP/MPを余計に減らさない。最後の構成でだけ上限を適用。
  member.hp = hp;
  member.mp = mp;
  equipRecommended(data, draft, member, { forJobChange: true });
  const weight = equipmentWeight(data, member);
  if (weight?.ok === false) throw new Error(weight.reason);
  member.hp = Math.min(hp, maxHp(data, member));
  member.mp = Math.min(mp, maxMp(data, member));
  const after = [...draft.storage.gear, ...SLOTS.map(slot => member.equip[slot]).filter(Boolean)];
  const ids = new Set(after.map(gear => gear.uid));
  const before=[...pool,...(keepWeapon?[keepWeapon]:[])];
  if (after.length !== before.length || ids.size !== before.length || before.some(gear => !ids.has(gear.uid)))
    throw new Error('装備の移動を確認できません。');
  game.party[index] = member;
  game.storage.gear = draft.storage.gear;
  game.storage.materials = draft.storage.materials;
  game.gold = draft.gold;
  return fee;
}
