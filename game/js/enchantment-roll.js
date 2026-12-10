import { rarityFirstGear } from './rarity-first.js?v=ordinary-rarity-ap-1';
import { facilityLevel } from './facilities.js';
import { AFFIX_V2, usesAffixV2, rollAffixV2, affixWorkshopMultiplier, affixV2CommonBasis, affixV2UniqueBasis, affixV2Sample, randomOnHitCandidate } from './affix-rulebook-v2.js?v=difficulty-equipment-1';
import { activeAffixGeneration } from './equipment-rulebook.js?v=equipment-generation-1';
import { roundEquipmentGold } from './gold.js?v=skill-growth-2';
import { equipmentTier, rarityBonus } from './equipment-scaling.js?v=rarity-release-1';

const round = value => Math.round(value * 10) / 10;
const between = (rng, min, max) => Math.min(max, Math.floor(rng() * (max - min + 1)) + min);
const category = slot => ['head', 'body', 'arm', 'shield'].includes(slot) ? 'armor' : slot;
const family = key => key.split(':')[0];
const SPECIAL = new Set(['ELEMENT', 'ENDURE']);

export const uniqueGear = (def, gear) => Boolean(def?.unique || def?.recipeId || gear?.crafted);
export const numericEffect = key => !SPECIAL.has(family(key));
export const rarityRange = (data, rarity) => {
  const base = data.rarityTable.find(row => row.id === rarity)?.effects ?? 0;
  return [base, base + 2];
};
export function enchantCost(data, def, mode = 'full') {
  const pricing = data.balance?.equipment_economy;
  const rule = pricing?.enchant?.[mode];
  const economy = data.economy.get(def.star);
  const income = pricing?.workshopIncomeByStar?.[def.star - 1] ?? economy?.run_income;
  return rule ? roundEquipmentGold(Number(income) * rule.goldIncomeRatio)
    : Number(economy?.craft_gold ?? 0) * 2;
}
export function facilityValueMul(data, game, generation = activeAffixGeneration(data)) {
  const level = facilityLevel(data, game, 'workshop');
  return affixWorkshopMultiplier(data, level, generation) ?? Number(data.enchantGrades.find(row =>
    Number(row.workshop_rank) === level)?.value_mul ?? 0.7);
}

function rulesFor(data, slot) {
  const kind = category(slot);
  const rules = data.affixes.filter(row => row.slot === kind && row.stat !== 'VS_DEBUFFED').map(row => ({ ...row }));
  for (const override of data.enchantOverrides ?? []) {
    if (override.slot !== kind) continue;
    const old = rules.find(row => row.stat === override.stat);
    if (old) old.max = Number(override.max);
    else rules.push({ slot: kind, stat: override.stat, min: Number(override.max) / 2,
      max: Number(override.max), scales: false, weight: 3 });
  }
  return rules;
}

export function candidates(data, slot) {
  const kinds = rulesFor(data, slot);
  return kinds.flatMap(row => {
    const options = row.stat === 'TYPE_BONUS' ? [...data.monsterTypes.keys()].map(id => `TYPE_BONUS:${id}`)
      : ['ELEMENT', 'ELEM_DMG', 'ELEM_RES'].includes(row.stat)
        ? [...data.elements.values()].filter(e => e.id !== 'none').map(e => `${row.stat}:${e.id}`)
      : ['STATUS_RATE', 'STATUS_RES', 'VS_STATUS'].includes(row.stat)
        ? [...data.statusEffects.keys(), ...(row.stat === 'VS_STATUS' ? ['statdown'] : [])]
          .map(id => `${row.stat}:${id}`)
      : row.stat === 'DOT_POWER' ? ['poison', 'toxic', 'burn', 'bleed'].map(id => `DOT_POWER:${id}`)
      : [row.stat];
    return options.map(id => ({ ...row, id }));
  });
}

function pickWeighted(pool, rng, preferred, preferenceWeight = 4) {
  const weights = pool.map(row => Number(row.weight ?? 1) * (preferred?.has(row.id) ? preferenceWeight : 1));
  let roll = rng() * weights.reduce((sum, value) => sum + value, 0);
  return pool.find((_, index) => (roll -= weights[index]) < 0) ?? pool.at(-1);
}

function pickTargeted(pool, rng, preferred, preferenceWeight = 4, weightedOnly = false) {
  if (weightedOnly) return pickWeighted(pool, rng, preferred, preferenceWeight);
  const boosted = pool.filter(row => preferred.has(row.id));
  // 65% narrows to the material's matches; 35% still draws from every eligible effect.
  return pickWeighted(boosted.length && rng() < 0.65 ? boosted : pool, rng, preferred);
}

function baseValue(data, def, row, rarity, mul, rng) {
  if (!numericEffect(row.id)) return 1;
  const scale = row.scales ? equipmentTier(data, def.star).affixScale : 1;
  const lower = Number(row.min) === Number(row.max) ? Number(row.min) * 0.8 : Number(row.min);
  return round((lower + (Number(row.max) - lower) * rng())
    * scale * rarityBonus(data, rarity).effect * mul);
}

