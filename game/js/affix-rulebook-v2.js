import { dungeonThemePool } from './dungeon-loot-profile.js';
import { ON_HIT_STACKING_GENERATION } from './on-hit-status.js?v=status-after-mnd-1';
import {essenceGrade, refreshedEssenceWeight} from './essence-grades.js?v=essence-refresh-1';
// #288. Generation 2 is never selected by the published generation-0 data.
import { activeAffixGeneration, weaponHandsForGeneration } from './equipment-rulebook.js?v=equipment-generation-1';
import { equipmentTier, rarityBonus } from './equipment-scaling.js?v=rarity-release-1';

export const AFFIX_V2 = 2;
export const ON_HIT_AFFIX_GENERATION = 1;
export const MND_AFFIX_GENERATION = 1;
export const affixCategory = slot => ['head','body','arm'].includes(slot) ? 'armor' : slot;
export const effectFamily = id => id.split(':',1)[0];
export const isResistanceAffix = id => ['TYPE_RES', 'ELEM_RES', 'STATUS_RES', 'ALL_STATUS_RES'].includes(effectFamily(id));
export const canonicalEffectId = id => id === 'STATUS_RES' ? 'ALL_STATUS_RES' : id.replace(/^特効:/,'TYPE_BONUS:');
const NUMERIC = new Set(['flat','percent','pp']);
const UNITS = new Set([...NUMERIC,'flag','toggle','fixed_coefficient']);
const SLOTS = ['weapon','shield','armor','cloak','accessory'];
// Missing trigger contracts are not candidates, including for crafted/unique gear.
const CONNECTED_HANDLERS = new Set(`HP MP STR DEX MAG MND DEF RES SPD LUK CRT CRIT_DMG EVA DEF_PIERCE WEAK_DMG FIRST_HIT
NORMAL_SKILL ELEMENT ELEM_DMG ELEM_RES TYPE_RES TYPE_BONUS VS_STATUS STATUS_RATE DOT_POWER STATUS_RES PHYS_CUT MAGIC_CUT
EXTRA_HIT COUNTER EVA_COUNTER HEAL_POWER PARTY_BUFF_POWER MP_SAVE LIFESTEAL MP_ON_HIT CRIT_MP ATTACK_HEAL OVERHEAL_SHIELD
EXP DROP FLEE FIRST_SPD BOUNTY_CHANCE STATUS_ON_HIT VS_DEBUFFED REGEN ENDURE NORMAL_ALL ALL_STATUS_RES
HIT RES_PIERCE NORMAL_DMG WEAPON_SKILL_DMG MAGIC_DMG SHIELD_POWER HEAL_RECEIVED`.split(/\s+/));
const RARITIES = ['common','uncommon','rare','epic','legendary','artifact','origin'];
const round = n => Math.round(n * 10) / 10;
const uniform = (rng, lo, hi) => lo + Math.min(hi - lo, Math.floor(rng() * (hi - lo + 1)));
const positive = x => typeof x === 'number' && Number.isFinite(x) && x > 0;
const nonnegative = x => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const range = x => Array.isArray(x) && x.length === 2 && x.every(n=>Number.isInteger(n)&&n>=0) && x[0]<=x[1];

