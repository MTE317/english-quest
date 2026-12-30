import {individualExtraReleaseReady,applyIndividualExtra} from './enemy-redesign-individual-extra.js?v=enemy-redesign-runtime-3';
// 出発時に保存された版を使う。基礎能力・命中回避・編成の既存補正は変更しない。
import {applyOrdinaryProfile} from './enemy-ordinary-v2.js?v=enemy-redesign-runtime-1';
import {applySpecialPlacement,specialDesignPlacementIds,specialReleaseReady} from './enemy-redesign-special.js?v=enemy-redesign-runtime-3';
import {bossPlacementFor,bossReleaseReady,individualReleaseReady,applyBossRedesign,applyIndividualRedesign} from './enemy-redesign-bosses.js?v=enemy-redesign-runtime-3';
import {individualPlacements} from './enemy-redesign-boss-data.js?v=enemy-redesign-runtime-2';
import {reassessEnemyProfile} from './status-balance.js';
import {assignBossPassives,assignOrdinaryPassives} from './enemy-redesign-passives.js?v=enemy-redesign-runtime-3';

// Freeze release membership at departure. Future PRs may add new placement
// IDs without changing behavior in an already-departed expedition.
export function pinEnemyBehaviorRelease(run) {
  run.enemyBossRevision=1;
  run.enemyBossReleaseIds=[...bossReleaseReady].filter(id=>!specialDesignPlacementIds.has(id)||specialReleaseReady.has(id));
  run.enemyIndividualReleaseIds=[...new Set([...individualReleaseReady,...individualExtraReleaseReady])];
}

export function applyEnemyBehaviors(run,enemies,star) {
  if (run.enemyBehaviorRevision!==1) return;
  for (const enemy of enemies) {
    if (!applyOrdinaryProfile(enemy,star)) continue;
    assignOrdinaryPassives(enemy,star);
    applySpecialPlacement(enemy);
  }
  if(run.enemyBossRevision!==1)return;
  // Unverified placements remain on the previously released tactics.
  // The approved rollout set is immutable for this departure revision.
  const id=bossPlacementFor(run,enemies);
  if(id&&run.enemyBossReleaseIds?.includes(id)){
    for(const enemy of enemies)if(!enemy.skillProfile?.redesignOrdinary)reassessEnemyProfile(enemy,star);
    applyBossRedesign(run,enemies);
    for(const enemy of enemies)if(enemy.redesignBossPlacement===id){
      assignBossPassives(enemy,id);applySpecialPlacement(enemy,id);
    }
  }
  for(const enemy of enemies){
    if(enemy.boss||enemy.bounty||enemy.rare||enemy.redesignBossPlacement||enemy.skillProfile?.redesignOrdinary)continue;
    const individual=individualPlacements[enemy.monsterId+'@'+star];
    if(!individual||!run.enemyIndividualReleaseIds?.includes(individual.id))continue;
    reassessEnemyProfile(enemy,star);
    applyIndividualRedesign(run,[enemy],star);
    applyIndividualExtra(enemy);
    if(enemy.redesignIndividual)applySpecialPlacement(enemy);
  }
}
