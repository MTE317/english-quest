import { aptitudeGrade, aptitudeMul, canEquip, computeStats, enhanceMul, equipFromStorage, equipmentAttackPreview,
  gearDef, gearEffects, individualArmorBaseStats, slotAcceptsGear, spellPower, STAT_LABEL, weaponPower } from './character.js?v=individual-weapon-rules-1';
import { equippedShieldType } from './skill-equipment.js?v=shield-skills-1';
import { weaponHands } from './dual-wield.js?v=dual-wield-1';
import { effectiveSkill, skillWeaponBlock } from './growth.js?v=first-job-fee-1';
import { DEX_COMBAT, memberCombatGeneration, playerStatKeys } from './combat-rulebook.js?v=individual-weapon-rules-1';
import { equipmentTier, equipmentBaseMultiplier } from './equipment-scaling.js?v=crafted-redesign-1';
import { describeEffect, effectLabel } from './equipment-effects.js?v=total-test-1';

export const EQUIPMENT_PAGE_SIZE = 24;
const rarityOrder = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'artifact', 'origin', 'unique'];
const collator = new Intl.Collator('ja', { numeric: true });
const round = n => Math.round(n * 100) / 100;
export const rarityOf = (gear, def) => def.unique || gear.crafted ? 'unique' : gear.rarity || 'common';
export const rarityLabel = (data, rarity) => rarity === 'unique' ? 'ユニーク' : data.rarityTable.find(r => r.id === rarity)?.name ?? rarity;
export function equipmentType(data, def) {
  return data.weaponTypes.get(def.kind)?.name ?? data.shieldTypes?.get(def.kind)?.name
    ?? data.armorWeights.get(def.armorWeight)?.name ?? ({ring:'指輪',necklace:'首飾り',bracelet:'腕輪',charm:'お守り'})[def.kind] ?? def.kind ?? 'その他';
}
export function equipmentEntries(data, game, member, slot) {
  return game.storage.gear.flatMap((gear, index) => {
    const def = gearDef(data, gear);
    if (!slotAcceptsGear(slot, def)) return [];
    const subtype = def.kind || def.armorWeight || def.slot;
    return [{ gear, def, index, subtype, typeName: equipmentType(data, def), check: canEquip(data, member, slot, gear),
      hands: def.slot === 'weapon' ? String(weaponHands(data, def, member.equipmentRulesGeneration)) : '',
      rarity: rarityOf(gear, def) }];
  });
}
export function equipmentPage(entries, state = {}) {
  const filtered = entries.filter(e => (state.showUnavailable || e.check.ok) && (!state.type || e.subtype === state.type)
    && (!state.hands || e.hands === state.hands) && (!state.rarity || e.rarity === state.rarity));
  filtered.sort((a,b) => {
    const sort = state.sort || 'type';
    const main = sort === 'rarity' ? rarityOrder.indexOf(b.rarity)-rarityOrder.indexOf(a.rarity)
      : sort === 'star' ? b.def.star-a.def.star : sort === 'recent' ? Number(b.gear.uid)-Number(a.gear.uid) || b.index-a.index
        : collator.compare(a.typeName,b.typeName);
    return main || b.def.star-a.def.star || rarityOrder.indexOf(b.rarity)-rarityOrder.indexOf(a.rarity)
      || collator.compare(a.def.name,b.def.name) || a.index-b.index;
  });
  const pages = Math.max(1, Math.ceil(filtered.length/EQUIPMENT_PAGE_SIZE));
  const page = Math.max(0,Math.min(pages-1,Math.floor(Number(state.page)||0)));
  return { page, pages, total: filtered.length, start: page*EQUIPMENT_PAGE_SIZE,
    entries: filtered.slice(page*EQUIPMENT_PAGE_SIZE,(page+1)*EQUIPMENT_PAGE_SIZE) };
}

