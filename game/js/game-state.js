import { normalizeEquipmentCraftTarget, normalizeEquipmentCraftHistory } from './crafting-recipes-v1.js';
import { fixedEquipmentRun, assertFixedParty } from './fixed-equipment-acquisition.js?v=loot-search-1';
import { assertPublicProgress, assertPublicSave } from './public-progress.js?v=collection-xp-d-1';
import { issueFixedStartingEquipment } from './fixed-equipment-starter.js?v=collection-xp-d-1';
import { materialCleanupActive } from "./material-cleanup.js?v=loot-search-1";
import { emptyMagicStoneState, returnRetiredLures } from './magic-stone-state.js';
import { magicStoneRecipeProgressActive, magicStoneReturnedStar } from './magic-stone-unlocks.js';
import { stoneV3Active } from './adventure-stones-v3.js';
import { affixV4Active } from './affix-design-v4.js';
import { RETIRED_ADVENTURE_MATERIALS_V4 } from './adventure-rewards-v4.js?v=collection-xp-d-1';
import { activeArenaTier } from './arena-champions.js?v=collection-xp-d-1';
import { arenaJobsActive, migrateArenaJobs } from './arena-jobs.js?v=inheritance-gates-2';
import {introTrialActive,INTRO_EQUIPMENT_V1} from './intro-equipment-trial.js?v=gear12-1';
import { skillRefreshVersion, usesSkillRefresh } from './skill-refresh.js';
import { archiveManaAfterglow, retireManaAfterglow } from './mana-afterglow-retirement.js?v=ultimate-rarity-2';
import { syncWeightGeneration, WEIGHT_C } from './equipment-weight.js?v=gear12-1';
import { recoverTownParty } from './town-recovery.js?v=collection-xp-d-1';
import { ARMOR_DEFINITION_V1, armorDefinitionActive, registerArmorAdditions, registerActiveIndividualAdditions, usesIndividualEquipment } from './individual-equipment.js?v=gear12-1';
import { AFFIX_V2, usesAffixV2 } from './affix-rulebook-v2.js?v=alchemy-loot-1';
import { DEX_COMBAT, MND_HEALING, activeHealingGeneration } from './combat-rulebook.js?v=mnd-healing-1';
import { syncEquipmentGeneration, activeHandsGeneration, activeAffixGeneration } from './equipment-rulebook.js?v=equipment-generation-1';
import { assertCurrentWorldProgress, ensureWorldJourney } from './world-journey.js?v=enemy-redesign-runtime-3';
import { migrateRecipeProgress } from './recipe-unlocks.js?v=loot-search-1';
import { normalizeAp } from './ap.js?v=step9-save-1';
import { migrateGold, goldVersion } from './gold.js?v=skill-growth-2';
// 新しいゲームの進み具合（セーブの game の中身）
import { createMember, maxHp, maxMp, levelCap, partyCanAct, reconcileOffhand, gearDef } from './character.js?v=collection-xp-d-1';
import { ensureLoadout, jobSkills, isLearned, normalizeSkillLevels, migrateInitialSkills } from './growth.js?v=collection-xp-d-1';
import { parseAmounts } from './csv.js?v=skill-growth-2';
import { JOB_OFFERING_VERSION, migrateRankJobOfferings, recordStoredMaterials } from './temple.js?v=town-recovery-1';
import { ensureGuildRecords } from './guild-points.js?v=current-battle-2';
import { migrateJobMaster, JOB_MASTER_VERSION } from './jobs-migration.js?v=step9-save-1';
import { migrateRankFacilities } from './rank-migration.js?v=starter-equipment-1';
import { issueStartingEquipment, migrateRetiredGearShop } from './starter-equipment.js?v=collection-xp-d-1';
import { STONE_STAGES, STONE_FRAGMENT_BY_RARITY, stoneFragmentId } from './workshop-materials.js?v=step9-debug-cleanup-1';

export const PARTY_SIZE = 6;

/** 新規作成の初期メンバー。 */
export function defaultPartySpecs(data) {
  const names = data.balance.new_game?.party_names ?? ['アルス', 'リタ', 'バルト', 'コレット', 'オーウェン', 'シェラ'];
  const portraits = data.balance.new_game?.party_icons ?? ['human_01', 'human_02', 'human_07', 'human_04', 'human_03', 'human_06'];
  const jobIds = data.balance.new_game?.party_jobs ?? ['warrior', 'knight', 'thief', 'white_mage', 'bard', 'black_mage'];
  const jobs = data.jobs.filter((job) => job.tier === 'base');
  return Array.from({ length: PARTY_SIZE }, (_, i) => ({
    name: names[i],
    job: jobs.find((job) => job.id === jobIds[i])?.id ?? jobs[i % jobs.length].id,
    icon: data.icons.find(icon => icon.id === portraits[i])?.id ?? data.icons[i % data.icons.length]?.id ?? '',
  }));
}

/**
 * はじめから始めるときの進み具合
 * @param partySpecs 6人ぶんの { name, job, icon }
 * @param options partySize は過去の比較用編成を読み込む場合だけ明示する。画面は常に PARTY_SIZE を使う。
 * 最初のお金と日付は data にまだないので、balance.json の new_game があればそれを使う（docs/requests.md で依頼中）
 */