export function installAffixRulebookV2(data, config, materialTable, { fullWorld = false } = {}) {
  if (!config) return;
  const { families, slotWeights, weaponWeights, essenceWeights, workshop, twoHand } = config;
  if (config.schemaVersion !== AFFIX_V2 || !Array.isArray(families) || workshop?.length !== 11 || essenceWeights?.length !== 4
      || !['directDamagePct','maxTypePct','maxStatusPct','statusRatePct','onHitStatusPct','bonusMpPct']
        .every(id=>nonnegative(config.combatLimits?.[id]))
      || !workshop.every(positive) || !essenceWeights.every(positive) || !positive(twoHand)
      || !nonnegative(config.priorityChance) || config.priorityChance > 1
      || !range(config.uniqueCounts) || !range(config.uniqueCommonCounts) || config.commonCounts?.length !== 7
      || !config.commonCounts.every(range)) throw new Error('新エンチャント設定の形式が不正です。');
  const registry = new Map();
  for (const f of families) {
    if (!f || !/^[A-Z][A-Z_]*$/.test(f.id) || !UNITS.has(f.unit) || !nonnegative(f.min) || !nonnegative(f.max)
        || f.min > f.max || !nonnegative(f.weight) || !Array.isArray(f.targets) || !f.targets.length
        || !SLOTS.every(slot=>nonnegative(slotWeights?.[f.id]?.[slot]))) {
      throw new Error(`効果系統の定義が不正です：${f?.id}`);
    }
    if (f.id === 'TYPE_RES' && (!positive(f.cap) || f.cap > 100 || f.cap < f.max ||
        f.targets.length !== data.monsterTypes.size || !f.targets.every(id=>data.monsterTypes.has(id)))) {
      throw new Error('種族耐性の対象か軽減上限が不正です。');
    }
    for (const target of [...f.targets, ...(f.fixedOnlyTargets ?? [])]) {
      const id = target ? `${f.id}:${target}` : f.id;
      if (registry.has(id)) throw new Error(`効果IDが重複しています：${id}`);
      const targets = ['TYPE_BONUS','TYPE_RES'].includes(f.id) ? data.monsterTypes : ['ELEMENT','ELEM_DMG','ELEM_RES'].includes(f.id) ? data.elements
        : ['STATUS_RATE','STATUS_RES','STATUS_ON_HIT','VS_STATUS','DOT_POWER'].includes(f.id) ? data.statusEffects : null;
      if (target && targets && !targets.has(target) && !(f.id === 'VS_STATUS' && target === 'statdown')) {
        throw new Error(`存在しない対象です：${id}`);
      }
      const fixedOnly = f.fixedOnlyTargets?.includes(target) ?? false;
      registry.set(id, {...f,id,family:f.id,fixedOnly,common:f.common && !fixedOnly,
        numeric:NUMERIC.has(f.unit),supported:CONNECTED_HANDLERS.has(f.id)});
    }
  }
  // Existing aggregate DOT/rate handlers remain available to an authored unique.
  // They never enter the common pool in addition to the individual targets.
  for(const id of ['DOT_POWER','STATUS_RATE']){
    const base=[...registry.values()].find(row=>row.family===id);
    if(base)registry.set(id,{...base,id,common:false});
  }
  if (![...data.weaponTypes.keys()].every(id => ['STR','DEX','MAG'].every(key => positive(weaponWeights?.[id]?.[key])))) {
    throw new Error('武器別エンチャント重みが不足しています。');
  }
  const essencePreferences = Object.fromEntries(Object.entries(config.essencePreferences)
    .map(([family, ids]) => [family,ids.map(canonicalEffectId)]));
  for (const [family, preferred] of Object.entries(essencePreferences)) {
    if (!data.essenceDefs?.has(`essence_${family}_1`) || !(preferred ?? []).every(id=>registry.has(id))) {
      throw new Error(`エッセンスの付与対象が不正です：${family}`);
    }
  }
  for (const [id, target] of Object.entries(config.conversions)) {
    const material = data.materials.get(id), essence = data.essenceDefs?.get(target);
    if (material?.kind !== 'common' || !essence || Math.ceil(material.rank / 3) !== essence.essenceStage) {
      throw new Error(`新エッセンス変換先が不正です：${id}`);
    }
  }
  if (!materialTable || SLOTS.some((slot,i)=>materialTable.slots?.[i] !== slot)
      || !materialTable.effectIds.every(id=>registry.has(id))) throw new Error('特殊素材の付与対象が不正です。');
  for (const [material, sets] of Object.entries(materialTable.materials)) {
    if ((fullWorld && !data.materials.has(material)) || sets.length !== SLOTS.length || sets.some(ids=>!ids.every(k=>Number.isInteger(k)&&Boolean(materialTable.effectIds[k])))) {
      throw new Error(`特殊素材の対応が不正です：${material}`);
    }
  }
  const onHit=config.randomOnHit;
  if(onHit && (typeof onHit.enabled!=='boolean' || onHit.generation!==ON_HIT_AFFIX_GENERATION
      || !['weapon','accessory'].every(slot=>range(onHit.ranges?.[slot]) && positive(onHit.weights?.[slot]))
      || !Array.isArray(onHit.targets) || !onHit.targets.length || new Set(onHit.targets).size!==onHit.targets.length
      || onHit.targets.some(target=>!registry.has('STATUS_ON_HIT:'+target))
      || Object.entries(onHit.weaponWeights??{}).some(([kind,weight])=>!data.weaponTypes.has(kind)||!positive(weight))
      || Object.entries(onHit.essencePreferences??{}).some(([family,targets])=>!Object.hasOwn(essencePreferences,family)
        || !Array.isArray(targets) || targets.some(target=>!onHit.targets.includes(target))))) {
    throw new Error('通常攻撃の状態付与抽選設定が不正です。');
  }
  const stacking=config.onHitStacking;
  const validCap=value=>positive(value) && value<=config.combatLimits.onHitStatusPct;
  if(stacking && (typeof stacking.enabled!=='boolean' || stacking.generation!==ON_HIT_STACKING_GENERATION || !validCap(stacking.defaultCapPct)
    || !stacking.statusCapsPct || Array.isArray(stacking.statusCapsPct) || typeof stacking.statusCapsPct!=='object'
    || Object.entries(stacking.statusCapsPct).some(([id,cap])=>!registry.has('STATUS_ON_HIT:'+id)||!validCap(cap)))) {
    throw new Error('通常攻撃の状態付与合算上限が不正です。');
  }
  const mnd = config.randomMnd;
  const mndRow = registry.get('MND');
  if (mnd && (typeof mnd.enabled !== 'boolean' || mnd.generation !== MND_AFFIX_GENERATION
      || !positive(mnd.maximumBaseShare) || mnd.maximumBaseShare > 1
      || mndRow?.unit !== 'flat' || mndRow.common || !mndRow.starScale || mndRow.rarityScale
      || !mndRow.workshopScale || mndRow.twoHandScale || mndRow.enhanceScale
      || !positive(mndRow.min) || mndRow.max <= mndRow.min || !positive(mndRow.weight)
      || !Array.isArray(mnd.essenceFamilies) || !mnd.essenceFamilies.length
      || mnd.essenceFamilies.some(family => !Object.hasOwn(essencePreferences, family))
      || slotWeights.MND.shield !== 0
      || Object.values(weaponWeights).some(row => row.MND !== undefined && !positive(row.MND)))) {
    throw new Error('MNDのランダム付与設定が不正です。');
  }
  data.affixV2 = { ...config, registry, materialTable, essencePreferences };
}

