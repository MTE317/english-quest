import { materialCleanupActive, CLEANUP_GOLD_BY_STAR } from './material-cleanup.js?v=loot-search-1';
// Published economic contract: no route-template income multipliers or old ranks.
import { currentEncounterRole } from './enemy-placement-role.js';
import { roundEquipmentGold } from './gold.js?v=skill-growth-2';

export const worldEconomyActive = data => data.worldEconomyVersion === 1;

export function worldReferenceGold(data, star) {
  const value = data.balance.world_economy.referenceGoldByStar[star - 1];
  if (!Number.isSafeInteger(value) || value <= 0) throw Error('公開経済の★が不正：' + star);
  return value;
}
export function worldBattleGoldBudget(data, star, enemies) {
  const eligible = enemies.filter(e => !e.rare);
  if (!eligible.length) return 0;
  const cfg = data.balance.world_economy;
  const roles = eligible.map(e => cfg.roleWeights[currentEncounterRole(data,e)]);
  return worldReferenceGold(data,star) / cfg.referenceBattles
    * (1 + cfg.extraEnemyWeight * (eligible.length - 2)) * Math.max(...roles)
    * (materialCleanupActive(data)?CLEANUP_GOLD_BY_STAR[star-1]:1);
}
export function worldEnemyGold(data, star, enemy, enemies) {
  if (enemy.rare) return 0;
  const eligible = enemies.filter(e => !e.rare);
  const weight = e => data.balance.world_economy.roleWeights[currentEncounterRole(data,e)];
  return worldBattleGoldBudget(data,star,eligible) * weight(enemy)
    / eligible.reduce((sum,e) => sum + weight(e),0);
}
export function worldBountyPrize(data, star) {
  return roundEquipmentGold(worldReferenceGold(data,star) * data.balance.world_economy.bountyPrizeRatio);
}
export function installWorldEconomy(data) {
  const cfg = data.balance.world_economy;
  if (cfg?.version !== 1 || cfg.referenceGoldByStar.length !== 12 ||
      cfg.sale.manaByStar.length !== 12 || cfg.sale.essenceByGrade.length !== 5 ||
      cfg.jobMaterialsByRank.length !== 5) throw Error('公開経済設定が不正');
  data.worldEconomyVersion = cfg.version;
  for (let star=1;star<=12;star++) worldReferenceGold(data,star);
  const old = data.balance.equipment_economy, shop = cfg.workshop;
  data.balance = {...data.balance, equipment_economy:{
    ...old, workshopIncomeByStar:cfg.referenceGoldByStar,
    manaMilestones:shop.manaMilestones,
    starStones:{...old.starStones,costs:shop.stoneCosts},
    enhance:{...old.enhance,goldIncomeRatios:shop.goldIncomeRatios},
    enchant:Object.fromEntries(Object.entries(old.enchant).map(([key,row])=>[key,{...row,...shop.enchant[key]}])),
  }};
  data.rewardProfiles = {...data.rewardProfiles};
  for (const node of data.worldRoutes.nodes) {
    node.bounties = (node.bounties ?? []).map(bounty => {
      const gold = worldBountyPrize(data,bounty.rewardStar ?? node.rank);
      const profile = data.rewardProfiles[bounty.id];
      if (profile?.role !== 'bounty') throw Error('賞金首の報酬設定が不正：'+bounty.id);
      data.rewardProfiles[bounty.id] = {...profile,gold};
      return {...bounty,rewardGold:gold};
    });
  }
  data.alchemyRecipes = data.alchemyRecipes.map(recipe => {
    const info = data.items.get(recipe.result)?.alchemyV2;
    if (!info) return recipe;
    const gold = cfg.alchemyPrices[info.family]?.[info.grade-1];
    if (!Number.isSafeInteger(gold) || gold <= 0) throw Error('調合価格が未設定：'+recipe.result);
    return {...recipe,gold};
  });
  return data;
}
