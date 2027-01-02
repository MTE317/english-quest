import {installStrongEnemyExpansion} from './strong-enemy-expansion.js';
import {installStrongEnemyBalanceStep10} from './strong-enemy-balance-step10.js';
import { installMaterialCleanup, materialAConfigured } from './material-cleanup.js?v=loot-search-1';
import { installWorldDifficulty } from './world-difficulty.js?v=collection-xp-d-1';
import { installWorldEconomy } from './world-economy.js?v=loot-search-1';
import { validateDungeonLootProfiles } from './dungeon-loot-profile.js';
import { installRegion } from './world-expansion.js?v=enemy-redesign-runtime-3';
import { installEarlyEncounterBalance } from './early-encounter-balance.js';
import { validateEnemyActionCounts } from './enemy-action-order.js';
import { installArenaJobs } from './arena-jobs.js?v=inheritance-gates-2';
import { installAdventureRewardsV4 } from './adventure-rewards-v4.js?v=collection-xp-d-1';
import { installChampionArena } from './arena-champions.js?v=collection-xp-d-1';
import { installAlchemyV2, retireAlchemyProducts } from './alchemy-v2.js?v=step9-save-1';
import {installEncounterStatPreview} from './encounter-stat-preview.js?v=enemy-redesign-runtime-3';
import { retireSeasonCalendar, ARCHIVED_SEASON_ROWS } from './season-calendar-retirement.js?v=enemy-redesign-runtime-3';
import { installStar1Encounters } from './world-star1-encounters.js?v=enemy-redesign-runtime-3';
import {installIntroEquipmentTrial} from './intro-equipment-trial.js?v=gear12-1';
import { validateWeightRules } from './equipment-weight.js?v=gear12-1';
import { installExtraNamedDrops } from './drop-refresh-named.js?v=gear12-1';
import { installDropRefreshLineup } from './drop-refresh-lineup.js?v=loot-search-1';
import { validateDropRefresh, validateNamedDropBalance, validateBossRushCoverage, snapshotLegacyDropCraft } from './drop-refresh.js?v=collection-xp-d-1';
import { installDropRefreshMaterials } from './drop-refresh-materials.js?v=loot-search-1';
import { installDropRefreshIncense } from './drop-refresh-incense.js?v=step9-save-1';
import { installArmorEquipment, installIndividualEquipment } from './individual-equipment.js?v=gear12-1';
import { installStartingEquipment } from './starter-equipment.js?v=collection-xp-d-1';
import { installAffixRulebookV2 } from './affix-rulebook-v2.js?v=alchemy-loot-1';
import { installSkillRulebook } from './skill-rulebook.js?v=mnd-healing-1';
import { installSkillRefresh } from './skill-refresh.js';
import { installCombatRulebook } from './combat-rulebook.js?v=mnd-healing-1';
import { installWeaponCrafting, weaponCraftingDefinitions } from './weapon-crafting.js';
import { installEquipmentRulebook } from './equipment-rulebook.js?v=equipment-generation-1';
import { installMaterialCraftRecipes } from './craft-access.js?v=loot-search-1';
import { installRecipeUnlocks } from './recipe-unlocks.js?v=loot-search-1';
import { installMonsterMaterialDrops } from './monster-material-drops.js?v=step9-debug-cleanup-1';
import { installEssenceData } from './essences.js?v=loot-search-1';
import { installWorldData } from './world-journey.js?v=enemy-redesign-runtime-3';
import { installWorldDiscovery } from './world-discovery.js?v=exploration-3';
import { installMonsterStats } from './monster-stats.js?v=fixed-monsters-1';
import { installMonsterSkills } from './monster-skills.js?v=enemy-skills-1';
import { installMonsterRewardProfiles, parseMonsterRewards } from './monster-rewards.js?v=step9-debug-cleanup-1';
import { denominateGoldData } from './gold.js?v=skill-growth-2';
// ゲームで使う data/ のファイルをまとめて読み、ID で引ける形にする。
import { loadCsv, loadJson, loadOptional } from './data.js?v=skill-growth-2';
import { toNumber, splitList } from './csv.js?v=skill-growth-2';
import { STONE_STAGES, stoneFragmentId, ENCHANT_POWDER_ID } from './workshop-materials.js?v=step9-debug-cleanup-1';

const EQUIPMENT_TRIAL_FILES = {
  star2EquipmentTrial: 'star2_equipment_trial.json',
  star3EquipmentTrial: 'star3_equipment_trial.json',
  star4EquipmentTrial: 'star4_equipment_trial.json',
  star5EquipmentTrial: 'star5_equipment_trial.json',
  star6EquipmentTrial: 'star6_equipment_trial.json',
  star7EquipmentTrial: 'star7_equipment_trial.json',
  cloakAccessoryTrial: 'cloak_accessory_equipment_trial.json',
};

// 旧技能は比較用のマスター。全職刷新済みの公開版では取得しない。
const LEGACY_SKILL_FILES = Object.freeze({ skills: 'legacy/skills.csv', skillMigration: 'legacy/skill_migration.json', skillRetuning: 'legacy/skill_retuning.json', commonTree: 'legacy/common_tree.csv' });
const LEGACY_WORLD_FILES = Object.freeze({ worldRoutes: 'legacy/world_routes.json', worldRegion1: 'legacy/world_region1.json',
  dungeons: 'legacy/dungeons.csv', dungeonFloors: 'legacy/dungeon_floors.csv', dropTables: 'legacy/drop_tables.csv' });
const LEGACY_CALENDAR_FILES = Object.freeze({ seasons: 'legacy/seasons.csv' });
const LEGACY_EQUIPMENT_FILES = Object.freeze({ kokuinSlots: 'legacy/kokuin_slots.csv' });
// 全地域の旧制作を比較する場合のみ。部分地図のGAME_FILES契約には追加しない。
export const LEGACY_OPTIONAL_EQUIPMENT_FILES = Object.freeze({ recipeUnlocks: 'legacy/recipe_unlocks.json' });

// 旧装備・試遊の抽選と強化専用。公開版の戦闘でも使う装備基準値や付与上限は FILES に残す。
const LEGACY_WORKSHOP_FILES = Object.freeze({
  legacyEquipmentAffixes: 'equipment_affix_legacy.json',
  affixes: 'affixes.csv',
  enhanceRates: 'enhance_rates.csv',
  enchantOverrides: 'enchant_overrides.csv',
  enchantSources: 'enchant_sources.csv',
});