/** Old expeditions pass their pinned generation. Compatibility-only generation 1 is not schema 2. */
export function usesAffixV2(data, generation = activeAffixGeneration(data)) {
  return generation === AFFIX_V2 && Boolean(data.affixV2);
}

export function affixWorkshopMultiplier(data, level, generation = activeAffixGeneration(data)) {
  return usesAffixV2(data,generation) ? data.affixV2.workshop[Math.max(0,Math.min(10,Math.trunc(Number(level)||1)-1))] : null;
}
export const randomOnHitActive = data => data.affixV2?.randomOnHit?.enabled === true;

export function randomOnHitCandidate(data, def, id) {
  const rule=data.affixV2?.randomOnHit;
  const slot=def?.slot;
  const row=data.affixV2?.registry.get(id);
  if(!rule || def?.onHitAffixGeneration!==rule.generation || row?.family!=='STATUS_ON_HIT'
    || !Object.hasOwn(rule.ranges,slot) || !rule.targets.includes(id.slice('STATUS_ON_HIT:'.length))
    || [...Object.keys(def.intrinsicEffects??{}),...(def.excludedCommonIds??[])].some(key=>effectFamily(key)==='STATUS_ON_HIT'))
    return null;
  const [min,max]=rule.ranges[slot];
  return {...row,common:true,min,max,weight:rule.weights[slot]*(slot==='weapon'?(rule.weaponWeights?.[def.kind]??1):1)/rule.targets.length,
    starScale:false,rarityScale:false,workshopScale:false,enhanceScale:false,twoHandScale:false};
}

