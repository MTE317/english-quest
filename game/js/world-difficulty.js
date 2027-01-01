// Published ★1–12 difficulty. Absolute placement values are authored after
// all regions have been assembled; old pinned placement tables stay immutable.
const STAT_KEYS = ['hp','str','mag','def','res','spd'];
const positive = n => Number.isSafeInteger(n) && n > 0;

export function installWorldDifficulty(data, config) {
  const { version, stars, levelCurve, collectionXpRates, bossReplay, earlyAdjustments = [] } = config ?? {};
  const cap = data.balance.player.level_cap;
  if (version !== 1 || !Array.isArray(earlyAdjustments) || !Array.isArray(stars) || stars.length !== 12 ||
      levelCurve?.first_level !== 1 || levelCurve.values?.length !== cap - 1 ||
      levelCurve.values.some((v,i,a) => !positive(v) || (i > 0 && v < a[i-1])) ||
      !Array.isArray(collectionXpRates) || collectionXpRates.length !== 12 ||
      collectionXpRates.some(rate => !Number.isFinite(rate) || rate <= 0) ||
      bossReplay?.first_star !== 2 || bossReplay.last_star !== 12 ||
      ![bossReplay.midboss,bossReplay.boss].every(v => Number.isFinite(v) && v > 0 && v <= 1)) {
    throw Error('公開難易度設定が不正です');
  }
  const prior = data.encounterStatPreview;
  const active = {...prior.active}, revisions = new Map(prior.revisions), combat = new Map(prior.combat);
  const published = new Map(), previousHp = new Map();
  for (const [i,entry] of stars.entries()) {
    const {star, baseRevision, revision, profiles} = entry;
    const key = star+':'+revision, oldKey = star+':'+baseRevision;
    const old = prior.revisions.get(oldKey);
    if (star !== i+1 || active[star] !== baseRevision || revision !== baseRevision+1 ||
        revisions.has(key) || !old || !prior.combat.has(oldKey) || !profiles ||
        Object.keys(profiles).length !== old.size) {
      throw Error('公開難易度の配置版が不正です：'+key);
    }
    const rows = new Map();
    for (const [id,stats] of old) {
      const patch = profiles[id];
      if (!patch || Object.keys(patch).length !== STAT_KEYS.length || STAT_KEYS.some(k => !positive(patch[k]))) {
        throw Error('公開難易度の配置能力が不正です：'+key+' '+id);
      }
      if (previousHp.has(id) && patch.hp <= previousHp.get(id)) {
        throw Error('公開難易度の★間HPが逆転しています：'+key+' '+id);
      }
      previousHp.set(id,patch.hp);
      rows.set(id,Object.freeze({...stats,...patch}));
    }
    revisions.set(key,rows);
    combat.set(key,prior.combat.get(oldKey)); // actions and tactics are unchanged
    active[star] = revision;
    published.set(star,rows);
  }
  // STEP4: publish partial early-star adjustments as new placement revisions.
  // Keep the prior published rows intact for expeditions already in progress.
  for (const {star, baseRevision, revision, profiles} of earlyAdjustments) {
    const key = star+':'+revision, oldKey = star+':'+baseRevision;
    const old = revisions.get(oldKey);
    if (!Number.isInteger(star) || star < 1 || star > 3 ||
        active[star] !== baseRevision || revision !== baseRevision+1 ||
        revisions.has(key) || !old || !profiles || !Object.keys(profiles).length) {
      throw Error('公開難易度の序盤調整版が不正です：'+key);
    }
    const rows = new Map(old);
    for (const [id,patch] of Object.entries(profiles)) {
      const keys = Object.keys(patch ?? {});
      if (!old.has(id) || !keys.length || keys.some(k => !STAT_KEYS.includes(k) || !positive(patch[k]))) {
        throw Error('公開難易度の序盤調整値が不正です：'+key+' '+id);
      }
      rows.set(id,Object.freeze({...old.get(id),...patch}));
    }
    revisions.set(key,rows);
    combat.set(key,combat.get(oldKey));
    active[star] = revision;
    published.set(star,rows);
  }
  const adjustedHp = new Map();
  for (const [,rows] of [...published].sort(([a],[b])=>a-b)) for (const [id,stats] of rows) {
    if (adjustedHp.has(id) && stats.hp <= adjustedHp.get(id)) throw Error('公開難易度の★間HPが逆転しています：'+id);
    adjustedHp.set(id,stats.hp);
  }
  data.encounterStatPreview = {revisions,combat,active:Object.freeze(active)};
  // Marker is based on the selected revision's table, not on star alone.
  data.worldDifficultyPlacements = published;
  const balance = data.balance, xp = balance.rewards.level_based_xp;
  data.balance = {...balance,player:{...balance.player,xp_to_next_overrides:levelCurve},
    rewards:{...balance.rewards,level_based_xp:{...xp,
      collection_xp_star_rates:Object.freeze(collectionXpRates.slice()),
      campaign_balance:{...xp.campaign_balance,boss_replay:bossReplay}}}};
  return data;
}

export function hasPublishedDifficultyPlacement(data, star) {
  const rows = data.worldDifficultyPlacements?.get(star);
  return Boolean(rows && data.encounterStatsByStar?.get(star) === rows);
}