const FILES = {
  balance: 'balance.json',
  worldDifficulty: 'world_difficulty.json',
  essences: 'essences.json',
  worldMap1: 'world_map1.json',
  worldMap2: 'world_map2.json',
  worldMap3: 'world_map3.json',
  worldMap4: 'world_map4.json',
  worldMap5: 'world_map5.json',
  worldMap6: 'world_map6.json',
  worldMap7: 'world_map7.json',
  worldMap8: 'world_map8.json',
  worldMap9: 'world_map9.json',
  worldMap10: 'world_map10.json',
  worldMap11: 'world_map11.json',
  worldMap12: 'world_map12.json',
  worldMap13: 'world_map13.json',
  worldMap14: 'world_map14.json',
  worldMap15: 'world_map15.json',
  worldMap16: 'world_map16.json',
  worldMap17: 'world_map17.json',
  worldMap18: 'world_map18.json',
  worldMap19: 'world_map19.json',
  worldMap20: 'world_map20.json',
  rewardProfiles: 'reward_profiles.json',
  map1Monsters: 'map1_monsters.csv',
  map1MonsterStats: 'map1_monster_stats.csv',
  basicJobRules: 'basic_job_rules.json',
  jobs: 'jobs.csv',
  jobsMid: 'jobs_mid.csv',
  jobsPublicAdvanced: 'jobs_advanced.csv',
  aptitude: 'aptitude.csv',
  jobWeaponApt: 'job_weapon_aptitude.csv',
  jobArmorApt: 'job_armor_aptitude.csv',
  weaponTypes: 'weapon_types.csv',
  armorWeights: 'armor_weights.csv',
  equipment: 'equipment.csv',
  equipmentRules: 'equipment_rules.json',
  combatRules: 'combat_rules.json',
  affixRulesV2: 'affix_rules_v2.json',
  individualEquipment: 'individual_equipment_v2.json',
  weaponCrafting: 'weapon_crafting.json',
  armorEquipment: 'armor_equipment_v1.json',
  introEquipmentTrial: 'intro_equipment_trial.json',
  affixMaterialsV2: 'affix_material_preferences_v2.json',
  shields: 'shields.json',
  equipmentTiers: 'equipment_tiers.csv',
  icons: 'appearance_icons.csv',
  rarities: 'rarities.csv',
  monsters: 'monsters.csv',
  monsterStats: 'monster_stats.csv',
  monsterSkills: 'monster_skills.json',
  monsterTypes: 'monster_types.csv',
  elements: 'elements.csv',
  statusEffects: 'status_effects.csv',
  warriorSkillRefresh: 'warrior_skill_refresh.json',
  basicJobSkillRefresh: 'basic_job_skill_refresh.json',
  earlyAdditionalSkillRefresh: 'early_additional_skill_refresh.json',
  supportAdditionalSkillRefresh: 'support_additional_skill_refresh.json',
  tacticsAdditionalSkillRefresh: 'tactics_additional_skill_refresh.json',
  disciplineSkillRefresh: 'discipline_skill_refresh.json',
  arcanaSkillRefresh: 'arcana_skill_refresh.json',
  seaSteelSkillRefresh: 'sea_steel_skill_refresh.json',
  soulSkillRefresh: 'soul_skill_refresh.json',
  gardenSkillRefresh: 'garden_skill_refresh.json',
  horizonSkillRefresh: 'horizon_skill_refresh.json',
  industrySkillRefresh: 'industry_skill_refresh.json',
  stagecraftSkillRefresh: 'stagecraft_skill_refresh.json',
  legendFirstSkillRefresh: 'legend_first_skill_refresh.json',
  sovereignSkillRefresh: 'sovereign_skill_refresh.json',
  items: 'items.csv',
  worldSourceTemplates: 'world_source_templates.json',
  economy: 'economy_by_rank.csv',
  materials: 'materials.csv',
  uniques: 'uniques.csv',
  facilities: 'facilities.csv',
  jobMastery: 'job_mastery.csv',
  jobUnlocks: 'job_unlocks.csv',
  recipes: 'recipes.csv',
  alchemyRecipes: 'alchemy_recipes.csv',
  facilityRanks: 'facility_ranks.csv',
};

import { installMap1Crafting } from './map1-crafting.js?v=step9-debug-cleanup-1';
import { installWorldEnemyRedesign } from './world-enemy-redesign.js?v=enemy-redesign-runtime-3';

const byId = (rows, key = 'id') => new Map(rows.map((r) => [r[key], r]));

/**
 * 読み込んだ中身（テストでは fs で読んだものを渡す）から GameData を作る
 * @param raw { balance: object, jobs: rows, ... }
 */
