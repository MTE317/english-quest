import { ADVENTURE_DESIGN_V4 as design } from './adventure-design-v4-data.js';
import { AFFIX_V4_STACK_LIMITS, V4_THEME_NAMES, sampleAffixV4 } from './affix-design-v4.js';
import { effectDisplay, effectLabel } from './equipment-effects.js?v=rarity-release-1';
import { RARITY_FIRST_IDS } from './rarity-first.js?v=ultimate-rarity-2';
import { gearRarityLabel } from './equipment-scaling.js?v=rarity-release-1';
import { GRADES, imprintStone, stoneFamily, STONE_MATERIALS } from './adventure-stones-v3.js';

export const ENCHANT_CATALOG_SLOTS = Object.freeze({weapon:'武器',shield:'盾',armor:'防具',cloak:'マント',accessory:'アクセサリー'});
const themeOrder = ['P','M','T','R','D','H'];
export const ENCHANT_CATALOG_THEMES = themeOrder.map(id=>({id,label:V4_THEME_NAMES[id]}));
const familyNames = {ELEMENT:'属性追加',ELEM_DMG:'属性攻撃ダメージ',ELEM_RES:'属性耐性',TYPE_BONUS:'種族特効',TYPE_RES:'種族耐性',
  VS_STATUS:'状態異常特効',STATUS_RES:'状態異常耐性',STATUS_ON_HIT:'攻撃スキルで状態異常付与',STATUS_RATE:'状態異常付与率'};
const descriptions = {
  HP:'最大HPを増やす。',MP:'最大MPを増やす。',STR:'物理攻撃に関わるSTRを増やす。',DEX:'DEXを増やす。',MAG:'魔法攻撃に関わるMAGを増やす。',
  DEF:'物理防御に関わるDEFを増やす。',RES:'魔法防御に関わるRESを増やす。',SPD:'SPDを増やす。',LUK:'LUKを増やす。',MND:'MNDを増やす。',
  CRT:'会心率を高める。',EVA:'回避率を高める。',CRIT_DMG:'会心時のダメージを強化する。',WEAK_DMG:'弱点を突いた攻撃のダメージを増やす。',
  NORMAL_DMG:'通常攻撃を強化する。',ELEM_DMG:'対象属性の攻撃ダメージを強化する。',HEAL_POWER:'回復効果を強化する。',
  HIT:'命中率を高める。',DEF_PIERCE:'敵のDEFを一部無視する。',RES_PIERCE:'敵のRESを一部無視する。',
  FIRST_HIT:'戦闘で最初の攻撃行動を強化する。',WEAPON_SKILL_DMG:'武器技能のダメージを強化する。',MAGIC_DMG:'攻撃魔法のダメージを強化する。',
  PARTY_BUFF_POWER:'全体強化効果を高める。',ELEMENT:'武器に対象属性の追加ダメージを付与する。',ELEM_RES:'対象属性への耐性を高める。',
  TYPE_BONUS:'対象種族への特効ダメージを増やす。',TYPE_RES:'対象種族からの直接ダメージを軽減する。',
  VS_STATUS:'対象グループの状態異常にかかっている敵への直接ダメージを増やす。',STATUS_RES:'対象グループの状態異常への耐性を高める。',
  ALL_STATUS_RES:'全状態異常への耐性を高める。',STATUS_RATE:'対象の状態異常の付与率を高める。',DOT_POWER:'継続ダメージを強化する。',
  STATUS_ON_HIT:'攻撃スキルで対象の状態異常を追加付与する。耐性によって実際の発生率は変わる。',
  PHYS_CUT:'物理ダメージを軽減する。',MAGIC_CUT:'魔法ダメージを軽減する。',COUNTER:'反撃率を高める。',SHIELD_POWER:'防護の耐久値を高める。',
  HEAL_RECEIVED:'回復魔法を受けたときの回復量を高める。',MP_SAVE:'スキルの消費MPを軽減する。',LIFESTEAL:'HP吸収効果を高める。',
  MP_ON_HIT:'正解した通常攻撃時のMP回復効果を高める。',EXTRA_HIT:'追撃の発生率を高める。',
};

export function enchantCatalogRows(data) {
  return Object.entries(design.targets).map(([id,target])=>{
    const family=target.family, rule=design.families[family];
    const materialFamily=stoneFamily(id);
    return {id,family,theme:rule.theme,slots:[...rule.slots],label:effectLabel(data,id,{v4:true}),
      familyLabel:familyNames[family]??effectLabel(data,family,{v4:true}),description:descriptions[family],
      stones:materialFamily?GRADES.map((_,g)=>imprintStone(materialFamily,g)):[]};
  });
}

// All ranges come from the actual mint sampler. An elemental weapon's displayed
// bonus is fixed by hand count at runtime (8/12), not by star or rarity.
export function enchantCatalogRanges(data, entry, star) {
  if(entry.family==='ELEMENT')return [{label:'全レアリティ',values:[{label:'片手武器',amount:'+8%'},{label:'両手武器',amount:'+12%'}]}];
  const variants=entry.family==='STATUS_ON_HIT'
    ? entry.slots.map(slot=>({slot,label:ENCHANT_CATALOG_SLOTS[slot]}))
    : [{slot:entry.slots[0],label:''}];
  return RARITY_FIRST_IDS.map(rarity=>({
    rarity,label:gearRarityLabel(data,rarity),values:variants.map(({slot,label})=>{
      const def={slot,star};
      const low=sampleAffixV4(def,entry.id,rarity,()=>0);
      const high=sampleAffixV4(def,entry.id,rarity,()=>1-Number.EPSILON);
      const a=effectDisplay(data,entry.id,low,{v4:true}).amount;
      const b=effectDisplay(data,entry.id,high,{v4:true}).amount;
      return {label,amount:a===b?a:a+' ～ '+b};
    })
  }));
}

export function enchantCatalogNotes(data,entry) {
  const def={slot:entry.slots[0],star:1};
  const value=sampleAffixV4(def,entry.id,RARITY_FIRST_IDS[0],()=>0);
  const note=effectDisplay(data,entry.id,value,{v4:true}).note;
  const cap=AFFIX_V4_STACK_LIMITS[entry.family];
  const notes=note?[note]:[];
  if(cap && entry.family!=='TYPE_RES')notes.push('この効果の合計上限：'+cap+'%');
  if(entry.family==='STATUS_ON_HIT'){
    const id=entry.id.split(':')[1];
    notes.push('状態異常ごとの発生率上限：'+design.procCaps[id]+'%（耐性・複数効果による補正前）');
  }
  return notes;
}
export function enchantCatalogMaterials(data,entry) {
  return entry.stones.map(id=>data.materials?.get(id)??STONE_MATERIALS.find(m=>m.id===id)).filter(Boolean);
}

// Call only with lootCatalogRows: its purchase/discovery/publication boundary
// also prevents names and themes of undiscovered locations from leaking here.
export function enchantCatalogSites(rows,entry,star) {
  return rows.filter(row=>row.info.star===star && row.info.tendency?.v4
      && row.info.tendency.primaryKey==='family:'+entry.theme
      && row.info.categories.some(category=>category.rate>0&&entry.slots.includes(category.key)));
}
