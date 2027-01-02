import { LOOT_SEARCH_RATE } from './loot-search.js?v=magic-stone-economy-2';
import { WEAPON_GROUPS } from './fixed-equipment-groups.js';
import { siteDropGroups } from './fixed-drop-sites.js';
import { matchesDropFocus as matches } from './fixed-equipment-focus.js';
// Only the victory settlement adapter may call this after confirming a win.
// No monster/material/gold/UID/inventory or adventure-payment mutations here.
import { FIXED_EQUIPMENT_SCHEMA, validateEquipmentStar } from './fixed-equipment.js?v=fixed-equipment-v1';

export const FIXED_DROP_CATEGORIES=Object.freeze({weapon:32,armor:30,shield:5,cloak:12,accessory:21});
export const LEGACY_DROP_CATEGORIES=Object.freeze({weapon:40,armor:30,shield:5,cloak:10,accessory:15});
export const FIXED_SITE_MULTIPLIERS=Object.freeze({weapon:2,armor:2,shield:4,cloak:3,accessory:3});
export const FIXED_CATEGORY_MULTIPLIERS=Object.freeze({weapon:2,armor:2,shield:5,cloak:5,accessory:3});
export const FIXED_PRECISE_MULTIPLIERS=Object.freeze({weapon:20,armor:9,shield:12,cloak:12,accessory:12});
export const FIXED_ARMOR_PART_MULTIPLIER=15;
// Historical expeditions keep the original same/next-star draw.
export const FIXED_UPPER_STAR_CHANCE=0.1;
export const DROP_REVISION=9;
const STAR_WEIGHTS=Object.freeze([[2,5],[1,10],[0,30],[-1,55]].map(Object.freeze));
const STAR_ONE_WEIGHTS=Object.freeze([[2,1],[1,9],[0,90]].map(Object.freeze));

function currentStarWeights(star) {
  validateEquipmentStar(star);
  const weights=new Map();
  for(const [offset,weight] of star===1?STAR_ONE_WEIGHTS:STAR_WEIGHTS){
    // Beyond the master limit, fold the probability into ★12 rather than
    // losing a successful drop or rerolling it.
    const tier=Math.min(12,star+offset);
    weights.set(tier,(weights.get(tier)??0)+weight);
  }
  return [...weights].map(([value,weight])=>({value,weight}));
}
export function fixedDropStarDistribution(star) {
  return currentStarWeights(star).map(({value,weight})=>({star:value,probability:weight/100}));
}
function usesCurrentStars(options) {
  return !options.legacy&&!options.oldPool&&!options.previous&&options.independent!==false
    && (options.trialRevision===undefined||options.trialRevision>=DROP_REVISION);
}
export const FIXED_QUANTITY_EXTRA_CHANCE=0.40;
// Historical revision 4 and older; kept for already-started expeditions.
export const BASE_DROP_COUNT=Object.freeze({normal:1.5,strong:1.25,midboss:2,boss:3,bounty:4});
const freezeRows=rows=>Object.freeze(Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,Object.freeze(v)])));
// Revision 8: normal enemies roll at 50%; other enemy roles are unchanged.
export const FIXED_DROP_TRIALS=freezeRows({
  normal:[1,.50], strong:[2,.60], midboss:[2,.70], boss:[3,.70], bounty:[4,.75],
});
const REVISION_5_DROP_TRIALS=freezeRows({...FIXED_DROP_TRIALS,normal:[1,.50]});
const REVISION_6_DROP_TRIALS=freezeRows({...FIXED_DROP_TRIALS,normal:[1,.30]});
const REVISION_7_DROP_TRIALS=freezeRows({...FIXED_DROP_TRIALS,normal:[1,.20]});
export const FIXED_ROLE_QUALITY=freezeRows({
  normal:[.65,.25,.08,.02], strong:[.55,.30,.12,.03], midboss:[.35,.42,.18,.05],
  boss:[.20,.45,.28,.07], bounty:[.10,.40,.38,.12],
});
export const FIXED_QUALITY_MULTIPLIERS=Object.freeze([1,1,2,3]);
// Existing paid expeditions without a revision keep their original draws until return.
const oldPrecision={weapon:15,armor:7,shield:10,accessory:12};
const oldQuality=[[1,1.10,1.40,1.80],[1,1.10,1.55,2.10],[1,1.15,1.70,2.50]];
const roles=new Set(Object.keys(FIXED_ROLE_QUALITY));
const categories=new Set(Object.keys(FIXED_DROP_CATEGORIES));
const isRole=role=>roles.has(role);
const requireRole=role=>{if(!isRole(role)) throw new RangeError('固定装備の戦闘区分が不正です');};
// Pre-STEP7 expeditions retain their original pools until return.
const newSeries=new Set(['ward_hood','barrier_helm','padded_coat','hybrid_mail','swift_glove',
  'reinforced_bracer','cloak_fast','cloak_dodge','acc_trade_dex']);