export function createNewGame(data, partySpecs, { partySize = PARTY_SIZE, fixedEquipment = data.fixedEquipmentPublicRelease === true } = {}) {
  if (!Array.isArray(partySpecs) || partySpecs.length !== partySize) throw new Error(`パーティーは${partySize}人`);
  if (arenaJobsActive(data) && partySpecs.some(s=>data.jobsById.get(s.job)?.tier!=='base')) throw Error('初期ジョブのみ選択できます。');
  const start = data.balance.new_game ?? {};
  const game = {
    ...(!data.seasonCalendarRetired ? {day: start.day ?? 1} : {}),
    gold: start.gold ?? 0,
    goldVersion: goldVersion(data),
    ...(affixV4Active(data)?{adventureDesignVersion:4}:{}),
    ...(stoneV3Active(data)?{adventureStoneVersion:3}:{}),
    ...(materialCleanupActive(data)?{materialCleanupVersion:data.materialCleanupVersion}:{}),
    nextUid: 1,
    ...(data.craftingNoQualityV1===true?{craftingNoQualityV1:true}:{}),
    ...(introTrialActive(data)?{introEquipmentTrial:INTRO_EQUIPMENT_V1,equipmentWeightGeneration:WEIGHT_C,...(data.introEquipmentTrial.decor&&{cloakAccessoryTrial:INTRO_EQUIPMENT_V1}),...(data.introEquipmentTrial.maxStar>1&&{introEquipmentTrialMaxStar:data.introEquipmentTrial.maxStar})}:{}),
    ...(data.skillRefresh ? { skillRefreshVersion: data.skillRefresh.version } : {}),
    ...(armorDefinitionActive(data) ? { armorRulesGeneration: ARMOR_DEFINITION_V1 } : {}),
    party: [],
    storage: { gear: [], materials: {} },
    magicStoneV1: emptyMagicStoneState(),
    ...(data.fixedEquipmentPublicRelease?{magicStoneRecipeProgress:{star:1,pendingFrom:null}}:{}),
    items: { ...(start.items ?? {}) },
    introRouteVersion: 1,
    ...(!data.currentSkillCatalogOnly ? { contentUpdates: { build36: true, dualWield: true } } : {}),
    ...(data.ranks?.length ? { rank: data.ranks[0].id } : {}), // 旧検証のみ
    ...(!arenaJobsActive(data) ? { templeUnlockVersion: 1 } : {}),
    ...(data.introCrafting && !data.currentEquipmentOnly ? { introRecipeGeneration: 1 } : {}),
    ...(data.monsterMaterialDrops && !arenaJobsActive(data) ? { rankJobOfferingVersion: JOB_OFFERING_VERSION } : {}),
  };
  if(affixV4Active(data)||data.balance?.alchemy_v2?.enabled)game.items.return_feather=1;
  else if (data.worldRoutes?.version === 2 && data.worldRoutes.layout !== 'map1') delete game.items.return_feather;
  game.party = partySpecs.map((spec, i) => createMember(data, game, spec, i));
  if (data.basicJobRules) {
    for (const member of game.party) {
      if (!data.currentSkillCatalogOnly) {
        member.jobMasterVersion = JOB_MASTER_VERSION;
        member.skillGrowthVersion=2;
      }
      member.ultimateGauge = 0;
    }
    if (!data.currentSkillCatalogOnly) game.jobMasterVersion = JOB_MASTER_VERSION;
    game.notices = ['初期装備を身につけています。技能画面でAPを使って技能を修得し、装備を新しくしたいときは鍛冶を利用しましょう。'];
  }
  if (data.currentBattleOnly) initializeCurrentBattleRules(game);
  if (fixedEquipment) {
    issueFixedStartingEquipment(data, game);
  } else {
    issueStartingEquipment(data, game);
  }
  return normalizeGame(data, game, null, { expandParty: partySize === PARTY_SIZE });
}

/**
 * 古いセーブにない項目を足す（あとから増えた項目。セーブを読んだら呼ぶ）
 * 専用制作の固定効果は現行マスタへそろえる。廃止したルーン能力と枠を移行する。
 * 遠征中は全滅時の復元元にも適用する。
 */
function needsPublicEquipment(game, data) {
  const release = data.introEquipmentTrial;
  return release?.publicRelease === true && (
    game.introEquipmentTrial !== INTRO_EQUIPMENT_V1 ||
    game.introEquipmentTrialMaxStar !== release.maxStar ||
    game.cloakAccessoryTrial !== INTRO_EQUIPMENT_V1);
}

// v5初版（#762）から公開済みの固定世代。装備個体の付与値・遠征時点の
// ★上限や後続の戦闘調整のスナップショットは別契約なので変更しない。
const CURRENT_MEMBER_RULES = Object.freeze({
  combatRulesGeneration: DEX_COMBAT, individualWeaponRules: true,
  equipmentRulesGeneration: 1, equipmentWeightGeneration: WEIGHT_C,
});
const CURRENT_GAME_RULES = Object.freeze({
  ...CURRENT_MEMBER_RULES, healingRulesGeneration: MND_HEALING,
  affixRulesGeneration: AFFIX_V2, armorRulesGeneration: ARMOR_DEFINITION_V1,
});
const CURRENT_BATTLE_RULES = Object.freeze({
  combatRulesGeneration: DEX_COMBAT, individualWeaponRules: true,
  healingRulesGeneration: MND_HEALING, affixRulesGeneration: AFFIX_V2,
});

