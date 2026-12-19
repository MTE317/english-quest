import { evaluate } from './expr.js?v=skill-growth-2';

export function usesLevelBasedExpeditionXp(data, dungeonId) {
  const routes = data.worldRoutes;
  return Boolean(data.balance.rewards.level_based_xp && routes?.version === 2 && !routes.legacyMap1Encounter
    && routes.nodes.some(node => node.id === dungeonId));
}

function battleRewardRole(data, enemy, dungeonId) {
  if (enemy.bounty) return 'bounty';
  const role = data.monsterMaterialDrops?.drops.get(enemy.monsterId)?.role;
  if (enemy.boss) {
    if (role === 'midboss') return 'midboss';
    const bosses = ['boss', 'regionalBoss', 'optionalBoss'];
    return bosses.includes(role) || data.dungeons.get(dungeonId)?.bossId === enemy.monsterId ? 'boss' : 'midboss';
  }
  if (enemy.eliteId) return 'elite';
  return role === 'strong' ? 'strong' : 'normal';
}

/** An enemy's XP before the recipient's level, equipment and quiz modifiers. */
export function levelBasedEnemyXp(data, enemy, dungeonId) {
  const rules = data.balance.rewards.level_based_xp;
  const role = battleRewardRole(data, enemy, dungeonId);
  const speciesRole = data.monsters.get(enemy.monsterId)?.skillProfile?.role;
  const speciesMultiplier = rules.species_multipliers[enemy.monsterId]
    ?? rules.species_role_multipliers[speciesRole] ?? 1;
  return evaluate(rules.standard_enemy, { Lv: enemy.lv }) * speciesMultiplier * (rules.role_multipliers[role] ?? 1);
}
