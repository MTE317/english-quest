import { initializeItemCarry, validateCarrySelection } from './item-carry.js?v=item-carry-2';
import {specialRewardEnemies} from './enemy-redesign-special.js?v=monster-disclosure-1';
import {LEVEL_RELATIVE_PLAYTEST_REVISION,applyLevelRelativePlaytestBalance,applyLevelRelativeFieldPlaytestBalance,applyLevelRelativeStar1PlaytestBalance} from './level-relative-playtest-balance.js?v=level-relative-playtest-5-star1-1';
import {applyEnemyBehaviors} from './enemy-redesign-runtime.js?v=enemy-redesign-runtime-3';
import {applyFormationChanges,limitGateAttacks} from './enemy-profile-v1.js';
import { magicCoreId, rollMagicBountyCore } from './magic-stone-economy.js?v=magic-stone-economy-2';
import { recordMagicStoneRecipeReturn } from './magic-stone-unlocks.js';
import { fixedEquipmentRun, assertFixedParty, fixedSiteForNode, legacyFixedSiteForNode, hasGroupDropRevision, assertFixedRewardRng } from './fixed-equipment-acquisition.js?v=loot-search-1';
import { materialAActive, jewelMultiplier, rollClearMaterialA, validFirstMaterialChoice } from './material-economy-a.js?v=magic-stone-economy-2';
import { materialCleanupActive } from "./material-cleanup.js?v=loot-search-1";
import { stoneV3Active, rollClearStones, STONE_V3 } from './adventure-stones-v3.js';
import { activeDungeonLootGeneration } from './dungeon-loot-profile.js';
import { queueArenaUnlockNotice } from './arena-jobs.js?v=inheritance-gates-2';
import { addRareEncounter, rareSpeciesEnabled } from './rare-species.js';
import { dropRefreshRole } from './drop-refresh.js?v=collection-xp-d-1';
import {activeEnemyConceptRevision} from './enemy-concepts.js';
import { pinEnemyActionCounts } from './enemy-action-order.js';
import { selectAlchemyExpedition, applyAlchemyExpedition, rewardForAlchemyRun, encounterForAlchemyRun, departureIncenseExclusive, alchemyApplies, combatIncenseEffect, incenseExclusive, COMBAT_INCENSE_SLOTS } from './alchemy-v2.js?v=step9-save-1';
import { starStoneId } from './workshop-materials.js?v=step9-debug-cleanup-1';
import {pinEnemyStatPreview, pinEnemyStatsForSite} from './encounter-stat-preview.js?v=enemy-redesign-runtime-3';
import { STAR1_ENCOUNTER_REVISION } from './world-star1-encounters.js?v=enemy-redesign-runtime-3';
import {horizonAllowance} from './horizon-skill-refresh.js?v=collection-xp-d-1';
import { assertExpeditionWeight } from './equipment-weight.js?v=gear12-1';
import { activeOnHitStacking } from './on-hit-status.js?v=status-after-mnd-1';
import { NAMED_DROP_GENERATION } from './drop-refresh-named.js?v=gear12-1';
import { recoverTownParty } from './town-recovery.js?v=collection-xp-d-1';
import { MND_AFFIX_GENERATION, ON_HIT_AFFIX_GENERATION, randomMndActive, randomOnHitActive } from './affix-rulebook-v2.js?v=alchemy-loot-1';
import { AFFIX_DESIGN_V4, affixV4Active, AFFIX_V4_GROUP_NAMES } from './affix-design-v4.js';
import { adventureContextV4, quoteAdventureEffectsV4, commitAdventurePaymentV4, retainAdventurePaymentV4,
  adventureEffectV4, isAdventureCombatV4, adventureCombatEntryV4, adventureCombatBuffsV4,
  ADVENTURE_SLOTS_V4 } from './adventure-effects-v4.js?v=collection-xp-d-1';
import { RARITY_FIRST, rarityFirstActive } from './rarity-first.js?v=ultimate-rarity-2';
import { crystalDropSnapshot } from './rarity-items.js?v=affix-transfer-1';
import { selectDropIncense, applyDropIncense } from './drop-refresh-incense.js?v=step9-save-1';
import { manaMaterialId } from './drop-refresh-materials.js?v=loot-search-1';
import { affixBattleV2, cappedEquipmentRate, equipmentRate } from './affix-combat-v2.js?v=collection-xp-d-1';
import { usesMonsterMaterialDrops } from './monster-material-drops.js?v=step9-debug-cleanup-1';
import { usesMap1Loot } from './map1-crafting.js?v=step9-debug-cleanup-1';
import { regionalEssenceDrop, usesRegionalEssenceLoot } from './regional-crafting.js?v=gear12-1';
import { activeRewardProfile } from './monster-rewards.js?v=step9-debug-cleanup-1';
import { stoneArrival, worldNode, ensureWorldJourney, worldEntries, knownWorldDungeons, exitChoices, revealWorldExits, gainWarpShard, worldDataForRun } from './world-journey.js?v=enemy-redesign-runtime-3';
import { discoverAfterClear } from './world-discovery.js?v=exploration-3';
import { explorationBonus } from './guild-habitat-rewards.js?v=collection-xp-d-1';
import { gainAp } from './ap.js?v=step9-save-1';
import { roundGold } from './gold.js?v=skill-growth-2';
// ダンジョンの遠征：行き先・階層・戦利品・帰還を扱う。遠征の進み具合は session.run に保存する。
//
// run.state
//   'ready'        … 次の戦闘の前
//   'loot'         … 拾ったものがバックパックに入りきらない（入れ替えるかあきらめるかを選ぶ）
//   'return_point' … 帰還ポイント（帰るか先へ進むかを選ぶ）
//   'cleared'      … 最終戦を終えた（現行は発見結果と帰還）
import { createBattle, finishBattle, battleRewards, curedBy, INCENSE_EFFECTS } from './battle.js?v=collection-xp-d-1';
import { recordMonsterDefeats } from './monster-knowledge.js?v=enemy-redesign-runtime-1';
import { migrateRecipeProgress, queueRecipeUnlockNotice, recordRecipeArrival, recordRecipeVictory } from './recipe-unlocks.js?v=loot-search-1';
import { applyEnemyTacticsForRun, currentEnemyTacticsRevision } from './enemy-tactics-rollout.js?v=season-calendar-1';
import { formationKey } from './encounter-shared.js?v=exploration-3';
import { makeEncounter, floorRow, planBounty, planWorldBounty, makeWorldBountyOffer, bountyProbability } from './encounter.js?v=collection-xp-d-1';
import { rollBattleLoot, addToBackpack, swapIntoBackpack, unloadBackpack } from './loot.js?v=collection-xp-d-1';
import { gainXp, maxHp, maxMp, partyCanAct } from './character.js?v=collection-xp-d-1';
import { calendarOf } from './town.js?v=collection-xp-d-1';
import { discoverJobs, recordStoredMaterials } from './temple.js?v=town-recovery-1';
import { memberMods } from './growth.js?v=collection-xp-d-1';
import { planExploration, resolveExploration, commitExploration, explorationEntryAllowed } from './exploration.js?v=collection-xp-d-1';
import { isTrialDungeonUnlocked, TRIAL_DUNGEON_IDS } from './world-map.js?v=canyon-public-1';
import { recordExpeditionBossXpWins, usesLevelBasedExpeditionXp, collectionExpeditionXpRate } from './expedition-experience.js?v=collection-xp-d-1';

/** 乱数の種から 0〜1 の乱数を返す関数（状態は obj[key] に入れて保存できる） */
export function seededRng(obj, key = 'rng') {
  return () => {
    obj[key] = (Math.imul(obj[key] >>> 0, 1664525) + 1013904223) >>> 0;
    return obj[key] / 4294967296;
  };
}

/** 公開対象の地域だけを公開。ランクではなく踏破によって新しい冒険先を発見する。 */
export function allowedDungeons(data, game) {
  if (data.worldRoutes && game.worldJourney) return knownWorldDungeons(data, game);
  if (data.currentWorldOnly) return []; // 旧試遊ダンジョンを公開しない。
  return [...data.dungeons.values()]
    .filter((dungeon) => isTrialDungeonUnlocked(game, dungeon.id)
      && explorationEntryAllowed(data.balance.dungeon?.exploration, game, dungeon.id))
    .sort((a, b) => a.rank - b.rank);
}

export function expeditionFee(data, dungeon) {
  if (worldNode(data, dungeon.id)) return data.worldRoutes.expeditionFee;
  const config = data.balance.dungeon ?? {};
  if ((config.free_expeditions ?? []).includes(dungeon.id)) return 0;
  return roundGold(data, data.economy.get(dungeon.rank).run_income * dungeon.incomeMul * (config.expedition_fee_rate ?? 0));
}

/** 遠征の行き先にかかわらず、出題できる教材を選べる。 */
export function allowedStones(lex) {
  return (lex.allStones ?? lex.stones).filter((stone) => lex.wordsByStone.get(stone.id)?.length > 0);
}

/**
 * 遠征を始める：入る前の状態を写してから、日数を使う
 * @param quizState QuestionPicker の toState()（出題の状態）
 */
