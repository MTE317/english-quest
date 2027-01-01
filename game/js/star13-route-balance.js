// STEP5/6: approved early-route candidates. Scope the adjustment to a site,
// not a shared monster master. The departure pin keeps older expeditions intact.
export const STAR13_ROUTE_BALANCE_REVISION = 1;
const routes = {
  map2_old_catacombs: {
    map2_catacombs_verm: [.67,.68,1], map2_catacombs_nox: [.72,.72],
    map2_strong_005: [.85,.85],
    skeleton: [.90,.90,null,true], poison_spider: [.90,.90,null,true],
    eq3_road_wisp: [.90,.90,null,true],
  },
  map2_stoneguard_pass: {
    map2_pass_grondel: [.65,.60,2], map2_strong_007: [.85,.85],
  },
  map2_forest_king_gate: {
    map2_gate_bulk: [.69,.66,1], map2_gate_sylvan: [.75,.72,2],
    map2_strong_012: [.84,.78],
  },
  map2_windward_trail: {
    map2_strong_011: [.84,.85], map2_trail_valstorm: [.85,.87,2],
  },
  map3_coral_shoals: {
    map3_coral_shelka: [.73,.66,2],
  },
};

// Called once when the fresh placement is made, before barrier/phase/passive
// initialization. Saved enemies and retry snapshots already contain the stats.
export function applyStar13RouteBalance(data, enemy, dungeonId, formationSize = 1) {
  if (data.star13RouteBalanceRevision !== STAR13_ROUTE_BALANCE_REVISION) return;
  const rule = routes[dungeonId]?.[enemy.monsterId];
  if (!rule || (rule[3] && formationSize < 2)) return;
  const [hp,attack,actions] = rule;
  enemy.hp = enemy.maxHp = Math.max(1, Math.round(enemy.maxHp * hp));
  enemy.str = Math.max(1, Math.round(enemy.str * attack));
  enemy.mag = Math.max(1, Math.round(enemy.mag * attack));
  if (enemy.baseStats) Object.assign(enemy.baseStats, {hp:enemy.maxHp, str:enemy.str, mag:enemy.mag});
  if (actions != null) enemy.actionCount = actions;
}
