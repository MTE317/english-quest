import {isFixedEquipmentGear} from './fixed-equipment.js?v=fixed-equipment-v1';
import {fixedGearDefinition} from './fixed-equipment-combat.js?v=fixed-equipment-combat-v1';
import { namedBalanceDefinition } from './named-drop-balance.js?v=named-balance-1';
import {introTrialRow,introTrialDefinition,INTRO_EQUIPMENT_V1} from './intro-equipment-trial.js?v=gear12-1';
import { AFFIX_V2, canonicalEffectId, isResistanceAffix, usesAffixV2 } from './affix-rulebook-v2.js?v=alchemy-loot-1';
import { activeAffixGeneration } from './equipment-rulebook.js?v=equipment-generation-1';

export const usesIndividualEquipment = (data,generation=activeAffixGeneration(data)) =>
  Boolean(data.individualEquipment && usesAffixV2(data,generation));
// Explicit checkpoint bit: a saved fight without it keeps the old category
// effects, even if that experimental fight already used affix generation 2.
export const individualWeaponRules = (data, subject) =>
  subject?.individualWeaponRules === true && usesIndividualEquipment(data, AFFIX_V2);
const noCategoryTraits=Object.freeze({});
export const weaponCategoryTraits = (data, type, subject) =>
  (type?.fixedReference||individualWeaponRules(data,subject))?noCategoryTraits:type?.traits??noCategoryTraits;
export const weaponCategoryFeature = (data, type, subject) =>
  individualWeaponRules(data,subject)?'系統共通の追加効果なし。個別装備と技能の効果が適用されます。':type?.feature??'なし';

const canonObject = source=>Object.fromEntries(Object.entries(source??{}).map(([id,v])=>[canonicalEffectId(id),v]));
const validRange = v=>Array.isArray(v)?v.length===2&&v.every(Number.isFinite)&&v[0]<=v[1]:Number.isFinite(v);
const publicStatuses = new Set(['starter_only','public','legacy_only','unreleased','legacy_or_unreleased','external_arena']);

function overlayEffects(data, base, fixedInput, poolInput, {addedElement, allowArchived=false}={}) {
  const intrinsicEffects=canonObject(fixedInput), uniquePool=canonObject(poolInput);
  const excludedCommonIds=[...Object.keys(intrinsicEffects),...(addedElement?[`ELEMENT:${addedElement}`]:[])];
  const hasRegistered=id=>data.affixV2.registry.get(id)?.supported;
  const invalid=Object.entries(uniquePool).some(([id,v])=>!validRange(v)||!hasRegistered(id)||
      excludedCommonIds.includes(id)||((id.startsWith('ELEMENT:')||id.startsWith('STATUS_ON_HIT:'))&&base.slot!=='weapon'));
  if(Object.entries(intrinsicEffects).some(([id,v])=>!Number.isFinite(v)||!hasRegistered(id)) ||
      (addedElement && (base.slot!=='weapon'||!data.elements.has(addedElement))))throw Error(`固定効果が不正：${base.id}`);
  if(Object.keys(uniquePool).length!==0 && (Object.keys(uniquePool).length!==4||invalid)){
    if(allowArchived&&Object.hasOwn(uniquePool,'ELEM_RES'))return {...base,affixV2Unavailable:true};
    throw Error(`固有効果が不正：${base.id}`);
  }
  const {fixedEffects:legacyPool,...rest}=base;
  return {...rest,intrinsicEffects,addedElement:addedElement??null,excludedCommonIds,
    ...(Object.keys(uniquePool).length?{uniquePool}:{})};
}