export function buildGameData(raw) {
  if (raw.worldMap1) {
    const overrides=raw.worldMap1.fixedRewardsForImportedMonsters ?? {};
    raw = { ...raw, monsters: [...raw.monsters.map(m=>m.base_exp || !overrides[m.id] ? m
      : {...m,base_exp:overrides[m.id].exp,base_ap:overrides[m.id].ap}), ...(raw.map1Monsters ?? [])],
    monsterStats: [...(raw.monsterStats ?? []), ...(raw.map1MonsterStats ?? [])] };
  }
  const map1Crafting = raw.worldEnemyRedesign && raw.map1Crafting;
  const laterMaps = raw.worldMap1 ? [raw.worldMap2, raw.worldMap3, raw.worldMap4, raw.worldMap5].filter(Boolean) : [];
  if (laterMaps.length) {
    const enemies = laterMaps.flatMap(map => Object.values({ ...map.bosses, ...map.normalMonsters, ...map.bountyMonsters }));
    raw = { ...raw, monsters: [...raw.monsters, ...enemies.map(enemy => enemy.monster)],
      monsterStats: [...raw.monsterStats, ...enemies.map(enemy => enemy.stats)],
      monsterSkills: { ...raw.monsterSkills, map1Monsters: { ...raw.monsterSkills?.map1Monsters,
        ...Object.fromEntries(enemies.map(enemy => [enemy.monster.id, enemy.skills])) } },
    };
  }
  // Public world assembly uses just the source templates, never old playable floors.
  if (raw.currentBattleOnly && raw.worldSourceTemplates) {
    raw = {...raw, dungeons:raw.worldSourceTemplates.dungeons, dungeonFloors:[], dropTables:raw.worldSourceTemplates.dropTables};
  }
  raw = structuredClone(raw); // 通貨換算で呼出元のCSV/JSONを変更しない。
  const STATS = ['hp', 'mp', 'str', 'mag', 'def', 'res', 'spd', 'luk'];
  const job = (r, tier) => ({
    id: r.id, name: r.name, role: r.role, tier: r.tier || tier,
    grades: Object.fromEntries(STATS.map((k) => [k, r[k] || (k === 'mp' ? r.mag : 'C')])),
    elements: splitList(r.main_elements),
    supportElements: splitList(r.support_elements),
    sWeapons: splitList(r.s_weapons),
    aWeapons: splitList(r.a_weapons),
    statReference: r.stat_reference || '',
    style: r.style || '',
    ultimateConcept: r.ultimate_concept || '',
    skillsReady: r.skills_ready == null || r.skills_ready === '' ? tier === 'base' : r.skills_ready === '1',
    weakness: r.weakness ?? '',
    startWeapon: r.start_weapon || null,
    startArmorWeight: r.start_armor_weight || null,
    unlock: r.unlock ?? '',
  });
  const jobs = [
    ...raw.jobs.map((r) => job(r, 'base')),
    ...raw.jobsMid.map((r) => job(r, 'additional')),
    ...(raw.jobsPublicAdvanced ?? []).map((r) => ({ ...job(r, 'legendary'), publicRelease: true })),
  ];

  const aptitude = new Map(raw.aptitude.map((r) => [r.grade, toNumber(r.multiplier, null)]));
  const weaponTypes = byId(raw.weaponTypes.map((r) => ({
    id: r.id, name: r.name, elements: splitList(r.elements), hands: toNumber(r.hands, 1),
    powerMul: toNumber(r.power_mul, 1), spdMod: toNumber(r.spd_mod, 0), critBonus: toNumber(r.crit_bonus, 0),
    defPierce: toNumber(r.def_pierce, 0), hits: splitList(r.hits).map(Number), feature: r.feature,
    attackStat: r.attack_stat || 'phys',
    traits: parseJsonCell(r.traits_json, `weapon_types.csv の ${r.id}`),
    // 二刀流はCSVで指定。古い追加データには従来の判定を残す。
    dualWield: r.dual_wield != null && r.dual_wield !== ''
      ? r.dual_wield === '1' || r.dual_wield === 'true'
      : toNumber(r.hands, 1) === 1 && !String(r.feature).includes('二刀流はできない'),
  })));
  const armorWeights = byId(raw.armorWeights.map((r) => ({
    id: r.id, name: r.name, defResMul: toNumber(r.def_res_mul, 1), spdMod: toNumber(r.spd_mod, 0), evasionBonus: toNumber(r.evasion_bonus, 0),
  })));
  const equipment = byId([
    ...raw.equipment.map((r) => ({
      id: r.id, name: r.name, slot: r.slot, kind: r.weapon_type_or_kind || null, armorWeight: r.armor_weight || null,
      star: toNumber(r.star, 1), source: r.source, unique: false,
    })),
    // 固有装備（ボス・賞金首が落とす）も同じ表で引けるようにする
    ...(raw.uniques ?? []).map((r) => ({
      id: r.id, name: r.name, slot: r.slot, kind: r.kind || null, armorWeight: r.armor_weight || null,
      star: toNumber(r.star, 1), source: r.source, unique: true,
      dropRate: toNumber(r.drop_rate, 0), fixedEffects: parseEffects(r.fixed_effects),
    })),
  ]);
  // 専用レシピは通常装備の定義を参照して独立したIDを生成する。所持装備を材料にはしない。
  // 旧レシピは base_equipment_id がない場合も既存の武器選択方式で読める。
  for (const r of raw.recipes ?? []) {
    if (equipment.has(r.id)) throw new Error(`制作レシピIDが既存装備と重複：${r.id}`);
    const cap = Number((raw.facilityRanks ?? []).find((x) => x.rank === r.workshop_rank)?.craft_star_cap) || Number(r.workshop_rank) || 1;
    const base = r.base_equipment_id
      ? equipment.get(r.base_equipment_id)
      : [...equipment.values()].filter((def) => def.slot === 'weapon' && def.kind === r.weapon_type && def.star <= cap && !def.unique)
        .sort((a, b) => b.star - a.star)[0];
    if (!base || (r.slot && base.slot !== r.slot) || base.unique) {
      throw new Error(`制作レシピの素体が不正：${r.id}（${r.base_equipment_id || r.weapon_type}）`);
    }
    equipment.set(r.id, {
      ...base, id: r.id, name: r.name, source: '専用制作', unique: false,
      addedElement: r.added_element || null, fixedEffects: parseEffects(r.fixed_effects),
      intrinsicEffects: raw.shields?.intrinsicEffects?.[r.id],
      recipeDescription: r.description || '', recipeId: r.id,
    });
  }
  const aptTable = (rows) => new Map(rows.map((r) => [r.job_id, r]));

  const data = installEssenceData(installMonsterSkills(installMonsterStats(installWorldMaps(denominateGoldData({
    balance: raw.balance,
    basicJobRules: raw.basicJobRules ?? {},
    skillMigration: raw.skillMigration ?? {},
    jobs,
    jobsById: byId(jobs),
    aptitude,
    jobWeaponApt: aptTable(raw.jobWeaponApt),
    jobArmorApt: aptTable(raw.jobArmorApt),
    weaponTypes,
    armorWeights,
    equipment,
    shieldTypes: new Map(Object.entries(raw.shields?.types ?? {})),
    jobShieldApt: new Map(Object.entries(raw.shields?.jobAptitudes ?? {})),
    shieldDropWeight: raw.shields?.dropWeightWithinArmor ?? 0,
    equipmentTiers: new Map((raw.equipmentTiers ?? []).map((r) => [toNumber(r.star, 1), {
      weaponBase: toNumber(r.weapon_base), armorBase: toNumber(r.armor_base),
      spellLevelBase: toNumber(r.spell_level_base), fixedDamageBase: toNumber(r.fixed_damage_base),
      affixScale: toNumber(r.affix_scale), enhanceBase: toNumber(r.enhance_base),
    }])),
    icons: raw.icons.map((r) => ({ id: r.id, category: r.category, icon: r.icon })),
    rarities: raw.rarities.map((r) => ({ id: r.id, name: r.name })),
    jobUnlocks: byId(raw.jobUnlocks ?? [], 'job_id'),
    recipes: raw.recipes ?? [],
    alchemyRecipes: raw.alchemyRecipes ?? [],
    enhanceRates: raw.enhanceRates ?? [],
    enchantGrades: raw.enchantGrades ?? [],
    enchantOverrides: raw.enchantOverrides ?? [],
    enchantSources: raw.enchantSources ?? [],
    facilityRanks: raw.facilityRanks ?? [],
    kokuinSlots: raw.kokuinSlots ?? [],
    ...buildBattleData(raw),
  }), raw.worldRoutes, raw.worldRegion1, raw.worldMap1, laterMaps, raw.currentWorldOnly, raw.currentBattleOnly), raw.monsterStats), raw.monsterSkills, Boolean(raw.worldMap1)), raw.essences);
  installEquipmentRulebook(data, raw.equipmentRules);
  installCombatRulebook(data, raw.combatRules);
  data.legacyEquipmentAffixes = raw.legacyEquipmentAffixes;
  if (raw.currentEquipmentOnly) data.currentEquipmentOnly = true;
  const profiles = raw.rewardProfiles && raw.worldMap1 ? {
    ...raw.rewardProfiles.map1,
    ...Object.assign({}, ...laterMaps.map(map => raw.rewardProfiles['map' + map.entryStone.match(/\d+$/)?.[0]])),
  } : null;
  // 公開ルートで再登場する既存敵の報酬。旧ルートの基礎値は上書きしない。
  if (raw.worldMap1 && raw.worldMap2?.fixedRewardsForImportedMonsters) {
    const rewards = raw.worldMap2.fixedRewardsForImportedMonsters;
    for (const [id, row] of Object.entries(rewards)) {
      const monster = data.monsters.get(id);
      if (!monster || monster.isBoss || monster.role === 'bounty'
          || !Number.isSafeInteger(row?.exp) || row.exp < 0 || !Number.isSafeInteger(row?.ap) || row.ap < 0) {
        throw new Error(`公開ルートの固定報酬が不正：${id}`);
      }
    }
    data.publicMonsterFixedRewards = rewards;
  }
  installSkillRulebook(data, raw.skillRetuning);
  installSkillRefresh(data, raw.warriorSkillRefresh, raw.basicJobSkillRefresh, raw.earlyAdditionalSkillRefresh, raw.supportAdditionalSkillRefresh, raw.disciplineSkillRefresh, raw.arcanaSkillRefresh, raw.tacticsAdditionalSkillRefresh, raw.seaSteelSkillRefresh, raw.gardenSkillRefresh, raw.soulSkillRefresh, raw.horizonSkillRefresh, raw.stagecraftSkillRefresh, raw.industrySkillRefresh, raw.legendFirstSkillRefresh, raw.sovereignSkillRefresh);
  // Ver.15 以降は共通ツリーそのものを読み込まない。旧比較のみ旧表を利用する。
  if (data.skillRefresh?.version >= 15 && raw.currentSkillCatalogOnly !== false) {
    data.commonPassivesRetired = true;
    data.commonTree = [];
  }
  if (raw.currentSkillCatalogOnly) {
    if (data.skillRefresh?.version !== 15 || data.jobs.some(job => !data.skillRefresh.jobs.has(job.id)) ||
      [...data.skills.values()].some(skill => !skill.skillRefreshVersion)) {
      throw Error('全職の刷新技能マスターが揃っていません');
    }
    data.currentSkillCatalogOnly = true;
  }
  installAffixRulebookV2(data, raw.affixRulesV2, raw.affixMaterialsV2, { fullWorld: Boolean(raw.worldMap1 && laterMaps.length === 4) });
  const fullWorld = Boolean(raw.worldMap1 && laterMaps.length === 4);
  const weaponData = map1Crafting ? { ...raw.individualEquipment,
    equipment: [...raw.individualEquipment.equipment, ...map1Crafting.weapons, ...weaponCraftingDefinitions(raw.weaponCrafting)] } : raw.individualEquipment;
  const armorData = map1Crafting ? { ...raw.armorEquipment,
    equipment: [...raw.armorEquipment.equipment, ...map1Crafting.armor] } : raw.armorEquipment;
  installIndividualEquipment(data, weaponData, { fullWorld });
  installArmorEquipment(data, armorData, { fullWorld });
  validateWeightRules(data);
  const world = installWorldEnemyRedesign(installMonsterRewardProfiles(data, profiles), raw.worldEnemyRedesign);
  installMap1Crafting(world, map1Crafting, raw.worldMap1?.nodes);
  if (map1Crafting) installWeaponCrafting(world, raw.weaponCrafting);
  installMaterialCraftRecipes(installMonsterMaterialDrops(world, raw.monsterMaterialDrops),raw.materialCraftRecipes);
  installRecipeUnlocks(world, raw.recipeUnlocks);
  installDropRefreshMaterials(world);
  if (world.balance.loot_refresh?.adventureV4?.enabled === true && world.currentBattleOnly) {
    retireAlchemyProducts(world);
    world.balance = {...world.balance, alchemy_v2: {...world.balance.alchemy_v2, enabled:false, publish:false}};
  } else {
    if (world.balance.alchemy_v2?.enabled !== true) installDropRefreshIncense(world);
    installAlchemyV2(world);
  }
  if (world.balance.loot_refresh?.active === true && fullWorld && world.monsterMaterialDrops) {
    installDropRefreshLineup(world);
    installExtraNamedDrops(world);
  }
  installIntroEquipmentTrial(world,raw.introEquipmentTrial,[raw.star2EquipmentTrial,raw.star3EquipmentTrial,raw.star4EquipmentTrial,raw.star5EquipmentTrial,raw.star6EquipmentTrial,raw.star7EquipmentTrial],raw.cloakAccessoryTrial,raw.upperEquipment);
  installStartingEquipment(world);
  if (world.currentEquipmentOnly && !materialAConfigured(world)) snapshotLegacyDropCraft(world);
  validateDropRefresh(world);
  const finalWorld=raw.worldStar1Encounters ? installStar1Encounters(world, raw.worldStar1Encounters) : world;
  // Dungeon-star revisions only apply to the complete world with public enemy roles.
  // Historical/partial world fixtures do not contain these monsters.
  const live = fullWorld && finalWorld.monsterMaterialDrops
    ? installEncounterStatPreview(finalWorld,raw.balance.encounter_stat_preview) : finalWorld;
  if (raw.balance.season_calendar_retired === true && fullWorld && live.worldRoutes?.encounterRevision === 'world-enemy-v3') {
    const current = installEarlyEncounterBalance(retireSeasonCalendar(live));
    installRegion(current,raw.worldMap6,6);
    installRegion(current,raw.worldMap7,7);
    installRegion(current,raw.worldMap8,8);
    installRegion(current,raw.worldMap9,9);
    installRegion(current,raw.worldMap10,10);
    installRegion(current,raw.worldMap11,11);
    installRegion(current,raw.worldMap12,12);
    installRegion(current,raw.worldMap13,13);
    installRegion(current,raw.worldMap14,14);
    installRegion(current,raw.worldMap15,15);
    installRegion(current,raw.worldMap16,16);
    installRegion(current,raw.worldMap17,17);
    installRegion(current,raw.worldMap18,18);
    installRegion(current,raw.worldMap19,19);
    installRegion(current,raw.worldMap20,20);
    if (current.currentBattleOnly) {
      validateDungeonLootProfiles(current);
      validateBossRushCoverage(current);
      validateNamedDropBalance(current);
      installWorldEconomy(current);
      installWorldDifficulty(current,raw.worldDifficulty);
      if(!raw.legacyStrongEnemyFixtures) {
        installStrongEnemyExpansion(current);
        installStrongEnemyBalanceStep10(current);
      }
      installWorldDiscovery(current);
      // Templates are construction inputs, not playable or discoverable locations.
      const ids = new Set(current.worldRoutes.nodes.map(node => node.id));
      current.worldSourceTemplates = {
        dungeons: new Map([...current.dungeons].filter(([id]) => !ids.has(id))),
        dropTables: new Map([...current.dropTables].filter(([id]) => !ids.has(id))),
      };
      current.dungeons = new Map([...current.dungeons].filter(([id]) => ids.has(id)));
      current.dropTables = new Map([...current.dropTables].filter(([id]) => ids.has(id)));
      current.dungeonFloors = current.dungeonFloors.filter(row => ids.has(row.dungeonId));
    }
    return installMaterialCleanup(installAdventureRewardsV4(current));
  }
  return live;
}

