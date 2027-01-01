import {makeEnemy} from './battle.js?v=collection-xp-d-1';
import {activeEnemyConceptRevision,applyEnemyConcepts} from './enemy-concepts.js';
import {pinEnemyActionCounts,enemyActionDataForRun} from './enemy-action-order.js';
import {CHAMPION_TIERS} from './arena-champions.js?v=collection-xp-d-1';
import {JOB_ARENA_TIERS} from './arena-jobs.js?v=inheritance-gates-2';
import {LEVEL_RELATIVE_PLAYTEST_REVISION,applyLevelRelativeArenaPlaytestBalance} from './level-relative-playtest-balance.js?v=level-relative-playtest-5-star1-1';

// Only pin at admission. Older ready runs and saved battles retain their data.
export function pinArenaPlaytestBalance(data,run) {
  if(data.currentBattleOnly&&data.fixedEquipmentPublicRelease)
    run.levelRelativePlaytestRevision=LEVEL_RELATIVE_PLAYTEST_REVISION;
}

export function makeArenaEnemies(data,run,tier) {
  const enemies=[makeEnemy(enemyActionDataForRun(data,run),tier.enemyId,{lv:tier.recommendedLevel,boss:true})];
  applyEnemyConcepts(run,enemies);
  applyLevelRelativeArenaPlaytestBalance(run,enemies);
  return enemies;
}

// The catalog shows what a newly admitted challenge would generate.
export function previewArenaEnemy(data,monster) {
  if(!monster.arenaOnly)return undefined;
  const tier=[...CHAMPION_TIERS,...JOB_ARENA_TIERS].find(t=>t.enemyId===monster.id);
  if(!tier)return undefined;
  const run={challenge:'arena',arenaTier:tier.id,enemyConceptRevision:activeEnemyConceptRevision(data)};
  pinEnemyActionCounts(data,run);
  pinArenaPlaytestBalance(data,run);
  return makeArenaEnemies(data,run,tier)[0];
}
