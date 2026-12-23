// ★1〜3 V10b、★4〜7の配置別調整。季節廃止後の配置版を継承し、出発済みの遠征には旧版を残す。
const stats = ['hp', 'str', 'mag', 'def', 'res', 'spd'];

export function installEarlyEncounterBalance(data) {
  const early = data.balance.early_encounter_balance;
  if (!early || !data.encounterStatPreview) return data;
  const late = data.balance.late_encounter_balance ?? [];
  const { revisions, active } = data.encounterStatPreview;
  const next = new Map(revisions);
  const enabled = { ...active };
  const combat = new Map();
  const updates = data.balance.late_encounter_updates ?? [];
  for (const entry of [...early, ...late, ...updates]) {
    const { star, baseRevision, revision, profiles } = entry;
    const key = star + ':' + revision;
    if (!Number.isInteger(star) || star < 1 || star > 7 || enabled[star] !== baseRevision ||
        !Number.isSafeInteger(revision) || revision <= baseRevision || next.has(key)) {
      throw Error('配置別の敵能力版が不正です：' + key);
    }
    const rows = new Map(next.get(star + ':' + baseRevision));
    // 部分改訂は旧版の全配置と行動設定を複製し、指定した個体だけを更新する。
    const inherit = updates.includes(entry);
    const prior = combat.get(star + ':' + baseRevision);
    if (inherit && (!prior || !Object.keys(profiles).length)) {
      throw Error('配置別の敵能力の差分が不正です：' + key);
    }
    if (!inherit && star >= 4 && Object.keys(profiles).length !== rows.size) {
      throw Error('配置別の敵能力に不足があります：' + key);
    }
    const actions = new Map(prior?.actions);
    for (const [id, profile] of Object.entries(profiles)) {
      const { actionCount, ...values } = profile;
      if (!rows.has(id) || !Number.isInteger(actionCount) || actionCount < 1 || actionCount > 4 ||
          Object.keys(values).length !== stats.length ||
          stats.some(k => !Number.isSafeInteger(values[k]) || values[k] < 1)) {
        throw Error('配置別の敵能力が不正です：' + key + ' ' + id);
      }
      rows.set(id, Object.freeze({ ...rows.get(id), ...values }));
      actions.set(id, actionCount);
    }
    next.set(key, rows);
    enabled[star] = revision;
    combat.set(key, { actions });
  }
  data.encounterStatPreview = { revisions: next, active: Object.freeze(enabled), combat };
  return data;
}

// ★1では不足が生じない。範囲外や補正対象外の戦闘は等倍。
export function usesGearGap(star) {
  return Number.isInteger(star) && star >= 2 && star <= 12;
}

// 装備不足の段階ごとの直接攻撃係数。4★差以上は最後の値を使う。
const WEAPON_FACTORS = [1, 1, 0.45, 0.20, 0.05];
const ARMOR_FACTORS = [1, 1, 1.8, 3, 4];

// 空欄は★1。上位装備で他部位の不足を相殺しない。
function deficit(star, gearStar = 1) {
  return Math.max(0, Math.min(4, star - gearStar));
}

export function weaponStarFactor(star, weaponStar) {
  return usesGearGap(star) ? WEAPON_FACTORS[deficit(star, weaponStar)] : 1;
}

export function armorStarFactor(star, body, head, arm) {
  if (!usesGearGap(star)) return 1;
  const gap = (3 * deficit(star, body) + deficit(star, head) + deficit(star, arm)) / 5;
  // 胴60%、頭・腕各20%。混在時は隣接する段階の間を幾何補間する。
  const lower = Math.floor(gap);
  const factor = ARMOR_FACTORS[lower];
  if (gap === lower) return factor;
  return factor * (ARMOR_FACTORS[lower + 1] / factor) ** (gap - lower);
}
