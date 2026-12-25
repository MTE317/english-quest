import { arenaJobsActive } from './arena-jobs.js?v=inheritance-trial-1';
import { parseAmounts } from './csv.js?v=skill-growth-2';
import { basicMaterialPayment, basicMaterialStock } from './basic-materials.js?v=rarity-release-1';
import { facilityLevel } from './facilities.js';

export const JOB_OFFERING_VERSION = 1;
export const goldJobUnlockActive = data => !arenaJobsActive(data) && data.balance?.job_change?.gold_unlock?.active === true;
export function goldJobUnlockFee(data, jobId) {
  if (!goldJobUnlockActive(data)) return null;
  const job = data.jobsById.get(jobId);
  if (!job || job.skillsReady === false) return null;
  const fee = data.balance.job_change.gold_unlock[job.tier];
  return ['additional','legendary'].includes(job.tier) && Number.isSafeInteger(fee) && fee > 0 ? fee : null;
}
export function goldJobCandidates(data) {
  return data.jobs.filter(job => goldJobUnlockFee(data, job.id) != null);
}


export function rankJobCandidates(data, game) {
  if (arenaJobsActive(data)) return [];
  if (goldJobUnlockActive(data)) return goldJobCandidates(data);
  return legacyRankJobCandidates(data, game);
}
function legacyRankJobCandidates(data, game) {
  const level = facilityLevel(data, game, 'temple');
  return data.jobs.filter(job => {
    const rule = data.jobUnlocks?.get(job.id);
    return job.skillsReady !== false && rule?.method === '初期' && Number(rule.temple_level) <= level;
  });
}

export function rankJobOffering(data, jobId) {
  if (arenaJobsActive(data)) return null;
  if (goldJobUnlockActive(data)) return null;
  return legacyRankJobOffering(data, jobId);
}
function legacyRankJobOffering(data, jobId) {
  const rule = data.jobUnlocks?.get(jobId);
  if (!data.monsterMaterialDrops || rule?.method !== '初期' || data.jobsById.get(jobId)?.tier !== 'additional') return null;
  return data.balance?.job_change?.unlock_materials_by_temple_level?.[rule.temple_level] ?? null;
}

export function rankJobOfferingQuote(data, game, jobId) {
  const offering = rankJobOffering(data, jobId);
  if (!offering) return null;
  const requiredLevel = Number(data.jobUnlocks.get(jobId).temple_level);
  return { ...offering, stock: basicMaterialStock(data, game, offering.star),
    eligible: requiredLevel <= facilityLevel(data, game, 'temple') };
}

export function migrateRankJobOfferings(data, game) {
  if (arenaJobsActive(data)) return;
  if (goldJobUnlockActive(data)) {
    const jobs = new Set(game.unlockedJobs ?? []);
    const visited = (game.party ?? []).flatMap(member => [member.job, ...(member.visitedJobs ?? [])]);
    for (const id of visited) if (goldJobUnlockFee(data, id) != null) jobs.add(id);
    // Only pre-offering saves received rank jobs for free; never grant newly visible jobs.
    if (game.rankJobOfferingVersion !== JOB_OFFERING_VERSION) {
      // 公開版は旧ランクマスターを読まない。旧セーブの既得権だけを判定する。
      const legacyIds = ['E','E+','D','D+','C','C+','B','B+','A','A+','S'];
      const old = /^R(\d+)/.exec(game.rank ?? '');
      const level = old ? Math.min(7, Number(old[1]) + (game.rank.endsWith('+') ? 1 : 0)) : Math.max(1, legacyIds.indexOf(game.rank) + 1);
      const prior = data.ranks?.length ? legacyRankJobCandidates(data, game) : data.jobs.filter(job => {
        const rule = data.jobUnlocks?.get(job.id);
        return rule?.method === '初期' && Number(rule.temple_level) <= Math.min(7, Math.max(level, Number(game.facilities?.temple ?? 1)));
      });
      for (const job of prior) if (goldJobUnlockFee(data, job.id) != null) jobs.add(job.id);
    }
    game.unlockedJobs = [...jobs];
    game.rankJobOfferingVersion = JOB_OFFERING_VERSION;
    return;
  }
  if (!data.monsterMaterialDrops || game.rankJobOfferingVersion === JOB_OFFERING_VERSION) return;
  // 更新前のランクで選べた職と、仲間が実際に経験した追加職を引き継ぐ。
  const jobs = new Set(game.unlockedJobs ?? []);
  const previouslyAvailable = rankJobCandidates(data, game).map(job => job.id);
  const visited = (game.party ?? []).flatMap(member => [member.job, ...(member.visitedJobs ?? [])]);
  for (const id of [...previouslyAvailable, ...visited]) if (rankJobOffering(data, id)) jobs.add(id);
  game.unlockedJobs = [...jobs];
  game.rankJobOfferingVersion = JOB_OFFERING_VERSION;
}