export function startRun(data, session, { dungeonId, stoneId, quizState, seed, bountyLure = false, worldStoneId, dropIncenseId, alchemySelection, resistanceIncense, incenseSelection, adventureSelection, adventureQuote, adventureQuoteOptions, itemCarrySelection }) {
  if(fixedEquipmentRun(session.game)){assertFixedParty(data,session.game);if(!publicDiscoveryExpedition(data)||!worldNode(data,dungeonId))throw Error('固定装備の遠征対象外です。');}
  if(publicDiscoveryExpedition(data)&&!worldNode(data,dungeonId))throw Error('この冒険先はまだ発見していません。');
  assertExpeditionWeight(data, session.game, session.run);
  if(publicDiscoveryExpedition(data)&&itemCarrySelection!==undefined)
    validateCarrySelection(data,session.game.items,itemCarrySelection);
  recoverTownParty(data, session.game, session.run);
  if (worldNode(data, dungeonId)) return startWorldRun(data, session, { dungeonId, stoneId, quizState, seed, worldStoneId, bountyLure, dropIncenseId, alchemySelection, resistanceIncense, incenseSelection, adventureSelection, adventureQuote, adventureQuoteOptions, itemCarrySelection });
  if (!partyCanAct(session.game)) throw new Error('出発できる仲間がいません。');
  const dg = data.dungeons.get(dungeonId);
  if (!dg) throw new Error(`ダンジョン ${dungeonId} がない`);
  if (!allowedDungeons(data, session.game).includes(dg)) throw new Error('この冒険先はまだ発見していません。');
  const fee = expeditionFee(data, dg);
  if (session.game.gold < fee) throw new Error(`遠征費 ${fee} G が必要です。`);
  if (bountyLure && !(session.game.items.bounty_lure > 0)) throw new Error('おびき寄せ香を持っていません。');
  if (adventureSelection?.length || adventureQuote || dropIncenseId || alchemySelection || incenseSelection) throw new Error('この遠征では探索香を使用できません。');
  session.enterDungeon({ dungeonId, stoneId, onHitStackingGeneration:activeOnHitStacking(data) }, (run, game) => {
    pinEnemyActionCounts(data,run);
    run.overlevelDungeonXpRates = data.balance.rewards.overlevel_dungeon_xp?.slice();
    const horizonBudget=horizonAllowance(data,game); if(horizonBudget)run.horizonMpBudget=horizonBudget;
    game.gold -= fee; // 全滅時は支払い前のスナップショットに戻る。
    run.expeditionFee = fee;
    if (bountyLure) {
      game.items.bounty_lure -= 1;
      if (!game.items.bounty_lure) delete game.items.bounty_lure;
    }
    run.layoutVersion = data.balance.dungeon?.layout_version ?? 2;
    run.route = data.dungeonFloors.filter((row) => row.dungeonId === dungeonId)
      .sort((a, b) => a.floor - b.floor).map((row) => ({ ...row }));
    run.introRouteVersion = 1;
    if (dungeonId === 'howling_canyon') run.canyonRouteVersion = 1;
    const escorts = data.balance.dungeon?.new_route_boss_escorts?.[dungeonId];
    if (Number.isInteger(escorts)) for (const row of run.route) row.bossEscorts = escorts;
    if (TRIAL_DUNGEON_IDS.includes(dungeonId)) {
      for (const row of run.route) row.returnPointAfter = false;
    }
    const intro = data.balance.dungeon?.intro_routes?.[dungeonId];
    if (intro) for (const row of run.route) row.introEncounter = structuredClone(intro);
    // Keep exploration draws independent of battle, bounty and battle-loot draws.
    const explorationRng = seededRng({ rng: Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) });
    run.explorationPlan = planExploration(data.balance.dungeon?.exploration, dungeonId, run.route, explorationRng);
    run.battleIndex = 0;
    run.state = 'ready';
    run.backpack = { gear: [], materials: {} };
    run.earned = { gold: 0, xp: 0 };
    run.pendingLoot = [];
    run.quiz = quizState;
    run.rng = seed >>> 0;
    game.day += dg.days;
    run.bounty = intro ? null : planBounty(data, game, dungeonId, seededRng(run), { lure: bountyLure });
  });
}

/** 次のダンジョンに入る。遠征全体の持ち物・戦利品・教材の進捗は引き継ぐ。 */
export function canUseWorldBountyLure(node, run) {
  if (!node) return false;
  return !node.bounties || node.bounties.some(b=>!run?.presentedBounties?.includes(b.id));
}

function validateWorldBountyLure(game, node, run, enabled) {
  if (!enabled) return;
  if(run?.affixDesignVersion===AFFIX_DESIGN_V4||run?.alchemySlots||run?.alchemyEncounter)throw Error('この遠征中に遭遇調整の香を追加できません');
  if (!canUseWorldBountyLure(node,run)) throw new Error('この入場では賞金首を抽選できません。');
  if (!(game.items.bounty_lure>0)) throw new Error('おびき寄せ香を持っていません。');
}

const publicDiscoveryExpedition = data => data.currentBattleOnly && data.worldDiscovery && materialAActive(data);

const usesDropRefreshRewards = (data, dungeonId) => data.balance.loot_refresh?.active === true
  && data.worldRoutes?.nodes.some(node => node.id === dungeonId);

function enterWorldNode(data, game, run, node, { bountyLure = false } = {}) {
  pinEnemyStatsForSite(data, run, node);
  const current=publicDiscoveryExpedition(data);
  if(!current&&run.affixDesignVersion===AFFIX_DESIGN_V4&&run.adventureSiteV4!==node.id){
    run.adventureSiteV4=node.id;
    run.adventureEffectsV4=[];
    delete run.stoneFirstClear;
    run.adventureLockedSlotsV4=[];
    for(const [slot,x] of Object.entries(run.incense??{}))
      if(!incenseMatchesStar(x,node.rank))delete run.incense[slot];
  }
  if(materialAActive(data))run.jewelDropMultiplier=jewelMultiplier(data,game,node.rank);
  if(fixedEquipmentRun(run)){
    const previous=run.fixedEquipmentDropSite;
    if (previous && !hasGroupDropRevision(previous.revision)) {
      const site = legacyFixedSiteForNode(data.fixedEquipmentCatalog,node.rank,node.id,run.equipmentFocus);
      site.revision = previous.revision;
      run.fixedEquipmentDropSite = site;
    } else {
      run.fixedEquipmentDropSite = fixedSiteForNode(node.rank,node.id);
      if(previous) run.fixedEquipmentDropSite.revision = previous.revision;
    }
  }
  run.dungeonId = node.id;
  run.floor = 1;
  run.battleIndex = 0;
  run.route = data.dungeonFloors.filter(row => row.dungeonId === node.id).map(row => ({ ...row }));
  if(run.enemyProfileRevision===1) run.route.forEach(applyFormationChanges);
  run.state = 'ready';
  run.cleared = false;
  run.bossDefeated = false;
  if(!current){
    run.explorationPlan = [];
    run.explorationNotices = [];
  }
  run.worldVisit = (run.worldVisit ?? 0) + 1;
  delete run.bounty;
  delete run.bountyEncounter;
  delete run.warpShardGained;
  delete run.bossEncounter;
  delete run.retryFormation;
  delete run.worldSurvey;
  delete run.worldEntryNotice;
  // 公開MAP1の香は対象地点への入場1回のみ。旧遠征は元の遠征全体ルールを保持。
  if (!current && node.bounties && bountyLure) {
    game.items.bounty_lure -= 1;
    if (!game.items.bounty_lure) delete game.items.bounty_lure;
  }
  const bountyIncense=current?null:encounterForAlchemyRun(run,'bounty');
  const newLure=bountyIncense&&!bountyIncense.used&&alchemyApplies(bountyIncense,node.rank);
  const v4Lure=adventureEffectV4(run,node.id,'bounty');
  if(newLure)bountyIncense.used=true;
  const lure=v4Lure?70:newLure?bountyIncense.value:Boolean(node.bounties ? bountyLure : run.bountyLure);
  const planSeed=run.rng;
  const bounty=planWorldBounty(data,game,node,seededRng(run),{lure,presented:run.presentedBounties,target:v4Lure?.target});
  if (bounty) run.bounty=bounty.optional ? {...bounty,visit:run.worldVisit,escortRuleVersion:'local-section-season-v1',
    chance:bountyProbability(data,game,node.id,false,lure,data.worldRoutes.bountyChance),lure,seed:planSeed,state:'planned'} : bounty;
  const map = ensureWorldJourney(data, game);
  if (!map.visited.includes(node.key)) map.visited.push(node.key);
  if (!map.seen.includes(node.key)) map.seen.push(node.key);
  if(!current)recordRecipeArrival(data, game, node.id);
}

// Snapshot the route experiment at departure, like loot generations. Old
// saves (including a pending boss retry) never use the new rule mid-run.
function snapshotForestGateApproach(data) {
  const rule=data.balance?.forest_gate_approach;
  if (!data.worldEnemyRedesign || rule?.enabled!==true || rule.revision!==1) return {};
  if (!data.worldRoutes.nodes.some(n=>n.id===rule.site&&n.rank===3)
    || !data.monsters.get(rule.enemy)?.skillProfile?.skills.some(a=>a.basic&&a.kind==='attack')
    || !Array.isArray(rule.experienceSites) || !rule.experienceSites.length
    || rule.experienceSites.some(id=>!data.worldRoutes.nodes.some(n=>n.id===id&&n.rank===2))
    || !Number.isFinite(rule.experienceMultiplier) || rule.experienceMultiplier<=1 || rule.experienceMultiplier>2)
    throw new Error('森王の門への育成経路の調整設定が不正です。');
  return {forestGateApproach:{revision:rule.revision,site:rule.site,enemy:rule.enemy,
    experienceSites:[...rule.experienceSites],experienceMultiplier:rule.experienceMultiplier}};
}

// The selected scope is captured on departure, not retroactively applied to saved expeditions.
function snapshotThundercrestBasicScope(data) {
  const rule=data.balance?.thundercrest_basic_scope;
  if (!data.worldEnemyRedesign||rule?.enabled!==true||rule.revision!==1) return {};
  if (!data.worldRoutes.nodes.some(n=>n.id===rule.site&&n.rank===5&&n.bossId===rule.enemy)
      || !data.monsters.get(rule.enemy)?.skillProfile?.skills.some(s=>s.basic&&s.kind==='attack')
      || ![1,2].includes(rule.targets)) throw new Error('雷鳴の稜線の通常攻撃設定が不正です。');
  return {thundercrestBasicScope:{revision:rule.revision,site:rule.site,enemy:rule.enemy,targets:rule.targets}};
}

// A pending expedition keeps the original midboss even after upgrading.
function snapshotOrionBasicScope(data) {
  const rule=data.balance?.orion_basic_scope;
  if (!data.worldEnemyRedesign||rule?.enabled!==true||rule.revision!==1) return {};
  const node=data.worldRoutes.nodes.find(n=>n.id===rule.site&&n.rank===6);
  if (!Number.isInteger(rule.floor)||rule.floor<1||node?.fixedBattles?.[rule.floor]?.boss!==rule.enemy
      || !data.monsters.get(rule.enemy)?.skillProfile?.skills.some(s=>s.basic&&s.kind==='attack')
      || ![1,2].includes(rule.targets)) throw new Error('天蓋の祭壇の通常攻撃設定が不正です。');
  return {orionBasicScope:{revision:rule.revision,site:rule.site,enemy:rule.enemy,floor:rule.floor,targets:rule.targets}};
}

