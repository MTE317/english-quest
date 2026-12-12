const VERSION = 1;
const validCost = value => Number.isSafeInteger(value) && value >= 0;

// The first playtest wrote a warrior-specific key. Keep those saves playable
// when the same skill catalog is expanded to the other basic jobs.
export const skillRefreshVersion = subject => subject?.skillRefreshVersion ?? subject?.warriorSkillVersion ?? 0;

export function installSkillRefresh(data, config, expansion = {}) {
  if (config?.enabled !== true) return;
  const { version, capacity, ultimate, skills } = config;
  const { skills: additional = [], grades = {} } = expansion;
  if (version !== VERSION || ![capacity?.actions, capacity?.passives, ultimate?.minimumAp,
    ultimate?.minimumSkills].every(value => validCost(value) && value > 0)
    || !Array.isArray(skills) || !Array.isArray(additional)) {
    throw new Error('刷新技能の設定が不正です');
  }
  const jobs = new Map();
  const expandedIds = new Set(additional.map(skill => skill.id));
  for (const entry of [...skills, ...additional]) {
    const { id, kind, description, effect, levels, ...skill } = entry;
    const [, job, category] = /^V2-(\w+)-([APU])\d{2}$/.exec(id) ?? [];
    const isFinal = category === 'U';
    const passive = kind === 'passive';
    const attack = kind === 'attack';
    if (!data.jobsById.has(job) || data.skills.has(id) || passive !== (category === 'P')
      || ![skill.cost, skill.mp, skill.apToLearn].every(validCost) || !skill.apToLearn || !effect
      || ![0, 2, 4].includes(levels?.length) || (isFinal && levels.length !== 0)
      || levels.some(level => !validCost(level.ap) || !level.ap || !level.effect)
      || !(effect.weapons ?? []).every(id => id === 'none' || data.weaponTypes.has(id))) {
      throw new Error(`刷新技能が不正です：${id}`);
    }
    const introduced = expandedIds.has(id) ? 2 : VERSION;
    jobs.set(job, introduced);
    data.skills.set(id, { ...skill, id, job, kind, isFinal, elements: [], skillRefreshVersion: introduced,
      path: isFinal ? '奥義' : passive ? 'パッシブ' : '通常技能',
      effect: { master: true, retuned: true, prerequisites: [], description,
        tags: [isFinal ? 'ultimate' : passive ? 'passive' : 'active', ...(attack ? ['weapon'] : [])],
        ...(attack ? { base: 'weapon' } : {}), ...effect, levels },
    });
  }
  for (const [job, statGrades] of Object.entries(grades)) {
    if (!jobs.has(job) || !['hp', 'mp', 'str', 'dex', 'mag', 'mnd', 'def', 'res', 'spd', 'luk']
      .every(stat => Object.hasOwn(data.balance.player.grade_points, statGrades[stat]))) {
      throw new Error(`刷新ジョブの成長ランクが不正です：${job}`);
    }
  }
  data.skillRefresh = { version: additional.length ? 2 : VERSION, capacity, ultimate, jobs, grades };
}

export function refreshSkillAvailable(data, member, skill) {
  const introduced = data.skillRefresh?.jobs.get(skill?.job);
  if (!introduced) return true;
  const current = skillRefreshVersion(member) >= introduced ? introduced : 0;
  return skillRefreshVersion(skill) === current;
}

export function usesSkillRefresh(data, subject) {
  const version = skillRefreshVersion(subject);
  return Number.isSafeInteger(version) && version > 0 && version <= (data.skillRefresh?.version ?? 0);
}

export function skillRefreshJobGrades(data, member) {
  return skillRefreshVersion(member) >= 2 ? data.skillRefresh?.grades[member.job] : undefined;
}
