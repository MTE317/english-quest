import { displayEffectText, displaySignedPoints, displayPercentPoints } from '../ui-number-format.js';
import { FOCUS_LABELS,focusSubtype } from '../fixed-equipment-focus.js';
import { sweepingProcText } from './stone-effect-text.js';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { armorIcon } from './equipment-icons.js?v=material-detail-1';
import { weaponIcon } from './weapon-icons.js?v=material-detail-1';

const labels = {
  weapon:'武器威力', spell:'魔法・回復補助', scytheSpell:'鎌の専用魔法補助',
  hp:'最大HP', mp:'最大MP', str:'筋力', dex:'器用さ', mag:'魔力', mnd:'精神',
  def:'物理防御', res:'魔法防御', spd:'行動速度', luk:'運',
};
const span = (cls, ...content) => el('span', { class:cls }, ...content);

export const fixedDisplayName = name => name.replace(/（[12]手）/g, '');
// Handedness is a property of the equipment, not part of its proper name.
export function fixedHandsLabel(g) {
  if (g.slot !== 'weapon') return '';
  const hands = (g.fixed ?? g.fixedTraits)?.hands;
  return hands === 1 ? '片手' : hands === 2 ? '両手' : '';
}
export function fixedGearIcon(g) {
  return g.slot === 'weapon' ? weaponIcon(g.type, g.fixed.hands) : armorIcon(g.slot, g.type, g.type);
}

function gearType(g) {
  if (g.slot === 'weapon') return [g.typeLabel, fixedHandsLabel(g), g.fixed.dual_eligible && '二刀流対応'].filter(Boolean).join('・');
  if(g.category==='cloak'||g.category==='accessory')return [g.typeLabel,FOCUS_LABELS[focusSubtype(g)]].filter(Boolean).join('・');
  return g.category === 'armor' ? g.typeLabel + '・' + g.slotLabel : g.typeLabel;
}

export function fixedGearHeading(g, { catalog = false, count = 1, compact = false } = {}) {
  const meta = [gearType(g), g.slot === 'weapon' && (g.fixed.series_name ?? '標準'), '重量 ' + g.fixed.weight];
  if (g.locked) meta.push('保護中');
  return span('fg-heading', span('fg-art', fixedGearIcon(g)),
    span('fg-copy',
      span('fg-title', span('fg-star', '★' + g.star), el('strong', {}, fixedDisplayName(g.name)),
        !catalog && !g.bossUnique && !g.noQuality && span('fg-quality', '品質 +' + g.quality), count > 1 && span('fg-count', '×' + count)),
      !compact && span('fg-meta', meta.filter(Boolean).map(t => el('span', {}, t)))));
}

function attribute(data, key) {
  if (key === 'none') return '無属性';
  return data.elements.get(key).name;
}

// Group only equal values. Different weaknesses or resistance amounts stay distinct.
function resistances(values, name, status=false) {
  const groups = new Map();
  for (const [key, value] of Object.entries(values ?? {})) {
    if (!value) continue;
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(name(key));
  }
  return [...groups].map(([value, names]) => {
    const subject = names.join('・') + (status ? 'の付与率' : 'ダメージ');
    return [subject, displayPercentPoints(Math.abs(value)) + (value < 0 ? '増加' : '軽減'), value];
  });
}