export const randomMndActive = data => data.affixV2?.randomMnd?.enabled === true;

export function randomMndCandidate(data, def) {
  const v = data.affixV2, rule = v?.randomMnd;
  const slot = affixCategory(def?.slot);
  const row = v?.registry.get('MND'), slotWeight = v?.slotWeights.MND?.[slot];
  if (!rule || def?.mndAffixGeneration !== rule.generation || !row || !slotWeight
      || data.healingStaffMnd?.has(def.id) || Object.hasOwn(def.intrinsicEffects ?? {}, 'MND')
      || (def.excludedCommonIds ?? []).includes('MND')) return null;
  // The marker pins availability; an already issued MND piece remains valid when new issuance is disabled.
  return {...row, common:true, weight:row.weight * slotWeight
    * (slot === 'weapon' ? v.weaponWeights[def.kind]?.MND ?? 1 : 1)};
}

export function affixNumericRule(data, def, id) {
  return (id === 'MND' ? randomMndCandidate(data, def) : randomOnHitCandidate(data, def, id))
    ?? data.affixV2?.registry.get(id);
}

export function commonAffixV2Candidates(data, def, exclude = []) {
  const { registry, slotWeights, weaponWeights } = data.affixV2;
  const slot = affixCategory(def.slot), excluded = new Set([...exclude,
    ...Object.keys(def.intrinsicEffects ?? {}), ...(def.excludedCommonIds ?? []), ...(def.addedElement ? [`ELEMENT:${def.addedElement}`] : [])].map(canonicalEffectId));
  const rows = [];
  for (const row of registry.values()) {
    if (row.id === 'MND') {
      const mnd = randomMndCandidate(data, def);
      if (mnd && !excluded.has('MND')) rows.push(mnd);
      continue;
    }
    const onHit=randomOnHitCandidate(data,def,row.id);
    if(onHit && ![...excluded].some(id=>effectFamily(id)==='STATUS_ON_HIT')) {
      rows.push(onHit);continue;
    }
    const slotWeight = slotWeights[row.family][slot] ?? 0;
    if (!row.common || !row.supported || !slotWeight || excluded.has(row.id) ||
        (def.fixedResistanceOnly && isResistanceAffix(row.id))) continue;
    // The denominator is the original supported target list, not the remainder after ID exclusion.
    const weight = row.weight * slotWeight * (slot === 'weapon' ? weaponWeights[def.kind]?.[row.family] ?? 1 : 1) / row.targets.length;
    if (weight > 0) rows.push({ ...row, weight });
  }
  return rows;
}

