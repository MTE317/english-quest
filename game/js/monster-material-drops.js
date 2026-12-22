import { ENCHANT_POWDER_ID, STONE_STAGES } from './workshop-materials.js?v=difficulty-equipment-1';

// 新規に生成しない旧エリートは、保存済み戦闘の決着時のみ従来の素材倍率を使う。
export const savedRareMultiplier = enemy => enemy.eliteId === 'elite' ? 3 : 1;

const slots = ['common','rare','essence','stone','powder'];
const roles = ['normal','strong','seasonal','midboss','regionalBoss','optionalBoss','bounty'];
const stoneBand = star => Math.min(4, Math.floor((star - 1) / 2));
const quantity = n => Number.isSafeInteger(n) && n > 0;

export function installMonsterMaterialDrops(data, config) {
  if (!config) return data;
  const fail = key => { throw new Error('素材ドロップマスターが不正：' + key); };
  const sites = new Set(data.worldRoutes?.nodes?.map(node => node.id));
  if (!quantity(config.version) || sites.size !== 45) fail('公開地点');
  for (const role of roles) for (const slot of slots) {
    const [chance,min,max] = config.grades[role]?.[slot] ?? [];
    if (!(chance > 0 && chance <= 1) || !quantity(min) || !quantity(max) || min > max) fail(role + ':' + slot);
  }
  if (config.stoneWeights.length !== 5 || config.stoneWeights.some(weights =>
    weights.length !== STONE_STAGES.length || weights.some(n => !Number.isSafeInteger(n) || n < 0)
    || weights.reduce((sum,n) => sum + n,0) !== 100)) fail('強化石');
  const materials = new Map(), drops = new Map(), names = new Set();
  for (const [id,name,rank,kind,sourceMonster] of config.materials) {
    if (!id || !name || materials.has(id) || names.has(name) || !quantity(rank)
      || !['common','rare','boss'].includes(kind) || data.essenceDefs.has(id)
      || !data.monsters.has(sourceMonster)) fail(id);
    const previous = data.materials.get(id);
    materials.set(id,{...previous,id,name,rank,kind,sourceMonster,monsterMaterialV2: true});
    names.add(name);
  }
  for (const [id,role,star,common,rare,essence] of config.monsters) {
    const basic = materials.get(common), signature = materials.get(rare);
    if (drops.has(id) || !roles.includes(role) || basic?.kind !== 'common' || !signature || signature.kind === 'common'
      || [basic,signature].some(row => row.rank !== star || row.sourceMonster !== id)
      || data.essenceDefs.get(essence)?.essenceStage !== Math.ceil(star / 3)) fail(id);
    drops.set(id,{role,star,common,rare,essence});
  }
  if (drops.size !== 236 || materials.size !== drops.size * 2) fail('件数');
  for (const [id,material] of materials) data.materials.set(id,material);
  data.monsterMaterialDrops = {version:config.version,sites,drops,materials,grades:config.grades,stoneWeights:config.stoneWeights};
  return data;
}

export function usesMonsterMaterialDrops(data, run, dungeonId = run?.dungeonId) {
  const config = data.monsterMaterialDrops;
  return Boolean(config && run?.monsterMaterialDropVersion === config.version && config.sites.has(dungeonId));
}

export function monsterMaterialRows(data, monsterId, intro = false) {
  const config = data.monsterMaterialDrops;
  const drop = config?.drops.get(monsterId);
  if (!drop) return [];
  const ids = {common:drop.common,rare:drop.rare,essence:drop.essence,powder:ENCHANT_POWDER_ID};
  return slots.map(slot => {
    const solid = intro && data.introCrafting?.solidDrops.get(drop.role);
    const [chance,min,max] = solid && (slot==='common'||slot==='rare')
      ? [solid[slot==='common'?0:1],1,1] : config.grades[drop.role][slot];
    return {slot,id:ids[slot],chance,min,max,
      ...(slot === 'stone' ? {weights:config.stoneWeights[stoneBand(drop.star)]} : {})};
  });
}

export function materialCandidates(data, monsterId, intro = false, { workshopOnly = false, noStone = false } = {}) {
  return monsterMaterialRows(data,monsterId,intro).filter(row => (!workshopOnly || isWorkshopDrop(row.slot)) && !(noStone && row.slot==='stone')).flatMap(({slot,id,chance,min,max,weights}) =>
    slot === 'stone' ? weights.flatMap((weight,i) => weight ? [{id:STONE_STAGES[i].id,chance:chance * weight / 100,min,max}] : [])
      : [{id,chance,min,max}]);
}

const isWorkshopDrop = slot => slot === 'essence' || slot === 'stone' || slot === 'powder';

export function rollMonsterMaterials(data, enemy, rng, materialBonus = 0, intro = false, { workshopOnly = false, noStone = false } = {}) {
  const result = [];
  for (const {slot,id,chance,min,max,weights} of monsterMaterialRows(data,enemy.monsterId,intro)) {
    if ((workshopOnly && !isWorkshopDrop(slot)) || (noStone && slot==='stone')) continue;
    // 通常エッセンス補正は従来通り。汎用エリート補正は固有レア枠だけ。両方とも上限100%。
    const multiplier = slot === 'essence' ? Math.max(0,1 + materialBonus)
      : slot === 'rare' ? savedRareMultiplier(enemy) : 1;
    if (rng() >= Math.min(intro && (slot==='common'||slot==='rare') ? .99 : 1,chance * multiplier)) continue;
    let material = id;
    if (slot === 'stone') {
      let roll = rng() * 100;
      const selected = weights.findIndex(weight => (roll -= weight) < 0);
      material = STONE_STAGES[selected].id;
    }
    result.push({id:material,count:min === max ? min : min + Math.floor(rng() * (max - min + 1))});
  }
  return result;
}
