import { materialCandidates } from './monster-material-drops.js?v=difficulty-equipment-1';
import { map1WorkshopDrops } from './map1-crafting.js?v=ultimate-rarity-2';
import { usesIndividualEquipment } from './individual-equipment.js?v=ultimate-rarity-2';
import { regionalCraftMaterial, regionalEssenceDrop } from './regional-crafting.js?v=ultimate-rarity-2';
// 廃止前に保存された戦闘の精算専用。固定個体の「elite」には冠の倍率を掛けない。
const savedPrefixes = new Set(['raging','hardened','swift','giant','frost','blazing','venom','shadow',
  'ancient','cursed','thunder','holy','mad','regen','stone','silent']);
export function savedPrefixReward(id) {
  return id === 'king' ? 3 : savedPrefixes.has(id) ? 1.8 : 1;
}

/** 空欄は旧報酬を使う。片方だけ・不正値はマスターの入力ミス。 */
export function parseMonsterRewards(row) {
  const exp = String(row.base_exp ?? '').trim();
  const ap = String(row.base_ap ?? '').trim();
  if (!exp && !ap) return {};
  if (!/^\d+$/.test(exp) || !/^\d+$/.test(ap)
      || !Number.isSafeInteger(Number(exp)) || !Number.isSafeInteger(Number(ap))) {
    throw new Error(`Invalid monster rewards: ${row.id}`);
  }
  return { baseExp: Number(exp), baseAp: Number(ap) };
}

function configured(monster) {
  return monster && Number.isSafeInteger(monster.baseExp) && monster.baseExp >= 0
    && Number.isSafeInteger(monster.baseAp) && monster.baseAp >= 0;
}

/** 現行の公開経路では敵ごとに判定。nullの要素だけが旧報酬の対象。 */
export function fixedBattleRewards(data, enemies, dungeonId) {
  const routes = data.worldRoutes;
  const inWorld = routes?.nodes?.some(node => node.id === dungeonId);
  if ((!data.balance.rewards.fixed_monster_dungeons?.includes(dungeonId) && !inWorld) || !enemies.length) return null;
  const modern = inWorld && routes.version === 2 && routes.layout === 'map1' && !routes.legacyMap1Encounter;
  const bounties = enemies.map(e => e.bounty && activeRewardProfile(e));
  const payouts = enemies.map((e,i) => {
    if (bounties[i]) return { exp: bounties[i].exp, ap: bounties[i].ap };
    const imported = modern && data.publicMonsterFixedRewards?.[e.monsterId];
    const monster = data.monsters.get(e.monsterId);
    const base = imported || (configured(monster) ? { exp: monster.baseExp, ap: monster.baseAp } : null);
    return base ? { exp: base.exp, ap: base.ap + (e.eliteId && e.eliteId !== 'elite' ? 1 : 0) } : null;
  });
  // 旧地図では従来の一括フォールバックを残す。
  if (!payouts.some(Boolean) || (!modern && !bounties.some(Boolean) && !payouts.every(Boolean))) return null;
  return payouts;
}

/** 図鑑の値は公開地域での基礎値と明記し、遭遇Lvから再計算しない。 */
export function publicMonsterReward(data, monster) {
  const profile = monster && snapshotRewardProfile(data, monster.id);
  if (profile?.role === 'bounty') return { exp: profile.exp, ap: profile.ap };
  const imported = monster && data.publicMonsterFixedRewards?.[monster.id];
  if (imported) return { exp: imported.exp, ap: imported.ap };
  return configured(monster) ? { exp: monster.baseExp, ap: monster.baseAp } : null;
}

/** 報酬を出現時に固定し、遠征中のセーブを別の版で読み込んでも遡って変更しない。 */
export function snapshotRewardProfile(data, monsterId) {
  const source = Object.hasOwn(data.rewardProfiles ?? {}, monsterId) && data.rewardProfiles[monsterId];
  if (!source) return undefined;
  const profile = structuredClone(source);
  if (profile.role === 'bounty') {
    const reference = data.monsters.get(profile.referenceId);
    // 参照先の通常個体に基礎EXP/APを指定する。同行敵の報酬には適用しない。
    if (!configured(reference)) throw new Error(`賞金首 ${monsterId} の通常報酬参照が不正です：${profile.referenceId}`);
    profile.exp = Math.round(reference.baseExp * profile.experienceMultiplier);
    profile.ap = Math.round(reference.baseAp * profile.apMultiplier);
  }
  return profile;
}

export function activeRewardProfile(enemy) {
  const profile = enemy?.rewardProfile;
  if (!profile) return null;
  if (enemy.bounty) return profile.role === 'bounty' ? profile : null;
  if (enemy.boss) return ['boss','midboss'].includes(profile.role) ? profile : null;
  return profile.role === 'normal' ? profile : null;
}

/** 盗めるのは従来どおり一個。追加の粉・石・確定戦利品は勝利専用。 */
export function monsterStealIds(data, monster, profile) {
  if (monster?.arenaOnly) return [];
  if (!monster || profile?.role === 'bounty') return [];
  const rare = profile?.role === 'normal'
    ? (profile.rare?.type === 'material' && profile.rare.chance > 0 ? profile.rare.id : null)
    : monster.materialRare;
  return [...new Set([monster.materialCommon, rare].filter(id => id && data.materials.has(id)))];
}