// Preserve the decision at departure, including travel into another site.
// Never retrofit these conditions into an ongoing run or a pending retry.
function snapshotLateBossBasicScopes(data) {
  const rule=data.balance?.late_boss_basic_scopes;
  if (!data.worldEnemyRedesign || rule?.enabled!==true || rule.revision!==1) return {};
  const occupied=new Set();
  if (!Array.isArray(rule.encounters)||!rule.encounters.length) throw new Error('終盤ボスの通常攻撃設定が不正です。');
  const encounters=rule.encounters.map(row=>{
    const {site,rank,floor,enemy,targets}=row??{};
    const node=data.worldRoutes.nodes.find(n=>n.id===site&&n.rank===rank);
    const key=site+':'+floor;
    if (!Number.isInteger(floor)||floor<1||node?.fixedBattles?.[floor]?.boss!==enemy
        || !data.monsters.get(enemy)?.skillProfile?.skills.some(s=>s.basic&&s.kind==='attack')
        || ![1,2].includes(targets)||occupied.has(key))
      throw new Error('終盤ボスの通常攻撃設定が不正です。');
    occupied.add(key);
    return {site,floor,enemy,targets};
  });
  return {lateBossBasicScopes:{revision:rule.revision,encounters}};
}

// The benchmark uses the same departure rules and boss overrides as live battles.
export function activeWorldEnemyCombatRules(data) {
  return {
    ...(['world-enemy-v2', STAR1_ENCOUNTER_REVISION, 'world-enemy-v4'].includes(data.worldRoutes.encounterRevision) ? {enemyTacticsRevision:currentEnemyTacticsRevision} : {}),
    ...(data.seasonCalendarRetired ? {worldEncounterRevision:data.worldRoutes.encounterRevision} : {}),
    enemyConceptRevision: activeEnemyConceptRevision(data),
    ...(data.currentBattleOnly&&data.fixedEquipmentPublicRelease?{levelRelativePlaytestRevision:LEVEL_RELATIVE_PLAYTEST_REVISION}:{}),
    ...snapshotForestGateApproach(data), ...snapshotThundercrestBasicScope(data),
    ...snapshotOrionBasicScope(data), ...snapshotLateBossBasicScopes(data),
  };
}

export function applyScopedBossBasicAttacks(run,enemies) {
  const approach=run.forestGateApproach?.revision===1 ? run.forestGateApproach : null;
  if (approach?.site===run.dungeonId) {
    for (const enemy of enemies) {
      if (enemy.monsterId!==approach.enemy || !enemy.boss || enemy.bounty || !enemy.skillProfile) continue;
      enemy.skillProfile.skills=enemy.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:1}:s);
    }
  }
  const orion=run.orionBasicScope;
  const scope=orion?.revision===1&&orion.site===run.dungeonId&&orion.floor===run.floor
    ? orion : run.thundercrestBasicScope;
  const late=run.lateBossBasicScopes;
  const lateScope=late?.revision===1&&Array.isArray(late.encounters)
    ? late.encounters.find(x=>x?.site===run.dungeonId&&x.floor===run.floor) : null;
  for (const active of [scope?.revision===1 ? scope : null,lateScope]) {
    if (!active||active.site!==run.dungeonId||![1,2].includes(active.targets)) continue;
    for (const enemy of enemies) {
      if (enemy.monsterId!==active.enemy||!enemy.boss||enemy.bounty||!enemy.skillProfile) continue;
      enemy.skillProfile.skills=enemy.skillProfile.skills.map(s=>s.basic&&s.kind==='attack'?{...s,targets:active.targets}:s);
    }
  }
  if(run.enemyProfileRevision===1) limitGateAttacks(run,enemies);
  return approach;
}


// Validate all choices before entering the save transaction or consuming anything.
export function selectSharedIncense(data,game,node,plan={}){
  const entries={},counts={},exclusive=new Set();
  for(const [key,selection] of Object.entries(plan)){
    if(!selection)continue;
    if(!COMBAT_INCENSE_SLOTS.includes(key))throw Error('お香は全カテゴリ共通で3枠までです。');
    const {id,target}=selection,item=data.items.get(id),family=item?.alchemyV2?.slot;
    if(!['combat','reward','encounter'].includes(family))throw Error('使用できないお香です。');
    if((counts[id]=(counts[id]??0)+1)>(game.items[id]??0))throw Error('お香の在庫が不足しています。');
    if(!alchemyApplies(item.alchemyV2,node.rank))throw Error('この地点では効果のない★帯のお香です。');
    let effect,group;
    if(family==='combat'){
      effect=incenseChoice(data,item,target,node.rank);
      group=incenseExclusive(effect);
    }else{
      const selected=selectAlchemyExpedition(data,game,family==='reward'
        ? {rewardId:id,searchTarget:target} : {encounterId:id},node.rank);
      effect=selected.search??selected.reward??selected.encounter;
      group=departureIncenseExclusive(item);
      if(effect.key==='bounty'&&!canUseWorldBountyLure(node))throw Error('対象の賞金首がいません');
    }
    if(exclusive.has(group))throw Error('同じ効果または攻勢の香は重複できません。');
    exclusive.add(group);entries[key]={id,target,family,effect};
  }
  return entries;
}
// Older callers still use the separate arguments; new departures obey the same three-slot cap.
function sharedPlanFromLegacy(alchemy,guards){
  const plan={};
  for(const [key,selection] of Object.entries(guards??{})){
    if(selection)plan[key]=typeof selection==='string'?{id:selection}:selection;
  }
  for(const [id,target] of [[alchemy?.rewardId,alchemy?.searchTarget],[alchemy?.encounterId,undefined]]){
    if(!id)continue;
    const key=COMBAT_INCENSE_SLOTS.find(k=>!plan[k]);
    if(!key)throw Error('お香は全カテゴリ共通で3枠までです。');
    plan[key]={id,target};
  }
  return plan;
}

// Historical departure profiles still exercise the full incense contract; the
// public V4 material payment path never prepares these removed consumables.
function prepareLegacyDeparture(data,session,node,{bountyLure,dropIncenseId,alchemySelection,resistanceIncense,incenseSelection}){
  validateWorldBountyLure(session.game,node,null,bountyLure);
  if (alchemySelection && (dropIncenseId || bountyLure)) throw Error('新旧の香を同時に使えません');
  if(incenseSelection && (alchemySelection||resistanceIncense||dropIncenseId||bountyLure))throw Error('新旧の香を同時に使えません');
  if(data.alchemyConsolidated&&(dropIncenseId||bountyLure))throw Error('現行のお香を選択してください。');
  const shared=data.alchemyConsolidated
    ? selectSharedIncense(data,session.game,node,incenseSelection??sharedPlanFromLegacy(alchemySelection,resistanceIncense))
    : null;
  const alchemy=shared?{}:selectAlchemyExpedition(data,session.game,alchemySelection,node.rank);
  if(alchemy.encounter?.key==='bounty' && (!alchemyApplies(alchemy.encounter,node.rank)||!canUseWorldBountyLure(node,null)))throw Error('対象の賞金首がいません');
  const guards = Object.entries(shared?{}:resistanceIncense ?? {}).filter(([, selection]) => selection);
  const selectedEffects=new Set(), counts={};
  for (const [slot, selection] of guards) {
    const id=typeof selection==='string'?selection:selection.id;
    const target=typeof selection==='string'?undefined:selection.target;
    const item=data.items.get(id), family=incenseSlot(item);
    if (!family || (family==='combat'?!COMBAT_INCENSE_SLOTS.includes(slot):family!==slot)) throw Error('使用できない戦闘のお香です。');
    if ((counts[id]=(counts[id]??0)+1)>(session.game.items[id]??0)) throw Error('お香の在庫が不足しています。');
    const choice=incenseChoice(data,item,target,node.rank);
    if(family==='combat'&&selectedEffects.has(incenseExclusive(choice)))throw Error('同じ効果または攻勢の香は重複できません。');
    selectedEffects.add(incenseExclusive(choice));
  }
  const dropIncense = selectDropIncense(data, session.game, dropIncenseId);
  return {shared,alchemy,guards,dropIncense};
}