function traits(data, g) {
  const f = g.fixed, rows = [];
  if (f.native_element) {
    rows.push([f.bossEffect?.kind==='normal_attack_element_replace'?'武器本来の属性':'攻撃属性', f.native_element.split('|').map(k => attribute(data,k)).join('・')]);
    const refs = ['str','dex','mag'].filter(k => f[k + '_ref'] > 0)
      .map(k => labels[k] + ' ' + Math.round(f[k + '_ref'] * 100) + '%');
    if (refs.length) rows.push(['威力に影響', refs.join(' ＋ ')]);
  }
  for (const [key,n] of [['行動速度',f.spd_pct],['命中率',f.hit_pp],['会心率',f.crit_pp],['回避率',f.eva_pp]]) {
    if (n) rows.push([key, displaySignedPoints(n), n]);
  }
  if (g.slot === 'weapon') {
    const spread = f.variance_pct ?? 5;
    rows.push(['威力の振れ幅', spread ? '±' + displayPercentPoints(spread) : '固定']);
    if (f.hit_pp < 0) rows.push(['命中上限', displayPercentPoints(100 + f.hit_pp / 2)]);
    if (f.normal_all_pct) {
      rows.push(['通常攻撃', '敵全体に各65%（合計最大165%）'], ['状態異常魔石', sweepingProcText]);
    }
  }
  rows.push(...resistances(f.element_resist_pp, k => attribute(data,k)),
    ...resistances(f.status_resist_pp, k => k === 'death' ? '即死' : data.statusEffects.get(k).name, true));
  for (const [key,n] of Object.entries(f.stat_penalty_pct ?? {})) {
    if (n) rows.push([labels[key], displaySignedPoints(n), n]);
  }
  const e=f.bossEffect, status=id=>data.statusEffects.get(id)?.name??id, species=id=>data.monsterTypes.get(id)?.name??id;
  if(e){
    const plus=e.value==null?'':displayPercentPoints(e.value);
    const text=({
      normal_attack_element_replace:()=> '通常攻撃を'+attribute(data,e.element)+'に変更',
      normal_attack_def_ignore_pct:()=> '通常攻撃の物防無視 '+plus,
      species_normal_damage_add_pct:()=>species(e.species)+'への通常攻撃ダメージ +'+plus,
      target_status_direct_damage_add_pct:()=>status(e.status)+'の敵への直接攻撃ダメージ +'+plus,
      normal_attack_status_add_pp:()=> '通常攻撃の'+status(e.status)+'付与率 '+plus,
      species_crit_pp:()=> species(e.species)+'への武器攻撃会心率 +'+plus,
      debuffed_or_ailment_target_attack_magic_damage_add_pct:()=> '弱体・状態異常の敵への直接魔法ダメージ +'+plus,
      buffed_target_normal_damage_add_pct:()=> '強化中の敵への通常攻撃ダメージ +'+plus,
      incoming_single_target_direct_physical_damage_reduction_pct:()=> '単体直接物理ダメージ '+plus+'軽減',
      element_direct_magic_mp_cost_reduction_pct:()=>e.elements.map(x=>attribute(data,x)).join('・')+'の直接攻撃魔法 MP消費 '+plus+'軽減',
      guarding_direct_damage_reduction_pct:()=> '防御中の直接ダメージ '+plus+'軽減',
      incoming_multi_target_direct_damage_reduction_pct:()=> '複数・全体対象の直接ダメージ '+plus+'軽減',
      target_low_hp_normal_damage_add_pct:()=> 'HP50%未満の敵への通常攻撃ダメージ +'+plus,
      species_direct_weapon_damage_add_pct:()=>species(e.species)+'への直接武器攻撃ダメージ +'+plus,
      own_low_hp_direct_damage_reduction_pct:()=> 'HP50%以下で直接ダメージ '+plus+'軽減',
      lethal_survival_hp:()=> '遠征中1回、直接ダメージの致命傷をHP1で耐える',
      element_direct_attack_magic_res_ignore_pct:()=>attribute(data,e.element)+'の直接攻撃魔法 魔防無視 '+plus,
      incoming_element_direct_magic_damage_reduction_pct:()=>attribute(data,e.element)+'の直接魔法ダメージ '+plus+'軽減',
      single_target_weapon_attack_crit_pp:()=> '単体武器攻撃の会心率 +'+plus,
      low_hp_recipient_heal_add_pct:()=> 'HP50%未満の味方への直接回復量 +'+plus,
      after_guard_next_normal_damage_add_pct:()=> '防御後の次の通常攻撃ダメージ +'+plus,
      covering_direct_damage_reduction_pct:()=> 'かばった直接ダメージ '+plus+'軽減',
    })[e.kind]?.();
    if(text)rows.push(['固有能力',text]);
  }
  return rows;
}

// The catalog shares all traits across qualities. Show only the changing base values four times.
export function fixedGearDetails(data, g, { heading = true, versions, count } = {}) {
  const rows = traits(data,g);
  const stats = Object.keys(g.base);
  return el('div', { class:'fg-details' },
    heading && fixedGearHeading(g, { count }),
    versions&&!g.noQuality ? el('div', { class:'fg-scroll' }, el('table', { class:'fg-versions' },
      el('thead', {}, el('tr', {}, el('th', {}, '品質'), versions.map(v => el('th', {}, '+' + v.quality)))),
      el('tbody', {}, stats.map(key => el('tr', {}, el('th', { scope:'row' }, labels[key]),
        versions.map(v => el('td', {}, v.base[key])))))))
    : el('dl', { class:'fg-stats' }, stats.map(key => el('div', {},
        el('dt', {}, labels[key]), el('dd', {}, g.base[key])))),
    rows.length > 0 && el('dl', { class:'fg-traits' }, rows.map(([key,text,value]) =>
      el('div', {}, el('dt', {}, key), el('dd', { class:value > 0 ? 'fg-up' : value < 0 ? 'fg-down' : '' }, text)))),
    g.specialLines?.map(line => el('div', { class:'fg-special' }, displayEffectText(line))));
}