export function monsterLootSummary(data, monster, dungeonId) {
  const profile = snapshotRewardProfile(data, monster.id);
  const role = profile?.role;
  const redesign = data.monsterMaterialDrops;
  const drop = redesign?.drops.get(monster.id);
  if (drop && (!dungeonId || redesign.sites.has(dungeonId))) {
    const intro = data.introCrafting?.sites.has(dungeonId);
    const introVaries = !dungeonId && data.worldRoutes?.nodes.some(node =>
      data.introCrafting?.sites.has(node.id) && node.habitat?.some(entry=>entry.id===monster.id));
    return { materials:materialCandidates(data,monster.id,intro),unique:[],steal:drop.role === 'bounty' ? [] : [drop.essence],
      ...(introVaries ? {introVaries:true} : {}) };
  }
  const map1 = data.map1Crafting;
  const direct = map1 && (!dungeonId || map1.sites.has(dungeonId)) && map1.drops.get(monster.id);
  if (direct) {
    const materials = direct.map(({ id, count, chance }) => ({ id, min: count, max: count, chance }));
    materials.push(...map1WorkshopDrops(profile).map(({ id, min, max, chance }) => ({ id, min, max, chance })));
    return { materials, unique: [], steal: role === 'bounty' ? [] : [direct[0].id], map1: true };
  }
  const mats = [];
  const add = (id, min, max = min) => {
    if (id && data.materials.has(id)) mats.push({id,min,max});
  };
  if (role === 'bounty') {
    if (profile.common) add(profile.common.id,profile.common.min,profile.common.max);
    for (const row of profile.extras ?? []) if (row.chance > 0) add(row.id,row.min,row.max);
  } else {
    if (monster.materialCommon !== profile?.guaranteed?.id) add(monster.materialCommon,1,(['boss','midboss'].includes(role) || (!role && monster.isBoss)) ? 2 : 1);
    if (role === 'normal') {
      const row = profile.rare;
      if (row?.chance > 0) add(row.type === 'common' ? monster.materialCommon : row.id,row.min,row.max);
    } else {
      if (role === 'boss') add(profile.guaranteed?.id,profile.guaranteed?.count);
      if (monster.materialRare !== profile?.guaranteed?.id) add(monster.materialRare,1);
    }
  }
  const regional = data.regionalCrafting;
  if (regional && (!dungeonId || regional.sites.has(dungeonId))) {
    add(regionalCraftMaterial(data, monster.id, dungeonId), 1);
    const essence = regionalEssenceDrop(data, monster.id, dungeonId);
    if (essence) mats.unshift({ id: essence.id, min: essence.count, max: essence.count, chance: essence.chance });
    return { materials: mats, unique: [], steal: essence ? (role === 'bounty' ? [] : [essence.id]) : monsterStealIds(data, monster, profile) };
  }
  const unique = new Set(role === 'boss' && profile.unique?.chance > 0 ? [profile.unique.id] : []);
  const individual=usesIndividualEquipment(data)?data.individualEquipment.drops.get(monster.id):null;
  if(individual){
    unique.clear();
    for(const [id] of individual.candidates)unique.add(id);
  }
  for (const gear of data.equipment.values()) if (!individual && gear.unique && gear.dropRate > 0 &&
    (gear.source === monster.id || (profile?.legacyUniqueSource && gear.source === profile.legacyUniqueSource))) unique.add(gear.id);
  return { materials: mats, unique: [...unique], steal: monsterStealIds(data,monster,profile) };
}

/** マスターの名前・ID・範囲の誤りを読み込み時に知らせる。 */
export function installMonsterRewardProfiles(data, profiles) {
  if (!profiles) return data;
  const percent = rate => Number.isFinite(rate) && rate >= 0 && rate <= 1;
  const quantity = n => Number.isSafeInteger(n) && n > 0;
  const amount = n => Number.isSafeInteger(n) && n >= 0;
  const material = row => row?.id && data.materials.has(row.id);
  const range = row => quantity(row?.min) && quantity(row?.max) && row.max >= row.min;
  for (const [id,profile] of Object.entries(profiles)) {
    const monster = data.monsters.get(id);
    const role = profile?.role;
    const bad = () => { throw new Error(`モンスター報酬定義が不正です：${id} (${role ?? 'no role'})`); };
    if (!monster || !['normal','midboss','boss','bounty'].includes(role)) bad();
    if (role === 'normal') {
      const row = profile.rare;
      if (!row || !['none','common','material','powder','stone'].includes(row.type)) bad();
      if (row.type === 'none') continue;
      if (!percent(row.chance) || !range(row)) bad();
      if (row.type === 'common') {
        if (!monster.materialCommon || data.materials.get(monster.materialCommon)?.kind !== 'common') bad();
      } else {
        if (!material(row)) bad();
        if (row.type === 'powder' && row.id !== 'enchant_powder') bad();
        if (row.type === 'stone' && !/^enhancement_stone_[1-5]$/.test(row.id)) bad();
      }
    } else if (role === 'boss') {
      if (!material(profile.guaranteed) || !quantity(profile.guaranteed.count)
          || !data.equipment.get(profile.unique?.id)?.unique || !percent(profile.unique.chance)
          || (profile.legacyUniqueSource && !data.monsters.has(profile.legacyUniqueSource))) bad();
    } else if (role === 'bounty') {
      const ref = data.monsters.get(profile.referenceId);
      if (!configured(ref) || ref.isBoss || ref.role === 'bounty'
          || (ref.fixedStats && monster.fixedStats && ref.fixedStats.level !== monster.fixedStats.level)
          || !Number.isFinite(profile.experienceMultiplier) || profile.experienceMultiplier <= 0
          || !Number.isFinite(profile.apMultiplier) || profile.apMultiplier <= 0
          || !amount(profile.gold) || !amount(profile.fame)
          || !range(profile.common) || data.materials.get(profile.common.id)?.kind !== 'common'
          || !Array.isArray(profile.extras)
          || profile.extras.some(row => !material(row) || !range(row) || !percent(row.chance))) bad();
    }
  }
  data.rewardProfiles = profiles;
  return data;
}