function initializeCurrentBattleRules(game) {
  Object.assign(game, CURRENT_GAME_RULES);
  for (const member of game.party) Object.assign(member, CURRENT_MEMBER_RULES);
}

// 旧世代の比較は明示fixtureのみ。読込前に全体を検査し、混在した状態を
// 現行式で勝手に再計算・補償したり、元セーブを書き換えたりしない。
function assertCurrentBattleRules(game, run) {
  const check = (state, rules) => {
    if (!state || Object.entries(rules).some(([key, value]) => state[key] !== value)) {
      throw Error('この進行データは現行v5の戦闘・装備規則に対応していません。');
    }
  };
  for (const state of [game, run?.snapshot].filter(Boolean)) {
    check(state, CURRENT_GAME_RULES);
    for (const member of state.party ?? []) check(member, CURRENT_MEMBER_RULES);
  }
  if (run) {
    check(run, CURRENT_GAME_RULES);
    if (run.battle) check(run.battle, CURRENT_BATTLE_RULES);
  }
}

function assertGameProgress(data, game, run) {
  if (data.fixedEquipmentPublicRelease && !fixedEquipmentRun(game))
    throw Error('新しい装備・魔石の仕様に対応していません。セーブ管理からゲーム進行を初期化してください（学習記録は保持されます）。');
  if (data.fixedEquipmentPublicRelease) {
    assertPublicProgress(data, game, run);
  } else if (fixedEquipmentRun(game)) {
    assertFixedParty(data, game, run);
    if (run?.snapshot) assertFixedParty(data, run.snapshot);
  } else if (fixedEquipmentRun(run)) throw Error('新旧遠征の混在はできません。');
  assertCurrentWorldProgress(data, game, run);
  if (data.currentSkillCatalogOnly) {
    // v5の現行セーブを維持する。刷新前の進行を旧技能なしで変換・補償はしない。
    if (game.skillRefreshVersion !== data.skillRefresh.version || (game.party ?? []).some(member =>
      member.skillRefreshVersion !== data.skillRefresh.version || !data.jobsById.has(member.job))) {
      throw Error('この進行データは現行の刷新技能に対応していません。初期化して開始してください。');
    }
  }
  if (data.currentBattleOnly) {
    assertCurrentBattleRules(game, run);
    // 公開版は現行の6人編成・AP残高・G単位と休息なしの遠征のみ対応。
    // 過去の比較テストの少人数編成は明示fixtureで扱う。
    for (const state of [game, run?.snapshot].filter(Boolean)) {
      if (state.party?.length !== PARTY_SIZE || state.goldVersion !== goldVersion(data)
          || state.party.some(m => m.apVersion !== 1 || !Number.isFinite(m.ap))) {
        throw Error('現行v5の進行形式ではありません。セーブ管理から初期化してください。');
      }
      if(materialCleanupActive(data)&&(state.materialCleanupVersion!==data.materialCleanupVersion||Object.keys(state.storage?.materials??{}).some(id=>!data.materials.has(id))))throw Error('素材整理後の新規セーブが必要です。セーブ管理から初期化してください。');
      if(stoneV3Active(data)&&state.adventureStoneVersion!==3)throw Error('冒険素材の新方式ではセーブの初期化が必要です。セーブ管理から初期化してください。');
      if(affixV4Active(data)&&state.adventureDesignVersion!==4)throw Error('新しい装備厳選方式ではセーブの初期化が必要です。セーブ管理から初期化してください。');
      const last = state.worldJourney?.lastDeparture;
      if ((affixV4Active(data)||data.alchemyConsolidated) && (Object.keys(state.items ?? {}).some(id => !data.items.has(id))
          || (last && !last.slots && (Object.keys(last.alchemy ?? {}).length || Object.keys(last.resistance ?? {}).length)))) {
        throw Error('廃止された道具・お香の設定があります。セーブ管理から初期化してください。');
      }
      const materials = state.storage?.materials ?? {};
      if(affixV4Active(data)&&(RETIRED_ADVENTURE_MATERIALS_V4.some(id=>Object.hasOwn(materials,id))||last?.slots||last?.alchemy||last?.resistance))
        throw Error('旧エンチャント・冒険追加効果の形式には対応していません。セーブ管理から初期化してください。');
      if (Object.hasOwn(materials, 'enhancement_stone') || Object.keys(STONE_FRAGMENT_BY_RARITY).concat('unique').some(r => Object.hasOwn(materials, 'fragment_'+r)))
        throw Error('旧素材形式には対応していません。セーブ管理から初期化してください。');
    }
    if (affixV4Active(data)&&run?.worldVersion&&(run.affixDesignVersion!==4||(stoneV3Active(data)&&run.adventureStonesV3!==true)||['alchemySlots','alchemyReward','alchemyEncounter','dropIncense'].some(key=>run[key]!=null)||run.bountyLure===true))throw Error('旧方式の遠征には対応していません。セーブ管理から初期化してください。');
    if (run?.challenge && !activeArenaTier(run)) throw Error('旧闘技場には対応していません。セーブ管理から初期化してください。');
    if (run?.state === 'return_point' || run?.afterLoot === 'return_point' || run?.lateRestVersion != null)
      throw Error('休息のある旧遠征には対応していません。セーブ管理から初期化してください。');
  }
}

