import {refreshedEssenceWeight} from './essence-grades.js?v=essence-refresh-1';
import { craftMaterialReservations } from './craft-access.js?v=difficulty-equipment-1';
import { usesAffixV2 } from './affix-rulebook-v2.js?v=difficulty-equipment-1';
// 通常素材の固定対応表と、町での無料変換。既存セーブの在庫は自動変更しない。
export const essenceStage = star => Math.ceil(Number(star) / 3);

export function installEssenceData(data, config) {
  if (!config) return data;
  if (!Number.isInteger(config.conversionCount) || config.conversionCount < 1) throw new Error('エッセンスの変換数が不正です。');
  data.essences = config;
  data.essenceDefs = new Map();
  for (const family of config.families) for (const stage of config.stages) {
    const id = `essence_${family.id}_${stage.id}`;
    const def = { id, name: `${family.name}の${stage.name}`, rank: stage.minStar,
      kind: 'essence', essenceStage: stage.id, essenceFamily: family.id,
      element: family.element ?? '', sourceMonster: '', season: '', types: family.types ?? [] };
    if (data.materials.has(id)) throw new Error(`エッセンスIDが重複しています：${id}`);
    data.materials.set(id, def);
    data.essenceDefs.set(id, def);
  }
  for (const [id, target] of Object.entries(config.conversions)) {
    const mat = data.materials.get(id), essence = data.essenceDefs.get(target);
    if (!mat || mat.kind !== 'common' || !essence || essenceStage(mat.rank) !== essence.essenceStage)
      throw new Error(`素材の変換先が不正です：${id}`);
  }
  return data;
}

export function genericCraftNeed(data, star) {
  if (!data.essences) return { count: 4, minRank: star, kind: 'common', text: `★${star}以上の通常素材` };
  const stage = essenceStage(star);
  return { count: data.essences.genericCraftCount, kind: 'essence', exactStage: stage,
    text: `第${stage}段階のエッセンス（種類不問）` };
}

export function essenceWeight(data, def, material) {
  if (!material) return 1;
  if (material.kind !== 'essence') return 4;
  const revised=refreshedEssenceWeight(data,def,material);
  if(revised!=null)return revised;
  const gap = Math.max(0, essenceStage(def.star) - material.essenceStage);
  return data.essences.enchantWeights[Math.min(gap, data.essences.enchantWeights.length - 1)];
}

export function essenceConversionTarget(data, materialId) {
  if (data.monsterMaterialDrops) return null;
  return (usesAffixV2(data) ? data.affixV2.conversions[materialId] : null)
    ?? data.essences?.conversions[materialId] ?? null;
}

export function conversionPreview(data, game, { reserveCraftMaterials = true } = {}) {
  if (!data.essences) return [];
  const groups = new Map();
  const reservations = reserveCraftMaterials ? craftMaterialReservations(data) : null;
  for (const [id, count] of Object.entries(game.storage?.materials ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    const target = essenceConversionTarget(data,id);
    if (!target || !Number.isSafeInteger(count) || count <= 0) continue;
    const group = groups.get(target) ?? { id: target, name: data.materials.get(target).name, total: 0, reserved: 0, sources: [] };
    const reserved = Math.min(count, reservations?.get(id) ?? 0);
    group.total += count - reserved;
    group.reserved += reserved;
    group.sources.push({ id, name: data.materials.get(id).name, count, available: count - reserved, reserved });
    groups.set(target, group);
  }
  return [...groups.values()].map(group => ({ ...group,
    output: Math.floor(group.total / data.essences.conversionCount),
    remainder: group.total % data.essences.conversionCount,
    owned: game.storage.materials[group.id] ?? 0,
  })).sort((a, b) => a.id.localeCompare(b.id));
}

export function convertMaterials(data, game, { essenceId = null, count = null } = {}) {
  if (count !== null && (!Number.isSafeInteger(count) || count < 1 || !essenceId)) throw new Error('変換個数が不正です。');
  // 個別IDを明示した内部操作と異なり、画面の一括操作では余剰だけを消費する。
  const groups = conversionPreview(data, game, { reserveCraftMaterials: !essenceId })
    .filter(g => !essenceId || g.id === essenceId);
  if (essenceId && (!groups.length || (count !== null && count > groups[0].output))) throw new Error('変換できる通常素材が足りません。');
  const plan = groups.filter(g => g.output > 0).map(g => ({ ...g, amount: count ?? g.output }));
  if (!plan.length) throw new Error('変換できる通常素材が足りません。');
  const stock = game.storage.materials;
  // 全件確認後にまとめて消費し、端数を元の素材として残す。
  for (const group of plan) {
    let needed = group.amount * data.essences.conversionCount;
    for (const source of group.sources) {
      const take = Math.min(needed, source.available);
      if (!take) continue;
      stock[source.id] -= take;
      if (!stock[source.id]) delete stock[source.id];
      needed -= take;
    }
    stock[group.id] = (stock[group.id] ?? 0) + group.amount;
  }
  return plan.map(g => `${g.name}×${g.amount}`).join('・') + 'に変換した。';
}