export function recordStoredMaterials(game) {
  game.discoveredMaterials ??= {};
  for (const [id, quantity] of Object.entries(game.storage?.materials ?? {})) {
    if (quantity > 0) game.discoveredMaterials[id] = true;
  }
}

export function offeringRevealed(data, game, rule) {
  if (!['legendary', 'advanced'].includes(data.jobsById.get(rule.job_id)?.tier) || rule.method !== '素材') return true;
  const [first] = parseAmounts(rule.materials);
  const key = rule.discovery_material || first?.id;
  return Boolean(key && (game.discoveredMaterials?.[key] || game.storage?.materials?.[key] > 0));
}

export function consumeMaterials(game, requirements) {
  const stock = game.storage.materials;
  for (const [id, count] of Object.entries(requirements)) {
    if ((stock[id] ?? 0) < count) throw new Error('素材が足りません。');
  }
  for (const [id, count] of Object.entries(requirements)) {
    stock[id] -= count;
    if (!stock[id]) delete stock[id];
  }
}

export function unlockJob(data, game, jobId) {
  if (arenaJobsActive(data)) throw new Error('闘技場の初回勝利で解放できます。');
  const job = data.jobsById.get(jobId);
  if (!job || job.skillsReady === false) throw new Error('このジョブはまだ解放できません。');
  const rule = data.jobUnlocks.get(jobId);
  if (game.unlockedJobs?.includes(jobId)) throw new Error('このジョブは解放済みです。');
  if (goldJobUnlockActive(data)) {
    const fee = goldJobUnlockFee(data, jobId);
    if (fee == null) throw new Error('このジョブは解放できません。');
    if ((game.gold ?? 0) < fee) throw new Error('ジョブ解放に必要なゴールドが足りません。');
    game.gold -= fee;
    (game.unlockedJobs ??= []).push(jobId);
    return `${job.name}を解放した！`;
  }
  const offering = rankJobOfferingQuote(data, game, jobId);
  let payment;
  if (offering) {
    if (!offering.eligible) throw new Error('このジョブを解放できる冒険者ランクに達していません。');
    payment = basicMaterialPayment(offering.stock, offering.count);
  } else {
    if (rule?.method !== '素材') throw new Error('このジョブは解放できません。');
    if (!offeringRevealed(data, game, rule)) throw new Error('この儀式はまだ発見されていません。');
    payment = Object.fromEntries(parseAmounts(rule.materials).map(({ id, count }) => [id, count]));
  }
  consumeMaterials(game, payment);
  recordStoredMaterials(game);
  for (const id of Object.keys(payment)) game.discoveredMaterials[id] = true;
  (game.unlockedJobs ??= []).push(jobId);
  return `${data.jobsById.get(jobId).name}を解放した！`;
}

/** 発見回数は既存の踏破記録から読み、追加職の指定行へ保証を適用する。 */
export function jobDiscoveryProgress(data, game, jobId) {
  const rule = data.jobUnlocks.get(jobId);
  if (rule?.method !== '発見') return null;
  const count = Number(game.cleared?.[rule.discover_dungeon] ?? 0);
  const target = Number(rule.discover_guarantee_clears);
  const guarantee = ['additional', 'mid'].includes(data.jobsById.get(jobId)?.tier) && Number.isFinite(target) && target >= 1
    ? Math.floor(target) : null;
  return { dungeonId: rule.discover_dungeon, clears: Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0, guarantee };
}

export function discoverJobs(data, game, dungeonId, rng = Math.random) {
  if (arenaJobsActive(data) || goldJobUnlockActive(data)) return;
  game.unlockedJobs ??= [];
  game.notices ??= [];
  for (const rule of data.jobUnlocks.values()) {
    if (!data.jobsById.has(rule.job_id) || data.jobsById.get(rule.job_id).skillsReady === false) continue;
    if (rule.method !== '発見' || rule.discover_dungeon !== dungeonId || game.unlockedJobs.includes(rule.job_id)) continue;
    const progress = jobDiscoveryProgress(data, game, rule.job_id);
    // この関数はボス撃破直後、今回の踏破数を帰還時に加える前に呼ばれる。
    const guaranteed = progress.guarantee != null && progress.clears + 1 >= progress.guarantee;
    if (!guaranteed && rng() >= Number(rule.discover_chance_after_boss)) continue;
    game.unlockedJobs.push(rule.job_id);
    game.notices.push(`${data.jobsById.get(rule.job_id).name}を発見した！`);
  }
}