export function affixV2Material(data, def, material) {
  if (!material) return { preferred:[], weight:1, priority:false };
  const v = data.affixV2;
  const slot = affixCategory(def.slot);
  const common = new Set(commonAffixV2Candidates(data,def).map(row=>row.id));
  for (const id of Object.keys(def.uniquePool ?? {})) {
    const key=canonicalEffectId(id);
    if(v.registry.get(key)?.supported)common.add(key);
  }
  if (material.kind === 'essence') {
    const gap = Math.min(3,Math.max(0,Math.ceil(def.star/3)-material.essenceStage));
    const onHit=def.onHitAffixGeneration===v.randomOnHit?.generation
      ? (v.randomOnHit?.essencePreferences?.[material.essenceFamily]??[]).map(target=>'STATUS_ON_HIT:'+target)
        .filter(id=>randomOnHitCandidate(data,def,id)) : [];
    return { preferred:[...new Set([...(v.essencePreferences[material.essenceFamily]??[]),...onHit,
      ...(v.randomMnd?.essenceFamilies.includes(material.essenceFamily) && randomMndCandidate(data,def) ? ['MND'] : [])])]
      .filter(id=>common.has(id)),
      weight:refreshedEssenceWeight(data,def,material)??v.essenceWeights[gap],priority:false };
  }
  const { effectIds, slots, materials } = v.materialTable;
  const preferred = (materials[material.id]?.[slots.indexOf(slot)] ?? []).map(k=>effectIds[k]);
  const source = data.monsters.get(material.sourceMonster);
  for (const type of source?.types ?? []) preferred.push('TYPE_RES:' + type);
  return { preferred:[...new Set(preferred)].filter(id=>common.has(id)),
    weight:1,priority:true };
}

// 対象指定は先行抽選だけに使う。霊魂でも通常の重みには個別耐性を追加しない。
export function focusCandidates(data, def, material) {
  if (material?.kind !== 'essence' || !data.balance.equipment_economy?.enchant?.full?.focusChance) return [];
  const grade = material.essenceGradeVersion === 2 ? material.essenceStage
    : essenceGrade((material.essenceStage - 1) * 3 + 1);
  if (!(grade >= essenceGrade(def.star))) return [];
  const preferred = new Set(affixV2Material(data, def, material).preferred);
  return commonAffixV2Candidates(data, def)
    .filter(row => row.id.includes(':') && (preferred.has(row.id)
      || (material.essenceFamily === 'soul' && row.family === 'STATUS_RES')))
    .map(row => row.id);
}

// Conditional on there being at least one COMMON slot. Not the chance across a whole reforge.
export function commonAffixV2Preview(data,def,material,{kept = [], focusId} = {}) {
  const pool=additionalAffixV2Candidates(data,def,kept);
  const focus = focusId ? data.balance.equipment_economy.enchant.full.focusChance : 0;
  const choice=affixV2Material(data,def,material);
  const preferred=new Set(choice.preferred);
  const base=pool.reduce((n,row)=>n+row.weight*(preferred.has(row.id)?choice.weight:1),0);
  const preferredMass=pool.reduce((n,row)=>n+(preferred.has(row.id)?row.weight:0),0);
  const priority=choice.priority&&preferredMass ? data.affixV2.priorityChance : 0;
  return pool.map(row=>{
    const likely=preferred.has(row.id);
    const normal = row.weight*(likely?choice.weight:1)/base*(1-priority)
      +(priority && likely ? priority*row.weight/preferredMass:0);
    return {...row, preferred:likely, probability:normal*(1-focus)+(row.id===focusId?focus:0)};
  });
}

function select(pool, rng, guidance) {
  const favorable = pool.filter(row=>guidance.preferred.has(row.id));
  // Consume the one priority opportunity only when a matching legal choice exists.
  if (guidance.priority && favorable.length) {
    guidance.priority = false;
    if (rng() < guidance.priorityChance) pool = favorable;
  }
  const weighted = pool.map(row=>[row,row.weight * (guidance.preferred.has(row.id) ? guidance.weight : 1)]);
  let roll = rng()*weighted.reduce((n,[,w])=>n+w,0);
  // Flat weighted sampling equals hierarchical draws using each family's remaining leaf mass.
  return weighted.find(([,w])=>(roll-=w)<0)?.[0] ?? pool.at(-1);
}