function startWorldRun(data, session, { dungeonId, stoneId, quizState, seed, worldStoneId = data.worldRoutes.startStone, bountyLure = false, dropIncenseId, alchemySelection, resistanceIncense, incenseSelection, adventureSelection, adventureQuote, adventureQuoteOptions, itemCarrySelection }) {
  if (!partyCanAct(session.game)) throw new Error('出発できる仲間がいません。');
  const v4=affixV4Active(data);
  const preflight=v4?structuredClone(session.game):session.game;
  ensureWorldJourney(data,preflight);
  const node = worldEntries(data, preflight, worldStoneId).find(n => n.id === dungeonId);
  if (!node) throw new Error('この転移石から出発できる入口ではありません');
  const fee = data.worldRoutes.expeditionFee;
  if (session.game.gold < fee) throw new Error('遠征費が足りません');
  if(!v4&&(adventureSelection?.length||adventureQuote))throw Error('冒険追加効果はまだ利用できません。');
  const selection=adventureSelection??[];
  if(v4&&(dropIncenseId||bountyLure||[alchemySelection,resistanceIncense,incenseSelection].some(x=>x&&Object.values(x).some(Boolean))))
    throw Error('旧方式のお香は使用できません。');
  const ctx=v4?adventureContextV4(data,session.game,dungeonId):null;
  // Fixed equipment has automatic imprint rewards. Any stale UI choice is ignored.
  const firstStoneChoice=fixedEquipmentRun(session.game)?undefined:adventureQuote?.firstStoneChoice;
  if(firstStoneChoice&&(!ctx?.stoneV3||ctx.cleared||(materialAActive(data)?!validFirstMaterialChoice(node.id,firstStoneChoice,{fixedEquipment:fixedEquipmentRun(session.game)}):!STONE_V3.kindsByStar[node.rank].includes(firstStoneChoice.kind)||!Object.hasOwn(STONE_V3.imprintNames,firstStoneChoice.family))))
    throw Error('初踏破報酬の指定が不正です。');
  const quote=v4?quoteAdventureEffectsV4(session.game,ctx,selection,adventureQuoteOptions):null;
  if(v4&&quote.gold+fee>session.game.gold)throw Error('遠征費と追加効果の合計ゴールドが不足しています。');
  if(v4&&selection.length&&!adventureQuote)throw Error('出発前に消費素材を確認してください。');
  // Check the exact preview before enterDungeon mutates the session.
  if(v4&&adventureQuote)commitAdventurePaymentV4(structuredClone(session.game),{},ctx,selection,adventureQuote,adventureQuoteOptions);
  const current=publicDiscoveryExpedition(data);
  const legacy=v4?null:prepareLegacyDeparture(data,session,node,{bountyLure,dropIncenseId,alchemySelection,resistanceIncense,incenseSelection});
  const {shared,alchemy,guards=[],dropIncense}=legacy??{};
  session.enterDungeon({ dungeonId, stoneId, onHitStackingGeneration:activeOnHitStacking(data) }, (run, game) => {
    if(fixedEquipmentRun(game)){
      run.fixedEquipmentSchema=game.fixedEquipmentSchema;
      if(data.craftingLootV1===true)run.craftingLootV1=true;
      if(data.bossCraftingV1===true)run.bossCraftingV1=true;
      if(data.craftingNoQualityV1===true)run.craftingNoQualityV1=true;
      run.fixedEquipmentRng=Math.imul((seed>>>0)^0xa9e2041d,0x9e3779b1)>>>0;
      run.magicStoneRewardRng=Math.imul((seed>>>0)^0x715cb9e3,0x9e3779b1)>>>0;
    }
    pinEnemyStatPreview(data,run);
    pinEnemyActionCounts(data,run);
    run.levelBasedXp = usesLevelBasedExpeditionXp(data, dungeonId);
    if (run.levelBasedXp && data.balance.rewards.level_based_xp.campaign_balance) run.campaignXpBalance = true;
    // Snapshot the full ★ table at departure; older v5 runs without it keep
    // their original XP rate until returning, including resumed battle rewards.
    if (run.levelBasedXp && data.balance.rewards.level_based_xp.collection_xp_star_rates)
      run.collectionXpStarRates = data.balance.rewards.level_based_xp.collection_xp_star_rates.slice();
    run.overlevelDungeonXpRates = data.balance.rewards.overlevel_dungeon_xp?.slice();
    const horizonBudget=horizonAllowance(data,game); if(horizonBudget)run.horizonMpBudget=horizonBudget;
    if(v4){
      run.adventureStonesV3=stoneV3Active(data);
      const effects=commitAdventurePaymentV4(game,run,adventureContextV4(data,game,dungeonId),selection,adventureQuote??quote,adventureQuoteOptions);
      run.adventureSiteV4=dungeonId;
      run.adventureEffectsV4=effects.filter(e=>!isAdventureCombatV4(e));
      if(firstStoneChoice)run.stoneFirstClear={...firstStoneChoice};
      run.adventureLockedSlotsV4=[];
      run.incense={};
      effects.forEach((e,i)=>{
        const slot=ADVENTURE_SLOTS_V4[i];
        if(isAdventureCombatV4(e))run.incense[slot]=adventureCombatEntryV4(e,node.rank,fixedEquipmentRun(run)?dungeonId:undefined);
        else run.adventureLockedSlotsV4.push(slot);
      });
    }else applyDropIncense(game, run, dropIncense);
    if(shared){
      run.alchemySlots={};
      // Lock departure-only slots before burning combat effects, irrespective of selection order.
      for(const [slot,{id,family,effect}] of Object.entries(shared)){
        if(family==='combat')continue;
        run.alchemySlots[slot]=effect;
        if(effect.category)run.dropIncense=effect;
        if(--game.items[id]<=0)delete game.items[id];
      }
      for(const [slot,{id,target,family}] of Object.entries(shared))
        if(family==='combat')burnIncense(data,run,game,id,target,slot,node.rank);
    }else if(!v4)applyAlchemyExpedition(game,run,alchemy);
    for (const [slot, choice] of guards) burnIncense(data, run, game, typeof choice==='string'?choice:choice.id, choice.target,slot,node.rank);
    // 入口とお香は出発時の一度だけ記録する。分岐や途中の焚き直しでは更新しない。
    const map=ensureWorldJourney(data,game);
    map.lastDeparture = { worldStoneId, dungeonId, ...(v4?{adventureSelection:structuredClone(selection)}:shared
      ? {slots:Object.fromEntries(Object.entries(shared).map(([k,v])=>[k,{id:v.id,target:v.target}]))}
      : {alchemy:structuredClone(alchemySelection ?? {}),resistance:Object.fromEntries(guards)}) };
    game.gold -= fee;
    if (bountyLure && !node.bounties) {
      game.items.bounty_lure -= 1;
      if (!game.items.bounty_lure) delete game.items.bounty_lure;
    }
    const ranked = rarityFirstActive(data);
    Object.assign(run, { dropRarityGeneration:ranked?RARITY_FIRST:0, worldVersion: data.worldRoutes.version, worldLayout: data.worldRoutes.layout,
      worldEncounterRevision: data.worldRoutes.encounterRevision,
      ...(rareSpeciesEnabled(data)
        ? {rareVersion:1,rareRng:Math.imul((seed>>>0)^0xa175d3b9,0x9e3779b1)>>>0} : {}),
      worldStoneId, expeditionFee: fee, ...(!current?{worldClears:{},bountyLure}:{}),
      ...(data.worldDiscovery ? {worldDiscoveryVersion:data.worldDiscovery.version,
        discoveryRng:Math.imul((seed>>>0) ^ 0x4d2c6df9, 0x9e3779b1)>>>0} : {}),
      ...activeWorldEnemyCombatRules(data),
      // 現行の素材報酬も参照する世代は残し、旧装備だけの抽選条件は旧遠征に限る。
      ...(ranked && v4 ? {affixDesignVersion:AFFIX_DESIGN_V4} : {}),
      ...(ranked && !current ? {rarityCrystalDrops:crystalDropSnapshot(data),dungeonLootGeneration:activeDungeonLootGeneration(data)} : {}),
      ...(ranked && !fixedEquipmentRun(run) ? {
        dropLineupGeneration:data.dropRefreshRoleIdentityVersion??0,
        namedDropGeneration:data.extraNamedDrops?NAMED_DROP_GENERATION:0,
        mndAffixGeneration:randomMndActive(data)?MND_AFFIX_GENERATION:0,
        onHitAffixGeneration:randomOnHitActive(data)?ON_HIT_AFFIX_GENERATION:0,
        ordinaryRarityWeights:[...(data.balance.loot_refresh.rarityFirst.ordinaryWeights ?? data.balance.loot_refresh.rarityFirst.weights)],
      } : {}),
      ...(!current&&data.monsterMaterialDrops ? { monsterMaterialDropVersion: data.monsterMaterialDrops.version } : {}),
      ...(!current&&data.introCrafting ? { introCraftingVersion: data.introCrafting.version } : {}),
      ...(!current&&data.map1Crafting ? { map1CraftingVersion: data.map1Crafting.version } : {}),
      ...(!current&&data.regionalCrafting ? { regionalCraftingVersion: data.regionalCrafting.version, regionalEssenceVersion: data.regionalCrafting.essenceVersion } : {}),
      ...(!current?{layoutVersion:2,introRouteVersion:1}:{}), backpack: { gear: [], materials: {} },
      earned: { gold: 0, xp: 0 }, pendingLoot: [], quiz: quizState, rng: seed >>> 0 });
    if (data.seasonCalendarRetired) delete game.day;
    else {
      game.day += data.worldRoutes.expeditionDays;
      run.worldSeason = calendarOf(data, game.day).season?.id;
    }
    const edge = `${worldStoneId}:${node.key}`;
    if (!map.paths.includes(edge)) map.paths.push(edge);
    enterWorldNode(data, game, run, node, {bountyLure});
    if(current)initializeItemCarry(data,game,run,itemCarrySelection);
  });
}

/** 道を選べるのは、この遠征で現在のダンジョンを踏破したあとだけ。 */
function checkedWorldExit(data, session, direction, expectedVisit, { allowPending = false } = {}) {
  const run = session.run;
  if (data.worldDiscovery) throw Error('踏破後は町へ帰還してください。');
  if (!run?.worldVersion || run.battle || run.state !== 'cleared' || run.pendingLoot.length
    || run.worldFrontier || expectedVisit !== run.worldVisit) throw new Error('現在は出口を選べません');
  const exit = exitChoices(data, session.game, run, run.worldSeason).find(e => e.direction === direction);
  if (!exit?.open && !(allowPending && exit?.target?.pending)) throw new Error(exit?.reason || '出口がありません');
  return exit;
}

/** 調査と実入場を分ける。はずれだけは通常帰還と同時に（1回の保存で）記録。 */
export function surveyWorldExit(data, session, direction, expectedVisit) {
  const townData = data;
  data = worldDataForRun(data, session.run);
  if (data.worldRoutes.layout !== 'map1') throw new Error('この地図では方向を調査できません');
  const exit = checkedWorldExit(data, session, direction, expectedVisit, { allowPending: true });
  const id = `${worldNode(data, session.run.dungeonId).key}:${direction}`;
  const record = game => {
    const map = ensureWorldJourney(data, game);
    if (!map.exits.includes(id)) map.exits.push(id);
    if (exit.target?.key && !map.seen.includes(exit.to)) map.seen.push(exit.to);
  };
  if (exit.town) {
    returnToTown(townData, session, null, record);
    return { message: '道を進むと、町へ戻ってきた。' };
  }
  session.updateRun((run, game) => {
    record(game);
    run.worldSurvey = direction;
  });
  return null;
}

export function cancelWorldSurvey(data, session, expectedVisit) {
  data = worldDataForRun(data, session.run);
  const direction = session.run?.worldSurvey;
  checkedWorldExit(data, session, direction, expectedVisit, { allowPending: true });
  session.updateRun(run => { delete run.worldSurvey; });
}

// 画面からの方向選択は調査と入場を一度の保存で確定する。
export function travelWorldExit(data, session, direction, expectedVisit, { bountyLure = false } = {}) {
  return chooseWorldExit(data, session, direction, expectedVisit, { commit: true, bountyLure });
}

