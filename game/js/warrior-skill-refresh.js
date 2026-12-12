const JOB = 'warrior';
const VERSION = 1;
const validCost = value => Number.isSafeInteger(value) && value >= 0;

export function installWarriorSkillRefresh(data, config) {
  if (config?.enabled !== true) return;
  const { version, capacity, ultimate, skills } = config;
  if (version !== VERSION || ![capacity?.actions, capacity?.passives, ultimate?.minimumAp,
    ultimate?.minimumSkills].every(value => validCost(value) && value > 0) || !Array.isArray(skills)) {
    throw new Error('戦士の刷新技能設定が不正です');
  }
  const expected = new Set(['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08',
    'P01', 'P02', 'P03', 'P04', 'P05', 'P06', 'P07', 'P08', 'U01'].map(suffix => `V2-${JOB}-${suffix}`));
  for (const entry of skills) {
    const { id, kind, description, effect, levels, ...skill } = entry;
    const isFinal = id === 'V2-warrior-U01';
    const passive = kind === 'passive';
    const attack = kind === 'attack';
    if (!expected.delete(id) || data.skills.has(id) || !['attack', 'self_buff', 'passive'].includes(kind)
      || ![skill.cost, skill.mp, skill.apToLearn].every(validCost) || !skill.apToLearn || !effect
      || levels?.length !== (isFinal ? 0 : 4) || levels.some(level => !validCost(level.ap) || !level.ap || !level.effect)
      || !effect.weapons?.every(id => data.weaponTypes.has(id))) {
      throw new Error(`戦士の刷新技能が不正です：${id}`);
    }
    data.skills.set(id, { ...skill, id, job: JOB, kind, isFinal, elements: [], warriorSkillVersion: version,
      path: isFinal ? '奥義' : passive ? 'パッシブ' : '通常技能',
      effect: { master: true, retuned: true, prerequisites: [], description, ...effect, levels,
        tags: [isFinal ? 'ultimate' : passive ? 'passive' : 'active', ...(attack ? ['weapon'] : [])],
        ...(attack ? { base: 'weapon' } : {}) },
    });
  }
  if (expected.size) throw new Error(`戦士の刷新技能が不足しています：${[...expected].join('・')}`);
  data.warriorSkillRefresh = { version, capacity, ultimate };
}

export function warriorSkillAvailable(member, skill) {
  return skill?.job !== JOB || (skill.warriorSkillVersion ?? 0) === (member?.warriorSkillVersion ?? 0);
}