export function normalizeGame(data, game, run = null, { expandParty = true, worldMigration = true, weightMigration = worldMigration } = {}) {
  if (!game) return game;
  assertGameProgress(data, game, run);
  normalizeEquipmentCraftTarget(data,game);
  normalizeEquipmentCraftHistory(data,game);
  if(magicStoneRecipeProgressActive(data)&&game.magicStoneRecipeProgress===undefined){
    // The departure snapshot is the last town state for an in-progress v5 save.
    game.magicStoneRecipeProgress={star:magicStoneReturnedStar(data,run?.snapshot??game),pendingFrom:null};
  }
  if (data.currentWorldOnly) {
    // 廃止した訓練場の報酬用記録。実際の学習日誌・SRS・詠唱や取得済みEXP/APとは別。
    for (const key of ['xpPerQuestion','trainingRewardDay','trainingRewardIds']) delete game[key];
    for (const member of game.party ?? []) delete member.trainingCredit;
  }
  if (data.seasonCalendarRetired) {
    // v4以降の遠征と闘技場では日数を保持しない。旧敵世代は帰還まで固定する。
    if (!run && worldMigration) delete game.day;
    if (run && (run.worldEncounterRevision === data.worldRoutes?.encounterRevision || run.challenge === 'arena')) {
      delete game.day;
      delete run.worldSeason;
      if (run.snapshot) delete run.snapshot.day;
    }
  }
  if(game.introEquipmentTrial===INTRO_EQUIPMENT_V1&&(!introTrialActive(data)||(game.introEquipmentTrialMaxStar??1)>(data.introEquipmentTrial.maxStar??1)))throw Error('このセーブを開くには序盤装備の試遊設定が必要です');
  if(game.cloakAccessoryTrial===INTRO_EQUIPMENT_V1&&!data.introEquipmentTrial?.decor)throw Error('このセーブを開くには装飾装備の試遊設定が必要です');
  if (skillRefreshVersion(game) && !usesSkillRefresh(data, game)) {
    throw new Error('このセーブを開くには刷新技能の試遊設定が必要です');
  }
  registerActiveIndividualAdditions(data);
  if (!run && worldMigration) {
    if (armorDefinitionActive(data)) game.armorRulesGeneration = ARMOR_DEFINITION_V1;
    else if (game.armorRulesGeneration === ARMOR_DEFINITION_V1) delete game.armorRulesGeneration;
  }
  const hasArmorV1 = (game.storage?.gear ?? []).some(g => g?.armorRulesGeneration === ARMOR_DEFINITION_V1) ||
    (game.party ?? []).some(m => Object.values(m.equip ?? {}).some(g => g?.armorRulesGeneration === ARMOR_DEFINITION_V1));
  if (hasArmorV1 || game.armorRulesGeneration === ARMOR_DEFINITION_V1 || run?.armorRulesGeneration === ARMOR_DEFINITION_V1)
    registerArmorAdditions(data);
  const equipmentMigrated = !data.currentBattleOnly && syncEquipmentGeneration(data, game, run, { town: !run && worldMigration });
  // セーブ初期化を前提に、廃止済みの依頼・融資は精算せず保存状態から除く。
  // 旧ランクを明示して読み込む検証 fixture の依頼データだけは引き続き利用できる。
  for (const key of ['chains', 'retiredQuestChains', 'questRetirementVersion', 'loan', 'overdue']) delete game[key];
  if (!data.ranks?.length) {
    for (const key of ['quests', 'board', 'specialQuest', 'questBoardByArea', 'questBoardUsed', 'questBoardArea', 'explorationStories']) delete game[key];
    if (game.worldJourney) delete game.worldJourney.archivedQuests;
  }
  if (!data.currentBattleOnly) migrateGold(data, game, run);
  // 現行版は始まりのストーンから発見を記録し、旧試遊の既得権を作らない。
  if (data.currentWorldOnly) {
    delete game.legacyRouteAccess;
    delete game.introRouteVersion;
    delete game.returnFeatherRetired;
    if (game.worldJourney) {
      delete game.worldJourney.previous;
      delete game.worldJourney.legacy;
    }
  } else if (!game.introRouteVersion) {
    game.legacyRouteAccess = [...new Set([...(game.legacyRouteAccess ?? []), 'mossy_cave', 'sunlit_forest', 'goblin_quarry',
      ...(game.worldMapSeen ?? []), ...(run?.dungeonId ? [run.dungeonId] : [])])];
    game.introRouteVersion = 1;
  }
  game.storage = game.storage ?? { gear: [], materials: {} };
  game.storage.materials ??= {};
  if (!data.currentBattleOnly) {
    // 旧セーブの共通強化石は最初の段階へ1:1で移し、再読込で重複させない。
    const legacyStones = Number(game.storage.materials.enhancement_stone ?? 0);
    if (legacyStones > 0) game.storage.materials[STONE_STAGES[0].id] =
      (game.storage.materials[STONE_STAGES[0].id] ?? 0) + legacyStones;
    delete game.storage.materials.enhancement_stone;
    // 廃止したレアリティ別の欠片は、対応する強化石の欠片として引き継ぐ。
    for (const [rarity, stage] of Object.entries({ ...STONE_FRAGMENT_BY_RARITY, unique: 5 })) {
      const oldId = `fragment_${rarity}`;
      const count = Number(game.storage.materials[oldId] ?? 0);
      if (count > 0) {
        const newId = stoneFragmentId(stage);
        game.storage.materials[newId] = (game.storage.materials[newId] ?? 0) + count;
      }
      delete game.storage.materials[oldId];
    }
  }
  recordStoredMaterials(game);
  if (fixedEquipmentRun(game)) {
    // 初期配布と既存セーブの未登録分を補う。遠征中の戦利品は帰還時にだけ登録する。
    const catalog = game.catalog ??= {};
    const known = new Set(catalog.gear ?? []);
    for (const member of game.party) {
      for (const gear of Object.values(member.equip ?? {})) if (gear) known.add(gear.id);
    }
    for (const gear of game.storage.gear ?? []) known.add(gear.id);
    catalog.gear = [...known];
  }
  game.items = game.items ?? {};
  // 旧セーブは以前の初期解放ジョブを維持する。新規セーブは神殿Lvで開く。
  if (!arenaJobsActive(data) && game.templeUnlockVersion !== 1) {
    game.unlockedJobs ??= [];
    for (const job of data.jobs ?? []) if (job.skillsReady && data.jobUnlocks?.get(job.id)?.method === '初期'
      && !game.unlockedJobs.includes(job.id)) game.unlockedJobs.push(job.id);
    game.templeUnlockVersion = 1;
  }
  if (data.fixedEquipmentPublicRelease) {
    // Public fixed-equipment saves no longer use facility-rank migrations.
    // Do not create a retired alchemy facility or a migration marker anew.
    game.facilities ??= {};
    for (const id of ['alchemy', 'weapon_workshop', 'armor_workshop', 'accessory_workshop',
      'equipment_shop', 'warehouse', 'inn']) delete game.facilities[id];
    delete game.rankFacilityVersion;
  } else migrateRankFacilities(data, game);
  if (data.ranks?.length) {
    game.rank = game.rank ?? data.ranks[0].id;
    game.rankPoints = game.rankPoints ?? 0;
  }
  // 容量・拡張は廃止。旧テスト用に明示されたマスターだけ段階を保持。
  if (data.backpackTiers?.length) game.backpackTier ??= data.backpackTiers[0].tier;
  else delete game.backpackTier;
  game.facilities = game.facilities ?? {};
  for (const f of data.facilities ?? []) {
    // The historical facilities master is also used by comparison fixtures.
    if (data.fixedEquipmentPublicRelease && f.id === 'alchemy') continue;
    game.facilities[f.id] = game.facilities[f.id] ?? 1;
  }
  game.cleared = game.cleared ?? {};
  game.notices ??= [];
  if (data.ranks?.length) {
    // 公開データには旧ランクがない。旧契約の比較用 fixture の初期値。
    game.quests ??= [];
    game.board ??= null;
    ensureGuildRecords(data, game);
  }
  // 転職でのJP消費は廃止済み。旧セーブにある残高は保持する。
  game.titles ??= [];
  game.unlockedJobs = game.unlockedJobs ?? [];
  // 旧試験の実績が存在する場合は保持するが、現行版では空の試験記録を新設しない。
  if (!arenaJobsActive(data) || data.ranks?.length) game.examsPassed ??= [];
  let masterChanged = false;
  const masterChangedMembers = new Set();
  if (data.currentSkillCatalogOnly) {
    delete game.jobMasterVersion;
    delete game.legacyUnlockedJobs;
    if (game.contentUpdates) {
      delete game.contentUpdates.build36;
      delete game.contentUpdates.dualWield;
      if (!Object.keys(game.contentUpdates).length) delete game.contentUpdates;
    }
    game.unlockedJobs = game.unlockedJobs.filter(id => data.jobsById.has(id));
  } else {
    for (const member of game.party ?? []) {
      if (member.jobMasterVersion !== JOB_MASTER_VERSION) masterChangedMembers.add(member);
      archiveManaAfterglow(data, member);
    }
    masterChanged = migrateJobMaster(data, game, run);
  }
  if (arenaJobsActive(data)) {
    delete game.templeUnlockVersion;
    delete game.rankJobOfferingVersion;
  } else migrateRankJobOfferings(data, game);
  if (data.currentBattleOnly && arenaJobsActive(data)) game.jobArenaClears ??= {};
  else migrateArenaJobs(data, game);
  // 公開版では旧ランクをジョブの既得権確認に使った後、保存状態から除去する。
  if (!data.ranks?.length) {
    for (const key of ['rank', 'rankPoints', 'guildRecords', 'pendingRankUp', 'pendingRankUpFrom']) delete game[key];
    if (run) for (const key of ['guildPoints', 'rankUps']) delete run[key];
  }
  if (!data.currentSkillCatalogOnly) {
    for (const member of game.party ?? []) migrateInitialSkills(data, member);
    preservePreDualWieldMasters(data, game);
    preserveMasteredJobs(data, game);
  }
  // v5で開始し直す公開版に旧刻印・装備店・製作の返還や既得権は持ち込まない。
  // 実際に所有する装備、素材、強化履歴・付与値は変更しない。
  const retiredMembers = data.currentEquipmentOnly
    ? cleanRetiredEquipmentFields(game) : retireRuneBonuses(data, game);
  for (const m of game.party ?? []) {
    m.persist = m.persist ?? []; normalizeAp(data, m);
    m.learned = m.learned ?? [];
    if (data.commonPassivesRetired) {
      // Public saves no longer need the retired common-tree storage field.
      // Keep the comparison fixture's historical empty-array contract.
      if (data.fixedEquipmentPublicRelease) delete m.common;
      else m.common = [];
      delete m.commonPassiveRefund;
    } else m.common ??= [];
    if (data.currentSkillCatalogOnly) cleanRetiredJobSkillFields(data, m);
    else retireManaAfterglow(data, m);
    // 廃止した武器熟練度は公開セーブに残さない。旧比較fixtureは保持する。
    if (data.fixedEquipmentPublicRelease) delete m.mastery;
    m.masteredJobs ??= [];
    if (data.skills) { normalizeSkillLevels(data, m); ensureLoadout(data, m); }
    if (!data.currentEquipmentOnly) for (const gear of Object.values(m.equip ?? {})) alignCraftedEffects(data, gear);
    m.ultimateGauge = Math.max(0, Math.min(data.basicJobRules?.ultimate?.gauge_max ?? 100, Number(m.ultimateGauge) || 0));
    if (equipmentMigrated || retiredMembers.has(m) || (masterChanged && masterChangedMembers.has(m))) {
      // 現在値は回復させず、新上限だけを適用する。戦闘不能の HP 0 も維持する。
      if (Number.isFinite(m.hp)) m.hp = Math.min(m.hp, maxHp(data, m));
      if (Number.isFinite(m.mp)) m.mp = Math.min(m.mp, maxMp(data, m));
    }
  }
  if (!data.currentEquipmentOnly) for (const gear of game.storage.gear ?? []) alignCraftedEffects(data, gear);
  // 旧4人の遠征は最後まで同じ人数で続ける。戦闘の配列や行動順、全滅前の写しを変えない。
  if (!data.currentBattleOnly && expandParty && !run) expandLegacyParty(data, game);
  // 稼いだ装備や負傷・全滅の反映後、一つの町セーブにだけ廃止補償を適用する。
  if (!run && worldMigration && !data.currentEquipmentOnly) migrateRetiredGearShop(data, game);
  const handsMode = activeHandsGeneration(data);
  if (!data.currentBattleOnly && handsMode && !run && worldMigration) syncEquipmentGeneration(data, game, null, { town: true }); // 新しく加わった仲間にも適用
  for (const member of game.party ?? []) {
    const sub = member.equip?.offhand;
    if (handsMode && (run || !worldMigration)) continue; // 進行中と全滅復元用の写しに新しい装備変更を適用しない
    if (equipmentMigrated && sub && reconcileOffhand(data, game, member)) {
      game.notices.push(`${member.name}のサブ装備を所持品に戻しました。新しい持ち方では併用できません。`);
      continue;
    }
    if (reconcileOffhand(data, game, member) && sub && gearDef(data, sub)?.slot === 'weapon') {
      game.notices.push(`${member.name}のサブ武器「${gearDef(data, sub).name}」を所持品に戻しました。二刀流には対応パッシブの習得とセットが必要です。`);
    }
  }
  // 入場時の写しも返還済みにし、全滅で旧能力が復活したり二重返還されたりしないようにする。
  // 戦闘中の能力値は毎回 game.party から算出されるため、行動順や進行の記録は変えない。
  if (run?.snapshot && run.snapshot !== game) normalizeGame(data, run.snapshot, null, { expandParty: false, worldMigration: false });
  if (!data.currentBattleOnly && run?.individualWeaponRules===true && usesIndividualEquipment(data,AFFIX_V2)) {
    for(const m of game.party??[])m.individualWeaponRules=true;
  }
  if (!run && worldMigration) {
    if (!data.currentBattleOnly) {
      if (usesAffixV2(data)) game.affixRulesGeneration=AFFIX_V2;
      const useIndividual=usesIndividualEquipment(data);
      const useDex=data.combatRulebook?.activeGeneration===DEX_COMBAT;
      if(useIndividual)game.individualWeaponRules=true;
      if(useDex)game.combatRulesGeneration=DEX_COMBAT;
      if (activeHealingGeneration(data)) game.healingRulesGeneration = activeHealingGeneration(data);
      // Adopt only at town. Losing an old category MP bonus clamps the current
      // amount before the common town recovery at the end of normalization.
      for(const m of game.party??[]){
        const changed=(useDex && m.combatRulesGeneration!==DEX_COMBAT)||
          (useIndividual && m.individualWeaponRules!==true);
        if(useDex)m.combatRulesGeneration=DEX_COMBAT;
        if(useIndividual)m.individualWeaponRules=true;
        if(!changed)continue;
        if(Number.isFinite(m.hp))m.hp=Math.min(m.hp,maxHp(data,m));
        if(Number.isFinite(m.mp))m.mp=Math.min(m.mp,maxMp(data,m));
      }
    }
    ensureWorldJourney(data, game);
  }
  if (!run && weightMigration && needsPublicEquipment(game, data)) {
    game.introEquipmentTrial = INTRO_EQUIPMENT_V1;
    game.introEquipmentTrialMaxStar = data.introEquipmentTrial.maxStar;
    game.cloakAccessoryTrial = INTRO_EQUIPMENT_V1;
  }
  if (!data.currentBattleOnly) syncWeightGeneration(data, game, run, { town: !run && weightMigration });
  if (!data.currentEquipmentOnly) migrateRecipeProgress(data, game);
  // 遠征の復元用スナップショットは町の現在値ではない。
  if (worldMigration) recoverTownParty(data, game, run);
  return game;
}