// Only the materials change. Pin the source clause so a future design edit
// cannot silently get replaced by an outdated shipping overlay.
function materialOverrides(data, table, rows, canUse, allowGeneric=false) {
  const source=new Map(rows.map(row=>[row.id,row]));
  const count=part=>Number(/:(\d+)$/.exec(part)?.[1]);
  const validCount=n=>Number.isSafeInteger(n)&&n>0;
  const materialId=/^([a-z0-9_]+):\d+$/;
  const generic=/^★[1-9]\d*以上の通常素材:\d+$/;
  const overrides=new Map();
  for(const [id,patch] of Object.entries(table??{})){
    const row=source.get(id);
    if(!row||!canUse(row)||typeof patch?.to!=='string'||patch.from!==row.materials)
      throw Error(`制作・調合素材の差分が現行レシピと一致しません：${id}`);
    const parts=patch.to.split('|'), counts=parts.map(count);
    const previous=row.materials.split('|').map(count);
    if(parts.length!==previous.length||counts.some((n,i)=>!validCount(n)||n!==previous[i])||
       parts.some(part=>{
         const match=materialId.exec(part);
         return match?!data.materials.has(match[1]):!(allowGeneric&&generic.test(part));
       }))throw Error(`制作・調合の差し替え素材が不正：${id}`);
    overrides.set(id,{...row,materials:patch.to});
  }
  return overrides;
}

export function installIndividualEquipment(data, packed, {fullWorld=false}={}) {
  if(!packed)return;
  if(packed.schema!==1||!data.affixV2)throw Error('個別装備の設定に対応していません。');
  const definitions=new Map(), additions=new Map(), archive=new Map(), blocked=new Set();
  for(const row of packed.equipment){
    const [id,name,slot,kind,star,hands,classification,status,newDrop,recipeId,element,fixed,pool,description,itemLevel,weaponBase]=row;
    const old=data.equipment.get(id);
    if(!id||!name||definitions.has(id)||!publicStatuses.has(status)||!['generic','craft','unique'].includes(classification)
      ||!Number.isInteger(star)||star<1||star>12||![1,2].includes(hands)
      ||!(slot==='weapon'?data.weaponTypes.has(kind):slot==='shield'&&hands===1&&data.shieldTypes.has(kind))
      ||old&&[old.slot,old.kind,old.star].some((v,i)=>v!==[slot,kind,star][i]))throw Error(`個別装備の基本情報が不正：${id}`);
    if (weaponBase != null && (slot !== 'weapon' || !Number.isFinite(weaponBase) || weaponBase <= 0))
      throw Error(`個別武器の基礎値が不正：${id}`);
    if(old)archive.set(id,old);
    const source=old?.source??(newDrop?'ドロップ':recipeId?'専用制作':null);
    const base={...old,id,name,slot,kind,star,itemLv:old?.itemLv??itemLevel,source,unique:classification==='unique',
      recipeId:recipeId??undefined,recipeDescription:description,individualHands:hands,individualStatus:status,individualDrop:newDrop,
      ...(weaponBase != null ? { weaponBase } : {})};
    const def=overlayEffects(data,base,fixed,pool,{addedElement:element});
    if(classification!=='generic'&&!def.uniquePool)throw Error(`固有候補が不足：${id}`);
    definitions.set(id,def);
    if(!old)additions.set(id,def);
  }
  for(const [id,fixed,pool] of packed.otherSlots){
    const base=data.equipment.get(id);
    if(!base||definitions.has(id))throw Error(`他部位の世代参照が不正：${id}`);
    archive.set(id,base);
    const def=overlayEffects(data,base,fixed,pool,{addedElement:base.addedElement,allowArchived:true});
    if(def.affixV2Unavailable)blocked.add(id);
    definitions.set(id,def);
  }
  const recipes=new Map();
  for(const [id,itemId,level,gold,status,materials] of packed.recipes){
    const def=definitions.get(itemId);
    if(!def||def.recipeId!==id||recipes.has(id)||!Number.isSafeInteger(level)||level<1||level>11
      ||!Number.isSafeInteger(gold)||gold<0||!['public','unreleased'].includes(status)||
      !materials.every(([mat,n])=>Number.isSafeInteger(n)&&n>0&&(!fullWorld||data.materials.has(mat))))throw Error(`個別レシピが不正：${id}`);
    recipes.set(id,{id,itemId,workshop_rank:level,gold,status,materials:materials.map(([mat,n])=>`${mat}:${n}`).join('|')});
  }
  const drops=new Map();
  for(const [id,total,candidates] of packed.drops){
    if(drops.has(id)||!Number.isFinite(total)||total<0||total>1||Boolean(total)!==Boolean(candidates.length)||
      (fullWorld&&!data.monsters.has(id))||new Set(candidates.map(c=>c[0])).size!==candidates.length||
      candidates.some(([key,weight])=>!(definitions.get(key)??data.equipment.get(key))?.unique||blocked.has(key)||!Number.isFinite(weight)||weight<=0))throw Error(`固有報酬の候補が不正：${id}`);
    drops.set(id,{total,candidates});
  }
  const profiles=new Map(packed.tables);
  if(profiles.size!==packed.tables.length||[...profiles].some(([id,profile])=>!['weapon','armor','other'].includes(profile)||(fullWorld&&!data.dungeons.has(id)))) {
    throw Error('装備ドロップ地域テーブルが不正です。');
  }
  const rule=data.equipmentRules?.recipeMaterialGeneration2;
  const craftMaterials=materialOverrides(data,rule?.craft,data.recipes??[],row=>{
    const def=definitions.get(row.id);
    return def?.recipeId===row.id&&Boolean(def.uniquePool)&&!['weapon','shield'].includes(def.slot);
  });
  // V4 does not load the retired recipe master or its old material adjustments.
  const alchemyMaterials=data.currentBattleOnly && data.balance?.loot_refresh?.adventureV4?.enabled === true
    ? new Map() : materialOverrides(data,rule?.alchemy,data.alchemyRecipes??[],row=>data.items.has(row.result),true);
  data.individualEquipment={definitions,additions,archive,recipes,drops,profiles,blocked,craftMaterials,alchemyMaterials};
  // Old public data and its half-finished expedition remain unchanged at generation 0.
  registerActiveIndividualAdditions(data);
}