/** `STR:4|特効:beast:15` → { STR: 4, '特効:beast': 15 } */
export function parseEffects(cell) {
  const out = {};
  for (const part of splitList(cell)) {
    const bits = part.split(':').map((x) => x.trim());
    if (bits[0] === '全体化') { out.NORMAL_ALL = 20; continue; }
    if (bits[0] === '属性付与') { out[`ELEMENT:${bits[1]}`] = 1; continue; }
    const value = Number(bits.pop());
    const aliases = { '経験値': 'EXP', 'MP節約': 'MP_SAVE', '瀕死で耐える': 'ENDURE',
      '毎ターンHP回復': 'REGEN', '先制': 'FIRST_SPD', '反撃': 'COUNTER',
      'HP吸収': 'LIFESTEAL', '会心ダメージ': 'CRIT_DMG', '状態異常付与': 'STATUS_ON_HIT' };
    const key = [aliases[bits[0]] ?? bits[0], ...bits.slice(1)].join(':');
    if (!Number.isFinite(value)) throw new Error(`装備効果の数値が不正：${part}`);
    out[key] = (out[key] ?? 0) + value;
  }
  return out;
}

function parseJsonCell(text, where) {
  if (!text) return {};
  try { return JSON.parse(text); } catch { throw new Error(`${where} の JSON が読めない`); }
}