// Town adoption is atomic: on quota, backup or competing-session failure the
// original in-memory and persisted equipment remain playable with the old rules.
export function normalizeSessionGame(data, session) {
  // Reject unsupported current-release shapes before any write or mutation,
  // including the atomic equipment-generation adoption path.
  if (session.game && data.currentBattleOnly) {
    try { assertGameProgress(data, session.game, session.run); }
    catch (error) {
      session.blockProgressSave(error);
      throw error;
    }
    if (data.fixedEquipmentPublicRelease) {
      session.store.validateProgress = (game, run) => assertPublicSave(data, game, run);
      session.magicStoneWeaponKind = weapon => gearDef(data,weapon).kind;
    }
  }
  if (!session.run && session.game && !session.readOnly && ((data.balance.equipment_weight?.enabled === true
        && session.game.equipmentWeightGeneration !== WEIGHT_C) || needsPublicEquipment(session.game, data))) {
    session.transactTown(game => {
      try { return normalizeGame(data, game); }
      catch (error) {
        if (data.currentBattleOnly) session.blockProgressSave(error);
        throw error;
      }
    });
    return session.game;
  }
  // A structurally readable save can still contain invalid nested state.
  // Normalize the live game and its expedition snapshot together, on a copy.
  // If any later validation/normalization throws, do not let pagehide or
  // visibilitychange persist a partly modified original.
  if (data.currentBattleOnly && session.game) {
    try {
      const pending = structuredClone(session.state);
      normalizeGame(data, pending.game, pending.run);
      if(!pending.run && !session.readOnly && data.fixedEquipmentPublicRelease) {
        returnRetiredLures(pending.game,session.magicStoneWeaponKind);
      }
      session.state = pending;
      return session.game;
    } catch (error) {
      session.blockProgressSave(error);
      throw error;
    }
  }
  return normalizeGame(data, session.game, session.run);
}

