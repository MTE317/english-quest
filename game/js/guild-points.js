// Legacy record initialization for explicit comparison profiles only.
import { monsterUnlocks, catalogMonsters } from './monster-catalog.js?v=enemy-category-icons-1';

const firstClearId = (data, node) => data.worldRoutes?.version === 2 ? node.id : node.key;

export function ensureGuildRecords(data, game) {
  const records = (game.guildRecords ??= {});
  if (records.version === 1) return records;
  // 導入前のセーブ：すでに済ませた「初めて」はポイントなしで記録だけ付ける（クエストで受け取り済みのため）。
  const cleared = game.cleared ?? {};
  const defeats = game.catalog?.defeats ?? {};
  records.clears = (data.worldRoutes?.nodes ?? []).filter(n => (cleared[n.id] ?? 0) > 0).map(n => firstClearId(data, n));
  records.bosses = [...new Set((data.worldRoutes?.nodes ?? []).map(n => n.bossId).filter(id => id && (defeats[id] ?? 0) > 0))];
  records.bestiary = catalogMonsters(data)
    .filter(m => monsterUnlocks(m, defeats[m.id] ?? 0).drops).map(m => m.id);
  records.version = 1;
  return records;
}