export function rollCommon(data, def, rarity, count, rng, { exclude = [], preferred = [], mul = 1, preferenceWeight = 4, weightedOnly = false } = {}) {
  const out = {}, chosen = new Set([...(def.excludedCommonIds ?? []), ...exclude]);
  let pool = candidates(data, def.slot).filter(row => !chosen.has(row.id));
  const favored = new Set(preferred);
  for (let index = 0; index < count && pool.length; index++) {
    // A targeting material raises the chance for a corresponding effect, without guaranteeing it.
    const row = pickTargeted(pool, rng, favored, preferenceWeight, weightedOnly);
    out[row.id] = baseValue(data, def, row, rarity, mul, rng);
    chosen.add(row.id);
    pool = pool.filter(entry => entry.id !== row.id);
  }
  return out;
}

const extraEffects = def => {
  const effects = Object.keys(def.fixedEffects ?? {});
  const kind = category(def.slot);
  if (def.addedElement) effects.push(`ELEM_DMG:${def.addedElement}`);
  const statuses = effects.filter(key => key.startsWith('STATUS_ON_HIT:')).map(key => key.split(':')[1]);
  for (const status of statuses) effects.push(`STATUS_RATE:${status}`, `VS_STATUS:${status}`, `DOT_POWER:${status}`);
  if (effects.some(key => /HEAL_POWER|PARTY_BUFF_POWER/.test(key))) effects.push('MAG', 'MP_SAVE', 'HEAL_POWER', 'PARTY_BUFF_POWER');
  if (effects.some(key => /CRT|CRIT_DMG|EXTRA_HIT/.test(key))) effects.push('CRT', 'CRIT_DMG', 'FIRST_HIT', 'EXTRA_HIT');
  if (kind === 'armor') effects.push('HP', 'DEF', 'RES', 'PHYS_CUT', 'MAGIC_CUT', 'ELEM_RES:fire');
  if (kind === 'cloak') effects.push('EVA', 'FIRST_SPD', 'RES', 'MAGIC_CUT');
  if (kind === 'accessory') effects.push('HP', 'SPD', 'LUK', 'CRT', 'EXP');
  if (kind === 'weapon') effects.push('STR', 'MAG', 'CRT', 'WEAK_DMG', 'DEF_PIERCE', 'MP_SAVE');
  return [...new Set(effects)];
};

export function uniqueCandidates(data, def) {
  if (def.uniquePool) {
    if (Object.keys(def.uniquePool).length !== 4 ||
      Object.keys(def.uniquePool).some(key => Object.hasOwn(def.intrinsicEffects ?? {}, key)
        || (def.excludedCommonIds ?? []).includes(key) ||
          !(Array.isArray(def.uniquePool[key]) ? def.uniquePool[key].length===2&&def.uniquePool[key].every(Number.isFinite)
            && def.uniquePool[key][0]<=def.uniquePool[key][1]:Number.isFinite(def.uniquePool[key])))) {
      throw new Error(`${def.id} の固有抽選表が不正です。`);
    }
    return { ...def.uniquePool };
  }
  const intrinsic = def.intrinsicEffects ?? {};
  const original = Object.fromEntries(Object.entries(def.fixedEffects ?? {}).filter(([key]) => !Object.hasOwn(intrinsic, key)));
  const pool = new Map(candidates(data, def.slot).map(row => [row.id, row]));
  for (const key of extraEffects(def)) {
    if (Object.keys(original).length >= 4) break;
    if (Object.hasOwn(original, key) || Object.hasOwn(intrinsic, key) || !pool.has(key)) continue;
    const rule = pool.get(key);
    const scale = rule.scales ? Math.min(4, equipmentTier(data, def.star).affixScale / 2) : 1;
    original[key] = numericEffect(key) ? round((Number(rule.min) + Number(rule.max)) / 2 * scale) : 1;
  }
  if (Object.keys(original).length < 4) throw new Error(`${def.id} の固有効果候補が4種類に足りません。`);
  return original;
}

export function rollUnique(data, def, rng, { preferred = [], mul = 1, preferenceWeight = 4, weightedOnly = false } = {}) {
  const source = uniqueCandidates(data, def);
  let pool = Object.keys(source).map(id => ({ id, weight: 1 }));
  const favored = new Set(preferred);
  const affixes = {}, origins = {};
  for (let index = 0, n = between(rng, 2, 4); index < n; index++) {
    const row = pickTargeted(pool, rng, favored, preferenceWeight, weightedOnly);
    const value = Number(source[row.id]);
    affixes[row.id] = numericEffect(row.id) ? round(value * (0.8 + rng() * 0.4) * mul) : 1;
    origins[row.id] = 'unique';
    pool = pool.filter(entry => entry.id !== row.id);
  }
  return { affixes, origins };
}