/** 町にいる旧4〜5人のセーブだけに仲間を補い、既存キャラと所持品を維持する。 */
function expandLegacyParty(data, game) {
  if (!Array.isArray(game.party) || game.party.length < 4 || game.party.length >= PARTY_SIZE) return;
  const levels = game.party.map((member) => member.lv).filter((lv) => Number.isInteger(lv) && lv > 0);
  const level = Math.min(levelCap(data), levels.length ? Math.min(...levels) : 1);
  const gear = [...(game.storage.gear ?? []), ...game.party.flatMap((member) => Object.values(member.equip ?? {}))];
  game.nextUid = Math.max(1, Number(game.nextUid) || 1,
    ...gear.map((item) => Number.isSafeInteger(item?.uid) ? item.uid + 1 : 1));
  const recruits = {
    4: { name: 'エルシア', job: 'hunter', icon: 'human_06' },
    5: { name: 'オーウェン', job: 'black_mage', icon: 'human_03' },
  };
  const ids = new Set(game.party.map((member) => member.id));
  const canAct = partyCanAct(game);
  const added = [];
  while (game.party.length < PARTY_SIZE) {
    const index = game.party.length;
    const member = createMember(data, game, recruits[index], index);
    if (data.currentBattleOnly) Object.assign(member, CURRENT_MEMBER_RULES);
    let idIndex = index + 1;
    while (ids.has(`m${idIndex}`)) idIndex += 1;
    member.id = `m${idIndex}`;
    ids.add(member.id);
    member.lv = level;
    member.room = null;
    if (data.basicJobRules) {
      if (!data.currentSkillCatalogOnly) {
        member.jobMasterVersion = JOB_MASTER_VERSION;
        member.skillGrowthVersion=2;
      }
      member.ultimateGauge = 0;
    }
    if (data.currentSkillCatalogOnly) cleanRetiredJobSkillFields(data, member);
    member.hp = canAct ? maxHp(data, member) : 0;
    member.mp = maxMp(data, member);
    member.masteredJobs = [];
    game.party.push(member);
    added.push(member.name);
  }
  game.notices.push(`${added.join('・')}が加入し、パーティーが${PARTY_SIZE}人になりました。加入時のレベルは仲間の最低レベル（Lv${level}）です。`);
}

