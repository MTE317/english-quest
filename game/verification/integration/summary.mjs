import assert from 'node:assert/strict';

export const rates = [1, .9, .8];
export const roles = ['normal', 'strong', 'midboss', 'boss', 'bounty'];
const average = (xs, key) => xs.reduce((a, r) => a + r[key], 0) / xs.length;

export function summarizeBattles(rows, stars, modes, sites) {
  const seen = new Map(), groups = new Map(), covered = new Set();
  let releaseSignature;
  for (const r of rows) {
    assert(stars.includes(r.star) && roles.includes(r.role) && modes.includes(r.mode));
    assert.equal(r.enemyProfileRevision, 1);
    assert.equal(r.enemyBehaviorRevision,1);
    assert.equal(r.enemyBossRevision,1);
    assert(r.enemyBossReleaseIds?.length && r.enemyIndividualReleaseIds?.length);
    const release=JSON.stringify([r.enemyBossReleaseIds,r.enemyIndividualReleaseIds]);
    releaseSignature ??= release;
    assert.equal(release,releaseSignature,'敵の公開版不一致');
    for(const [profiles,ids] of [[r.bossPlacements,r.enemyBossReleaseIds],[r.individualPlacements,r.enemyIndividualReleaseIds]]){
      assert(Array.isArray(profiles));
      assert(profiles.every(p=>r.enemies.includes(p.monsterId)&&ids.includes(p.id)));
    }
    assert(rates.includes(r.accuracy) && ['win', 'loss', 'timeout'].includes(r.outcome));
    for (const key of ['questions','rounds','correct','mpSpent','incoming','knockouts','blocked'])
      assert(Number.isFinite(r[key]) && r[key] >= 0, key);
    assert(r.questions >= r.correct);
    const id = [r.site,r.floor,r.trial,r.seed].join('/');
    const signature = JSON.stringify([r.star,r.role,r.formation,r.enemies,r.ordinaryProfiles,r.bossPlacements,r.individualPlacements]);
    if (!seen.has(id)) seen.set(id, {signature, pairs:new Set()});
    const cell = seen.get(id), pair = [r.mode,r.accuracy].join('/');
    assert.equal(cell.signature, signature, '編成不一致 ' + id);
    assert(!cell.pairs.has(pair), '重複 ' + id + '/' + pair);
    cell.pairs.add(pair);
    covered.add(r.site);
    const key = [r.star,r.role,r.mode,r.accuracy].join('/');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  for (const [id,cell] of seen)
    assert.equal(cell.pairs.size, modes.length * rates.length, '対応する条件が不足 ' + id);
  assert.deepEqual(new Set(rows.map(r=>r.star)), new Set(stars));
  if (sites) assert.deepEqual(covered, new Set(sites));
  const cells = [];
  for (const star of stars) for (const role of roles) for (const mode of modes) for (const accuracy of rates) {
    const xs = groups.get([star,role,mode,accuracy].join('/')) ?? [];
    const wins = xs.filter(r=>r.outcome==='win').length;
    const timeouts = xs.filter(r=>r.outcome==='timeout').length;
    const questions = xs.reduce((n,r)=>n+r.questions,0);
    const mean = key => xs.length ? average(xs,key) : null;
    cells.push({star,role,mode,accuracy,n:xs.length,wins,timeouts,
      winRate:xs.length ? wins/xs.length : null,
      actualAccuracy:questions ? xs.reduce((n,r)=>n+r.correct,0)/questions : null,
      questions:mean('questions'),rounds:mean('rounds'),mpSpent:mean('mpSpent'),
      incoming:mean('incoming'),knockouts:mean('knockouts')});
  }
  return {battles:rows.length, sites:covered.size, cells,
    observedBossPlacements:[...new Set(rows.flatMap(r=>r.bossPlacements.map(p=>p.id)))].sort(),
    observedIndividualPlacements:[...new Set(rows.flatMap(r=>r.individualPlacements.map(p=>p.id)))].sort(),
    anomalies:rows.filter(r=>r.outcome==='timeout'||r.blocked>0)};
}

export function summarizeTrips(rows, sha, accuracy) {
  const last = rows.at(-1), trips = rows.slice(0,-1);
  assert.equal(last?.type,'summary','遠征の集計が未完了');
  assert.equal(last.config.publicCampaign,true);
  assert.equal(last.config.words,1600);
  assert(trips.length > 0);
  for (const r of rows) {
    assert.equal(r.baselineSHA,sha);
    assert.equal(r.accuracy,accuracy);
    assert.equal(r.runnerSHA,last.runnerSHA);
  }
  const sum = key => trips.reduce((n,t)=>n+t[key],0);
  for (const [i,t] of trips.entries()) {
    assert.equal(t.type,'trip');
    assert.equal(t.trip,i+1);
    assert.equal(t.startGold+t.goldDelta,t.gold);
    if (i) assert.equal(trips[i-1].gold,t.startGold);
  }
  assert.equal(sum('q'),last.totals.questions);
  assert.equal(sum('correct'),last.totals.correct);
  assert.equal(sum('battles'),last.totals.battles);
  return {accuracy,seed:last.seedTag,trips:trips.length,complete:last.complete,cutoff:last.cutoff,
    finalBossStar:last.finalBossStar,levels:last.lvs,gold:last.gold,ap:sum('awardedAp'),
    // AP awarded during battles is not necessarily retained after rollback.
    ...(trips.every(t=>Number.isFinite(t.apRetained)&&Number.isFinite(t.apSpent)&&Number.isFinite(t.apRolledBack))?
      {apRetained:sum('apRetained'),apSpent:sum('apSpent'),apRolledBack:sum('apRolledBack')}:{}),
    xp:sum('awardedXp'),questions:sum('q'),correct:sum('correct'),battles:sum('battles'),
    drops:sum('drawnGear'),crafted:last.totals.magicCrafted??0,craftCost:last.totals.magicSpend??0};
}
