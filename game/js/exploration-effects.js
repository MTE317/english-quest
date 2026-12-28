// Public gold-only exploration effects. Costs are per departure, not per battle.
export const EXPLORATION_FEES = Object.freeze({
  monster:Object.freeze([50,80,120,300,500,700,1200,1800,2400,3500,6000,8000]),
  discovery:Object.freeze([80,120,200,450,750,1100,1800,2700,3600,5200,9000,12000]),
});
export function explorationMonsterWeight(data,game,id) {
  const m=data.monsters.get(id);
  const role=data.monsterMaterialDrops?.drops.get(id)?.role ?? m?.role;
  if(!m||!['normal','strong'].includes(role)||m.isBoss||(m.season&&m.season!=='all'))return 1;
  if((game.catalog?.defeats?.[id]??0)>0)return 1;
  return game.catalog?.monsters?.includes(id)?3:5;
}
export function explorationPatternWeight(data,game,pattern) {
  return Math.max(1,...pattern.enemies.map(id=>explorationMonsterWeight(data,game,id)));
}
export function hasExplorationMonsters(data,game,siteId) {
  return data.dungeonFloors.some(row=>row.dungeonId===siteId&&!row.worldFixedEncounter
    &&row.worldEncounter?.formation?.patterns.some(p=>explorationPatternWeight(data,game,p)>1));
}