// 旧世代専用の記録・IDだけを除く。現行の習得・AP・熟練実績は維持する。
function cleanRetiredJobSkillFields(data, member) {
  for (const key of ['legacyJobHistory', 'jobMasterMigration', 'jobMasterVersion', 'skillGrowthVersion',
    'skillGrowthRefund', 'skillAcquisitionVersion', 'retiredManaAfterglow', 'warriorSkillVersion']) delete member[key];
  member.learned = (member.learned ?? []).filter(id => data.skills.has(id));
  for (const key of ['visitedJobs', 'masteredJobs']) {
    if (Array.isArray(member[key])) member[key] = member[key].filter(id => data.jobsById.has(id));
  }
}

/** 二刀流追加前のジョブマスター達成を一度だけ記録する。能力ボーナスや技能は付与しない。 */
function preservePreDualWieldMasters(data, game) {
  if (game.contentUpdates?.dualWield || !data.skills) return;
  const jobs = new Set([...data.skills.values()].filter(skill => skill.effect?.dual_wield_types).map(skill => skill.job));
  for (const member of game.party ?? []) {
    const mastered = new Set(member.masteredJobs ?? []);
    for (const job of jobs) {
      const previous = jobSkills(data, job).filter(skill => !skill.effect?.dual_wield_types && !skill.effect?.optional_mastery);
      if (previous.length && previous.every(skill => isLearned(member, skill))) mastered.add(job);
    }
    member.masteredJobs = [...mastered];
  }
  game.contentUpdates ??= {};
  game.contentUpdates.dualWield = true;
}