export function chooseWorldExit(data, session, direction, expectedVisit, {bountyLure=false, commit=false} = {}) {
  const townData = data;
  data = worldDataForRun(data, session.run);
  const run = session.run;
  const exit = checkedWorldExit(data, session, direction, expectedVisit);
  if (!commit && data.worldRoutes.layout === 'map1' && (run.worldSurvey !== direction || exit.town)) {
    throw new Error('先にこの道を調査してください');
  }
  const node = worldNode(data, run.dungeonId);
  const next = worldNode(data, exit.to);
  validateWorldBountyLure(session.game,next,run,bountyLure);
  if (commit && exit.town) {
    returnToTown(townData, session, null, game => {
      const map = ensureWorldJourney(data, game);
      const edge = `${node.key}:${direction}`;
      if (!map.exits.includes(edge)) map.exits.push(edge);
      if (!map.paths.includes(edge)) map.paths.push(edge);
    });
    return { message: '道を進むと、町へ戻ってきた。' };
  }
  let arrival = null;
  session.updateRun((current, game) => {
    const map = ensureWorldJourney(data, game);
    const edge = `${node.key}:${direction}`;
    if (!map.paths.includes(edge)) map.paths.push(edge);
    if (commit && !map.exits.includes(edge)) map.exits.push(edge);
    if (next) {
      const discovered = !map.visited.includes(next.key);
      enterWorldNode(data, game, current, next, {bountyLure});
      if (commit) current.worldEntryNotice = `「${next.name}」${discovered ? 'を発見した。' : 'に到着した。'}`;
    }
    else {
      const stone = data.worldRoutes.stones.find(s => s.id === exit.to);
      const discovered = !map.stones.includes(stone.id);
      if (discovered) map.stones.push(stone.id);
      arrival = { stoneId: stone.id, discovered, message: stone.id === data.worldRoutes.startStone
        ? '町に到着した。' : `${stone.name}に到着した。${discovered ? 'ワープを解放した。' : ''}町に帰還した。` };
      if (current.worldVersion === 2) {
        // 次地域が未公開でも帰還するかどうかはプレイヤーが決める。
        delete current.worldSurvey;
        current.worldFrontier = stone.id;
        arrival.message = stoneArrival(stone, discovered);
        current.worldEntryNotice = arrival.message;
      } else current.worldArrival = arrival;
    }
  });
  if (arrival && session.run.worldVersion !== 2) returnToTown(townData, session);
  return arrival;
}

/** ストーン到達とは別に、公開された入口への入場を確定する。遠征は継続。 */
export function enterWorldFrontier(data, session, dungeonId, expectedVisit) {
  data = worldDataForRun(data, session.run);
  const run = session.run;
  if (data.worldDiscovery) throw Error('踏破後は町へ帰還してください。');
  if (!run?.worldFrontier || run.state !== 'cleared' || run.battle || run.pendingLoot?.length
    || run.worldVisit !== expectedVisit) throw new Error('現在は地域の入口を選べません');
  const node = worldEntries(data, session.game, run.worldFrontier, { includeWarps: data.worldRoutes.layout !== 'map1' }).find(n => n.id === dungeonId);
  if (!node) throw new Error('この転移石に公開された入口ではありません');
  session.updateRun((active, game) => {
    const map = ensureWorldJourney(data, game);
    const edge = `${active.worldFrontier}:${node.key}`;
    if (!map.paths.includes(edge)) map.paths.push(edge);
    delete active.worldFrontier;
    enterWorldNode(data, game, active, node);
    active.worldEntryNotice = `「${node.name}」に到着した。`;
  });
}

export function runRoute(data, run) {
  if (Array.isArray(run.route) && run.route.length) return run.route;
  if(publicDiscoveryExpedition(data)&&run.worldDiscoveryVersion===data.worldDiscovery.version)
    throw Error('遠征ルートの保存情報がありません。セーブ管理を確認してください。');
  const legacy = run.layoutVersion == null && (run.snapshot || run.battleIndex != null)
    ? data.balance.dungeon?.legacy_layout?.[run.dungeonId] : null;
  if (legacy) {
    run.route = Array.from({ length: legacy.floors }, (_, i) => ({
      dungeonId: run.dungeonId, floor: i + 1, enemyLevel: legacy.first_level + i,
      battles: legacy.battles_per_floor, enemiesPerBattle: i === 0 ? legacy.first_floor_enemies : legacy.other_floor_enemies,
      lastBattleIsBoss: i + 1 === legacy.floors, returnPointAfter: i + 1 === legacy.return_point_floor,
    }));
    run.layoutVersion = 1;
  } else if ((!run.introRouteVersion || (run.dungeonId === 'howling_canyon' && !run.canyonRouteVersion)) && data.balance.dungeon?.pre_intro_routes?.[run.dungeonId]) {
    run.route = structuredClone(data.balance.dungeon.pre_intro_routes[run.dungeonId]);
  } else {
    run.route = data.dungeonFloors.filter((row) => row.dungeonId === run.dungeonId)
      .sort((a, b) => a.floor - b.floor).map((row) => ({ ...row }));
    run.layoutVersion ??= data.balance.dungeon?.layout_version ?? 2;
  }
  if (run.training) for (const row of run.route) row.lastBattleIsBoss = false;
  return run.route;
}

export function runFloorCount(data, run) { return runRoute(data, run).length; }

export function runFloorRow(data, run) {
  const row=runRoute(data, run).find(row=>row.floor===run.floor);
  if(!row&&publicDiscoveryExpedition(data)&&run.worldDiscoveryVersion===data.worldDiscovery.version)
    throw Error('遠征の階層情報が不正です。セーブ管理を確認してください。');
  return row ?? floorRow(data, run.dungeonId, run.floor);
}

export function isBossBattle(data, run) {
  const row = runFloorRow(data, run);
  return !run.training && row.lastBattleIsBoss && run.battleIndex === row.battles - 1;
}

// 逃走済みの賞金首は提示済みのまま、その戦闘枠の通常抽選に戻す。
function discardFledBounty(run) {
  delete run.bounty;
  delete run.bountyEncounter;
  delete run.rareSlot;
  run.state='ready';
}

// 旧版で逃走直後（または準備画面）に保存した遠征も同じ仕様で再開する。
export function discardBountyRetry(run) {
  if (run.battle) return false;
  const state=run.bountyEncounter?.state;
  if (!(state==='retry'||(state==='challenge'&&run.state==='ready'))) return false;
  discardFledBounty(run);
  return true;
}

/** 賞金首の選択は例外なくセーブ上の現在の表示を消費する。 */
export function chooseWorldBounty(data,session,choice,instanceId) {
  if (!['challenge','skip'].includes(choice)) throw new Error('賞金首の選択が不正です');
  const run=session.run;
  if (run?.state!=='bounty_choice'||run.bountyEncounter?.instanceId!==instanceId||run.battle||(data.currentBattleOnly&&run.bountyEncounter?.state!=='offered')) throw new Error('賞金首を選べません');
  return session.updateRun((r,game)=>{
    pinEnemyStatsForSite(data, r, worldNode(data, r.dungeonId));
    const battleData = worldDataForRun(data, r);
    r.bountyEncounter.state=choice==='challenge'?'challenge':'skipped';
    r.bounty.state=r.bountyEncounter.state;
    r.state='ready';
    return prepareNextBattle(battleData,r,game);
  });
}

/** 次の戦闘を始める（敵・乱数・観測記録を一度の保存で確定） */
export function startNextBattle(data, session) {
  return session.updateRun((run,game)=>{
    if(data.currentBattleOnly)discardBountyRetry(run);
    pinEnemyStatsForSite(data, run, worldNode(data, run.dungeonId));
    return prepareNextBattle(worldDataForRun(data, run), run, game);
  });
}

function prepareNextBattle(data, run, game) {
  if (run.state !== 'ready' || run.battle) throw new Error('今は戦闘を始められない');
  const current=publicDiscoveryExpedition(data);
  if(!current)delete run.worldEntryNotice;
  const rng = seededRng(run);
  if(!current)run.explorationNotices = [];
  const scheduled = run.bounty?.floor === run.floor && run.bounty?.battle === run.battleIndex ? run.bounty : null;
  const bounty = scheduled && !scheduled.optional ? scheduled.monsterId : null;
  const season = data.seasonCalendarRetired ? undefined : (run.worldSeason ?? calendarOf(data, game.day).season?.id);
  if (scheduled?.optional && !run.bountyEncounter) {
    const option=makeWorldBountyOffer(data,run.dungeonId,runFloorRow(data,run),scheduled,season,rng);
    applyEnemyTacticsForRun(run, option.enemies);
    applyEnemyBehaviors(run,option.enemies,data.dungeons.get(run.dungeonId).rank);
    applyLevelRelativePlaytestBalance(run,option.enemies);
    applyLevelRelativeStar1PlaytestBalance(data,run,option.enemies,'bounty');
    run.bountyEncounter={...option,instanceId:`${run.enteredAt}:${run.worldVisit}:${run.floor}:${scheduled.id}`,state:'offered'};
    run.bounty.state='offered';
    (run.presentedBounties ??= []).push(scheduled.id);
    run.state='bounty_choice';
    return null;
  }
  const bountyFight=scheduled?.optional && run.bountyEncounter?.state==='challenge';
  const row=runFloorRow(data,run);
  const fixedBattle=Boolean(row.worldFixedEncounter);
  const saved = run.bossEncounter;
  const retryBoss = (!data.currentBattleOnly||fixedBattle) && saved?.dungeonId === run.dungeonId && saved.floor === run.floor
    && saved.battleIndex === run.battleIndex;
  const enemies = bountyFight ? structuredClone(run.bountyEncounter.enemies) : retryBoss ? structuredClone(saved.enemies) : makeEncounter(data, run.dungeonId, run.floor, rng, {
    boss: isBossBattle(data, run), season, bountyId: bounty,
    quests: game.quests ?? [], rowOverride: runFloorRow(data, run),
    avoidFormation: run.retryFormation,
    monsterLure: (adventureEffectV4(run,run.dungeonId,'monster')||(!current&&alchemyApplies(encounterForAlchemyRun(run,'monster'),data.dungeons.get(run.dungeonId)?.rank)))?game:null,
  });
  delete run.retryFormation;
  if (!bountyFight && !retryBoss) {
    applyEnemyTacticsForRun(run, enemies);
    applyEnemyBehaviors(run,enemies,data.dungeons.get(run.dungeonId).rank);
    if(fixedBattle)applyLevelRelativeFieldPlaytestBalance(run,enemies);
  }
  const approach=applyScopedBossBasicAttacks(run,enemies);
  if(!bountyFight&&!retryBoss)applyLevelRelativeStar1PlaytestBalance(data,run,enemies,fixedBattle?'fixed':'field');
  if (usesDropRefreshRewards(data, run.dungeonId)) {
    const material = materialAActive(data)?null:manaMaterialId(data.dungeons.get(run.dungeonId).rank);
    for (const enemy of enemies) enemy.dropRefreshStealMaterial = enemy.bounty || enemy.bountyUniqueMaterial ? null : material;
  } else if (usesMonsterMaterialDrops(data, run)) {
    for (const enemy of enemies) enemy.map1Essence = enemy.bounty ? null : data.monsterMaterialDrops.drops.get(enemy.monsterId)?.essence ?? null;
  } else if (usesMap1Loot(data, run) || usesRegionalEssenceLoot(data, run)) {
    for (const enemy of enemies) {
      const row = usesMap1Loot(data, run) ? data.map1Crafting.drops.get(enemy.monsterId)?.[0]
        : regionalEssenceDrop(data, enemy.monsterId, run.dungeonId);
      enemy.map1Essence = enemy.bounty ? null : row?.id ?? null;
    }
  }
  if (!retryBoss && !bountyFight) {
    // 戦闘開始時の効果を適用する前に保存し、中ボス・ボスと取り巻きを初期状態で再戦する。
    if (data.currentBattleOnly ? fixedBattle : enemies.some(enemy => enemy.boss && !enemy.bounty)) {
      run.bossEncounter = { dungeonId: run.dungeonId, floor: run.floor, battleIndex: run.battleIndex,
        enemies: structuredClone(enemies) };
    } else delete run.bossEncounter;
  }
  if (!bountyFight && !retryBoss && !bounty && !isBossBattle(data,run)) {
    addRareEncounter(run,enemies,e=>dropRefreshRole(data,e),seededRng(run,'rareRng'));
  }
  const battle = createBattle(data, game, { enemies, healingRulesGeneration: run.healingRulesGeneration ?? 0, onHitStackingGeneration:run.onHitStackingGeneration??0, seed: Math.floor(rng() * 4294967296), firstBattle: run.battlesDone === 0, horizonMpBudget:run.horizonMpBudget??null, fixedPhoenixUsed:run.training?null:run.fixedPhoenixUsed??{}, expeditionStoneSnapshot:run.training?null:run.expeditionStoneSnapshot??null });
  if (!run.levelBasedXp&&approach?.experienceSites?.includes(run.dungeonId)&&
     Number.isFinite(approach.experienceMultiplier)&&approach.experienceMultiplier>1&&approach.experienceMultiplier<=2)
    battle.forestGateExperienceMultiplier=approach.experienceMultiplier;
  if (bountyFight) {
    battle.encounterKind='bounty';
    battle.encounterInstanceId=run.bountyEncounter.instanceId;
    run.bounty.state=run.bountyEncounter.state='fighting';
  }
  // Record the actual site/floor once a battle starts; old saves may lack this detail.
  const encounteredSites = (game.catalog.encounterSites ??= {});
  if (data.worldRoutes?.nodes?.some(n=>n.id===run.dungeonId)) for(const enemy of enemies) {
    const sites=(encounteredSites[enemy.monsterId]??={});
    const floors=(sites[run.dungeonId]??=[]);
    if(!floors.includes(run.floor)) floors.push(run.floor);
  }
  const incenseStar=data.dungeons.get(run.dungeonId)?.rank;
  battle.incense = activeIncense(run,incenseStar).map(x=>({...x}));
  battle.incenseBuffs = incenseBuffs(run,incenseStar);
  run.battle = structuredClone(battle);
  return battle;
}

