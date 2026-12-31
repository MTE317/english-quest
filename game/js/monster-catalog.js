import { TRIAL_DUNGEON_IDS } from './world-map.js?v=canyon-public-1';
import { rareHabitatId, rareSpecies } from './rare-species.js';

export function catalogMonster(data, id) {
  return data.monsters.get(id) ?? rareSpecies.find(m=>m.id===id);
}

export function catalogMonsters(data) {
  if (data.worldRoutes) {
    const ids = new Set(data.worldRoutes.nodes.flatMap(node => node.habitat?.map(entry=>entry.id) ?? [...node.pool,node.bossId]).filter(Boolean));
    for (const node of data.worldRoutes.nodes) {
      const rareId = !node.pending && rareHabitatId(data,node.id);
      if (rareId) ids.add(rareId);
    }
    return [...data.monsters.values(), ...rareSpecies].filter(monster => ids.has(monster.id) || monster.arenaOnly);
  }
  const current = new Set(TRIAL_DUNGEON_IDS);
  return [...data.monsters.values()].filter(monster => monster.arenaOnly || monster.dungeons.some(id => current.has(id)));
}

/** 戦闘画面と詳細ダイアログも図鑑と同じ討伐記録を参照する。 */
export function monsterBattleVisibility(data, game, enemy) {
  const id = enemy.monsterId ?? enemy.id;
  const monster = enemy.rare ? enemy : data.monsters.get(id);
  if (!monster) return {hp:false,mp:false,types:false};
  const known = monsterUnlocks(monster,game.catalog?.defeats?.[id] ?? 0, game.catalog?.affinities?.[id]);
  return {hp:known.hp,mp:known.stats,types:known.types};
}

/** 全種共通の討伐数。UIの未解放表示もこの値を使う。 */
export const MONSTER_UNLOCK_THRESHOLDS = Object.freeze({ hp: 1, types: 1, role: 1, elements: 2, statuses: 3, stats: 4, drops: 5 });

export function monsterUnlocks(monster, defeats = 0, discovery = {}) {
  const t = MONSTER_UNLOCK_THRESHOLDS;
  return {
    elements: defeats >= t.elements || discovery.industryElements===true,
    hp: defeats >= t.hp || Boolean(discovery.hp || discovery.scanned),
    types: defeats >= t.types,
    role: defeats >= t.role,
    statuses: defeats >= t.statuses || discovery.statuses===true,
    stats: defeats >= t.stats,
    drops: defeats >= t.drops,
  };
}