function groupOf(row,oldPool) {
  if(row.category==='armor')return row.subtype+':'+row.slot;
  if(row.category==='accessory'&&!oldPool)return 'all';
  return row.subtype;
}
function uniform(rng) {
  if(typeof rng!=='function') throw new TypeError('rngが必要です');
  const v=rng();
  if(!Number.isFinite(v)||v<0||v>=1) throw new RangeError('rngは[0,1)を返す必要があります');
  return v;
}
function selectWeighted(rows,rng) {
  const total=rows.reduce((s,row)=>s+row.weight,0);
  let draw=uniform(rng)*total;
  for(const row of rows) {
    if(draw<row.weight) return row.value;
    draw-=row.weight;
  }
  return rows.at(-1).value; // floating-point roundoff only
}
function requireCatalog(catalog) {
  if(catalog?.schema!==FIXED_EQUIPMENT_SCHEMA || typeof catalog.atStar!=='function') throw new TypeError('新固定装備マスターが必要です');
}
export function validateFocus(catalog,star,focus) {
  if(focus==null) return null;
  if(!categories.has(focus.category)||!['category','precise'].includes(focus.mode)) throw new Error('絞り込み区分が不正です');
  if(focus.mode==='category'&&(focus.subtype!==undefined||focus.slot!==undefined)) throw new Error('カテゴリ指定に詳細条件があります');
  if(focus.mode==='precise'&&(typeof focus.subtype!=='string'||focus.category==='cloak'&&focus.subtype==='cloak'
    || (focus.slot!==undefined&&(focus.category!=='armor'||!['head','body','arm'].includes(focus.slot))))) throw new Error('詳細指定が不正です');
  if(!catalog.atStar(star).some(row=>matches(row,focus))) throw new Error('現★に絞り込み対象がありません');
  return {mode:focus.mode,category:focus.category,
    ...(focus.mode==='precise'?{subtype:focus.subtype}:{}),
    ...(focus.slot?{slot:focus.slot}:{})};
}
// Percentages are allocated to categories and weapon types before splitting
// among models. Recompute the eligible types for the actual (possibly upper) star.
function currentWeights(siteId, weaponTypes) {
  const groups = siteId == null ? [] : siteDropGroups(siteId);
  const category = { ...FIXED_DROP_CATEGORIES };
  const weaponBonus = new Map();
  function add(group, points) {
    if (Object.hasOwn(category, group)) {
      category[group] += points;
      return;
    }
    const types = WEAPON_GROUPS[group][1].filter(type => weaponTypes.has(type));
    if (!types.length) throw Error('優遇対象の武器がありません。');
    for (const type of types) weaponBonus.set(type, points / types.length);
  }
  if (groups.length === 2) {
    for (const key of categories) category[key] *= 0.8;
    for (const group of groups) add(group, 10);
  } else if (groups.length === 1) {
    const [group] = groups;
    const weapon = group === 'weapon' || Object.hasOwn(WEAPON_GROUPS, group);
    category.weapon = weapon ? 60 : 20;
    category.armor = group === 'armor' ? 60 : 20;
    const gear = 100 - category.weapon - category.armor;
    const share = group === 'weapon' || group === 'armor' ? 0 : 30;
    if (weapon) category.weapon -= share;
    const gearBase = FIXED_DROP_CATEGORIES.shield + FIXED_DROP_CATEGORIES.cloak + FIXED_DROP_CATEGORIES.accessory;
    for (const key of ['shield','cloak','accessory'])
      category[key] *= (gear - (weapon ? 0 : share)) / gearBase;
    if (share) add(group, share);
  }
  return { category, weaponBonus };
}

function normalizeRows(catalog,rollStar,{siteId,siteCategory,focus,previous,oldPool,legacy}) {
  const pool=catalog.atStar(rollStar);
  const rows=oldPool?pool.filter(row=>!newSeries.has(row.series)):pool;
  const groups=new Map(), distinct=new Map();
  for(const row of rows) {
    const group=groupOf(row,oldPool), key=`${row.category}:${group}`;
    groups.set(key,(groups.get(key)??0)+1);
    if(!distinct.has(row.category)) distinct.set(row.category,new Set());
    distinct.get(row.category).add(group);
  }
  const { category, weaponBonus } = legacy
    ? { category: LEGACY_DROP_CATEGORIES, weaponBonus: null }
    : currentWeights(siteId, distinct.get('weapon'));
  // A valid precise target may not exist in the *next* tier; don't force an
  // ineligible model and don't reroll the star. Fall back to site-only weights.
  const effective=focus&&rows.some(row=>matches(row,focus))?focus:null;
  const weighted=rows.map(row=>{
    const extra = row.category === 'weapon' ? weaponBonus?.get(row.subtype) ?? 0 : 0;
    let weight=(category[row.category]/distinct.get(row.category).size+extra)/groups.get(`${row.category}:${groupOf(row,oldPool)}`);
    if(siteCategory===row.category) weight*=FIXED_SITE_MULTIPLIERS[row.category];
    if(effective&&matches(row,effective)) {
      weight*=effective.mode==='category'?FIXED_CATEGORY_MULTIPLIERS[row.category]
        : effective.slot!==undefined?(previous?12:FIXED_ARMOR_PART_MULTIPLIER)
        : (previous?oldPrecision:FIXED_PRECISE_MULTIPLIERS)[row.category];
    }
    return {value:row.id,weight};
  });
  const total=weighted.reduce((a,v)=>a+v.weight,0);
  return weighted.map(({value,weight})=>({value,weight:weight/total}));
}

