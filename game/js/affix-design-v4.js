// Pure generation-4 common-affix engine. No existing equipment, fixed/named
// drops, saved gear or combat handlers are mutated by this module.
import { stoneFocusChance } from './adventure-stones-v3.js';
import { ADVENTURE_DESIGN_V4 as design } from './adventure-design-v4-data.js';
import { RARITY_FIRST_IDS } from './rarity-first.js?v=ultimate-rarity-2';

// A snapshot is pinned at departure; the published feature switch stays off
// until the direct payment, rewards and UI migrations are finished.
export const AFFIX_DESIGN_V4 = 4;
export const affixV4Active = data => data.balance?.loot_refresh?.adventureV4?.enabled === true;
export const affixV4ForRun = (data,run) => run?.worldVersion
  ? run.affixDesignVersion === AFFIX_DESIGN_V4 : affixV4Active(data);
export const isAffixV4Gear = gear => gear?.affixContext?.designVersion === AFFIX_DESIGN_V4;
export const memberHasAffixV4 = member => Object.values(member?.equip??{}).some(isAffixV4Gear);
export const AFFIX_V4_GROUP_NAMES = Object.freeze({dot:'継続ダメージ',lock:'行動封じ',limit:'行動制限',weak:'弱体化'});
export const AFFIX_V4_COUNTS = Object.freeze([1,1,2,3,4,5,6]);
const categories = Object.freeze({weapon:2,armor:2,shield:4,cloak:3,accessory:3});
export const V4_THEME_NAMES = Object.freeze({P:'物理攻撃',M:'魔法・属性',T:'状態異常',R:'種族',D:'防御・耐久',H:'回復・支援・継戦'});
const category = slot => ['head','body','arm'].includes(slot)?'armor':slot;
const family = id => id.split(':')[0];
const round = number => Math.round(number*10)/10;
const high = new Set(['poison','burn','bleed','weaken','blind','bind']);
const low = new Set(['sleep','freeze','stun','paralysis','confusion','charm']);
const attackStatusWeights = {STATUS_ON_HIT:60,STATUS_RATE:25,VS_STATUS:10,DOT_POWER:5};
const defendStatusWeights = {STATUS_RES:80,ALL_STATUS_RES:20};
const own = (obj,key) => Object.hasOwn(obj,key);

export function dungeonProfileV4(id) {
  const row=design.sites[id]; if(!row)return null;
  const [star,gear,theme]=row;
  return {star,category:gear,theme,multiplier:gear?categories[gear]:1,affixChance:.4};
}
export const dungeonGearWeightV4 = (profile,slot) => profile?.category===slot?profile.multiplier:1;
export function affixSlotCountV4(rarity) {
  const n=AFFIX_V4_COUNTS[RARITY_FIRST_IDS.indexOf(rarity)];
  if(n===undefined)throw Error('装備レアリティが不正です。');return n;
}
export function affixFocusChanceV4(profile,affixId,rarity) {
  affixSlotCountV4(rarity);
  const row=design.targets[affixId];
  if(!row)throw Error('指定エンチャントが不正です。');
  const matched=profile?.theme===design.families[row.family].theme;
  const high=RARITY_FIRST_IDS.indexOf(rarity)>=4;
  return matched?(high?.8:.65):(high?.65:.5);
}
function groupOf(id) {
  return Object.keys(design.statusGroups).find(g=>g===id||design.statusGroups[g].includes(id));
}
function canonicalFixed(id) {
  return id==='STATUS_RES'?'ALL_STATUS_RES':id.replace(/^特効:/,'TYPE_BONUS:');
}
function conflicting(targetId,fixedId) {
  if(targetId===fixedId)return true;
  const [f,t]=targetId.split(':'),[g,u]=fixedId.split(':');
  if(f!==g)return false;
  if(f==='VS_STATUS'||f==='STATUS_RES')return groupOf(t)===groupOf(u);
  if(f==='STATUS_ON_HIT'||f==='DOT_POWER')return true;
  return false;
}

