export const MONSTER_STAT_KEYS = ['hp', 'mp', 'str', 'mag', 'def', 'res', 'spd'];

/** モンスターIDごとの固定値。ダンジョンのLv・★・補正には依存しない。 */
export function installMonsterStats(data, rows) {
  if (!rows) return data; // 旧データだけを使う互換テスト・ツール向け。
  const ids = new Set();
  for (const row of rows) {
    const monster = data.monsters.get(row.monster_id);
    const values = Object.fromEntries(['level', ...MONSTER_STAT_KEYS].map(key => [key, Number(row[key])]));
    if (!monster || ids.has(row.monster_id) || !Number.isInteger(values.level) || values.level < 1
      || MONSTER_STAT_KEYS.some(key => !String(row[key] ?? '').trim() || !Number.isFinite(values[key]) || values[key] <= 0)) {
      throw new Error('固定モンスター能力が不正: ' + row.monster_id);
    }
    monster.fixedStats = values;
    monster.statsReview = row.review;
    ids.add(monster.id);
  }
  if (ids.size !== data.monsters.size) throw new Error('固定モンスター能力に未登録のIDがあります');
  return data;
}
