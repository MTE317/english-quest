// 独立した期待値。旧比較経路を現行の難易度条件へ揃え、その他の差分は許容しない。
export function expectedSiteBossRates(site, id) {
  if (site === 'map6_ice_arena' && id === 'map6_dorgan') return [.85,.90];
  if (site === 'map19_last_arena' && id === 'map19_arvel') return [.80,.90];
  return [1,1];
}

export function expectedSiteBossTuning(site, enemies) {
  for (const enemy of enemies) {
    const [hp, atk] = expectedSiteBossRates(site,enemy.monsterId);
    if (!enemy.boss || hp === 1) continue;
    enemy.hp = enemy.maxHp = Math.round(enemy.maxHp*hp);
    enemy.str = Math.round(enemy.str*atk);
    enemy.mag = Math.round(enemy.mag*atk);
    if (enemy.baseStats) Object.assign(enemy.baseStats,{hp:enemy.maxHp,str:enemy.str,mag:enemy.mag});
  }
  return enemies;
}
