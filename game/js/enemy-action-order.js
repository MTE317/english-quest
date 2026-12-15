// 既存マスター・保存済み戦闘では未指定を1回とする。
export function enemyActionCount(enemy) {
  const count = enemy.actionCount ?? 1;
  if (!Number.isInteger(count) || count < 1 || count > 4) {
    throw new Error('敵の行動回数が不正: ' + (enemy.monsterId ?? enemy.id ?? '?'));
  }
  return count;
}

/** 公開データの組み立て後に設定ミスを検出する（闘技場専用敵も含む）。 */
export function validateEnemyActionCounts(data) {
  const counts = data.balance.enemy_action_counts;
  if (counts === undefined) return data;
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) throw new Error('敵の行動回数設定が不正');
  for (const [monsterId, actionCount] of Object.entries(counts)) {
    if (!data.monsters.has(monsterId) || !Number.isInteger(actionCount)) {
      throw new Error('敵の行動回数設定が不正: ' + monsterId);
    }
    enemyActionCount({ monsterId, actionCount });
  }
  return data;
}

/** SPD・乱数で決めた本来の位置を基準に、追加枠を巡の中へ等間隔で分散する。
 * 乱数を増やさず、1回行動だけの行動列には一切手を加えない。
 * 低速の敵も追加枠は先頭側に回り込める。人数不足時の連続行動は許容する。
 */
export function distributeEnemyActions(units, enemies) {
  const length = units.length;
  const slots = units.map((unit, position) => ({ unit, position }));
  for (const [index, unit] of units.entries()) {
    if (unit.side !== 'enemy') continue;
    const count = enemyActionCount(enemies[unit.i]);
    for (let n = 1; n < count; n++) {
      const position = (index + length * n / count) % length;
      const left = Math.floor(position);
      const first = units[left].spd;
      // 行動順を変更する味方スキルにも、元の順位に対応する速度を渡す。
      const second = units[left + 1]?.spd ?? first;
      const spd = first + (position - left) * (second - first);
      slots.push({ position, unit: { ...unit, spd } });
    }
  }
  return slots.sort((a, b) => a.position - b.position).map(slot => slot.unit);
}

/** Pin the configured counts at departure; an older run without this field stays at one. */
export function pinEnemyActionCounts(data, run) {
  run.enemyActionCounts = { ...data.balance.enemy_action_counts };
}

export function enemyActionDataForRun(data, run) {
  if (!run) return data;
  return { ...data, pinnedEnemyActionCounts: run.enemyActionCounts ?? {} };
}