/** 戦闘で使うデータ（モンスター・属性・状態異常・スキル・道具・ダンジョン） */
function buildBattleData(raw) {
  if (!raw.monsters) return {};
  const statusEffects = raw.statusEffects.map((r) => ({
    id: r.id, name: r.name, group: r.group, kind: r.kind, value: toNumber(r.value, 0), turns: toNumber(r.turns, 1),
    enemyValue: toNumber(r.enemy_value, toNumber(r.value, 0)), persists: r.persists_after_battle === '1', cure: r.cure,
  }));
  const monsters = raw.monsters.map((r) => ({
    id: r.id, name: r.name, icon: r.icon, rank: toNumber(r.dungeon_rank, 1), dungeons: splitList(r.dungeons),
    types: splitList(r.types), weak: splitList(r.weak), resist: splitList(r.resist), strongWeak: splitList(r.strong_weak), immune: splitList(r.immune),
    statusAffinity: parseJsonCell(r.status_affinity, r.id + ' status_affinity'), tactics: r.tactics || null,
    hpMul: toNumber(r.hp_mul, 1), atkMul: toNumber(r.atk_mul, 1), defMul: toNumber(r.def_mul, 1), resMul: toNumber(r.res_mul, 1), spdMul: toNumber(r.spd_mul, 1),
    magicRate: toNumber(r.magic_rate, 0), status: r.status || null, statusRate: toNumber(r.status_rate, 0),
    attackElement: r.attack_element && r.attack_element !== 'none' ? r.attack_element : null,
    season: r.season, replaces: r.replaces || null, isBoss: r.is_boss === '1', role: r.role,
    materialCommon: r.material_common, materialRare: r.material_rare,
    ...parseMonsterRewards(r),
  }));
  const skills = raw.skills.map((r) => ({
    id: r.id, job: r.job, path: r.path, stage: toNumber(r.stage, 1), name: r.name, kind: r.kind,
    cost: toNumber(r.cost, 0), mp: toNumber(r.mp, 0), apToLearn: toNumber(r.ap_to_learn, 0), isFinal: r.is_final === '1',
    elements: splitList(r.element),
    effect: parseJsonCell(r.effect_json, `skills.csv の ${r.id}`),
  }));
  const items = raw.items.map((r) => ({
    id: r.id, name: r.name, price: toNumber(r.price, 0), shopRank: toNumber(r.shop_rank, 1), effect: r.effect,
    value: toNumber(r.value, null), valueText: r.value, target: r.target, description: r.description, turns: toNumber(r.turns, null), battles: toNumber(r.battles, null), source: r.source,
  }));
  const dungeons = raw.dungeons.map((r) => ({
    id: r.id, rank: toNumber(r.rank, 1), name: r.name, kind: r.kind, days: toNumber(r.days, 1), floors: toNumber(r.floors, 1),
    returnPointFloor: toNumber(r.return_point_floor, 0),
    bossId: r.boss_id, enemyMul: toNumber(r.enemy_mul, 1), incomeMul: toNumber(r.income_mul, 1), character: r.character,
  }));
  const floors = raw.dungeonFloors.map((r) => ({
    dungeonId: r.dungeon_id, floor: toNumber(r.floor, 1), enemyLevel: toNumber(r.enemy_level, 1), battles: toNumber(r.battles, 1),
    enemiesPerBattle: toNumber(r.enemies_per_battle, 1), lastBattleIsBoss: r.last_battle_is_boss === '1', returnPointAfter: r.return_point_after === '1',
  }));
  const loot = raw.dropTables ? {
    dropTables: byId(raw.dropTables.map((r) => ({
      dungeonId: r.dungeon_id, gearRate: toNumber(r.gear_drop_rate_per_battle, 0), materialRate: toNumber(r.material_rate_per_enemy, 0),
      rareRate: toNumber(r.rare_material_rate, 0), goldShare: toNumber(r.gold_share_of_run_income, 0), bossGoldMul: toNumber(r.boss_gold_mul, 1),
      bossGearDrop: toNumber(r.boss_gear_drop, 0), bountyChance: toNumber(r.bounty_chance_per_run, 0),
      // 1戦あたりの平均の装備数。あれば敵ごとに抽選し、なければ旧式の1戦1回の抽選（gearRate）にする。
      gearPerBattle: toNumber(r.gear_drops_per_battle, null),
    })), 'dungeonId'),
    economy: new Map(raw.economy.map((r) => [toNumber(r.dungeon_rank, 1), Object.fromEntries(Object.entries(r).map(([k, v]) => [k, toNumber(v, v)]))])),
    materials: byId(raw.materials.map((r) => ({
      id: r.id, name: r.name, rank: toNumber(r.rank, 1), kind: r.kind, sourceMonster: r.source_monster, season: r.season, element: r.element,
    }))),
    affixes: raw.affixes.map((r) => ({
      slot: r.slot, stat: r.stat, min: toNumber(r.min, 0), max: toNumber(r.max, 0), scales: r.scales_with_item_lv === '1', weight: toNumber(r.weight, 1),
    })),
    rarityTable: raw.rarities.map((r) => ({ id: r.id, name: r.name, weight: toNumber(r.drop_weight_pct, 0), effects: toNumber(r.random_effects, 0), baseMul: toNumber(r.base_mul, 1), effectMul: toNumber(r.effect_mul, 1) })),
    backpackTiers: (raw.backpack ?? []).map((r) => ({ tier: toNumber(r.tier, 1), slots: toNumber(r.slots, 12), gold: toNumber(r.gold, 0), materials: r.materials, shopRank: toNumber(r.shop_rank, 1) })),
    // 旧検証が明示的に渡した場合だけ旧ランクを構築する。
    ranks: (raw.ranks ?? []).map((r) => ({
      id: r.id, title: r.title, pointsRequired: toNumber(r.points_required, 0),
      facilityCap: toNumber(r.facility_cap, 1),
      maxDungeonRank: Math.max(1, toNumber(r.economy_star, 1)), // 融資計算用。昇格・ダンジョン入場条件ではない。
      questBonus: toNumber(r.quest_bonus, 0),
      shopDiscount: toNumber(r.shop_discount, 0), perk: r.perk,
    })),
  } : {};
  // 旧報酬定義の参照検証に必要な素材ID。強化率表を読まない固定装備版でも
  // この段階では登録し、現行の所持・報酬対象は installMaterialCleanup で確定する。
  if (loot.materials && (raw.fixedEquipmentOnly || raw.enhanceRates?.length)) {
    for (const stone of STONE_STAGES) loot.materials.set(stone.id,
      { id: stone.id, name: stone.name, rank: stone.minFacility, kind: 'workshop' });
    loot.materials.set(ENCHANT_POWDER_ID,
      { id: ENCHANT_POWDER_ID, name: 'エンチャント粉', rank: 1, kind: 'workshop' });
    for (const [index, stone] of STONE_STAGES.entries()) {
      const id = stoneFragmentId(index + 1);
      loot.materials.set(id, { id, name: stone.name + 'の欠片', rank: stone.minFacility, kind: 'workshop' });
    }
  }
  // 廃止済みの掲示板データは検証が明示的に渡した場合だけ組み立てる。
  const legacyBoard = raw.quests && raw.questTypes ? {
    quests: raw.quests.map((r) => ({
      id: r.id, type: r.type, rank: toNumber(r.rank, 1), target: r.target, countMin: toNumber(r.count_min, 1), countMax: toNumber(r.count_max, 1),
      rewardGoldPct: toNumber(r.reward_gold_pct_of_run_income, 0), rewardItem: r.reward_item ?? '', rankPoints: toNumber(r.rank_points, 0),
    })),
    questTypes: raw.questTypes.map((r) => ({ id: r.id, name: r.name })),
  } : {};
  const town = {
    ...(raw.seasons ? {seasons: raw.seasons.map((r) => ({ id: r.id, name: r.name, monthInYear: toNumber(r.month_in_year, 1) })).sort((a, b) => a.monthInYear - b.monthInYear)} : {}),
    ...(raw.facilities ? {facilities: raw.facilities.map((r) => ({ id: r.id, name: r.name, role: r.role, maxRank: toNumber(r.max_rank, Infinity) }))} : {}),
  };
  const growth = raw.jobMastery ? {
    commonTree: (raw.commonTree ?? []).map((r) => ({ id: r.id, name: r.name, level: toNumber(r.level, 1), points: toNumber(r.points, 1), apToLearn: toNumber(r.ap_to_learn, toNumber(r.points, 1) * 10), kind: r.kind, effect: r.effect })),
    jobMastery: raw.jobMastery.map((r) => ({ job: r.job, condition: r.condition, bonus: r.bonus_all_jobs })),
  } : {};
  return {
    ...loot,
    ...town,
    ...legacyBoard,
    ...growth,
    monsters: byId(monsters),
    monsterTypes: byId(raw.monsterTypes.map((r) => ({ id: r.id, name: r.name }))),
    elements: byId(raw.elements.map((r) => ({ id: r.id, name: r.name, kind: r.kind }))),
    statusEffects: byId(statusEffects),
    statusByName: new Map(statusEffects.map((s) => [s.name, s])),
    skills: byId(skills),
    items: byId(items),
    dungeons: byId(dungeons),
    dungeonFloors: floors,
  };
}

