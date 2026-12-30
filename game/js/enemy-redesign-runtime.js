// 出発時に保存された版を使う。基礎能力・命中回避・編成の既存補正は変更しない。
import {applyOrdinaryProfile} from './enemy-ordinary-v2.js?v=enemy-redesign-runtime-1';
import {applySpecialPlacement} from './enemy-redesign-special.js?v=enemy-redesign-runtime-1';
import {assignOrdinaryPassives} from './enemy-redesign-passives.js?v=enemy-redesign-runtime-1';

export function applyEnemyBehaviors(run,enemies,star) {
  if (run.enemyBehaviorRevision!==1) return;
  for (const enemy of enemies) {
    if (!applyOrdinaryProfile(enemy,star)) continue;
    assignOrdinaryPassives(enemy,star);
    applySpecialPlacement(enemy);
  }
}
