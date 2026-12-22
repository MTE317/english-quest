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

// 1★不足の補正は開戦時の編成で固定。ボス系・闘技場と旧戦闘は従来値。
// 通常編成の火力差を吸収する。未検証の★8以降は従来値を維持。
const ordinaryArmor = { 2: 2.20, 3: 1.95, 4: 1.40, 5: 1.50, 6: 2.20, 7: 1.70 };
const tough = { weapon: 0.90, armor: 1.09 };
const standard = { weapon: 0.96, armor: 1.05 };

export function oneStarBand(roles) {
  if (roles.some(role => role !== 'normal' && role !== 'strong' && role !== 'midboss')) return 'standard';
  return roles.includes('strong') || roles.includes('midboss') ? 'tough' : 'ordinary';
}

function oneStarFactors(star, band) {
  if (star > 7) return standard;
  if (band === 'ordinary') return { weapon: 0.55, armor: ordinaryArmor[star] };
  return band === 'tough' ? tough : standard;
}

export function weaponStarFactor(star, weaponStar, band) {
  if (!usesGearGap(star)) return 1;
  const gap = deficit(star, weaponStar);
  if (gap === 1) return oneStarFactors(star, band).weapon;
  return gap === 2 ? 0.02 : 1;
}

export function armorStarFactor(star, body, head, arm, band) {
  if (!usesGearGap(star)) return 1;
  const gap = (3 * deficit(star, body) + deficit(star, head) + deficit(star, arm)) / 5;
  // 胴60%、頭と腕各20%。2★不足の3部位が揃った時のみ4.5倍。
  if (gap === 2) return 4.5;
  const one = oneStarFactors(star, band).armor;
  return gap <= 1 ? one ** gap : one * (3 / one) ** (gap - 1);
}