/** 両方のダンジョン定義を登録し、旧遠征の再開時だけ旧接続を参照できるようにする。 */
function installWorldMaps(data, current, redesigned, map1, laterMaps, currentWorldOnly = false, currentBattleOnly = false) {
  if (currentBattleOnly) data.currentBattleOnly = true;
  if (currentWorldOnly) {
    if (!map1 || laterMaps.length !== 4) throw Error('現行ワールドマップのデータが揃っていません');
    data.currentWorldOnly = true;
  } else {
    installWorldData(data, current);
  }
  if (!currentWorldOnly && redesigned) {
    data.legacyWorldRoutes = data.worldRoutes;
    installWorldData(data, redesigned);
  }
  if (map1) {
    if (!currentWorldOnly) data.previousWorldRoutes = data.worldRoutes;
    if (!currentBattleOnly && map1.previousEncounterNodes) {
      // 同じダンジョンIDを引き継ぐため、旧遠征の表だけ別の辞書に保存する。
      const old = { ...data, dungeons: new Map(data.dungeons), dropTables: new Map(data.dropTables),
        dungeonFloors: [...data.dungeonFloors] };
      installWorldData(old, { ...map1, nodes: map1.previousEncounterNodes,
        previousEncounterNodes: undefined, encounterRevision: undefined, bountyMaterials: undefined, legacyMap1Encounter: true });
      data.previousMap1Encounter = Object.fromEntries(
        ['worldRoutes','dungeons','dropTables','dungeonFloors'].map(key => [key, old[key]]));
    }
    const published = laterMaps.reduce((world, map) => {
      if (!world.stones.some(stone => stone.id === map.entryStone)) {
        throw new Error(`地域の入口がつながっていません：${map.entryStone}`);
      }
      return {
        ...world,
        nodes: [...world.nodes, ...map.nodes],
        stones: [...world.stones.map(stone => stone.id === map.entryStone
          ? { ...stone, entries: [map.entry], nextArea: undefined } : stone), ...map.stones],
      };
    }, map1);
    installWorldData(data, published);
  }
  return data;
}

