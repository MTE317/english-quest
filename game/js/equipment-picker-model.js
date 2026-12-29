import { isAffixV4Gear } from './affix-design-v4.js';
import { equippedUltimateIds } from './ultimate-slots.js?v=ultimate-rarity-2';
import { definitionWeight, usesEquipmentWeight } from './equipment-weight.js?v=gear12-1';
import { aptitudeGrade, canEquip, computeStats, equipFromStorage, equipmentAttackPreview, equipmentPerformance,
  gearAffixValue, gearDef, equipmentRequiredLevel, gearFixedEffects, legacyEnchantTotals, slotAcceptsGear, STAT_LABEL } from './character.js?v=perf-step8-1';
import { equippedShieldType } from './skill-equipment.js?v=shield-skills-1';
import { weaponHands } from './dual-wield.js?v=dual-wield-1';
import { effectiveSkill, skillWeaponBlock } from './growth.js?v=perf-step8-1';
import { activeHealingGeneration, DEX_COMBAT, memberCombatGeneration, playerStatKeys } from './combat-rulebook.js?v=mnd-healing-1';
import { equipmentEffectValue, gearRarity, gearRarityLabel } from './equipment-scaling.js?v=rarity-release-1';
import { effectDisplay, equipmentPercentDisplay } from './equipment-effects.js?v=rarity-release-1';
import { affixDisplayRating } from './affix-display-rating.js?v=ultimate-rarity-2';

export const EQUIPMENT_PAGE_SIZE = 24;
const rarityOrder = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'artifact', 'origin'];
const collator = new Intl.Collator('ja', { numeric: true });
const round = n => Math.round(n * 100) / 100;
const normalizeSearch = value => String(value ?? '').normalize('NFKC').toLowerCase().trim();
export const rarityOf = gearRarity;
export const rarityLabel = gearRarityLabel;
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
      rarity: rarityOf(gear) }];
  });
}
export function equipmentPage(entries, state = {}) {
  const query = normalizeSearch(state.query);
  const filtered = entries.filter(e => (state.showUnavailable || e.check.ok) && (!state.type || e.subtype === state.type)
    && (!state.hands || e.hands === state.hands) && (!state.rarity || e.rarity === state.rarity)
    && (!state.star || String(e.def.star) === String(state.star))
    && (!query || normalizeSearch(e.def.name).includes(query)));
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
  const { base } = equipmentPerformance(data, member, gear, undefined, { includeAptitude: false });
  const labels = { weapon: '武器威力', spell: '術装備補助', scytheSpell: '鎌術の術装備補助', def: '防御力', res: '魔法防御力' };
  return Object.entries(base).map(([id, value]) => ({ id, label: labels[id] ?? STAT_LABEL[id] ?? id, value }));
}
export function equipmentEffectRows(data, member, gear) {
  if (!gear) return [];
  const def = gearDef(data, gear), rows = [];
  const add = (group, key, value, rarity, v4=false) => {
    const applied = equipmentEffectValue(key, value);
    const intrinsic = group === '固定相性';
    rows.push({ id: group + ':' + key, group, key, value: applied, rarity, ...effectDisplay(data, key, applied, { intrinsic,v4 }) });
  };
  if (def.addedElement) add('専用効果','ELEMENT:'+def.addedElement,1);
  for (const [key,value] of Object.entries(gearFixedEffects(data, gear, def, member))) add(key.startsWith('ELEM_RES:')?'固定相性':'専用効果',key,value);
  // 実際に適用される両手補正を含める。固定効果と個体効果を二重計上しない。
  for (const [key,raw] of Object.entries(gear.affixes ?? {})) {
    const value = gearAffixValue(data, gear, def, member, key, raw);
    add(gear.affixOrigins?.[key] === 'unique' ? '固有付与' : '共通付与',key,value,affixDisplayRating(data,def,gear,key),isAffixV4Gear(gear));
    const limit = data.affixV2?.randomMnd?.maximumBaseShare;
    if (key === 'MND' && gear.affixContext?.mndAffixGeneration && limit != null) {
      rows.at(-1).note = `ランダムMNDの合計は現在の職とLvの基礎MNDの${equipmentPercentDisplay(limit * 100)}%まで。固定効果は別枠`;
    }
  }
  for (const [key,value] of Object.entries(legacyEnchantTotals(gear))) add('エンチャント',key,value);
  return rows;
}
export function equipmentMetadata(data, member, gear) {
  if (!gear) return '未装備';
  const def = gearDef(data,gear), grade = usesEquipmentWeight(member) ? null : aptitudeGrade(data,member.job,def);
  const required = equipmentRequiredLevel(def, data);
  return [rarityLabel(data,rarityOf(gear)),`★${def.star}`,required > 1 ? `必要Lv${required}` : '',`強化 +${gear.enh || 0}`,equipmentType(data,def),
    def.slot === 'weapon' ? (weaponHands(data,def,member.equipmentRulesGeneration)===2?'両手':'片手') : '', grade?`適性 ${grade}`:usesEquipmentWeight(member)?`重量 ${definitionWeight(data,def)}`:''].filter(Boolean).join(' ／ ');
}
const attackRows = [['normal','攻撃力'],['subNormal','サブ攻撃力'],['weaponBase','武技力'],['spell','魔力'],['heal','回復力']];
// 一枠の装備比較と、おまかせ装備の全枠比較で同じ能力計算を使う。
export function equipmentStatChanges(data, beforeMember, afterMember, { roundAttack = false } = {}) {
  // 呼び出し元は、能力計算時のセット技能正規化が実データに及ばないよう複製を渡す。
  const before = computeStats(data,beforeMember), after = computeStats(data,afterMember);
  const modern = memberCombatGeneration(data,beforeMember) === DEX_COMBAT;
  if (modern) {
    Object.assign(before,equipmentAttackPreview(data,beforeMember,before));
    Object.assign(after,equipmentAttackPreview(data,afterMember,after));
  }
  const keys = [...(modern?attackRows:[['attack','攻撃力'],['offhandAttack','サブ攻撃力']]),
    ...playerStatKeys(memberCombatGeneration(data,beforeMember), Boolean(activeHealingGeneration(data)))
      .map(key=>[key,key==='hp'?'最大HP':key==='mp'?'最大MP':STAT_LABEL[key]]),
    ['crit','会心率'],['evasion','回避率'],['statusResist','状態異常耐性']];
  return keys.map(([id,label])=>{
    const percent = ['crit','evasion','statusResist'].includes(id);
    const display = value => percent ? equipmentPercentDisplay(value * 100)
      : roundAttack && modern && attackRows.some(([key]) => key === id) ? Math.round(value) : round(value);
    return {id,label,from:display(before[id]),to:display(after[id]),unit:percent?'%':''};
  }).filter(row=>row.from!==row.to);
}

export function equipmentProjection(data, member, slot, gear) {
  // プレビューは所持品も仲間も複製し、セーブや装備中の個体を変更しない。
  const beforeMember = structuredClone(member), afterMember = structuredClone(member);
  equipFromStorage(data,{storage:{gear:[structuredClone(gear)]}},afterMember,slot,gear.uid);
  const rows = equipmentStatChanges(data, beforeMember, afterMember);
  const beforeShield = equippedShieldType(data, beforeMember);
  const afterShield = equippedShieldType(data, afterMember);
  const skills = [...new Set([...(member.loadout?.actions??[]),...(member.loadout?.passives??[]),...equippedUltimateIds(member)].filter(Boolean))]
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