export function registerActiveIndividualAdditions(data) {
  if(usesIndividualEquipment(data))for(const [id,def] of data.individualEquipment.additions)
    if(!data.equipment.has(id))data.equipment.set(id,def);
}

export function individualDefinition(data,id,generation) {
  return usesIndividualEquipment(data,generation) ? data.individualEquipment.definitions.get(id)??data.equipment.get(id)
    : data.equipment.get(id);
}

export const ARMOR_DEFINITION_V1 = 1;
export const armorDefinitionActive = data => data.equipmentRules?.activeArmorGeneration === ARMOR_DEFINITION_V1 &&
  Boolean(data.armorEquipment) && usesIndividualEquipment(data);
const armorSlots = new Set(['head', 'body', 'arm', 'cloak', 'accessory']);
const armorBaseStats = new Set(['DEF', 'RES', 'HP', 'MP', 'STR', 'DEX', 'MAG', 'SPD']);

export function installArmorEquipment(data, packed, { fullWorld = false } = {}) {
  if (!packed) return;
  if (packed.schema !== ARMOR_DEFINITION_V1 || !data.individualEquipment)
    throw Error('防具・マント・装飾品の設定に対応していません。');
  const definitions = new Map();
  for (const row of packed.equipment) {
    const { id, slot, name, star, base: armorBaseStatsV1, armorWeight, kind, category,
      status, classification, itemLv, recipeId, description, intrinsicEffects, uniquePool, fixedResistanceOnly } = row;
    const old = data.equipment.get(id);
    if (!id || !name || definitions.has(id) || !armorSlots.has(slot) ||
      !Number.isInteger(star) || star < 1 || star > 12 ||
      !['public', 'starter_only', 'legacy_only', 'deferred'].includes(status) ||
      !['generic', 'craft', 'unique'].includes(classification) ||
      (['head', 'body', 'arm'].includes(slot) ? !data.armorWeights.has(armorWeight) : Boolean(armorWeight)) ||
      (old && (old.slot !== slot || old.star !== star || (old.armorWeight || null) !== (armorWeight || null))) ||
      (fixedResistanceOnly && (slot !== 'accessory' || !['craft', 'unique'].includes(classification) ||
        Object.entries(intrinsicEffects ?? {}).length !== 1 ||
        !Object.entries(intrinsicEffects).every(([key, value]) => isResistanceAffix(key) && value > 0) ||
        Object.keys(uniquePool ?? {}).some(isResistanceAffix))) ||
      !armorBaseStatsV1 || Object.entries(armorBaseStatsV1).some(([key, value]) => !armorBaseStats.has(key) || !Number.isFinite(value)))
      throw Error(`防具の個別定義が不正：${id}`);
    const base = { ...old, id, slot, name, star, armorWeight, kind,
      armorCategory: category, armorStatus: status, armorClassification: classification, armorBaseStatsV1,
      itemLv: old?.itemLv ?? itemLv, recipeId: recipeId ?? undefined, recipeDescription: description,
      unique: classification === 'unique', ...(fixedResistanceOnly ? { fixedResistanceOnly } : {}) };
    definitions.set(id, overlayEffects(data, base, intrinsicEffects, uniquePool));
  }
  const recipes = new Map();
  for (const row of packed.recipes) {
    const { id, itemId, workshop_rank, gold, materials, status } = row;
    if (recipes.has(id) || definitions.get(itemId)?.recipeId !== id || !Number.isSafeInteger(workshop_rank) ||
      workshop_rank < 1 || workshop_rank > 11 || !Number.isSafeInteger(gold) || gold < 0 ||
      !['public', 'deferred', 'legacy_only'].includes(status) || typeof materials !== 'string' ||
      (status === 'public' && fullWorld && materials.split('|').some(part => {
        const m = /^(.*):(\d+)$/.exec(part);
        return !m || Number(m[2]) < 1 || !data.materials.has(m[1]);
      }))) throw Error(`防具レシピが不正：${id}`);
    recipes.set(id, row);
  }
  const drops = new Map();
  for (const [id, total, candidates] of packed.drops) {
    if (drops.has(id) || (fullWorld && !data.monsters.has(id)) || !Number.isFinite(total) ||
      total <= 0 || total > 1 || !candidates.length ||
      new Set(candidates.map(([key]) => key)).size !== candidates.length ||
      candidates.some(([key, weight]) => !(definitions.get(key) ?? data.individualEquipment.definitions.get(key) ?? data.equipment.get(key))?.unique ||
        !Number.isSafeInteger(weight) || weight <= 0)) throw Error(`防具の強敵報酬が不正：${id}`);
    drops.set(id, { total, candidates });
  }
  // Separate table; never replace existing definitions in the base registry.
  data.armorEquipment = { definitions, recipes, drops };
  if (armorDefinitionActive(data)) registerArmorAdditions(data);
}