export function rollSet(data, def, rarity, rng, options = {}) {
  const generation = options.generation ?? activeAffixGeneration(data);
  if (usesAffixV2(data,generation)) return rollAffixV2(data,def,rarity,rng,options);
  const rolled = rollLegacySet(data,def,rarity,rng,options);
  return generation ? { ...rolled,generation } : rolled;
}

function rollLegacySet(data, def, rarity, rng, options) {
  if (!options.forceUnique && !uniqueGear(def)) {
    const [min, max] = rarityRange(data, rarity);
    const affixes = rollCommon(data, def, rarity, between(rng, min, max), rng, options);
    return { affixes, origins: Object.fromEntries(Object.keys(affixes).map(key => [key, 'common'])) };
  }
  const selected = rollUnique(data, def, rng, options);
  const extra = rollCommon(data, def, 'unique', between(rng, 0, 2), rng,
    { ...options, exclude: Object.keys(selected.affixes) });
  Object.assign(selected.affixes, extra);
  Object.assign(selected.origins, Object.fromEntries(Object.keys(extra).map(key => [key, 'common'])));
  return selected;
}

// 旧世代は固定の出典から値幅を復元する。出典がない効果だけ再抽選不可にし、値は消さない。
function rerollBasis(data, def, gear, key) {
  if (!numericEffect(key)) throw new Error('この効果には数値がありません。');
  if (!(key in (gear.affixes ?? {}))) throw new Error('この効果は付いていません。');
  const generation = gear.affixGeneration ?? 0;
  const current = activeAffixGeneration(data);
  if (generation !== current && generation !== 0) throw new Error('この効果の旧抽選表は参照できません。');
  const previous = generation !== current;
  const archive = data.legacyEquipmentAffixes;
  if (gear.affixOrigins?.[key] === 'unique' || (previous && !gear.affixOrigins
    && (gear.crafted || def.unique) && Object.hasOwn(archive?.unique?.[def.id] ?? {}, key))) {
    const value = previous ? archive?.unique?.[def.id]?.[key] : uniqueCandidates(data, def)[key];
    if (!Number.isFinite(value)) throw new Error('この固有効果の元の数値が見つかりません。');
    return { unique: value };
  }
  const old = previous ? archive?.common?.[def.slot]?.[key] : null;
  const row = previous ? (old ? { min:old[0], max:old[1], scales:old[2] } : null)
    : candidates(data, def.slot).find(entry => entry.id === key);
  if (!row) throw new Error('この効果の元の抽選表が見つかりません。');
  const tier = previous ? archive?.tierScale?.[def.star] : equipmentTier(data, def.star).affixScale;
  const rarity = previous ? archive?.rarityScale?.[gear.rarity] ?? 1 : rarityBonus(data,gear.rarity).effect;
  const scale = row.scales ? tier : 1;
  const lower = row.min === row.max ? row.min * .8 : row.min;
  if (![lower,row.max,scale,rarity].every(Number.isFinite)) throw new Error('抽選の数値が不正です。');
  return { min:lower, max:row.max, scale, rarity };
}

export function rerollBlockReason(data, def, gear, key) {
  try { gear.effectSchema === AFFIX_V2 ? rerollBasisV2(data,def,gear,key) : rerollBasis(data,def,gear,key); return ''; }
  catch (error) { return error.message; }
}

function rerollBasisV2(data,def,gear,id) {
  const row=randomOnHitCandidate(data,def,id) ?? data.affixV2?.registry.get(id);
  if (!row?.numeric || !row.supported || !Object.hasOwn(gear.affixes ?? {},id)
      || Object.hasOwn(def.intrinsicEffects ?? {},id) || (def.excludedCommonIds ?? []).includes(id)) {
    throw new Error('この効果の数値は再抽選できません。');
  }
  const origin=gear.affixOrigins?.[id];
  if(origin==='unique') {
    const basis=affixV2UniqueBasis(data,def,id);
    if(basis)return basis;
  }
  if(origin==='common'&&row.common){
    const basis=affixV2CommonBasis(data,def,row,gear.craftRating || rarityFirstGear(gear) ? 'common' : gear.rarity);
    if(rarityFirstGear(gear)&&basis.max<=basis.min)throw Error('この効果には抽選の幅がありません。');
    return basis;
  }
  throw new Error('この効果の元の抽選表が見つかりません。');
}

export function rerollValue(data, def, gear, key, rng, mul) {
  if(gear.effectSchema===AFFIX_V2)return affixV2Sample(rerollBasisV2(data,def,gear,key),rng,mul);
  const basis = rerollBasis(data, def, gear, key);
  if (basis.unique != null) return round(basis.unique * (0.8 + rng() * 0.4) * mul);
  return round((basis.min + (basis.max - basis.min) * rng()) * basis.scale * basis.rarity * mul);
}