export function affixV4Candidates(def, excludeFamilies=[]) {
  if(!def)return [];
  const slot=category(def.slot);
  const fixed=[...Object.keys(def.intrinsicEffects??{}),...(def.excludedCommonIds??[]),
    ...(def.addedElement?['ELEMENT:'+def.addedElement]:[])].map(canonicalFixed);
  const excluded=new Set(excludeFamilies);
  return Object.entries(design.targets).flatMap(([id,t])=>{
    const f=design.families[t.family];
    if(!f.slots.includes(slot)||excluded.has(t.family)
      ||fixed.some(key=>conflicting(id,key))
      ||(def.fixedResistanceOnly&&['TYPE_RES','ELEM_RES','STATUS_RES','ALL_STATUS_RES'].includes(t.family))
      ||(t.family==='ELEMENT'&&def.addedElement))return [];
    const base=t.family==='STATUS_ON_HIT'&&slot==='accessory'?1.8:f.weight;
    const weight=base*f.slotWeights[slot]*(slot==='weapon'?(design.weaponWeights[def.kind]?.[t.family]??1):1);
    return weight>0?[{id,family:t.family,theme:f.theme,weight}]:[];
  });
}
export function affixV4Range(def,id,rarity) {
  if(!own(design.targets,id))throw Error('指定エンチャントが不正です。');
  const target=design.targets[id],f=design.families[target.family],ri=RARITY_FIRST_IDS.indexOf(rarity);
  affixSlotCountV4(rarity);
  if(!Number.isInteger(def.star)||def.star<1||def.star>12)throw Error('装備の★が不正です。');
  let range=f.ranges[ri],scale=1;
  if(target.family==='STATUS_ON_HIT'){
    const status=id.split(':')[1],klass=status==='taunt'?'taunt':high.has(status)?'high':low.has(status)?'low':'mid';
    range=design.procRanges[klass][ri];scale=category(def.slot)==='accessory'?.65:1;
  }else if(f.flat){
    // Normalize to the first star and use the midpoint of each 10-level band.
    scale=(1+((def.star-1)*10+5.5)/12)/(1+5.5/12);
  }
  return {range:[...range],scale,integer:f.flat};
}
export function sampleAffixV4(def,id,rarity,rng) {
  const {range:[lo,hi],scale,integer}=affixV4Range(def,id,rarity);
  const u=rng();
  if(!Number.isFinite(u)||u<0||u>=1)throw Error('抽選値が不正です。');
  const value=(lo+(hi-lo)*u)*scale;
  return integer?Math.round(value):round(value);
}
function weighted(rows,rng,weight){
  if(!rows.length)return null;
  let value=rng()*rows.reduce((sum,row)=>sum+weight(row),0);
  return rows.find(row=>(value-=weight(row))<0)??rows.at(-1);
}
function familyPool(rows){
  const groups=new Map();
  for(const row of rows){
    if(!groups.has(row.family))groups.set(row.family,{family:row.family,weight:row.weight,targets:[]});
    groups.get(row.family).targets.push(row);
  }
  return [...groups.values()];
}
function drawFamily(rows,rng,weights){
  const groups=familyPool(rows).filter(g=>!weights||weights[g.family]>0);
  const selected=weighted(groups,rng,g=>weights?weights[g.family]:g.weight);
  return selected?weighted(selected.targets,rng,()=>1):null;
}
function themedDraw(rows,theme,slot,rng){
  const pool=rows.filter(row=>row.theme===theme);
  if(!pool.length)return null;
  if(theme!=='T')return drawFamily(pool,rng);
  if(slot==='weapon')return drawFamily(pool,rng,attackStatusWeights);
  if(slot!=='accessory')return drawFamily(pool,rng,defendStatusWeights);
  const attack=pool.filter(row=>own(attackStatusWeights,row.family)),defend=pool.filter(row=>own(defendStatusWeights,row.family));
  const offensive=attack.length&&(!defend.length||rng()<.7);
  return offensive?drawFamily(attack,rng,attackStatusWeights):drawFamily(defend,rng,defendStatusWeights);
}