export function registerArmorAdditions(data) {
  for (const [id, def] of data.armorEquipment?.definitions ?? []) {
    if (def.armorStatus !== 'public' || data.equipment.has(id)) continue;
    // Presence permits sale and save recovery, but no old drop source is inferred.
    data.equipment.set(id, { ...def, source: null, armorV1Addition: true });
  }
}

export function gearArmorOptions(data, id, generation) {
  return generation === ARMOR_DEFINITION_V1 && data.armorEquipment?.definitions.has(id)
    ? { armorRulesGeneration: ARMOR_DEFINITION_V1 } : {};
}

export function armorAcquisitionDefinition(data, id) {
  return armorDefinitionActive(data) ? data.armorEquipment.definitions.get(id) : undefined;
}

export function withCraftFixedEffects(def, effects) {
  return def && effects ? { ...def, intrinsicEffects: { ...def.intrinsicEffects, ...effects },
    excludedCommonIds: [...new Set([...(def.excludedCommonIds ?? []), ...Object.keys(effects)])] } : def;
}

export function definitionForInstance(data, gear) {
  if(isFixedEquipmentGear(gear))return fixedGearDefinition(data,gear);
  const raw = resolvedDefinitionForInstance(data, gear);
  const row=gear.introEquipmentTrial===INTRO_EQUIPMENT_V1?introTrialRow(data,gear.id):null;
  const base=row?introTrialDefinition(raw,row):raw;
  // Preserve the existing enhancement-aware fixed MND on healing staves.
  if(row&&raw.intrinsicEffects?.MND!=null){base.intrinsicEffects.MND=raw.intrinsicEffects.MND;base.excludedCommonIds.push('MND');}
  const generation = gear.affixContext?.onHitAffixGeneration;
  const mnd = gear.affixContext?.mndAffixGeneration;
  const def = base && (generation || mnd || gear.dropLineupName || gear.dropLineupElement)
    ? {...base,
      ...(mnd?{mndAffixGeneration:mnd}:{}),
      ...(generation?{onHitAffixGeneration:generation}:{}),
      ...(gear.dropLineupName?{name:gear.dropLineupName}:{}),
      ...(gear.dropLineupElement && data.elements.has(gear.dropLineupElement)?{
        addedElement:gear.dropLineupElement,
        excludedCommonIds:[...new Set([...(base.excludedCommonIds??[]),'ELEMENT:'+gear.dropLineupElement])],
      }:{})}
    : base;
  const reviewed=namedBalanceDefinition(def,gear.namedBalanceGeneration);
  return reviewed && gear.starterIssued ? {...reviewed,name:reviewed.name+'（初期装備）'} : reviewed;
}

