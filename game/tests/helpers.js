import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseCsv, stripBom } from '../js/csv.js';
import { buildLearningCatalog, LEARNING_V1_FILES } from '../js/learning-catalog.js';

export const dataPath = (name) => fileURLToPath(new URL(`../../data/${name}`, import.meta.url));
export const readCsv = (name) => parseCsv(readFileSync(dataPath(name), 'utf8'));
export const readJson = (name) => JSON.parse(stripBom(readFileSync(dataPath(name), 'utf8')));
export const realLearningCatalog = () => buildLearningCatalog(Object.fromEntries(
  Object.entries(LEARNING_V1_FILES).map(([key, filename]) => [key, readCsv(filename).rows]),
));
export const realLexicon = () => realLearningCatalog().lexicon;

export class MemoryStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

/** 決まった順の乱数 */
export function seededRng(seed = 1) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
export const DAY = 86400000;
export const T0 = new Date(2026, 10, 21, 12, 0, 0).getTime();

import { buildGameData } from '../js/gamedata.js';
/** data/ から GameData を作る（ブラウザの loadGameData と同じ中身） */
// Explicit fixture for historical contracts (not the release configuration).
// Pin job access only, leaving the combat and equipment generation unchanged.
export function readRankJobRulesJson(name) {
  const data=readJson(name);
  return name==='balance.json' ? {...data,job_change:{...data.job_change,gold_unlock:{...data.job_change.gold_unlock,active:false}}} : data;
}

// Historical adventure V3 contracts use only the former adventure flag.
export const v3AdventureBalance = config => ({...config,loot_refresh:{...config.loot_refresh,adventureV4:{enabled:false}}});
export const readV3AdventureJson = name => name==='balance.json' ? v3AdventureBalance(readJson(name)) : readJson(name);
export const v3AdventureRaw = raw => ({...raw,balance:v3AdventureBalance(raw.balance)});

export function readLegacyRulesJson(name) {
  const data=readJson(name);
  if(name==='balance.json'){const config=readRankJobRulesJson(name);return {...config,loot_refresh:{...config.loot_refresh,adventureV4:{enabled:false}}};}
  if(name==='equipment_rules.json')return {...data,activeHandsGeneration:0,activeAffixGeneration:0};
  if(name==='combat_rules.json')return {...data,activeGeneration:0};
  return data;
}

export function realGameData({ world = false, rankJobRules = false } = {}) {
  return buildGameData({
    balance: (()=>{const config=(rankJobRules?readRankJobRulesJson:readJson)('balance.json');return {...config,loot_refresh:{...config.loot_refresh,adventureV4:{enabled:false}}};})(),
    essences: readJson('essences.json'),
    alchemyRecipes: readCsv('alchemy_recipes.csv').rows,
    worldRoutes: world ? readJson('legacy/world_routes.json') : undefined,
    worldRegion1: [2, 'map1', 'map2'].includes(world) ? readJson('legacy/world_region1.json') : undefined,
    worldMap1: ['map1', 'map2'].includes(world) ? readJson('world_map1.json') : undefined,
    worldMap2: world === 'map2' ? readJson('world_map2.json') : undefined,
    map1Monsters: ['map1', 'map2'].includes(world) ? readCsv('map1_monsters.csv').rows : undefined,
    map1MonsterStats: ['map1', 'map2'].includes(world) ? readCsv('map1_monster_stats.csv').rows : undefined,
    basicJobRules: readJson('basic_job_rules.json'),
    skillMigration: readJson('legacy/skill_migration.json'),
    jobs: readCsv('jobs.csv').rows,
    jobsMid: readCsv('jobs_mid.csv').rows,
    jobsPublicAdvanced: readCsv('jobs_advanced.csv').rows,
    aptitude: readCsv('aptitude.csv').rows,
    jobWeaponApt: readCsv('job_weapon_aptitude.csv').rows,
    jobArmorApt: readCsv('job_armor_aptitude.csv').rows,
    weaponTypes: readCsv('weapon_types.csv').rows,
    armorWeights: readCsv('armor_weights.csv').rows,
    equipment: readCsv('equipment.csv').rows,
    shields: readJson('shields.json'),
    equipmentTiers: readCsv('equipment_tiers.csv').rows,
    recipes: readCsv('recipes.csv').rows,
    facilityRanks: readCsv('facility_ranks.csv').rows,
    icons: readCsv('appearance_icons.csv').rows,
    rarities: readCsv('rarities.csv').rows,
    monsters: readCsv('monsters.csv').rows,
    monsterStats: readCsv('monster_stats.csv').rows,
    monsterSkills: readJson('monster_skills.json'),
    monsterTypes: readCsv('monster_types.csv').rows,
    elements: readCsv('elements.csv').rows,
    statusEffects: readCsv('status_effects.csv').rows,
    skills: readCsv('legacy/skills.csv').rows,
    items: readCsv('items.csv').rows,
    dungeons: readCsv('legacy/dungeons.csv').rows,
    dungeonFloors: readCsv('legacy/dungeon_floors.csv').rows,
    dropTables: readCsv('legacy/drop_tables.csv').rows,
    economy: readCsv('economy_by_rank.csv').rows,
    materials: readCsv('materials.csv').rows,
    affixes: readCsv('affixes.csv').rows,
    enhanceRates: readCsv('enhance_rates.csv').rows,
    enchantGrades: readCsv('legacy/enchant_grades.csv').rows,
    enchantOverrides: readCsv('enchant_overrides.csv').rows,
    enchantSources: readCsv('enchant_sources.csv').rows,
    uniques: readCsv('uniques.csv').rows,
    backpack: readCsv('legacy/backpack.csv').rows,
    ranks: readCsv('legacy/adventurer_ranks.csv').rows,
    quests: readCsv('legacy/quests.csv').rows,
    questTypes: readCsv('legacy/quest_types.csv').rows,
    innRooms: readCsv('legacy/inn_rooms.csv').rows,
    seasons: readCsv('legacy/seasons.csv').rows,
    facilities: readCsv('facilities.csv').rows,
    commonTree: readCsv('legacy/common_tree.csv').rows,
    jobMastery: readCsv('job_mastery.csv').rows,
    jobUnlocks: readCsv('job_unlocks.csv').rows,
  });
}