// ---------------- 香（遠征中、数戦のあいだ効く） ----------------
// 現行の戦闘補助は3枠。v5の旧単一枠・以前の耐性2枠も残存効果を保持する。
export const incenseSlot = it => it?.alchemyV2?.slot==='combat' ? 'combat'
  : it?.effect==='resist_elem_all' ? 'element' : it?.effect==='resist_status_all' ? 'status' : null;
export function incenseChoice(data,item,target,star) {
  const slot=incenseSlot(item);
  if(!slot)throw Error('香ではありません');
  if(slot==='combat'){
    if(!alchemyApplies(item.alchemyV2,star))throw Error('この★帯では効果のない香です。');
    const {key,value}=combatIncenseEffect(data,item,target);
    return {key,value,target,minStar:item.alchemyV2.minStar,maxStar:item.alchemyV2.maxStar};
  }
  const [kind,num]=String(item.valueText??'').split(':');
  return {key:`${slot==='element'?'eres':'sres'}:${kind}`,value:Number(num)/100,target:kind};
}

// 旧v5遠征の element/status を空き枠に対応させる。閲覧のみでは保存を書き換えない。
export function incenseActive(run,entry) {
  return entry?.untilClear ? entry.untilClear===run.dungeonId && !run.cleared : entry?.battles>0;
}
export function combatIncenseSlots(run) {
  const result={};
  for(const slot of COMBAT_INCENSE_SLOTS)if(incenseActive(run,run?.incense?.[slot]))result[slot]=run.incense[slot];
  for(const slot of ['element','status']){
    const entry=run?.incense?.[slot],free=COMBAT_INCENSE_SLOTS.find(k=>!result[k]);
    if(entry?.battles>0&&free)result[free]=entry;
  }
  return result;
}
export function incenseMatchesStar(entry,star) {
  return entry.minStar==null||star==null||(star>=entry.minStar&&star<=entry.maxStar);
}
function activeIncense(run,star) {
  return Object.values(run?.incense??{}).filter(x=>incenseActive(run,x)&&incenseMatchesStar(x,star));
}
function chooseCombatSlot(current,choice,requested,locked={}) {
  const same=COMBAT_INCENSE_SLOTS.find(k=>current[k]&&incenseExclusive(current[k])===incenseExclusive(choice));
  const slot=requested??same??COMBAT_INCENSE_SLOTS.find(k=>!current[k]&&!locked[k]);
  if(!COMBAT_INCENSE_SLOTS.includes(slot))throw Error('お香は全カテゴリ共通で3枠までです。交換できる戦闘枠を選んでください。');
  if(locked[slot])throw Error('探索・報酬・遭遇のお香は出発時のみ設定できる枠です。');
  if(same&&same!==slot)throw Error('同じ効果または攻勢の香は重複できません。');
  return slot;
}

/** 遠征中、戦闘の外でのみ対象を指定して焚く。空き枠使用または明示的な交換。 */
export function useIncense(data, session, itemId, target, requestedSlot) {
  const it=data.items.get(itemId),family=incenseSlot(it);
  if(!family)throw Error('香ではありません');
  if(!session.run)throw Error('香は遠征中に使います');
  if(session.run.affixDesignVersion===AFFIX_DESIGN_V4)throw Error('追加効果は素材の直接消費で更新してください。');
  if(session.run.alchemySlots&&family!=='combat')throw Error('現行のお香を選択してください。');
  if(session.run.battle)throw Error('香は戦闘の外で使います');
  if(!(session.game.items[itemId]>0))throw Error('持っていない');
  const star=data.dungeons.get(session.run.dungeonId)?.rank;
  const choice=incenseChoice(data,it,target,star);
  const slot=family==='combat'?chooseCombatSlot(combatIncenseSlots(session.run),choice,requestedSlot,session.run.alchemySlots):family;
  session.updateRun((run,game)=>burnIncense(data,run,game,itemId,target,slot,star));
  return `${it.name}を焚いた（${session.run.incense[slot].battles}戦のあいだ効く）`;
}

export function updateAdventureCombatV4(data,session,slot,entry,expected,options){
  const check=(run)=>{
    if(fixedEquipmentRun(run)||fixedEquipmentRun(session.game))throw Error('追加効果は出発前にのみ選択できます。');
    if(run?.affixDesignVersion!==AFFIX_DESIGN_V4||run.battle||run.pendingLoot?.length||!(publicDiscoveryExpedition(data)?run.state==='ready':['ready','return_point'].includes(run.state)))
      throw Error('戦闘の合間にのみ追加効果を変更できます。');
    if(!ADVENTURE_SLOTS_V4.includes(slot)||run.adventureLockedSlotsV4?.includes(slot)||!isAdventureCombatV4(entry))
      throw Error('出発時固定の枠は変更できません。');
    const star=data.dungeons.get(run.dungeonId).rank;
    const next=adventureCombatEntryV4(entry,star);
    const group=x=>x.key.startsWith('odmg:')?'offense':x.key;
    if(Object.entries(run.incense??{}).some(([k,x])=>k!==slot&&x.battles>0&&group(x)===group(next)))
      throw Error('同じ効果または攻勢を重複できません。');
    return next;
  };
  check(session.run);
  return session.updateRun((run,game)=>{
    const next=check(run);
    commitAdventurePaymentV4(game,run,adventureContextV4(data,game,run.dungeonId),[entry],expected,options);
    (run.incense??={})[slot]=next;
    return next;
  });
}
function burnIncense(data,run,game,itemId,target,requestedSlot,star) {
  const it=data.items.get(itemId),family=incenseSlot(it);
  const choice=incenseChoice(data,it,target,star);
  const current=family==='combat'?combatIncenseSlots(run):{...run.incense};
  const slot=family==='combat'?chooseCombatSlot(current,choice,requestedSlot,run.alchemySlots):family;
  if(!(game.items[itemId]>0))throw Error('お香の在庫が不足しています。');
  const battles=Math.max(1,Math.floor(Number(it.battles??data.balance.incense?.battles??3)));
  if(--game.items[itemId]<=0)delete game.items[itemId];
  run.incense={...current,[slot]:{itemId,...choice,battles}};
}

/** 戦闘に持ちこむ香の効果（キー → [値, ターン]）。戦闘中は失効しない。 */
export function incenseBuffs(run,star) {
  return Object.fromEntries(activeIncense(run,star).flatMap(x=>x.adventureV4?adventureCombatBuffsV4(x):[[x.key,[x.value,9999]]]));
}

/** 現行効果の一覧。異なる★帯に移っても残り戦闘数は通常どおり消費する。 */
export function incenseLines(data, run) {
  const star=data.dungeons.get(run?.dungeonId)?.rank;
  return Object.values(run?.incense ?? {}).filter(x=>incenseActive(run,x))
    .map(x=>`${x.adventureV4?(x.key.startsWith('odmg:')?'攻勢':x.key.startsWith('eres:')?(data.elements.get(x.target)?.name??x.target)+'結界':(AFFIX_V4_GROUP_NAMES[x.target]??x.target)+'結界'):(data.items.get(x.itemId)?.name ?? x.itemId)}：${x.untilClear?"踏破まで":"残り"+x.battles+"戦"}${incenseMatchesStar(x,star)?'':'（対象外）'}`);
}

/** 戦闘が1つ終わったら（勝利・逃走）香の残りを1減らす。 */
function spendIncense(run) {
  for (const [slot, x] of Object.entries(run.incense ?? {})) {
    if(x.untilClear)continue;
    x.battles -= 1;
    if (x.battles <= 0) delete run.incense[slot];
  }
  if (run.incense && !Object.keys(run.incense).length) delete run.incense;
}

/**
 * 戦闘が終わったあと（勝った・逃げた・敗北した）。
 * @returns 戦闘結果と、勝利時のメンバーごとの成長・ドロップ
 */
