import { materialCandidates } from '../../js/monster-material-drops.js?v=step9-debug-cleanup-1';
import { essenceConversionTarget } from '../../js/essences.js?v=gear12-1';
import { materialsForEnemy } from '../../js/loot.js?v=step9-debug-cleanup-1';
import { snapshotRewardProfile } from '../../js/monster-rewards.js?v=step9-debug-cleanup-1';

const sourceIndexes = new WeakMap();

/** 新しい遠征の報酬処理と同じ条件からドロップ候補を逆引きする。 */
function materialSources(data) {
  if (sourceIndexes.has(data)) return sourceIndexes.get(data);
  const byMaterial = new Map();
  const seasons=data.seasonCalendarRetired?[{id:"all"}]:data.seasons;
  for (const node of data.worldRoutes?.nodes ?? []) {
    const encounters = new Map();
    const offer = (id, role) => {
      if (id) encounters.set(role + ':' + id, { id, role });
    };
    for (const section of node.sections ?? []) {
      const patterns = section.formation?.patterns;
      if (patterns) {
        for (const row of patterns.filter(x => x.weight > 0 && section.formation.counts[x.count] > 0)) {
          for (const { id: season } of seasons) {
            const variant = row.seasonal_variants?.[season];
            for (const [slot, id] of row.enemies.entries()) {
              if (variant?.slot !== slot || variant.chance < 1) offer(id, 'normal');
              if (variant?.slot === slot && variant.chance > 0) offer(variant.to, 'normal');
            }
          }
        }
      } else {
        for (const id of section.pool) offer(id, 'normal');
      }
    }
    if (!node.sections?.length) for (const id of node.pool ?? []) offer(id, 'normal');
    for (const battle of Object.values(node.fixedBattles ?? {})) {
      for (const id of battle.enemies) offer(id, id === battle.boss ? 'boss' : 'normal');
    }
    offer(node.bossId, 'boss');
    for (const bounty of node.bounties ?? []) {
      offer(bounty.id, 'bounty');
      const escorts = data.worldEnemyRedesign?.bountyEscorts;
      if (!escorts) continue;
      for (const floor of bounty.floors) for (const { id: season } of seasons) {
        for (const [size, chance] of Object.entries(bounty.escortCounts)) {
          if (chance <= 0) continue;
          const key = [node.key, bounty.id, floor, season, size].join('|');
          for (const [ids, weight] of escorts[key] ?? []) {
            if (weight > 0) for (const id of ids) offer(id, 'normal');
          }
        }
      }
    }
    for (const { id, role } of encounters.values()) {
      const enemy = { monsterId: id, boss: role === 'boss', bounty: role === 'bounty',
        rewardProfile: snapshotRewardProfile(data, id) };
      const materials = data.monsterMaterialDrops?.sites.has(node.id) ? materialCandidates(data,id) : materialsForEnemy(data, node.id, enemy, () => 0, 0,
        { map1CraftingVersion: data.map1Crafting?.version, regionalCraftingVersion: data.regionalCrafting?.version, regionalEssenceVersion: data.regionalCrafting?.essenceVersion });
      for (const { id: material } of materials) {
        const entries = byMaterial.get(material) ?? new Map();
        entries.set(node.key + ':' + id, { node, id });
        byMaterial.set(material, entries);
      }
    }
  }
  sourceIndexes.set(data, byMaterial);
  return byMaterial;
}

export function knownCraftMaterialSources(data, game, materialId) {
  const visited = new Set(game.worldJourney?.visited);
  const seen = new Set(game.catalog?.monsters);
  if (data.introCrafting?.ids.has(materialId)) {
    return data.worldRoutes.nodes.flatMap(node=>
      data.introCrafting.sites.get(node.id)?.some(([id])=>id===materialId) &&
      (visited.has(node.key) || game.cleared?.[node.id]>0 || node.id==='map1_grassland')
        ? [{name:node.name,enemies:[],via:null,gathering:true}] : []);
  }
  if (!seen.size) return [];
  const index = materialSources(data);
  const paths = new Map();
  for (const [id, entries] of index) {
    const converted = id !== materialId;
    if (converted && essenceConversionTarget(data, id) !== materialId) continue;
    for (const { node, id: enemyId } of entries.values()) {
      if (!seen.has(enemyId) || !(visited.has(node.key) || game.cleared?.[node.id] > 0)) continue;
      const key = node.key + ':' + id;
      const path = paths.get(key) ?? {
        name: node.name, enemies: new Set(), via: converted ? data.materials.get(id).name : null,
      };
      path.enemies.add(data.monsters.get(enemyId).name);
      paths.set(key, path);
    }
  }
  return [...paths.values()].map(path => ({ ...path, enemies: [...path.enemies] }));
}
