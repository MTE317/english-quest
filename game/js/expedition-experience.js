import { currentEncounterRole } from './enemy-placement-role.js';
import { fixedBossIds } from './world-fixed-bosses.js';
import { evaluate } from './expr.js?v=skill-growth-2';

export function usesLevelBasedExpeditionXp(data, dungeonId) {
  const routes = data.worldRoutes;
  return Boolean(data.balance.rewards.level_based_xp && routes?.version === 2 && !routes.legacyMap1Encounter
    && routes.nodes.some(node => node.id === dungeonId));
}

// Rates are based on the destination ★, not the enemy's Lv or the party's
// progress. An explicitly supplied empty array represents a pre-D expedition.
export function collectionExpeditionXpRate(data, dungeonId, rates=data.balance.rewards.level_based_xp?.collection_xp_star_rates) {
  if (!usesLevelBasedExpeditionXp(data,dungeonId)) return 1;
  const rank=data.dungeons.get(dungeonId)?.rank;
  const rate=rates?.[rank-1];
  return Number.isFinite(rate)&&rate>0 ? rate : 1;
}

function battleRewardRole(data, enemy, dungeonId) {
  if (data.currentBattleOnly) return currentEncounterRole(data,enemy);
  if (enemy.bounty) return 'bounty';
  const role = data.monsterMaterialDrops?.drops.get(enemy.monsterId)?.role;
  if (enemy.boss) {
    if (data.monsters.get(enemy.monsterId)?.role === 'boss' && !role) return 'boss';
    if (role === 'midboss') return 'midboss';
    const bosses = ['boss', 'regionalBoss', 'optionalBoss'];
    return bosses.includes(role) || data.dungeons.get(dungeonId)?.bossId === enemy.monsterId ? 'boss' : 'midboss';
  }
  if (enemy.eliteId) return 'elite';
  return (role ?? data.monsters.get(enemy.monsterId)?.role) === 'strong' ? 'strong' : 'normal';
}

function replayRules(data, dungeonId) {
  const rules = data.balance.rewards.level_based_xp?.campaign_balance?.boss_replay;
  const star = data.dungeons.get(dungeonId)?.rank;
  return rules && star >= rules.first_star && star <= rules.last_star ? rules : null;
}

function bossWins(data, game, dungeonId) {
  const recorded = game.catalog?.expeditionBossXpWins?.[dungeonId];
  if (recorded) return recorded;
  if (!(game.cleared?.[dungeonId] > 0)) return [];
  // Older saves recorded a full clear but did not track each fixed boss.
  const node = data.worldRoutes?.nodes.find(node => node.id === dungeonId);
  return Object.values(node?.fixedBattles ?? {}).flatMap(fixedBossIds);
}

export function recordExpeditionBossXpWins(data, game, dungeonId, enemies) {
  if (!replayRules(data, dungeonId)) return;
  const defeated = enemies.filter(enemy => enemy.boss && !enemy.bounty).map(enemy => enemy.monsterId);
  if (!defeated.length) return;
  const wins = [...new Set([...bossWins(data, game, dungeonId), ...defeated])];
  const records = (game.catalog ??= {}).expeditionBossXpWins ??= {};
  records[dungeonId] = wins;
}

function campaignMultiplier(data, game, enemy, dungeonId, role) {
  const star = data.dungeons.get(dungeonId)?.rank;
  if (star === 1) {
    const rules = data.balance.rewards.level_based_xp.campaign_balance?.star1;
    if (!rules) return 1;
    const [min, max] = rules.normal_levels;
    if (role === 'normal' && enemy.lv >= min && enemy.lv <= max) return rules.normal;
    if (role === 'strong') return rules.strong;
    if (role === 'boss') return rules.boss[enemy.monsterId] ?? 1;
    return 1;
  }
  const rules = replayRules(data, dungeonId);
  if (rules?.[role] && game && bossWins(data, game, dungeonId).includes(enemy.monsterId)) return rules[role];
  return 1;
}

/** An enemy's XP before the recipient's level, equipment and quiz modifiers. */
export function levelBasedEnemyXp(data, enemy, dungeonId, {game, campaignBalance = true} = {}) {
  const rules = data.balance.rewards.level_based_xp;
  const role = battleRewardRole(data, enemy, dungeonId);
  const speciesRole = data.monsters.get(enemy.monsterId)?.skillProfile?.role;
  const speciesMultiplier = rules.species_multipliers[enemy.monsterId]
    ?? rules.species_role_multipliers[speciesRole] ?? 1;
  const standard = evaluate(rules.standard_enemy, { Lv: enemy.lv }) * speciesMultiplier * (rules.role_multipliers[role] ?? 1);
  return standard * (campaignBalance ? campaignMultiplier(data, game, enemy, dungeonId, role) : 1);
}