/** 勝利後の回復。検証ツールも実ゲームと同じ処理を使う。 */
export function recoverAfterBattle(data, game) {
  for (const m of game.party.filter(member => member.hp > 0)) {
    const mods = memberMods(data, m);
    if (mods.mp_regen) m.mp = Math.min(maxMp(data, m), Math.round(m.mp + maxMp(data, m) * mods.mp_regen));
    if (mods.hp_regen) m.hp = Math.min(maxHp(data, m), Math.round(m.hp + maxHp(data, m) * mods.hp_regen));
  }
}

function receiveLoot(data, game, run, loot) {
  game.gold += loot.gold;
  run.earned.gold += loot.gold;
  run.pendingLoot.push(...addToBackpack(data, game, run.backpack, [
    ...loot.gear.map((gear) => ({ type: 'gear', gear })),
    ...[...loot.materials, ...(loot.gathered ?? [])].map(({ id, count }) => ({ type: 'material', id, count })),
  ]));
  if (data.balance?.loot_refresh?.active !== true) {
    const catalog = (game.catalog ??= {});
    catalog.gear = [...new Set([...(catalog.gear ?? []), ...loot.gear.map((item) => item.id)])];
  }
}

export function returnAfterDefeat(data, session, updateTown) {
  const { snapshot, worldVersion, backpack, rng } = session.run;
  // Process defeat on a copy so a failed save leaves the resolved battle intact for a safe retry.
  const game = worldVersion === 2 ? structuredClone(session.game) : session.game;
  const battle = worldVersion === 2 ? structuredClone(session.run.battle) : session.run.battle;
  const battleData = worldDataForRun(data, session.run);
  const finalizeTown = town => {
    retainAdventurePaymentV4(town,session.run);
    if (data.seasonCalendarRetired) delete town.day;
    updateTown?.(town);
    if(!publicDiscoveryExpedition(data))queueRecipeUnlockNotice(data, town, snapshot);
    recoverTownParty(data, town);
  };
  finishBattle(battleData, game, battle);
  if (partyCanAct(game)) {
    session.rollbackRun(finalizeTown, game); // 戦闘の規定ラウンド数を超えた場合
    return false;
  }
  session.wipe(town => {
    if (worldVersion === 2) {
      for (const key of ['day', 'cleared']) {
        if (Object.hasOwn(game, key)) town[key] = structuredClone(game[key]);
      }
    }
    // Use a local copy of the saved RNG so reloading or retrying settlement
    // gives the same result. Odd stacks have a 50% chance to keep the last unit.
    const random = seededRng({ rng });
    const materials = {};
    for (const [id, count] of Object.entries(backpack?.materials ?? {})) {
      const kept = Math.floor(count / 2) + (count % 2 && random() < 0.5 ? 1 : 0);
      if (kept > 0) materials[id] = kept;
    }
    if (Object.keys(materials).length) {
      unloadBackpack(town, { gear: [], materials });
      recordStoredMaterials(town);
    }
    finalizeTown(town);
  }, game);
  return true;
}

export function afterBattle(data, session, updateTown) {
  const recipeData = data;
  data = worldDataForRun(data, session.run);
  const b = session.run.battle;
  if (!b || !['win', 'fled', 'lose'].includes(b.result)) throw new Error('戦闘はまだ終わっていません');
  if (b.result === 'lose') {
    const wiped = returnAfterDefeat(recipeData, session, town => {
      if(!publicDiscoveryExpedition(recipeData))migrateRecipeProgress(recipeData, town);
      const defeated=specialRewardEnemies(b,{mode:'defeats',won:false});
      recordMonsterDefeats(town,b.encounterKind==='bounty'?defeated.filter(e=>!e.bounty):defeated);
      updateTown?.(town);
    });
    return { result: 'lose', wiped, growth: [], loot: null };
  }
  const growth = [];
  let loot = null;
  session.endBattle((g, run) => {
    const b = run.battle;
    if(!publicDiscoveryExpedition(recipeData))migrateRecipeProgress(recipeData, g);
    finishBattle(data, g, b);
    if(b.fixedPhoenixUsed)run.fixedPhoenixUsed=structuredClone(b.fixedPhoenixUsed);
    spendIncense(run);
    delete run.guildPoints;
    delete run.rankUps;
    if (b.result === 'win') {
      const defeated=specialRewardEnemies(b,{mode:'defeats',won:true});
      recordMonsterDefeats(g, defeated, {won:true});
      if (!publicDiscoveryExpedition(recipeData) && run.worldVersion === 2 && run.worldLayout === recipeData.recipeUnlocks?.layout && !run.training)
        recordRecipeVictory(recipeData, g, defeated);
      const r = battleRewards(data, g, b, {
        dungeonId: run.training || (run.dungeonId === 'howling_canyon' && !run.canyonRouteVersion) ? undefined : run.dungeonId,
        dungeonXpRates: run.overlevelDungeonXpRates ?? null,
        levelBasedXp: !run.training && run.levelBasedXp === true,
        campaignXpBalance: run.campaignXpBalance === true,
        collectionXpRate: collectionExpeditionXpRate(data,run.dungeonId,run.collectionXpStarRates??[]),
      });
      if (run.worldVersion === 2 && !run.training) recordExpeditionBossXpWins(recipeData, g, run.dungeonId, defeated);
      const practice = b.learningRewards;
      if (practice?.answers) {
        const scale = practice.total / practice.answers;
        r.xp = r.xp.map((value) => Math.round(value * scale));
      }
      g.party.forEach((m, i) => {
        const xp = r.xp[i];
        const ap = r.ap[i];
        // Do not use carried XP to level up on a zero-EXP victory.
        const levels = xp > 0 ? gainXp(data, m, xp) : 0;
        gainAp(data, m, ap);
        run.earned.xp += xp;
        growth.push({ xp, ap, levels });
      });
      recoverAfterBattle(data, g);
      const survivors = g.party.filter((m) => m.hp > 0);
      const partyDropBonus = !materialCleanupActive(data)&&!run.training && run.worldVersion === 2 ? explorationBonus(g) : 0;
      const dropBonus = materialCleanupActive(data)?0:partyDropBonus + Math.max(0, ...survivors.map((m) => (memberMods(data, m).drop ?? 0) + (affixBattleV2(data,b)?cappedEquipmentRate(data,m,'DROP'):equipmentRate(data,m,'DROP'))));
      const goldBonus = Math.max(0, ...survivors.map((m) => memberMods(data, m).gold ?? 0));
      if (fixedEquipmentRun(run)) assertFixedRewardRng(run);
      // Resume older fixed saves deterministically without consuming their encounter stream.
      if(fixedEquipmentRun(run)&&run.magicStoneRewardRng===undefined)
        run.magicStoneRewardRng=Math.imul((run.rng>>>0)^0x715cb9e3,0x9e3779b1)>>>0;
      const magicRng=fixedEquipmentRun(run)?seededRng(run,'magicStoneRewardRng'):undefined;
      loot = rollBattleLoot(data, g, run.dungeonId, run.floor, defeated, seededRng(run), { dropBonus, route: runRoute(data, run), affixGeneration:run.affixRulesGeneration??0, ruleSnapshot:run, ...(fixedEquipmentRun(run)?{equipmentRng:seededRng(run,'fixedEquipmentRng'),magicRng}:{} ) });
      const star=data.dungeons.get(run.dungeonId).rank;
      // One bonus roll per expedition, only if the bounty itself was defeated.
      if(fixedEquipmentRun(run)&&rollMagicBountyCore(run,defeated,magicRng,seededRng(run))){
        const id=magicCoreId(star), row=loot.materials.find(m=>m.id===id);
        if(row)row.count++;else loot.materials.push({id,count:1});
      }
      const last=run.floor===runFloorCount(data,run)&&run.battleIndex+1>=runFloorRow(data,run).battles;
      if(run.adventureStonesV3&&last&&(materialAActive(data)||b.encounterKind!=='bounty')){
        const first=!(g.cleared?.[run.dungeonId]>0);
        const reward=materialAActive(data)?rollClearMaterialA(run.dungeonId,star,first,seededRng(run),run.stoneFirstClear,run.jewelDropMultiplier??1,{fixedEquipment:fixedEquipmentRun(run),magicRng}):rollClearStones(run.dungeonId,star,first,run.adventureEffectsV4,seededRng(run),run.stoneFirstClear);
        if(materialAActive(data))loot.clearMaterials=Object.entries(reward).map(([id,count])=>({id,count}));
        for(const [id,count] of Object.entries(reward)){
          const row=loot.materials.find(m=>m.id===id);if(row)row.count+=count;else loot.materials.push({id,count});
        }
      }
      if(run.affixDesignVersion!==AFFIX_DESIGN_V4&&rewardForAlchemyRun(run,star,'stone')){
        run.alchemyStoneWins=(run.alchemyStoneWins??0)+1;
        if(run.alchemyStoneWins%3===0)loot.materials.push({id:starStoneId(star),count:1});
      }
      for (const id of b.stolen ?? []) {
        const existing = loot.materials.find((entry) => entry.id === id);
        if (existing) existing.count += 1;
        else loot.materials.push({ id, count: 1 });
      }
      loot.gold = roundGold(data, loot.gold * (1 + goldBonus));
      if (b.encounterKind==='bounty' && run.bountyEncounter?.instanceId===b.encounterInstanceId
        && run.bountyEncounter.state==='fighting') {
        const prize = activeRewardProfile(b.enemies.find(enemy => enemy.bounty));
        loot.gold += prize?.gold ?? run.bounty.rewardGold;
        if (!prize && !usesDropRefreshRewards(data, run.dungeonId) && !usesMonsterMaterialDrops(data, run) && !usesMap1Loot(data, run)) {
          const old = loot.materials.find(row => row.id === run.bounty.material);
          if (old) old.count += 1;
          else loot.materials.push({id:run.bounty.material,count:1});
        }
        run.bounty.state=run.bountyEncounter.state='defeated';
      }
      const fixed=runFloorRow(data,run).worldFixedEncounter;
      if ((!fixed || run.floor===runFloorCount(data,run)) && b.enemies.some(e=>e.boss&&!e.bounty)) {
        discoverJobs(data,g,run.dungeonId,seededRng(run));
      }
      run.pendingLoot ??= [];
      receiveLoot(data, g, run, loot);
      if (b.enemies.some((enemy) => enemy.boss && !enemy.bounty && enemy.monsterId === data.dungeons.get(run.dungeonId).bossId)) {
        run.bossDefeated = true;
      }
    }
    if (b.result === 'fled') {
      recordMonsterDefeats(g,b.enemies.filter(e=>e.rare));
      // 逃走では階・戦闘番号を進めない。通常敵は次の開始時に再抽選し、ボスは保存した編成で再戦。
      if (data.currentBattleOnly && b.encounterKind==='bounty') {
        discardFledBounty(run);
      } else if (b.encounterKind==='bounty') {
        // 歴史的な検証データだけは当時の再戦ルールを維持。
        run.bounty.state=run.bountyEncounter.state='retry';
        run.state='bounty_choice';
      } else {
        run.state='ready';
        const row=runFloorRow(data,run);
        if (data.currentBattleOnly && !row.worldFixedEncounter) {
          delete run.bossEncounter;
          const patterns=row.worldEncounter?.formation?.patterns;
          const previous=patterns?.find(p=>p.id===b.enemies[0]?.formationId);
          if (previous) run.retryFormation=formationKey(previous.enemies);
          // 希少種も逃走後は新規遭遇として判定する。戦闘中の再読込では再抽選しない。
          delete run.rareSlot;
        }
      }
      run.cleared = false;
    } else {
      delete run.bossEncounter;
      delete run.retryFormation;
      advance(data, g, run);
    }
    if (run.cleared) delete run.bounty;
  });
  return { result: b.result, growth, loot };
}

