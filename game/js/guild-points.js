import { activeRewardProfile } from './monster-rewards.js?v=gear12-1';
// 名声ポイント：クエストの代わりに、遠征での「初めて」と強敵の討伐で入る。
// 倍率は data/balance.json の guild_points、★ごとの基本値は base_by_star。
// 旧遠征では巻き戻し、新しい地域の遠征では名声と付与済み記録を同時に残す。
import { monsterUnlocks, catalogMonsters } from './monster-catalog.js?v=job-arena-1';
import { worldNode } from './world-journey.js?v=frostoria-2';

const rules = (data) => data.balance.guild_points ?? {};

/** ★ごとの基本値（★12を超える分は★12の値） */
export function guildPointBase(data, star) {
  const base = rules(data).base_by_star ?? [];
  if (!base.length) return 0;
  return base[Math.max(0, Math.min(base.length, Math.round(Number(star) || 1)) - 1)];
}

const mul = (data, key, fallback) => Number(rules(data)[key] ?? fallback);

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

function grant(data, game, run, label, points) {
  if (!(points > 0)) return null;
  game.rankPoints = (game.rankPoints ?? 0) + points;
  const line = { label, points };
  if (run) (run.guildPoints ??= []).push(line);
  return line;
}

/** 戦闘に勝ったあと：ボス・賞金首の討伐と、図鑑の完成。recordMonsterDefeats の後に呼ぶ。 */
export function awardBattleGuildPoints(data, game, run, enemies) {
  const records = ensureGuildRecords(data, game);
  const lines = [];
  const node = worldNode(data, run?.dungeonId);
  for (const enemy of enemies) {
    if (!(enemy.hp <= 0) || !enemy.monsterId) continue;
    const monster = data.monsters.get(enemy.monsterId);
    if (!monster) continue;
    if (enemy.bounty) {
      lines.push(grant(data, game, run, `賞金首 ${monster.name}を討伐`, activeRewardProfile(enemy)?.fame ?? guildPointBase(data, monster.rank) * mul(data, 'bounty_kill_multiplier', 5)));
    } else if (enemy.boss && node?.bossId === monster.id) {
      const first = !records.bosses.includes(monster.id);
      if (first) records.bosses.push(monster.id);
      lines.push(grant(data, game, run, first ? `ボス ${monster.name}を初めて討伐` : `ボス ${monster.name}を討伐`,
        guildPointBase(data, node.rank) * mul(data, first ? 'boss_first_multiplier' : 'boss_repeat_multiplier', first ? 10 : 2)));
    }
  }
  const defeats = game.catalog?.defeats ?? {};
  const inBook = new Map(catalogMonsters(data).map(m => [m.id,m]));
  for (const enemy of enemies) {
    const id = enemy.monsterId;
    if (enemy.rare && (enemy.fled || enemy.hp > 0)) continue;
    const monster = inBook.get(id);
    if (!monster || records.bestiary.includes(id)) continue;
    if (!monsterUnlocks(monster, defeats[id] ?? 0).drops) continue;
    records.bestiary.push(id);
    lines.push(grant(data, game, run, `図鑑「${monster.name}」が完成`, guildPointBase(data, monster.isRare ? enemy.star : monster.rank) * mul(data, 'bestiary_multiplier', 5)));
  }
  return lines.filter(Boolean);
}

const firstClearId = (data, node) => data.worldRoutes?.version === 2 ? node.id : node.key;

/** 地点を初めて踏破したとき */
export function awardFirstClear(data, game, run, node) {
  const records = ensureGuildRecords(data, game);
  if (!node) return null;
  const id = firstClearId(data, node);
  if (records.clears.includes(id)) return null;
  records.clears.push(id);
  return grant(data, game, run, `${node.name}を初めて踏破`, guildPointBase(data, node.rank) * mul(data, 'first_clear_multiplier', 5));
}