function preserveMasteredJobs(data, game) {
  if (game.contentUpdates?.build36) return;
  const addedIds = data.balance?.content_updates?.build36_skills;
  if (!data.skills || !addedIds?.length) return;
  const added = new Set(addedIds);
  const oldJobs = new Map((data.jobs ?? []).map((job) => job.id)
    .map((jobId) => [jobId, jobSkills(data, jobId).filter((skill) => !added.has(skill.id))]));
  for (const member of game.party ?? []) {
    const mastered = new Set(member.masteredJobs ?? []);
    for (const [jobId, skills] of oldJobs) {
      if (skills.length && skills.every((skill) => isLearned(member, skill))) mastered.add(jobId);
    }
    member.masteredJobs = [...mastered];
  }
  game.contentUpdates ??= {};
  game.contentUpdates.build36 = true;
}

/** 廃止済みの記録だけを除去する。スナップショットにも同じ処理を適用。 */
function cleanRetiredEquipmentFields(game) {
  for (const key of ['runeEffects','runeRetirement','equipmentTransition','introRecipeGeneration','pendingRecipeUnlocks']) delete game[key];
  if (game.facilities) delete game.facilities.equipment_shop;
  if (game.catalog) delete game.catalog.recipeProgress;
  const members = new Set();
  for (const member of game.party ?? []) {
    for (const key of ['runes','runeSlots','runeMods']) {
      if (Object.hasOwn(member,key)) members.add(member);
      delete member[key];
    }
  }
  return members;
}

/**
 * 旧ルーンの装備データを廃止し、記録から確定できる枠の解放費用だけを一度返す。
 * 刻み直しの回数・支払額は旧セーブにないため推測しない。
 * kokuinSlots は新規購入に使わず、旧セーブの返還にだけ残している。
 */
function retireRuneBonuses(data, game) {
  const members = (game.party ?? []).filter((m) => ['runes', 'runeSlots', 'runeMods'].some((key) => Object.hasOwn(m, key)));
  const changed = new Set(members);
  if (!members.length && !Object.hasOwn(game, 'runeEffects')) return changed;

  if (game.runeRetirement?.version !== 1) {
    let gold = 0;
    const materials = {};
    for (const m of members) {
      const slots = Number(m.runeSlots);
      if (!Number.isSafeInteger(slots) || slots < 1) continue;
      for (const entry of data.kokuinSlots ?? []) {
        const slot = Number(entry.slot);
        if (!Number.isSafeInteger(slot) || slot < 1 || slot > slots) continue;
        const cost = Number(entry.gold);
        if (Number.isFinite(cost) && cost > 0) gold += cost;
        for (const { id, count } of parseAmounts(entry.materials)) {
          if (Number.isFinite(count) && count > 0) materials[id] = (materials[id] ?? 0) + count;
        }
      }
    }
    game.gold = (game.gold ?? 0) + gold;
    for (const [id, count] of Object.entries(materials)) {
      game.storage.materials[id] = (game.storage.materials[id] ?? 0) + count;
    }
    // 返還の記録も保存し、読み込みや全滅による再実行で重複させない。
    game.runeRetirement = { version: 1, gold, materials };
    if (gold || Object.keys(materials).length) {
      const parts = [gold ? `${gold} G` : '', Object.keys(materials).length ? '解放に使った素材' : ''].filter(Boolean);
      game.notices.push(`ルーンストーンの能力補正を廃止し、刻印枠の費用 ${parts.join('・')} を返還しました。`);
    }
  }
  delete game.runeEffects;
  for (const m of members) {
    delete m.runes;
    delete m.runeSlots;
    delete m.runeMods;
  }
  return changed;
}

function alignCraftedEffects(data, gear) {
  if (!gear?.crafted) return;
  // 個別装備へ移行中の既決定値は旧銘柄・世代のまま保持する。
  if ((activeHandsGeneration(data) || activeAffixGeneration(data)) && gear.affixes && typeof gear.affixes === 'object') return;
  const def = data.equipment?.get(gear.id);
  if (!def?.recipeId || def.unique || gear.affixOrigins) return;
  // 旧セーブの未移行制作品だけ補正する。新仕様の抽選結果は保持する。
  gear.affixes = { ...(def.fixedEffects ?? {}) };
}