/** 次の戦闘へ進める（階の終わり・帰還ポイント・いちばん奥） */
function advance(data, game, run) {
  const row = runFloorRow(data, run);
  run.battleIndex += 1;
  if (run.battleIndex >= row.battles) {
    if (run.floor >= runFloorCount(data, run)) {
      run.state = 'cleared'; run.cleared = true;
      if (run.worldVersion) {
        const clears = run.worldVersion === 2 ? (game.cleared ??= {}) : run.worldClears;
        clears[run.dungeonId] = (clears[run.dungeonId] ?? 0) + 1;
        if (data.worldDiscovery) discoverAfterClear(data, game, run, seededRng(run,'discoveryRng'));
        else {
          if (!data.worldRoutes.layout) revealWorldExits(data, game, run);
          if (gainWarpShard(data, game, run)) run.warpShardGained = worldNode(data, run.dungeonId).key;
        }
      }
    } else {
      if (!run.worldVersion) resolveExploration(data, game, run, row.floor, calendarOf(data, game.day).season?.id, seededRng, receiveLoot);
      run.floor += 1;
      run.battleIndex = 0;
      run.state = run.worldVersion !== 2 && row.returnPointAfter ? 'return_point' : 'ready';
    }
  } else run.state = 'ready';
  if (run.pendingLoot.length) { run.afterLoot = run.state; run.state = 'loot'; }
}

/** 枠があった頃のセーブで、入りきらずに保留していた物をすべて持ち物に入れる。 */
export function flushPendingLoot(data, session) {
  if (session.run?.state !== 'loot' && !session.run?.pendingLoot?.length) return;
  session.updateRun((run, game) => {
    addToBackpack(data, game, run.backpack, run.pendingLoot ?? []);
    run.pendingLoot = [];
    if (run.state === 'loot') { run.state = run.afterLoot ?? 'ready'; delete run.afterLoot; }
  });
}

/** 入りきらなかったものを1つ片付ける：drop を捨てて入れる / drop が null ならあきらめる */
export function resolveLoot(data, session, drop) {
  session.updateRun((run, game) => {
    const entry = run.pendingLoot.shift();
    if (drop) swapIntoBackpack(data, game, run.backpack, drop, entry);
    if (!run.pendingLoot.length) { run.state = run.afterLoot ?? 'ready'; delete run.afterLoot; }
  });
}

/** 帰還ポイントで先へ進む */
export function continueRun(session) {
  session.updateRun((run) => { if (run.state === 'return_point') run.state = 'ready'; });
}

/**
 * 町に帰る（帰還ポイント・帰還の羽・いちばん奥）。バックパックの中身は倉庫へ
 * @param useItem 帰還の道具の id（帰還ポイント・クリアのときは null）
 */
export function returnToTown(data, session, useItem = null, beforeSettlement = null) {
  const run = session.run;
  if (!run) throw new Error('遠征中ではありません');
  if (run.battle) throw new Error('戦闘中は帰還できません');
  if(publicDiscoveryExpedition(data)){
    if(run.state==='loot'||run.pendingLoot?.length)throw Error('拾った物を先に整理してください');
    if(useItem){
      if(!returnItems(data,session.game,run).includes(useItem))throw Error('ここでは帰還の道具を使えません');
    }else if(run.state!=='cleared')throw Error('踏破後にだけ町へ帰還できます');
  }else{
    if (run.worldVersion === 2 && (useItem ? !affixV4Active(data) && !data.balance?.alchemy_v2?.enabled && run.worldLayout !== 'map1' : run.state !== 'cleared')) {
      throw new Error('踏破後にだけ町へ帰還できます');
    }
    if (run.worldVersion === 1 && !useItem && !run.worldArrival) throw new Error('町への出口か帰還の道具が必要です');
    if (run.state === 'loot') throw new Error('拾った物を先に整理してください');
    if (useItem && !returnItems(data, session.game, run).includes(useItem)) throw new Error('ここでは帰還の道具を使えません');
    if (!useItem && !['return_point', 'cleared'].includes(run.state)) throw new Error('ここからは帰れない（帰還ポイントか帰還の道具が必要）');
  }
  session.leaveDungeon((game, run) => {
    if (data.seasonCalendarRetired) delete game.day;
    beforeSettlement?.(game);
    if (useItem) {
      game.items[useItem] -= 1;
      if (game.items[useItem] <= 0) delete game.items[useItem];
    }
    if (data.balance?.loot_refresh?.active === true && run.backpack.gear.length) {
      const catalog=game.catalog ??= {};
      catalog.gear=[...new Set([...(catalog.gear ?? []),...run.backpack.gear.map(item=>item.id)])];
    }
    unloadBackpack(game, run.backpack);
    recordStoredMaterials(game);
    if(!publicDiscoveryExpedition(data))commitExploration(game, run.explorationRecords);
    recoverTownParty(data, game);
    // EXP/問は廃止した訓練場の報酬基準。現行遠征は保存しない。
    if (!data.currentWorldOnly) {
      const asked = run.quiz?.asked ?? 0;
      if (asked > 0 && run.earned.xp > 0) game.xpPerQuestion = run.earned.xp / asked;
    } else delete game.xpPerQuestion;
    // Completed saves from before bossDefeated was introduced already used the boss route.
    if (run.worldVersion === 1) {
      game.cleared ??= {};
      for (const [id, count] of Object.entries(run.worldClears)) game.cleared[id] = (game.cleared[id] ?? 0) + count;
    }
    if (!run.worldVersion && run.state === 'cleared' && !run.training && (run.introRouteVersion === 1 || run.bossDefeated || (!run.explorationPlan && run.cleared))) {
      game.cleared = game.cleared ?? {};
      game.cleared[run.dungeonId] = (game.cleared[run.dungeonId] ?? 0) + 1;
    }
    if(!publicDiscoveryExpedition(data))queueRecipeUnlockNotice(data, game, run.snapshot);
    queueArenaUnlockNotice(data, game, run.snapshot);
    recordMagicStoneRecipeReturn(data,game,run);
  });
}

/** 帰還の道具（items.csv の effect が return_town） */
export function returnItems(data, game, run) {
  if(publicDiscoveryExpedition(data)){
    return run?.worldVersion===2&&run.state==='ready'&&!run.battle&&!run.pendingLoot?.length
      &&data.items.get('return_feather')?.effect==='return_town'&&game.items?.return_feather>0
      ? ['return_feather'] : [];
  }
  if (run?.worldVersion === 2 && ((!affixV4Active(data) && !data.balance?.alchemy_v2?.enabled && run.worldLayout !== 'map1') || run.state !== 'ready' || run.battle || run.pendingLoot?.length)) return [];
  if (!run && data.worldRoutes?.version === 2) return [];
  return Object.keys(game.items ?? {}).filter((id) => data.items.get(id)?.effect === 'return_town' && game.items[id] > 0);
}

/** 戦闘の外で使える道具（回復・気付け・治療） */
export const FIELD_ITEM_EFFECTS = ['heal_hp', 'heal_hp_pct', 'heal_hp_all', 'heal_hp_all_pct', 'heal_mp', 'heal_mp_pct', 'revive_pct', 'cure_status'];
export { INCENSE_EFFECTS };

// 手動使用のプレビューと実行で同じ計算を使う。効果のない対象は消費しない。
export function fieldItemChange(data, it, member) {
  if (!member || !FIELD_ITEM_EFFECTS.includes(it?.effect)) return null;
  if (it.effect === 'revive_pct') {
    return member.hp > 0 ? null : { hp: Math.max(1, Math.round(maxHp(data, member) * it.value / 100)) };
  }
  if (it.effect === 'cure_status') {
    const before = member.persist ?? [];
    const persist = before.filter(id => !curedBy(data.statusEffects.get(id), it.name));
    return persist.length === before.length ? null : { persist };
  }
  if (member.hp <= 0) return null;
  const key = it.effect.startsWith('heal_mp') ? 'mp' : 'hp';
  const max = key === 'mp' ? maxMp(data, member) : maxHp(data, member);
  const amount = it.effect.endsWith('_pct') ? max * it.value / 100 : it.value;
  const after = Math.min(max, Math.round(member[key] + amount));
  return after > member[key] ? { [key]: after } : null;
}

export function useItemOutsideBattle(data, game, itemId, index) {
  const it = data.items.get(itemId);
  if (!FIELD_ITEM_EFFECTS.includes(it?.effect)) throw new Error('ここでは使えない');
  if (!(game.items[itemId] > 0)) throw new Error('持っていない');
  const targets = it.effect.startsWith('heal_hp_all') ? game.party : [game.party[index]];
  let changed = false;
  for (const member of targets) {
    const change = fieldItemChange(data, it, member);
    if (!change) continue;
    Object.assign(member, change);
    if (change.persist) {
      for (const id of Object.keys(member.persistState ?? {})) {
        if (!member.persist.includes(id)) delete member.persistState[id];
      }
    }
    changed = true;
  }
  if (!changed) throw new Error('効果のある仲間がいません。');
  if (--game.items[itemId] <= 0) delete game.items[itemId];
  return `${it.name}を使った`;
}
