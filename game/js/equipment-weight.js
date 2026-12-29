import {isFixedEquipmentGear,fixedEquipmentPerformance} from './fixed-equipment.js?v=fixed-equipment-v1';
import {introTrialRow,INTRO_EQUIPMENT_V1} from './intro-equipment-trial.js?v=gear12-1';
// Generation 1: limit the completed loadout, never individual battle effects.
export const WEIGHT_C = 1;

export function usesEquipmentWeight(member) {
  return member?.equipmentWeightGeneration === WEIGHT_C;
}

export function definitionWeight(data, def) {
  if (!def) return null;
  if(def.equipmentSchema==='fixed-equipment-v1')return def.fixedTraits.weight;
  if(def.introEquipmentDefinition)return def.introEquipmentDefinition.weight;
  const rules = data.balance.equipment_weight;
  if (!rules) return null;
  if (def.slot === 'weapon') return rules.weapons[def.kind] ?? null;
  if (def.slot === 'shield') return rules.shields[def.kind] ?? null;
  if (['cloak', 'accessory'].includes(def.slot)) return 0;
  return rules.armor[def.armorWeight]?.[def.slot] ?? null;
}

export function equipmentWeight(data, member, equip = member.equip, job = member.job) {
  if (!usesEquipmentWeight(member)) return null;
  const cap = data.balance.equipment_weight?.caps[job];
  let total = 0;
  for (const gear of Object.values(equip ?? {})) {
    if (!gear) continue;
    const weight = isFixedEquipmentGear(gear)?fixedEquipmentPerformance(data.fixedEquipmentCatalog,gear).fixed.weight:(gear.introEquipmentTrial===INTRO_EQUIPMENT_V1?introTrialRow(data,gear.id)?.weight:null) ?? definitionWeight(data, data.equipment.get(gear.id));
    if (weight == null) return { total: null, cap, ok: false, reason: '重量を確認できない装備を外してください。' };
    total += weight;
  }
  if (!Number.isSafeInteger(cap)) return { total, cap, ok: false, reason: 'ジョブの重量上限が未設定です。' };
  const excess = Math.max(0, total - cap);
  return { total, cap, excess, ok: excess === 0,
    reason: excess ? `装備重量 ${total} / ${cap}（${excess}超過）` : '' };
}

export const weightLabel = w => w?.ok ? `${w.total} / ${w.cap}（残り${w.cap - w.total}）` : w?.reason ?? '';

export function syncWeightGeneration(data, game, run, { town } = {}) {
  const previous = game.equipmentWeightGeneration ?? 0;
  const generation = run ? run.equipmentWeightGeneration ?? run.snapshot?.equipmentWeightGeneration ?? 0
    : town && data.balance.equipment_weight?.enabled === true ? WEIGHT_C : previous;
  if (town && generation === WEIGHT_C) game.equipmentWeightGeneration = generation;
  for (const member of game.party ?? []) {
    if (generation === WEIGHT_C) member.equipmentWeightGeneration = generation;
    else delete member.equipmentWeightGeneration;
  }
  if (town && previous < generation) {
    const blocked = (game.party ?? []).filter(m => !equipmentWeight(data, m)?.ok);
    if (blocked.length) (game.notices ??= []).push(`装備はすべて保持しました。出発前に重量超過を解消してください：${blocked.map(m => m.name).join('、')}`);
  }
}

export function assertExpeditionWeight(data, game, run) {
  if (run) return;
  const member = game.party?.find(m => equipmentWeight(data, m)?.ok === false);
  if (member) throw new Error(`${member.name}：${equipmentWeight(data, member).reason}。仲間画面で装備を見直してください。`);
}

export function validateWeightRules(data) {
  const rules = data.balance.equipment_weight;
  if (!rules) return;
  if (typeof rules.enabled !== 'boolean') throw new Error('装備重量の公開設定が不正です。');
  const positiveInt = n => Number.isSafeInteger(n) && n > 0;
  for (const {id} of data.jobs)
    if (!positiveInt(rules.caps[id])) throw new Error(`重量上限が未設定：${id}`);
  for (const def of data.equipment.values()) {
    const w = definitionWeight(data, def);
    if (!Number.isSafeInteger(w) || w < 0 || (w === 0 && !['accessory', 'cloak'].includes(def.slot)))
      throw new Error(`重量が未設定：${def.id}`);
  }
}