// 装備の素の性能：レアリティ・強化は含め、仲間の適性は含めない。
export function equipmentBaseRows(data, member, gear) {
  if (!gear) return [];
  const def = gearDef(data, gear), rows = [];
  const scale = equipmentBaseMultiplier(data, def, gear)*enhanceMul(data, gear);
  const tier = equipmentTier(data, def.star);
  const generation = memberCombatGeneration(data, member);
  const armor = individualArmorBaseStats(data, gear);
  if (armor) return Object.entries(armor).map(([id, value]) => ({ id, label: ({def:'防御力', res:'魔法防御力'})[id] ?? STAT_LABEL[id] ?? id, value: round(value) }));
  if (def.slot === 'weapon') {
    const aptitude = aptitudeMul(data, member.job, def);
    rows.push({ id:'weapon', label:'武器威力', value:weaponPower(data,member,gear)/aptitude });
    const spell = spellPower(data,member,gear)/aptitude;
    if (spell) rows.push({id:'spell',label:'術装備補助',value:spell});
  } else if (['head','body','arm'].includes(def.slot)) {
    const value = tier.armorBase*data.armorWeights.get(def.armorWeight).defResMul*scale*1.6/3;
    rows.push({id:'def',label:'防御力',value},{id:'res',label:'魔法防御力',value});
  } else if (def.slot === 'shield') {
    const shield = data.shieldTypes.get(def.kind);
    const staged = generation === DEX_COMBAT ? data.combatRulebook.weaponBalance.shields[
      {small_shield:'small',shield:'standard',great_shield:'large'}[def.kind]] : null;
    rows.push({id:'def',label:'防御力',value:tier.armorBase*1.6/3*(staged?.defFactor ?? shield.defFactor)*scale});
  } else if (def.slot === 'cloak') rows.push({id:'res',label:'魔法防御力',value:tier.armorBase*.3*scale});
  return rows.map(row => ({...row,value:round(row.value)}));
}
export function equipmentEffectRows(data, member, gear) {
  if (!gear) return [];
  const def = gearDef(data, gear), rows = [];
  const add = (group, key, value) => rows.push({id:group+':'+key,group,key,label:effectLabel(data,key),value,
    text:describeEffect(data,key,value)});
  if (def.addedElement) add('専用効果','ELEMENT:'+def.addedElement,1);
  for (const [key,value] of Object.entries(def.intrinsicEffects ?? {})) add(key.startsWith('ELEM_RES:')?'固定相性':'専用効果',key,value);
  // 実際に適用される強化・両手補正を含める。固定効果と個体効果を二重計上しない。
  for (const [key,raw] of Object.entries(gear.affixes ?? {})) {
    const single = {...gear,affixes:{[key]:raw},enchants:[]};
    const value = Object.values(gearEffects(single,{...def,intrinsicEffects:{}},data,member))[0];
    add(gear.affixOrigins?.[key] === 'unique' ? '固有付与' : '共通付与',key,value);
  }
  const enchants = new Map();
  for (const effect of gear.enchants ?? []) enchants.set(effect.stat,(enchants.get(effect.stat)||0)+effect.value);
  for (const [key,value] of enchants) add('エンチャント',key,value);
  return rows;
}
export function equipmentMetadata(data, member, gear) {
  if (!gear) return '未装備';
  const def = gearDef(data,gear), grade = aptitudeGrade(data,member.job,def);
  return [rarityLabel(data,rarityOf(gear,def)),`★${def.star}`,`強化 +${gear.enh || 0}`,equipmentType(data,def),
    def.slot === 'weapon' ? (weaponHands(data,def,member.equipmentRulesGeneration)===2?'両手':'片手') : '', grade?`適性 ${grade}`:''].filter(Boolean).join(' ／ ');
}
const attackRows = [['normal','攻撃力'],['subNormal','サブ攻撃力'],['weaponBase','武技力'],['spell','魔力'],['heal','回復力']];
export function equipmentProjection(data, member, slot, gear) {
  // プレビューは所持品も仲間も複製し、セーブや装備中の個体を変更しない。
  const beforeMember = structuredClone(member), afterMember = structuredClone(member);
  equipFromStorage(data,{storage:{gear:[structuredClone(gear)]}},afterMember,slot,gear.uid);
  const before = computeStats(data,beforeMember), after = computeStats(data,afterMember);
  const modern = memberCombatGeneration(data,member) === DEX_COMBAT;
  if (modern) {
    Object.assign(before,equipmentAttackPreview(data,beforeMember,before));
    Object.assign(after,equipmentAttackPreview(data,afterMember,after));
  }
  const keys = [...(modern?attackRows:[['attack','攻撃力'],['offhandAttack','サブ攻撃力']]),
    ...playerStatKeys(memberCombatGeneration(data,member)).map(key=>[key,key==='hp'?'最大HP':key==='mp'?'最大MP':STAT_LABEL[key]]),
    ['crit','会心率'],['evasion','回避率'],['statusResist','状態異常耐性']];
  const rows = keys.map(([id,label])=>{
    const percent = ['crit','evasion','statusResist'].includes(id), scale=percent?100:1;
    return {id,label,from:round(before[id]*scale),to:round(after[id]*scale),unit:percent?'%':''};
  }).filter(row=>row.from!==row.to);
  const beforeShield = equippedShieldType(data, beforeMember);
  const afterShield = equippedShieldType(data, afterMember);
  const skills = [...new Set([...(member.loadout?.actions??[]),...(member.loadout?.passives??[]),member.loadout?.ultimate].filter(Boolean))]
    .flatMap(id=>{
      const base=data.skills.get(id); if(!base) return [];
      const beforeSkill=effectiveSkill(data,beforeMember,base), afterSkill=effectiveSkill(data,afterMember,base);
      const from=skillWeaponBlock(data,beforeMember,beforeSkill);
      const to=skillWeaponBlock(data,afterMember,afterSkill);
      const bonuses = Object.values(base.effect?.shield_bonus ?? {});
      const shieldBonusChange = bonuses.reduce((total, values) =>
        total + (values[afterShield] ?? 0) - (values[beforeShield] ?? 0), 0);
      return from===to && !shieldBonusChange ? [] : [{name:base.name,from,to,shieldBonusChange}];
    });
  return { rows, skills, afterMember, offhandRemoved:!!member.equip.offhand&&!afterMember.equip.offhand };
}
