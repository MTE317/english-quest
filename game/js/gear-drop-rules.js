import { ARMOR_DEFINITION_V1, usesIndividualEquipment } from './individual-equipment.js?v=individual-weapon-rules-1';
import { weaponHands } from './dual-wield.js?v=dual-wield-1';

// 通常装備の個数・品質と部位抽選を独立して管理する。
// 旧個数の1/3を端数に応じて確率丸めした分布。平均は通常5/6個、強敵13/6個。
export const GEAR_DROP_COUNT_WEIGHTS = Object.freeze({
  normal: Object.freeze([1, 5]),       // 0・1個
  strong: Object.freeze([0, 1, 8, 3]), // 0・1・2・3個
});
export const STRONG_RARITY_WEIGHTS = Object.freeze({ common: 10, uncommon: 20, rare: 35,
  epic: 23, legendary: 9, artifact: 2.5, origin: 0.5 });
export const GEAR_SLOT_PROFILES = Object.freeze({
  weapon: Object.freeze({ weapon: 40, armor: 33, shield: 12, cloak: 5, accessory: 10 }),
  armor: Object.freeze({ weapon: 33, armor: 40, shield: 12, cloak: 5, accessory: 10 }),
  other: Object.freeze({ weapon: 30, armor: 30, shield: 18, cloak: 7, accessory: 15 }),
});
// MAP1～5: seed 20261206、各MAP3地点ずつ。遠征時には再抽選しない。
// 個別装備マスター側で確定した割当を設定する場合はこの表を置換する。
export const DUNGEON_GEAR_PROFILES = Object.freeze({
  "map1_grassland": "weapon",
  "map1_well": "armor",
  "map1_woods": "armor",
  "map1_old_road": "other",
  "map1_hill": "armor",
  "map1_highway": "other",
  "map1_field": "other",
  "map1_valley": "weapon",
  "map1_castle": "weapon",
  "map2_sluice_ruins": "weapon",
  "map2_old_catacombs": "other",
  "map2_white_quarry": "other",
  "map2_misty_marsh": "armor",
  "map2_stoneguard_pass": "armor",
  "map2_blue_crystal_cave": "other",
  "map2_sealed_reservoir": "weapon",
  "map2_windward_trail": "weapon",
  "map2_forest_king_gate": "armor",
  "map3_wave_shore": "other",
  "map3_coral_shoals": "other",
  "map3_seabreeze_cliffs": "armor",
  "map3_surfsong_cave": "armor",
  "map3_pearl_cove": "weapon",
  "map3_drowned_quarter": "other",
  "map3_moontide_altar": "weapon",
  "map3_ocean_palace": "weapon",
  "map3_abyssal_trench": "armor",
  "map4_ash_foothills": "weapon",
  "map4_obsidian_crags": "armor",
  "map4_scorching_ascent": "armor",
  "map4_cloudcrest_ridge": "other",
  "map4_meltcrystal_cavern": "other",
  "map4_thundercrest": "other",
  "map4_starfall_spring": "weapon",
  "map4_firmament_altar": "weapon",
  "map4_primeval_dragon_den": "armor",
  "map5_transport": "other",
  "map5_abandoned_foundry": "weapon",
  "map5_autonomous_district": "armor",
  "map5_sealed_corridor": "other",
  "map5_alloy_vault": "armor",
  "map5_central_elevator": "other",
  "map5_corrosion_lab": "armor",
  "map5_ancient_city_heart": "weapon",
  "map5_sector_zero": "weapon"
});
export const gearDropProfile = dungeonId => GEAR_SLOT_PROFILES[DUNGEON_GEAR_PROFILES[dungeonId] ?? 'weapon'];

export const isStrongGearEnemy = enemy => Boolean(enemy.boss || enemy.bounty || enemy.eliteId
  || ['boss','midboss','bounty'].includes(enemy.rewardProfile?.role));
export function gearDropCount(enemy, rng) {
  const weights = GEAR_DROP_COUNT_WEIGHTS[isStrongGearEnemy(enemy) ? 'strong' : 'normal'];
  let roll = rng() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let count = 0; count < weights.length; count++) {
    roll -= weights[count];
    if (roll < 0) return count;
  }
  return weights.length - 1;
}
export function pickWeighted(rows, rng, weight) {
  const available = rows.filter(row => weight(row) > 0);
  if (!available.length) return null;
  let roll = rng() * available.reduce((sum,row) => sum + weight(row), 0);
  for (const row of available) {
    roll -= weight(row);
    if (roll < 0) return row;
  }
  return available.at(-1);
}
const pick = (rows,rng) => rows.length ? rows[Math.min(rows.length-1,Math.floor(rng()*rows.length))] : null;
const groups = (rows,key) => {
  const map = new Map();
  for (const row of rows) {
    const k = key(row);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(row);
  }
  return [...map.values()];
};

// 1戦で一度だけ作成。装備数が増えてもカテゴリーの比率は変わらない。
export function gearDropPool(data, star, generation = 0, armorGeneration = 0) {
  const pool = { weapon: [], armor: [], shield: [], cloak: [], accessory: [] };
  const modern=usesIndividualEquipment(data,generation);
  if(modern)for(const def of data.individualEquipment.definitions.values()) {
    if(def.star===star && def.individualDrop && (def.slot==='weapon'||def.slot==='shield'))pool[def.slot].push(def);
  }
  // 公開された★だけを新候補で置き換える。未公開★・旧遠征では従来の候補を保持。
  const newArmor = armorGeneration === ARMOR_DEFINITION_V1
    ? [...(data.armorEquipment?.definitions.values() ?? [])]
      .filter(def => def.star === star && def.armorStatus === 'public' && def.armorClassification === 'generic')
    : [];
  const slotKind = slot => ['head','body','arm'].includes(slot) ? 'armor' : slot;
  const replacedKinds = new Set(newArmor.map(def => slotKind(def.slot)));
  for (const def of newArmor) pool[slotKind(def.slot)].push(def);
  for (const def of data.equipment.values()) {
    if (def.individualStatus || def.unique || def.recipeId || def.star !== star || !def.source?.includes('ドロップ')
        || modern && ['weapon','shield'].includes(def.slot)) continue;
    const kind = slotKind(def.slot);
    if (!replacedKinds.has(kind)) pool[kind]?.push(def);
  }
  return pool;
}
export function pickGearDefinition(data, pool, profile, rng, equipmentGeneration) {
  // 旧マスターなどで部位が未定義なら利用できる部位だけで正規化する。
  const kind = pickWeighted(Object.keys(profile).filter(k => pool[k]?.length), rng, k => profile[k]);
  if (!kind) return null;
  let rows = pool[kind];
  if (kind === 'armor') {
    rows = pick(groups(rows, def => def.slot), rng);
    rows = pick(groups(rows, def => def.armorWeight), rng);
  } else if (['weapon','shield','accessory'].includes(kind)) {
    rows = pick(groups(rows, def => def.kind), rng);
    if (kind === 'weapon') {
      // 個別の持ち方が実装されたときは共通の参照口から取得する。
      const one = rows.filter(def => weaponHands(data, def, equipmentGeneration) === 1);
      const two = rows.filter(def => weaponHands(data, def, equipmentGeneration) === 2);
      if (one.length && two.length) rows = rng() < .7 ? one : two;
    }
  }
  return pick(rows, rng);
}