// Only passed common minted gear may get a site or paid focus. Named/rare
// exclusive drops are intentionally left to their own existing issuance path.
export function rollCommonAffixesV4(def,rarity,rng,{profile=null,focusId=null,focusGrade=null,isCommon=true,excludedFamilies=[]}={}) {
  if(!isCommon)throw Error('固有専用枠には共通抽選を適用できません。');
  const count=affixSlotCountV4(rarity),affixes={},origins={};
  let pool=affixV4Candidates(def,excludedFamilies);
  if(familyPool(pool).length<count)throw Error('装備の共通エンチャント候補が不足しています。');
  // A legal focus can fail, and an illegal focus merely falls back for this
  // item (the entire expedition's selection is validated before payment).
  if(focusId&&!own(design.targets,focusId))throw Error('指定エンチャントが不正です。');
  for(let i=0;i<count;i++){
    let selected=null;
    if(i===0){
      const focused=focusId&&pool.find(row=>row.id===focusId);
      if(focused&&rng()<(Number.isInteger(focusGrade)?stoneFocusChance(focusGrade,profile?.theme===design.families[design.targets[focusId].family].theme):affixFocusChanceV4(profile, focusId, rarity)))selected=focused;
      if(!selected&&profile&&pool.some(row=>row.theme===profile.theme)&&rng()<.4)
        selected=themedDraw(pool,profile.theme,category(def.slot),rng);
    }
    selected??=drawFamily(pool,rng);
    affixes[selected.id]=sampleAffixV4(def,selected.id,rarity,rng);
    origins[selected.id]='common';
    pool=pool.filter(row=>row.family!==selected.family);
  }
  return {affixes,origins};
}

export const AFFIX_V4_STACK_LIMITS = Object.freeze({TYPE_BONUS:100,TYPE_RES:40,STATUS_RES:80,ALL_STATUS_RES:40});
// Expand grouped stored rows only at the battle evaluation boundary, not in
// equipment inventory: one grouped effect must occupy exactly one affix slot.
export function groupAffixForStatusV4(affixes,f,status) {
  if(!['VS_STATUS','STATUS_RES'].includes(f))throw Error('グループ評価の種類が不正です。');
  const group=groupOf(status);
  return (group&&group!==status?affixes[f+':'+group]??0:0)+(affixes[f+':'+status]??0);
}

// One proc opportunity per qualifying skill attack: strongest weapon source,
// plus accessories, individual caps, combined hard-control and total caps.
// Apply the game's resistance/control callback after these pre-resistance caps.
export function skillProcRatesV4(weapons,accessories) {
  const result={};
  for(const gear of weapons)for(const [id,v] of Object.entries(gear?.affixes??{})){
    const [f,status]=id.split(':');
    if(f==='STATUS_ON_HIT'&&own(design.procCaps,status)&&Number.isFinite(v)&&v>0)result[status]=Math.max(result[status]??0,v);
  }
  for(const gear of accessories)for(const [id,v] of Object.entries(gear?.affixes??{})){
    const [f,status]=id.split(':');
    if(f==='STATUS_ON_HIT'&&own(design.procCaps,status)&&Number.isFinite(v)&&v>0)result[status]=(result[status]??0)+v;
  }
  const entries=Object.entries(result).map(([id,value])=>[id,Math.min(value,design.procCaps[id])]);
  const controls=entries.reduce((sum,[id,v])=>sum+(low.has(id)?v:0),0);
  if(controls>40)for(const entry of entries)if(low.has(entry[0]))entry[1]*=40/controls;
  const total=entries.reduce((sum,[,v])=>sum+v,0),cap=result.taunt?90:85;
  return entries.map(([id,v])=>[id,v*Math.min(1,cap/(total||1))/100]);
}
export function rollSkillProcV4(weapons,accessories,resistedChance,rng) {
  const rates=skillProcRatesV4(weapons,accessories).map(([id,p])=>{
    const q=resistedChance(id,p);if(!Number.isFinite(q)||q<0||q>1)throw Error('状態異常の最終確率が不正です。');
    return [id,q];
  });
  const total=rates.reduce((sum,[,v])=>sum+v,0);
  if(!total)return null;
  let roll=rng();
  for(const [id,p] of rates)if((roll-=p*Math.min(1,.95/total))<0)return id;
  return null;
}
