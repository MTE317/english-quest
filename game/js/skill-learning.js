import { effectiveSkill, learnedSkillLevel, skillMaxLevel, learnBlock, upgradeSkillBlock,
  skillWeaponBlock, learnAndEquipSkill, upgradeSkill } from './growth.js?v=gear12-1';
import { refreshSkillAvailable } from './skill-refresh.js';
import { skillLoadoutKind, isSkillEquipped } from './ui/skill-presentation.js?v=gear12-1';
import { skillSummary } from './skill-effects.js?v=skill-copy-2';
import { saveLoadout } from './skill-loadout.js?v=loadout-1';

// 画面の「全ジョブ」は本人が経験した職に限定。未公開職や別世代の技を検索にも出さない。
export function learningCatalog(data, member, job) {
  const jobs = [...new Set([member.job, ...(member.visitedJobs ?? [])])].filter(id => data.jobsById.has(id));
  const selected = job === '*' || jobs.includes(job) ? job : member.job;
  const skills = [...data.skills.values()].filter(s =>
    (selected === '*' ? jobs.includes(s.job) : selected === s.job) && refreshSkillAvailable(data, member, s));
  return { jobs, selected, skills };
}

export function learningState(member, skill) {
  const level = skill ? learnedSkillLevel(member, skill) : 0;
  return {
    job: skill?.job ?? member.job, kind: skill ? skillLoadoutKind(skill) : 'actions',
    mode: !level ? 'learn' : level < skillMaxLevel(skill) ? 'up' : 'known',
    tabs: {}, focus: skill?.id,
  };
}

export function inLearningMode(member, skill, mode) {
  const level = learnedSkillLevel(member, skill);
  return mode === 'learn' ? !level : mode === 'known' ? level > 0 : level > 0 && level < skillMaxLevel(skill);
}

export function learningEntry(data, member, skill) {
  const level = learnedSkillLevel(member, skill);
  const full = level === skillMaxLevel(skill);
  const ap = level ? skill.effect.levels?.[level - 1]?.ap : skill.apToLearn;
  const reason = full ? '' : level ? upgradeSkillBlock(data, member, skill) : learnBlock(data, member, skill);
  const summary = skillSummary(data, effectiveSkill(data, member, skill), level || 1);
  return { skill, level, full, ap, reason, summary, equipped: isSkillEquipped(member, skill),
    warning: skillWeaponBlock(data, member, skill) };
}

export function filterLearning(entries, filters) {
  const query = filters.query?.trim().toLowerCase();
  const order = {
    low: (a,b) => (a.ap ?? Infinity) - (b.ap ?? Infinity),
    high: (a,b) => (b.ap ?? -1) - (a.ap ?? -1),
    ready: (a,b) => Number(!!a.reason || a.full) - Number(!!b.reason || b.full),
    equipped: (a,b) => Number(b.equipped) - Number(a.equipped),
    name: (a,b) => a.skill.name.localeCompare(b.skill.name, 'ja'),
  }[filters.order];
  const matches = entries.filter(e =>
    (!filters.category || e.category === filters.category) &&
    (!filters.ready || (!e.reason && !e.full)) && (!filters.equipped || e.equipped) &&
    (!filters.usable || !e.warning) &&
    (!query || [e.skill.name, e.jobName, e.summary, e.category].join(' ').toLowerCase().includes(query)));
  return order ? matches.sort(order) : matches;
}

// 表示した仲間・レベルに対してだけ購入する。AP・セット・町の回復を同じ保存に含める。
export function trainSkill(data, session, index, memberId, skill, level) {
  return saveLoadout(data, session, index, (_game, target) => {
    if (target.id !== memberId || learnedSkillLevel(target, skill) !== level)
      throw new Error('習得状況が変わりました。もう一度選び直してください。');
    if (level) {
      upgradeSkill(data, target, skill.id);
      return `Lv${level + 1}に強化しました（−${skill.effect.levels[level - 1].ap} AP）`;
    }
    learnAndEquipSkill(data, target, skill.id);
    return isSkillEquipped(target, skill) ? '習得して自動セットしました。' : '習得しました。セットには入れ替えが必要です。';
  });
}
