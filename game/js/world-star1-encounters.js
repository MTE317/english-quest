import { installWorldData } from './world-journey.js?v=enemy-redesign-runtime-1';
import { registerIntroEquipmentRow } from './intro-equipment-trial.js?v=gear12-1';

export const STAR1_ENCOUNTER_REVISION = 'world-enemy-v3';

function registerEnemy(data, site, authored, isBoss) {
  const { id, name, icon, stats, types, weak, resist = [], actions, exp, ap,
    materials: [commonName, rareName, essence] } = authored;
  const common = id + '_mat';
  const rare = id + '_rare';
  if (data.monsters.has(id) || data.materials.has(common) || data.materials.has(rare)
    || data.essenceDefs.get(essence)?.essenceStage !== 1) {
    throw new Error('★1の新規敵・素材が不正です：' + id);
  }
  const statusAffinity = isBoss ? Object.fromEntries([...data.statusEffects.keys()].map(key => [key, '△'])) : {};
  Object.assign(statusAffinity, authored.statusAffinity);
  const skills = actions.map((action, index) => ({
    ...action, id: id + '_' + action.id, basic: index === 0, magic: action.type === 'magic',
  }));
  data.monsters.set(id, {
    id, name, icon, rank: 1, dungeons: [site],
    types, weak, resist, strongWeak: authored.strongWeak ?? [], immune: authored.immune ?? [], statusAffinity, season: 'all',
    role: isBoss ? 'boss' : 'normal', isBoss,
    hpMul: 1, atkMul: 1, defMul: 1, resMul: 1, spdMul: 1,
    magicRate: Number(skills[0].magic), attackElement: skills[0].element, statusRate: 0,
    materialCommon: common, materialRare: rare, baseExp: exp, baseAp: ap,
    fixedStats: stats, skillProfile: { version: 2, level: stats.level, role: '特殊', skills },
  });
  data.monsterMaterialDrops.drops.set(id, { role: isBoss ? 'regionalBoss' : 'strong', star: 1, common, rare, essence });
  for (const [mat, label, kind] of [[common, commonName, 'common'], [rare, rareName, isBoss ? 'boss' : 'rare']]) {
    const row = { id: mat, name: label, rank: 1, kind, sourceMonster: id, monsterMaterialV2: true };
    data.materials.set(mat, row);
    data.monsterMaterialDrops.materials.set(mat, row);
  }
}

function registerShield(data, bossId, { id, name, base, fixed, weight }) {
  const shield = {
    id, name, slot: 'shield', kind: 'shield', star: 1, itemLv: 3, hands: 1,
    unique: true, source: bossId, armorStatus: 'public', armorClassification: 'unique',
    armorBaseStatsV1: base, intrinsicEffects: fixed, excludedCommonIds: Object.keys(fixed),
    uniquePool: {}, recipeDescription: '森境の旧道を守る朽門の騎士の盾。',
  };
  data.equipment.set(id, shield);
  data.armorEquipment.definitions.set(id, shield);
  data.armorEquipment.drops.set(bossId, { total: .65, candidates: [[id, 1]] });
  registerIntroEquipmentRow(data,1,[id,'shield','shield',weight,null,
    Object.fromEntries(Object.entries(base).map(([k,v])=>[k.toLowerCase(),v])),fixed,null]);
}

function oldRoadSections(formations) {
  return formations.map((groups, index) => {
    const floor = index + 1;
    const id = '04-' + floor;
    const counts = {};
    const patterns = groups.map(([weight, enemies], index) => {
      const count = enemies.length;
      counts[count] = (counts[count] ?? 0) + weight;
      return { id: id + '-' + (index + 1), count, weight, enemies, seasonal_variants: {} };
    });
    const pool = [...new Set(groups.flatMap(([, enemies]) => enemies))];
    return { id, battles: 1, floorNumbers: [floor], pool,
      counts: [Math.min(...Object.keys(counts)), Math.max(...Object.keys(counts))],
      formation: { counts, patterns, strong: [], lowSupport: [] } };
  });
}

