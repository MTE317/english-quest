import { monsterUnlocks, MONSTER_UNLOCK_THRESHOLDS } from '../monster-catalog.js?v=enemy-category-icons-1';
import { enemyAffinityGroups, catalogAction } from '../monster-catalog-details.js?v=level-relative-playtest-5-star1-1';

import { observedMonsterActions, observedMonsterPassives, enemyAffinityDiscovery } from '../monster-knowledge.js?v=enemy-redesign-runtime-1';
import { visibleEnemyMechanics, pendingEnemyMechanic, enemyAppearanceLabel } from './enemy-redesign-view.js?v=enemy-redesign-runtime-1';

// 能力・相性は討伐数、使用技は実戦での観測記録だけを参照する。
export function battleEnemyDetail(data, game, enemy, round) {
  const id=enemy.monsterId??enemy.id;
  const count=enemy.redesignDerived?0:game.catalog?.defeats?.[id]??0;
  const monster=enemy.rare ? enemy : data.monsters.get(id);
  const known=monster?monsterUnlocks(monster,count,enemyAffinityDiscovery(game,enemy)):{};
  const t=MONSTER_UNLOCK_THRESHOLDS;
  const {groups,statusGroups}=enemyAffinityGroups(data,game,enemy,known);
  const actions=observedMonsterActions(game,enemy).map(skill=>{
    const action=catalogAction(data,skill);
    return {...action, attribute:action.element||'—'};
  });
  return {count, hp:!!known.hp, mp:!!known.stats, types:!!known.types, role:!!known.role, allAffinities:!!known.elements,
    groups, statusGroups, statuses:!!known.statuses, actions,
    passives:observedMonsterPassives(game,enemy), mechanisms:visibleEnemyMechanics(enemy,round),
    specialPending:pendingEnemyMechanic(enemy,round), appearance:enemyAppearanceLabel(enemy),
    thresholds:{hp:t.hp,mp:t.stats,types:t.types,affinities:t.elements,statuses:t.statuses}};
}