export function affixV2CommonBasis(data, def, row, rarity) {
  return { min:row.min,max:row.max,scale:row.starScale ? equipmentTier(data,def.star).affixScale : 1,
    rarity:row.rarityScale ? rarityBonus(data,rarity).effect : 1,workshopScale:row.workshopScale };
}
export function affixV2UniqueBasis(data, def, id) {
  const row = data.affixV2.registry.get(id);
  const value = def.uniquePool?.[id];
  const min = Array.isArray(value) ? value[0] : value*.8;
  const max = Array.isArray(value) ? value[1] : value*1.2;
  if (!row?.supported || row.fixedOnly || row.unit === 'fixed_coefficient'
      || (['ELEMENT','STATUS_ON_HIT'].includes(row.family) && def.slot !== 'weapon')
      || ![min,max].every(nonnegative) || max < min) return null;
  return { min,max,scale:1,rarity:1,workshopScale:row.workshopScale };
}
export function affixV2Sample(basis, rng, mul) {
  return round((basis.min+(basis.max-basis.min)*rng())*basis.scale*basis.rarity*(basis.workshopScale ? mul : 1));
}

export function rollCraftAffixSlots(quality, rng) {
  const roll = rng();
  let cumulative = 0;
  for (const [count, weight] of quality.slotWeights.entries()) {
    cumulative += weight;
    if (roll < cumulative / 100) return count;
  }
  return quality.slots;
}

export function affixV2CraftRating(data, def, affixes, workshopMultiplier, valueContexts) {
  const { slots, thresholds, thresholdsBySlots } = data.map1Crafting.affixQuality;
  const entries = Object.entries(affixes);
  const count = entries.length;
  if (!count) return { score: 0, rarity: 'common' };
  if (count > slots) throw new Error('製作品のエンチャント数が不正です。');
  // Preserve the original summation order and rounding for existing six-slot pieces.
  let total = count === slots ? slots : 0;
  for (const [id, value] of entries) {
    const row = affixNumericRule(data,def,id);
    if (!row?.common || !Number.isFinite(value)) throw new Error('製作品のエンチャントが不正です。');
    if (!row.numeric || row.min === row.max) {
      total += 0.5;
      continue;
    }
    const basis = affixV2CommonBasis(data, def, row, 'common');
    const mul = valueContexts?.[id]?.workshopMultiplier ?? workshopMultiplier;
    const scale = basis.scale * basis.rarity * (basis.workshopScale ? mul : 1);
    total += Math.min(1, Math.max(0, (value / scale - basis.min) / (basis.max - basis.min)));
  }
  const score = Math.round((count === slots ? total : slots + slots * total / count) * 100) / 100;
  const boundaries = count === slots ? thresholds : thresholdsBySlots[count];
  return { score, rarity: RARITIES[boundaries.filter(threshold => score >= threshold).length] };
}