function splitSections(node, { floor: strongFloor, enemy, earlySwap }) {
  return node.sections.flatMap(section => section.floorNumbers.map(floor => {
    const id = section.id + '-' + floor;
    const result = { ...section, id, battles: 1, floorNumbers: [floor] };
    if (earlySwap && floor < earlySwap.before) {
      const swap = id => id === earlySwap.from ? earlySwap.to : id;
      result.pool = [...new Set(section.pool.map(swap))];
      result.formation = { ...section.formation,
        patterns: section.formation.patterns.map(pattern => ({
          ...pattern, enemies: pattern.enemies.map(swap),
          seasonal_variants: Object.fromEntries(Object.entries(pattern.seasonal_variants)
            .map(([season, variant]) => [season, { ...variant, from: swap(variant.from), to: swap(variant.to) }])),
        })),
      };
    }
    if (floor === strongFloor) {
      const { counts, patterns, strong } = section.formation;
      // 個体数の確率を比例配分し、既存編成の比率を保ったまま単体戦へ10%を割り当てる。
      result.pool = [...section.pool, enemy.id];
      result.counts = [1, section.counts[1]];
      result.formation = {
        ...section.formation,
        counts: { 1: 10, ...Object.fromEntries(Object.entries(counts).map(([count, weight]) => [count, weight * .9])) },
        patterns: [...patterns, { id: id + '-strong', count: 1, weight: 100, enemies: [enemy.id], seasonal_variants: {} }],
        strong: [...strong, enemy.id],
      };
    }
    return result;
  }));
}

export function installStar1Encounters(previous, config) {
  if (config.revision !== STAR1_ENCOUNTER_REVISION || previous.worldRoutes?.encounterRevision !== 'world-enemy-v2') {
    throw new Error('★1の編成・元となる世界の版が不正です。');
  }
  const siteIds = new Set(previous.worldRoutes.nodes.map(node => node.id));
  const bountyEscorts = { ...previous.worldEnemyRedesign.bountyEscorts };
  const data = {
    ...previous, ...(!previous.currentBattleOnly ? {previousEnemyRedesignWorld:previous} : {}),
    worldEnemyRedesign: { ...previous.worldEnemyRedesign, bountyEscorts },
    monsters: new Map([...previous.monsters].map(([id, monster]) => [id, { ...monster }])),
    dungeons: new Map([...previous.dungeons].filter(([id]) => !siteIds.has(id))),
    dropTables: new Map([...previous.dropTables].filter(([id]) => !siteIds.has(id))),
    dungeonFloors: previous.dungeonFloors.filter(row => !siteIds.has(row.dungeonId)),
    materials: new Map(previous.materials), equipment: new Map(previous.equipment),
    monsterMaterialDrops: { ...previous.monsterMaterialDrops,
      drops: new Map(previous.monsterMaterialDrops.drops), materials: new Map(previous.monsterMaterialDrops.materials) },
    armorEquipment: { ...previous.armorEquipment,
      definitions: new Map(previous.armorEquipment.definitions), drops: new Map(previous.armorEquipment.drops) },
  };
  for (const [id, stats] of Object.entries(config.levelChanges)) {
    const monster = data.monsters.get(id);
    monster.fixedStats = { ...monster.fixedStats, ...stats };
    monster.skillProfile = { ...monster.skillProfile, level: stats.level };
  }
  const { boss, formations, shield } = config.oldRoad;
  registerEnemy(data, 'map1_old_road', boss, true);
  registerShield(data, boss.id, shield);
  const nodes = previous.worldRoutes.nodes.map(node => {
    if (node.id === 'map1_old_road') {
      const label = '地域ボス';
      return { ...node, sections: oldRoadSections(formations), bossId: boss.id, bossKind: label,
        fixedBattles: { 3: { id: '04-boss', boss: boss.id, label, enemies: [boss.id], displayOrder: [boss.id] } },
        exits: node.exits.map(exit => ({ ...exit, requiresFinalBoss: true })) };
    }
    const strong = config.strongEncounters[node.id];
    if (!strong) return node;
    registerEnemy(data, node.id, strong.enemy, false);
    if (strong.earlySwap) {
      const { before, from } = strong.earlySwap;
      for (const [key, candidates] of Object.entries(bountyEscorts)) {
        const [site, , floor] = key.split('|');
        if (site === node.key && Number(floor) < before) {
          bountyEscorts[key] = candidates.filter(([ids]) => !ids.includes(from));
        }
      }
    }
    return { ...node, sections: splitSections(node, strong) };
  });
  const rooms = new Map(nodes.map(node => [node.id, node]));
  for (const [id, monster] of data.monsters) {
    monster.dungeons = monster.dungeons.filter(site => {
      const node = rooms.get(site);
      return node?.rank !== 1 || node.sections.some(section => section.pool.includes(id))
        || Object.values(node.fixedBattles).some(fixed => fixed.enemies.includes(id))
        || node.bounties.some(bounty => bounty.id === id);
    });
  }
  return installWorldData(data, { ...previous.worldRoutes, encounterRevision: config.revision, nodes });
}
