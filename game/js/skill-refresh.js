import {installF2} from './f2.js';
const VERSION = 1;
const validCost = value => Number.isSafeInteger(value) && value >= 0;

// The first playtest wrote a warrior-specific key. Keep those saves playable
// when the same skill catalog is expanded to the other basic jobs.
export const skillRefreshVersion = subject => subject?.skillRefreshVersion ?? subject?.warriorSkillVersion ?? 0;

export function installSkillRefresh(data, config, expansion = {}, early = {}, support = {}, discipline = {}, arcana = {}, tactics = {}, seaSteel = {}, garden = {}, soul = {}, horizon = {}, stagecraft = {}, industry = {}, legendFirst = {}, sovereign = {}) {
  if (config?.enabled !== true) return;
  const { version, capacity, ultimate, skills } = config;
  const { skills: additional = [], grades = {} } = expansion;
  if (version !== VERSION || ![capacity?.actions, capacity?.passives, ultimate?.minimumAp,
    ultimate?.minimumSkills].every(value => validCost(value) && value > 0)
    || !Array.isArray(skills) || !Array.isArray(additional)) {
    throw new Error('刷新技能の設定が不正です');
  }
  if (early.version != null && (early.version !== 3 || !Array.isArray(early.skills))) throw new Error('追加職の刷新技能の設定が不正です');
  if (support.version != null && (support.version !== 4 || !Array.isArray(support.skills))) throw new Error("支援職の刷新技能の設定が不正です");
  if (discipline.version != null && (discipline.version!==5 || !Array.isArray(discipline.skills))) throw new Error("武技・信仰職の刷新技能の設定が不正です");
  if (arcana.version != null && (arcana.version!==6 || !Array.isArray(arcana.skills))) throw new Error("秘術職の刷新技能の設定が不正です");
  if (seaSteel.version != null && (seaSteel.version!==8 || !Array.isArray(seaSteel.skills))) throw new Error("海戦・術剣職の刷新技能の設定が不正です");
  if(garden.version!=null&&(garden.version!==9||!Array.isArray(garden.skills)))throw new Error('自然・料理職の刷新技能の設定が不正です');
  if (soul.version != null && (soul.version!==10 || !Array.isArray(soul.skills))) throw new Error('求道・魂術職の刷新技能の設定が不正です');
  const soulIds=new Set((soul.skills ?? []).map(skill=>skill.id));
  const gardenIds=new Set((garden.skills??[]).map(skill=>skill.id));
  if (horizon.version != null && (horizon.version!==11 || !Array.isArray(horizon.skills))) throw new Error("星術・随伴・補給職の刷新技能の設定が不正です");
  if(stagecraft.version!=null&&(stagecraft.version!==12||!Array.isArray(stagecraft.skills)))throw new Error('舞台職の刷新技能の設定が不正です');
  if(industry.version!=null&&(industry.version!==13||!Array.isArray(industry.skills)))throw new Error('技術・探究職の刷新技能の設定が不正です');
  const industryIds=new Set((industry.skills??[]).map(skill=>skill.id));
  const stagecraftIds=new Set((stagecraft.skills??[]).map(skill=>skill.id));
  if (legendFirst.version != null && (legendFirst.version!==14 || !Array.isArray(legendFirst.skills))) throw new Error("伝説職前半の刷新技能の設定が不正です");
  if(sovereign.version!=null&&(sovereign.version!==15||!Array.isArray(sovereign.skills)))throw new Error('伝説職後半の刷新技能の設定が不正です');
  const sovereignIds=new Set((sovereign.skills??[]).map(s=>s.id));
  const legendFirstIds=new Set((legendFirst.skills ?? []).map(skill=>skill.id));
  const horizonIds=new Set((horizon.skills ?? []).map(skill=>skill.id));
  const seaSteelIds=new Set((seaSteel.skills ?? []).map(skill=>skill.id));
  const arcanaIds=new Set((arcana.skills ?? []).map(skill=>skill.id));
  if (tactics.version != null && (tactics.version!==7 || !Array.isArray(tactics.skills))) throw new Error('戦術職の刷新技能の設定が不正です');
  const tacticsIds=new Set((tactics.skills ?? []).map(skill=>skill.id));
  const disciplineIds=new Set((discipline.skills ?? []).map(skill=>skill.id));
  const jobs = new Map();
  const expandedIds = new Set(additional.map(skill => skill.id));
  const earlyIds = new Set((early.skills ?? []).map(skill => skill.id));
  const supportIds=new Set((support.skills??[]).map(skill=>skill.id));
  for (const entry of [...skills, ...additional, ...(early.skills ?? []), ...(support.skills ?? []), ...(discipline.skills ?? []), ...(arcana.skills ?? []), ...(tactics.skills ?? []), ...(seaSteel.skills ?? []), ...(garden.skills??[]), ...(soul.skills??[]), ...(horizon.skills ?? []), ...(stagecraft.skills??[]), ...(industry.skills??[]), ...(legendFirst.skills ?? []),...(sovereign.skills??[])]) {
    const { id, kind, description, effect, levels, elements = [], ...skill } = entry;
    const [, job, category] = /^V2-(\w+)-([APU])\d{2}$/.exec(id) ?? [];
    const isFinal = category === 'U';
    const passive = kind === 'passive';
    const attack = kind === 'attack';
    if (!data.jobsById.has(job) || data.skills.has(id) || passive !== (category === 'P')
      || ![skill.cost, skill.mp, skill.apToLearn].every(validCost) || !skill.apToLearn || !effect
      || ![0, 2, 4].includes(levels?.length) || (isFinal && levels.length !== 0)
      || levels.some(level => !validCost(level.ap) || !level.ap || !level.effect)
      || !Array.isArray(elements) || !elements.every(el=>data.elements.has(el))
      || !(effect.weapons ?? []).every(id => id === 'none' || data.weaponTypes.has(id))) {
      throw new Error(`刷新技能が不正です：${id}`);
    }
    const introduced = sovereignIds.has(id) ? 15 : legendFirstIds.has(id) ? 14 : industryIds.has(id) ? 13 : stagecraftIds.has(id) ? 12 : horizonIds.has(id) ? 11 : soulIds.has(id) ? 10 : gardenIds.has(id) ? 9 : seaSteelIds.has(id) ? 8 : tacticsIds.has(id) ? 7 : arcanaIds.has(id) ? 6 : disciplineIds.has(id) ? 5 : supportIds.has(id) ? 4 : earlyIds.has(id) ? 3 : expandedIds.has(id) ? 2 : VERSION;
    jobs.set(job, introduced);
    data.skills.set(id, { ...skill, id, job, kind, isFinal, elements, skillRefreshVersion: introduced,
      path: isFinal ? '奥義' : passive ? 'パッシブ' : '通常技能',
      effect: { master: true, retuned: true, prerequisites: [], description,
        tags: [isFinal ? 'ultimate' : passive ? 'passive' : 'active', ...(attack ? ['weapon'] : [])],
        ...(attack ? { base: 'weapon' } : {}), ...effect, levels },
    });
  }
  const allGrades = {...grades,...early.grades,...support.grades,...discipline.grades,...arcana.grades,...tactics.grades,...seaSteel.grades,...garden.grades,...soul.grades,...horizon.grades,...stagecraft.grades,...industry.grades,...legendFirst.grades,...sovereign.grades};
  for (const [job, statGrades] of Object.entries(allGrades)) {
    if (!jobs.has(job) || !['hp', 'mp', 'str', 'dex', 'mag', 'mnd', 'def', 'res', 'spd', 'luk']
      .every(stat => Object.hasOwn(data.balance.player.grade_points, statGrades[stat]))) {
      throw new Error(`刷新ジョブの成長ランクが不正です：${job}`);
    }
  }
  data.skillRefresh = { version: sovereignIds.size ? 15 : legendFirstIds.size ? 14 : industryIds.size ? 13 : stagecraftIds.size ? 12 : horizonIds.size ? 11 : soulIds.size ? 10 : gardenIds.size ? 9 : seaSteelIds.size ? 8 : tacticsIds.size ? 7 : arcanaIds.size ? 6 : disciplineIds.size ? 5 : supportIds.size ? 4 : earlyIds.size ? 3 : additional.length ? 2 : VERSION, capacity, ultimate, jobs, grades:allGrades };
  if(data.skillRefresh.version>=15)installF2(data);
}

export function refreshSkillAvailable(data, member, skill) {
  const introduced = data.skillRefresh?.jobs.get(skill?.job);
  if (!introduced) return true;
  const version = member == null && data.currentSkillCatalogOnly ? data.skillRefresh.version : skillRefreshVersion(member);
  const current = version >= introduced ? introduced : 0;
  return skillRefreshVersion(skill) === current;
}

export function usesSkillRefresh(data, subject) {
  const version = skillRefreshVersion(subject);
  return Number.isSafeInteger(version) && version > 0 && version <= (data.skillRefresh?.version ?? 0);
}

export function skillRefreshJobGrades(data, member) {
  const required = Math.max(2, data.skillRefresh?.jobs.get(member.job) ?? 0);
  return skillRefreshVersion(member) >= required ? data.skillRefresh?.grades[member.job] : undefined;
}