export function rollAffixV2(data, def, rarity, rng, {forceUnique=false,mul=1,material=null, source='drop', craftSlots, captureQuality=false, focusId, dropTheme} = {}) {
  const { commonCounts, uniqueCounts, uniqueCommonCounts, registry, priorityChance } = data.affixV2;
  const unique = craftSlots == null && (forceUnique || def.unique || def.recipeId || rarity === 'unique');
  const affixes={}, origins={}, positions={};
  const guide=affixV2Material(data,def,material);
  const guidance={...guide, preferred:new Set(guide.preferred),priorityChance};
  const fixed = new Set([...Object.keys(def.intrinsicEffects ?? {}),...(def.excludedCommonIds??[]),
    ...(def.addedElement ? [`ELEMENT:${def.addedElement}`] : [])].map(canonicalEffectId));
  if (unique && (!def.uniquePool || Object.keys(def.uniquePool).length !== 4))
    throw new Error(`${def.id} の新固有抽選表が未実装です。`);
  if (unique) {
    let pool=Object.keys(def.uniquePool).map(id=>({id,weight:1,basis:affixV2UniqueBasis(data,def,id)}));
    if(pool.some(row=>fixed.has(row.id)||row.id!==canonicalEffectId(row.id)||!row.basis))
      throw new Error(`${def.id} の固有効果に未実装・固定との重複があります。`);
    for(let i=0,n=uniform(rng,...uniqueCounts);i<n;i++){
      const row=select(pool,rng,guidance), meta=registry.get(row.id);
      affixes[row.id]=meta.numeric ? affixV2Sample(row.basis,rng,mul) : meta.min;
      origins[row.id]='unique';
      pool=pool.filter(x=>x.id!==row.id);
    }
  }
  const counts=craftSlots != null ? [craftSlots, craftSlots]
    : unique ? uniqueCommonCounts : commonCounts[RARITIES.indexOf(rarity)];
  if(!counts)throw new Error(`不明なレアリティー：${rarity}`);
  let pool=commonAffixV2Candidates(data,def,Object.keys(affixes));
  if(new Set(pool.map(row=>row.family)).size<counts[1])throw new Error(`${def.id} の共通効果候補が不足しています。`);
  // 先行抽選が外れたときも、元の候補を減らさず通常の重みで全枠を抽選する。
  const focused = focusId && pool.find(row => row.id === focusId);
  if (focusId && !focused) throw Error('指定した効果は付与できません。');
  for(let i=0,n=craftSlots ?? uniform(rng,...counts);i<n;i++){
    const themed = i===0 && source==='drop' && !unique && !def.unique && !material && !focusId
      ? dungeonThemePool(pool,dropTheme,rng) : null;
    const row = i === 0 && focused && rng() < data.balance.equipment_economy.enchant.full.focusChance
      ? focused : select(themed??pool,rng,guidance);
    if (row.numeric) {
      const basis = affixV2CommonBasis(data,def,row,unique?'unique':rarity);
      const position = rng();
      affixes[row.id]=affixV2Sample(basis,()=>position,mul);
      if(captureQuality && basis.max>basis.min)positions[row.id]=position;
    } else affixes[row.id]=row.min;
    origins[row.id]='common';
    pool=pool.filter(x=>x.family!==row.family);
  }
  return {affixes,origins,generation:AFFIX_V2,effectSchema:AFFIX_V2,
    ...(captureQuality?{positions}:{}),
    context:{source,workshopMultiplier:mul,rawIncludes:['star','rarity','workshop'],
      ...(def.onHitAffixGeneration===ON_HIT_AFFIX_GENERATION?{onHitAffixGeneration:ON_HIT_AFFIX_GENERATION}:{}),
      ...(def.mndAffixGeneration===MND_AFFIX_GENERATION?{mndAffixGeneration:MND_AFFIX_GENERATION}:{})}};
}

export function additionalAffixV2Candidates(data, def, existingIds) {
  const families = new Set(existingIds.map(effectFamily));
  return commonAffixV2Candidates(data, def, existingIds).filter(row => !families.has(row.family));
}

export function rollAdditionalAffixV2(data, def, existingIds, rng, mul = 1, material = null) {
  const pool = additionalAffixV2Candidates(data, def, existingIds);
  if (!pool.length) throw Error('追加できるエンチャント候補がありません。');
  const guide = affixV2Material(data, def, material);
  const row = select(pool, rng, { preferred: new Set(guide.preferred), weight: guide.weight });
  const basis = row.numeric ? affixV2CommonBasis(data,def,row,'common') : null;
  const position = row.numeric ? rng() : undefined;
  return { id: row.id, value: row.numeric ? affixV2Sample(basis,()=>position,mul) : row.min,
    ...(basis && basis.max > basis.min ? { position } : {}) };
}

export function derivedAffixV2Value(data, def, member, id, raw) {
  const row=randomOnHitCandidate(data,def,id) ?? data.affixV2?.registry.get(id);
  if(!row?.numeric) return raw;
  const rules=data.affixV2;
  const twoHand=row.twoHandScale && def?.slot==='weapon' &&
    weaponHandsForGeneration(data,def,member?.equipmentRulesGeneration ?? 0)===2 ? rules.twoHand : 1;
  return raw*twoHand;
}