function resolvedDefinitionForInstance(data, gear) {
  if (gear.armorRulesGeneration === ARMOR_DEFINITION_V1) {
    const named = data.armorEquipment?.definitions.get(gear.id);
    if (!named) throw Error(`参照できない防具世代です：${gear.id}`);
    return withCraftFixedEffects(named, gear.craftFixedEffects);
  }
  const base = individualDefinition(data, gear.id, gear.effectSchema === AFFIX_V2 ? AFFIX_V2 : 0);
  let effects = gear.craftFixedEffects;
  const mnd = (gear.crafted || gear.dropRefresh) ? data.healingStaffMnd?.get(gear.id) : undefined;
  if (mnd) {
    // 旧製作品も保存済みの強化値から算出し、ほかの固定効果は個体の値を使う。
    const level = Math.min(10, Math.max(0, gear.enh ?? 0));
    const segment = level < 5 ? 0 : 1;
    const value = mnd[segment] + (mnd[segment + 1] - mnd[segment]) * (level - segment * 5) / 5;
    effects = { ...effects, MND: Math.round(value) };
  }
  const def = withCraftFixedEffects(base, effects);
  if (def?.slot === 'weapon' && Number.isFinite(gear.craftWeaponBase) && gear.craftWeaponBase > 0) {
    return { ...def, weaponBase: gear.craftWeaponBase };
  }
  return def;
}

export function individualRecipe(data,def) {
  if(!usesIndividualEquipment(data))return null;
  const row=data.individualEquipment.recipes.get(def.recipeId??def.id);
  if(row)return row.status==='public'?row:null;
  // This work keeps the existing authored non-weapon recipe contracts.
  if(data.individualEquipment.definitions.has(def.id)&&!['weapon','shield'].includes(def.slot)&&def.recipeId)
    return data.individualEquipment.craftMaterials.get(def.id)??data.recipes.find(r=>r.id===def.id)??null;
  return null;
}

export function effectiveAlchemyRecipe(data, recipe){
  if(recipe?.alchemyV2)return recipe; // 旧素材置換・個別装備世代の同ID差分を適用しない
  const effective=usesIndividualEquipment(data)?data.individualEquipment.alchemyMaterials.get(recipe?.id)??recipe:recipe;
  const materials=data.materialAlchemyRecipes?.[effective?.id];
  return materials ? {...effective,materials} : effective;
}

export function individualDropProfile(data,dungeonId,generation) {
  return usesIndividualEquipment(data,generation)?data.individualEquipment.profiles.get(dungeonId):null;
}