// Only saved expeditions from revisions 0–3 may use manual focus or old multipliers.
function dropOptions(catalog, star, {siteId,siteCategory=null,focus=null,previous=false,oldPool=previous,legacy=oldPool}) {
  if (legacy ? siteId != null : siteCategory != null || focus != null || previous || oldPool)
    throw Error('固定装備の抽選世代と地点補正が一致しません。');
  if(siteCategory!==null&&!categories.has(siteCategory)) throw new Error('地点カテゴリが不正です');
  return { siteId,siteCategory,focus:validateFocus(catalog,star,focus),previous,oldPool,legacy };
}

/** Model probabilities conditional on the selected drop star, shared with the catalog. */
export function fixedDropDistribution(catalog, expeditionStar, rollStar=expeditionStar, options={}) {
  requireCatalog(catalog); validateEquipmentStar(expeditionStar);validateEquipmentStar(rollStar);
  const allowed=usesCurrentStars(options)
    ? currentStarWeights(expeditionStar).some(({value})=>value===rollStar)
    : rollStar===expeditionStar||rollStar===expeditionStar+1;
  if(!allowed) throw new RangeError('装備ドロップ★が不正です');
  return normalizeRows(catalog,rollStar,dropOptions(catalog,expeditionStar,options))
    .map(({value,weight})=>({id:value,probability:weight}));
}

export function fixedQualityDistribution(star,role,boost=false,previous=false) {
  validateEquipmentStar(star);requireRole(role);
  if(typeof boost!=='boolean') throw new TypeError('品質効果は真偽値です');
  const multipliers=previous?oldQuality[Math.floor((star-1)/4)]:FIXED_QUALITY_MULTIPLIERS;
  const weights=FIXED_ROLE_QUALITY[role].map((v,q)=>v*(boost?multipliers[q]:1));
  const sum=weights.reduce((a,v)=>a+v,0);
  return weights.map(v=>v/sum);
}

/** Enemy role (or highest-priority role for a saved revision-5 battle).
 * quantity/quality are already-paid snapshot options, not purchase APIs.
 * The function returns immutable-value descriptors; mint exactly once at settlement. */
export function rollFixedEquipmentDrops(catalog,options,rng=Math.random) {
  if(catalog?.noQualityV1===true)return [];
  const {star,role,quantity=false,quality=false,lootSearch=false} = options;
  requireCatalog(catalog);validateEquipmentStar(star);requireRole(role);
  if(typeof quantity!=='boolean'||typeof quality!=='boolean'||typeof lootSearch!=='boolean') throw new TypeError('ドロップ効果は真偽値です');
  const opts=dropOptions(catalog,star,options);
  const {previous,legacy}=opts;
  const current=usesCurrentStars({...options,...opts});
  const starWeights=current?currentStarWeights(star):null;
  const pools=new Map();
  function poolFor(tier){
    if(!pools.has(tier)) pools.set(tier,normalizeRows(catalog,tier,opts));
    return pools.get(tier);
  }
  const qualityRows=fixedQualityDistribution(star,role,quality,previous).map((weight,value)=>({weight,value}));
  const descriptors=[];
  function rollOne(){
    const tier=current?selectWeighted(starWeights,rng)
      :star<12&&uniform(rng)<FIXED_UPPER_STAR_CHANCE?star+1:star;
    const id=selectWeighted(poolFor(tier),rng);
    descriptors.push({id,quality:tier>star?0:selectWeighted(qualityRows,rng)});
  }
  const award=()=>{
    rollOne();
    if(quantity&&uniform(rng)<(previous?0.25:FIXED_QUANTITY_EXTRA_CHANCE)) rollOne();
  };
  const independent=options.independent ?? !legacy;
  if(independent){
    const trials=options.trialRevision===5?REVISION_5_DROP_TRIALS:options.trialRevision===6?REVISION_6_DROP_TRIALS:options.trialRevision===7?REVISION_7_DROP_TRIALS:FIXED_DROP_TRIALS;
    const [attempts,chance]=trials[role];
    for(let i=0;i<attempts;i++) if(uniform(rng)<(lootSearch?LOOT_SEARCH_RATE:chance)) award();
  } else {
    const base=legacy && role==='normal' ? 1.25 : BASE_DROP_COUNT[role];
    const count=previous
      ? (Number.isInteger(base)?base+2:selectWeighted([{value:2,weight:1},{value:3,weight:2},{value:4,weight:1}],rng))
      : (Number.isInteger(base)?base:1+Number(uniform(rng)>=2-base));
    for(let i=0;i<count;i++) award();
  }
  return descriptors;
}
