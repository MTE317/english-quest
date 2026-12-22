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
    const { star, baseRevision, revision, profiles, elites } = entry;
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
    const actions = new Map(prior?.actions), eliteStats = new Map(prior?.eliteStats);
    for (const [elite, entries] of [[false, profiles], [true, elites]]) {
      for (const [id, profile] of Object.entries(entries)) {
        const { actionCount, ...values } = profile;
        if (!rows.has(id) || (elite && !data.monsters.get(id)?.eliteEligible) ||
            !Number.isInteger(actionCount) || actionCount < 1 || actionCount > 4 ||
            Object.keys(values).length !== stats.length ||
            stats.some(k => !Number.isSafeInteger(values[k]) || values[k] < 1)) {
          throw Error('配置別の敵能力が不正です：' + key + ' ' + id);
        }
        // エリートは倍率適用後の実効値。通常個体の能力・行動数とは独立。
        if (elite) eliteStats.set(id, Object.freeze({ ...profile }));
        else {
          rows.set(id, Object.freeze({ ...rows.get(id), ...values }));
          actions.set(id, actionCount);
        }
      }
    }
    next.set(key, rows);
    enabled[star] = revision;
    combat.set(key, { actions, eliteStats });
  }
  data.encounterStatPreview = { revisions: next, active: Object.freeze(enabled), combat };
  return data;
}

// ★1では不足が生じない。範囲外や補正対象外の戦闘は等倍。
export function usesGearGap(star) {
  return Number.isInteger(star) && star >= 2 && star <= 12;
}

// 装備不足だけを数える。強い部位で別の部位の不足は相殺できない。
function deficit(star, gearStar = 1) {
  return Math.max(0, Math.min(2, star - gearStar));
}

export function weaponStarFactor(star, weaponStar) {
  if (!usesGearGap(star)) return 1;
  return [1, 0.96, 0.02][deficit(star, weaponStar)];
}

export function armorStarFactor(star, body, head, arm) {
  if (!usesGearGap(star)) return 1;
  const gap = (3 * deficit(star, body) + deficit(star, head) + deficit(star, arm)) / 5;
  // 胴60%、頭と腕各20%。3部位すべてが2★以上不足した時だけ追加で厳しくする。
  // 一部を更新した後の補正は、従来の1.05〜3倍の幾何補間を保つ。
  if (gap === 2) return 4.5;
  return gap <= 1 ? 1.05 ** gap : 1.05 * (3 / 1.05) ** (gap - 1);
}