const cached = new Map();
/** ブラウザで data/ から読む（1回だけ） */
export function loadGameData({ publishEquipment = true, legacySkillFixtures = false, legacyWorldFixtures = false, legacyCalendarFixtures = false, legacyEquipmentFixtures = false, legacyBattleFixtures = false, legacyStrongEnemyFixtures = false, includeFixedEquipmentCatalog = false, fixedEquipmentPublicRelease = false, craftingLootV1 = false, bossCraftingV1 = false, craftingNoQualityV1 = false } = {}) {
  if(craftingNoQualityV1&&!bossCraftingV1)throw Error("品質廃止には固有装備検証が必要です。");
  if(bossCraftingV1&&!craftingLootV1)throw Error("固有装備には制作検証が必要です。");
  if (craftingLootV1 && !fixedEquipmentPublicRelease) throw Error('制作素材の検証には固定装備公開版が必要です。');
  if (fixedEquipmentPublicRelease) includeFixedEquipmentCatalog = true;
  const cacheKey = JSON.stringify([publishEquipment, legacySkillFixtures, legacyWorldFixtures, legacyCalendarFixtures, legacyEquipmentFixtures, legacyBattleFixtures, legacyStrongEnemyFixtures, includeFixedEquipmentCatalog, fixedEquipmentPublicRelease, craftingLootV1, bossCraftingV1, craftingNoQualityV1]);
  if (!cached.has(cacheKey)) {
    const loading = (async () => {
      // 公開版は★1〜7の個別表と★8〜12の統合表。旧試遊は指定した範囲だけ読む。
      const intro = loadJson(FILES.introEquipmentTrial).then(async ({data: config}) => {
        const publicRelease = publishEquipment && config.publish === true;
        if (config.enabled !== true && !publicRelease) return { introEquipmentTrial: config };
        const maxStar = config.maxStar ?? 1;
        if (!Number.isInteger(maxStar) || maxStar < 1 || (maxStar > 7 && maxStar !== 12)) throw Error('装備試遊の★指定が不正です');
        const keys = Array.from({length:Math.min(maxStar,7)-1}, (_, i) => `star${i+2}EquipmentTrial`);
        if (config.decorators === true) keys.push('cloakAccessoryTrial');
        const [cohorts, upperEquipment] = await Promise.all([Promise.all(keys.map(async key => {
          const {data: cohort} = await loadJson(EQUIPMENT_TRIAL_FILES[key]);
          if (!publicRelease && cohort.enabled !== true) throw Error(`${EQUIPMENT_TRIAL_FILES[key]} が試遊用に有効化されていません`);
          return [key, {...cohort, enabled: true}];
        })), maxStar === 12 ? loadJson('upper_equipment.json').then(file => file.data) : null]);
        return { introEquipmentTrial: {...config, enabled:true, publicRelease}, upperEquipment, ...Object.fromEntries(cohorts) };
      });
      const readMaster = async ([key, name]) => {
        const f = name.endsWith('.json') ? (await loadJson(name)).data : (await loadCsv(name)).rows;
        return [key, f];
      };
      const masterFiles = fixedEquipmentPublicRelease ? FILES : {...FILES, ...LEGACY_WORKSHOP_FILES};
      const masters = new Map(Object.entries(masterFiles)
        .filter(([key]) => key !== 'introEquipmentTrial' && key !== 'alchemyRecipes' && key !== 'jobMastery'
          && (!fixedEquipmentPublicRelease || key !== 'jobUnlocks'))
        .map(entry => [entry[0], readMaster(entry)]));
      // MAP5 の存在確認後、他の大きなマスターの完了を待たず現行世界の依存表を取得する。
      const world = masters.get('worldMap5').then(async ([, map5]) => {
        if (!map5) return {};
        const redesign = await loadOptional('world_enemy_redesign.json');
        if (!redesign) return {};
        const [star1, crafting, drops] = await Promise.all([
          loadOptional('world_star1_encounters.json'), loadJson('map1_crafting.json'),
          loadJson('monster_material_drops_v2.json'),
        ]);
        return {worldEnemyRedesign: redesign.data, worldStar1Encounters: star1?.data,
          map1Crafting: crafting.data, monsterMaterialDrops: drops.data};
      });
      // All failures, including the independent world branch, are observed by the same Promise.all.
      const [entries, trial, arena, champions, worldMasters] = await Promise.all([
        Promise.all(masters.values()), intro, loadJson('arena_job_bosses_v2.json'),
        loadJson('arena_champions_v2.json'), world,
      ]);
      const raw = { ...Object.fromEntries(entries), ...trial, ...worldMasters };
      // Ver.15の全50職公開を境に、旧技能・旧AP返還・旧調整マスターを切り離す。
      // 旧版の試遊設定だけ明示的に旧マスターを使い、現行公開版は欠損時に失敗させる。
      raw.currentSkillCatalogOnly = !legacySkillFixtures && raw.warriorSkillRefresh?.publish === true;
      if (raw.currentSkillCatalogOnly) { raw.skills = []; raw.jobMastery = []; }
      else Object.assign(raw, Object.fromEntries(await Promise.all(
        Object.entries({...LEGACY_SKILL_FILES, jobMastery:FILES.jobMastery}).map(readMaster))));
      // 公開版はMAP1〜5を合成し、季節廃止後にMAP6〜8を追加する。旧地図の比較は明示的なfixtureのみ。
      raw.currentWorldOnly = !legacyWorldFixtures;
      raw.legacyStrongEnemyFixtures = legacyStrongEnemyFixtures;
      if (legacyWorldFixtures) Object.assign(raw, Object.fromEntries(await Promise.all(
        Object.entries(LEGACY_WORLD_FILES).map(readMaster))));
      // 現行の季節名は旧遠征の再開・比較用の固定ラベルのみ。旧CSVは明示比較で読む。
      const calendarRetired = raw.balance.season_calendar_retired === true;
      if (calendarRetired && !legacyCalendarFixtures && !legacyWorldFixtures) raw.seasons = ARCHIVED_SEASON_ROWS;
      else Object.assign(raw, Object.fromEntries(await Promise.all(
        Object.entries(LEGACY_CALENDAR_FILES).map(readMaster))));
      if (raw.introEquipmentTrial.publicRelease) {
        raw.balance = {...raw.balance, equipment_weight: {...raw.balance.equipment_weight, enabled:true}};
      }
      // The browser selects the release profile. Direct buildGameData callers can replay
      // historical configurations or explicitly opt in to test the replacement rules.
      if (raw.warriorSkillRefresh?.publish === true) {
        raw.warriorSkillRefresh = { ...raw.warriorSkillRefresh, enabled: true };
      }
      if (raw.balance.loot_refresh?.publish === true && raw.monsterMaterialDrops) {
        raw.balance.loot_refresh = { ...raw.balance.loot_refresh, active: true };
      }
      if(raw.balance.alchemy_v2?.publish===true&&raw.balance.loot_refresh?.active===true)raw.balance.alchemy_v2={...raw.balance.alchemy_v2,enabled:true};
      // v5の現行ドロップ装備には旧刻印・装備店補償・製作解放が不要。
      // 旧設定での比較は従来の補償・レシピ解放契約を維持する。
      raw.currentEquipmentOnly = !legacyEquipmentFixtures && raw.introEquipmentTrial.publicRelease === true
        && raw.balance.loot_refresh?.active === true && raw.equipmentRules?.activeAffixGeneration === 2;
      if (!raw.currentEquipmentOnly) {
        Object.assign(raw, Object.fromEntries(await Promise.all(Object.entries(LEGACY_EQUIPMENT_FILES).map(readMaster))));
        if (raw.worldEnemyRedesign) Object.assign(raw, Object.fromEntries(await Promise.all(
          Object.entries(LEGACY_OPTIONAL_EQUIPMENT_FILES).map(readMaster))));
      }
      // v5導入時点で戦闘世代・装備世代・敵編成v4は公開済み。旧世代の辞書は明示比較のみ。
      raw.currentBattleOnly = publishEquipment && !legacyBattleFixtures && !legacyWorldFixtures
        && !legacyCalendarFixtures && !legacyEquipmentFixtures && !legacySkillFixtures
        && raw.currentEquipmentOnly && raw.currentSkillCatalogOnly;
      // 公開固定装備版の42職の解放は、必須の闘技場マスターだけで決まる。
      // 旧神殿の素材・発見・ランク解放表は明示比較でのみ従来どおり取得する。
      if (fixedEquipmentPublicRelease && !raw.currentBattleOnly) {
        raw.jobUnlocks = (await readMaster(['jobUnlocks', FILES.jobUnlocks]))[1];
      }
      // 公開フラグだけで比較用の旧戦闘・素材プロファイルを切り捨てない。
      if (fixedEquipmentPublicRelease) {
        if (materialAConfigured(raw)) {
          raw.fixedEquipmentOnly = true;
          raw.affixes = [];
        } else {
          Object.assign(raw, Object.fromEntries(await Promise.all(Object.entries(LEGACY_WORKSHOP_FILES).map(readMaster))));
        }
      }
      // Only historical profiles need the retired crafting recipes. The equipment
      // identities still use the map1 crafting definition master above.
      if (raw.worldEnemyRedesign && !materialAConfigured(raw)) {
        raw.materialCraftRecipes = (await loadJson('material_craft_recipes_v2.json')).data;
      }
      // Only archived V3 / historical fixture profiles read the old recipe master.
      raw.alchemyRecipes = raw.currentBattleOnly && raw.balance.loot_refresh?.adventureV4?.enabled === true
        ? [] : (await readMaster(['alchemyRecipes', FILES.alchemyRecipes]))[1];
      // Explicit comparisons retain the complete old tables, even if they use
      // current map geometry with an old combat/equipment/skill profile.
      if (!raw.currentBattleOnly && !legacyWorldFixtures) {
        const {dungeons, dungeonFloors, dropTables} = LEGACY_WORLD_FILES;
        Object.assign(raw, Object.fromEntries(await Promise.all(
          Object.entries({dungeons, dungeonFloors, dropTables}).map(readMaster))));
      }
      // 旧ブラウザのキャッシュが残っていても互換性のないマスターを返さない。
      // 新しい敵データはファイル名で世代を固定する。
      const data = buildGameData(raw);
      if (calendarRetired && !legacyWorldFixtures && !legacyCalendarFixtures && !data.seasonCalendarRetired) {
        throw Error('季節廃止後の現行ワールドを構成できません');
      }
      if (raw.currentBattleOnly && (data.worldRoutes?.encounterRevision !== 'world-enemy-v4'
        || data.combatRulebook?.activeGeneration !== 1 || data.combatRulebook.healing?.activeGeneration !== 1
        || data.equipmentRules?.activeHandsGeneration !== 1 || data.equipmentRules?.activeAffixGeneration !== 2
        || data.equipmentRules?.activeArmorGeneration !== 1 || data.balance.equipment_weight?.enabled !== true)) {
        throw Error('現行の戦闘・装備規則を構成できません');
      }
      // 公開版と明示プレビューの固定装備は、IDが一部重なる旧装備と別の辞書で管理する。
      if (includeFixedEquipmentCatalog) {
        const {loadFixedEquipmentCatalog} = await import('./fixed-equipment.js?v=fixed-equipment-v1');
        const {rollFixedEquipmentDrops} = await import('./fixed-equipment-drops.js?v=loot-search-1');
        const {buildFixedHpMpTable} = await import('./fixed-equipment-combat.js?v=fixed-equipment-combat-v1');
        data.fixedEquipmentCatalog = await loadFixedEquipmentCatalog();
        data.fixedEquipmentPublicRelease = fixedEquipmentPublicRelease;
        data.materials=new Map(data.materials);
        const {FIXED_CATALYST_MATERIALS}=await import('./fixed-equipment-economy.js?v=loot-search-1');
        for(const row of FIXED_CATALYST_MATERIALS)if(!data.materials.has(row.id))data.materials.set(row.id,row);
        const {installMagicStoneEconomy}=await import('./magic-stone-economy.js?v=magic-stone-economy-2');
        await installMagicStoneEconomy(data);
        if(craftingLootV1){
          const {installCraftingLootV1}=await import('./crafting-loot-v1.js');
          installCraftingLootV1(data);
          if(bossCraftingV1){const {installBossCraftingV1}=await import("./boss-crafting-v1.js");installBossCraftingV1(data);}
          const {installCraftingRecipesV1}=await import('./crafting-recipes-v1.js');
          await installCraftingRecipesV1(data);
          if(craftingNoQualityV1){const {installCraftingNoQualityV1}=await import("./crafting-no-quality-v1.js");installCraftingNoQualityV1(data);}
        }

        data.fixedEquipmentHpMp = buildFixedHpMpTable((await loadJson('fixed_equipment_hpmp_v1.json')).data);
        if(data.jobs.some(j=>!data.fixedEquipmentHpMp[j.id])) throw Error('新装備ジョブHPMP未定義');
        // Preview never mints rewards. Historical staging retains its previous RNG/count contract.
        data.previewFixedEquipmentDrops = (options, rng) => data.craftingNoQualityV1===true?[]:
          rollFixedEquipmentDrops(data.fixedEquipmentCatalog, fixedEquipmentPublicRelease
            ? options : {independent:false,...options}, rng);
      }
      return validateEnemyActionCounts(installChampionArena(installArenaJobs(data, arena.data), champions.data));
    })();
    cached.set(cacheKey, loading);
    loading.catch(() => cached.delete(cacheKey));
  }
  return cached.get(cacheKey);
}

// テストや旧版比較は、実ゲームで取得しなくなったマスターも明示的に読める。
export const LEGACY_COMPARISON_FILES = Object.freeze({
  ...LEGACY_SKILL_FILES,
  ...LEGACY_WORLD_FILES,
  ...LEGACY_CALENDAR_FILES,
  ...LEGACY_EQUIPMENT_FILES,
  backpack: 'legacy/backpack.csv',
  ranks: 'legacy/adventurer_ranks.csv',
  enchantGrades: 'legacy/enchant_grades.csv',
  quests: 'legacy/quests.csv',
  questTypes: 'legacy/quest_types.csv',
});
// 公開ロードの必須表と、検証用に追加する旧表を区別する。
// GAME_FILES は既存比較・生成スクリプトの入力契約として維持する。
export const PUBLIC_CORE_FILES = Object.freeze(Object.fromEntries(Object.entries(FILES).filter(([key]) => !['jobMastery','alchemyRecipes','jobUnlocks'].includes(key))));
export const GAME_FILES = { ...FILES, ...LEGACY_WORKSHOP_FILES, ...EQUIPMENT_TRIAL_FILES, ...LEGACY_COMPARISON_FILES };
