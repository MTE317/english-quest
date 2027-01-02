// Fixed equipment generation. Isolated from the legacy equipment/affix tables
// until the new save, battle, acquisition and UI contracts ship together.
export const FIXED_EQUIPMENT_SCHEMA = 'fixed-equipment-v1';
export const FIXED_EQUIPMENT_SOURCE = 'c6b4f3d1578f9e6d2643215659733b62d998988ed8da63ed69763684fab3f7d7';
export const FIXED_EQUIPMENT_COUNTS = Object.freeze({
  weapon:817, armor:200, shield:60, cloak:141, accessory:239,
});
export const FIXED_EQUIPMENT_FILES = Object.freeze(Object.keys(FIXED_EQUIPMENT_COUNTS)
  .map(category => `fixed_equipment_v1/${category}.json`));
const WEAPONS = new Set(['sword','greatsword','katana','dagger','axe','spear','bow','hammer','fist','staff','tome','instrument','gun','whip','scythe','fan']);
const ARMOR = new Set(['light','medium','heavy']);
const SHIELDS = new Set(['small_shield','shield','great_shield']);
const ACCESSORIES = new Set(['ring','bracelet','necklace','charm']);
const ATTRS = new Set(['weapon','spell','scythe_spell','def','res','hp','mp','str','dex','mag','mnd','spd','luk']);
const ELEMENTS = new Set(['slash','pierce','blunt','fire','ice','wind','earth','thunder','water','light','dark','none']);
const STATUS = new Set(['bind','bleed','blind','burn','charm','confusion','curse','doom','fear','freeze','paralysis','petrify','poison','seal','silence','sleep','stun','taunt','toxic','weaken','death']);
const SPECIAL = new Set(['direct_damage_add_pct','incoming_direct_damage_pct','hp_lte_pct','end_round_hp_pct','end_round_mp_flat','max_round_pulses_per_battle','lethal_survival_hp','max_per_expedition_per_member','exclude_instant_death']);
const PENALTY = new Set(['hp','mp','str','dex','mag','mnd','def','res','spd','luk']);
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const idPattern = /^[a-z0-9_]+$/;
function requireCondition(condition, message) {
  if (!condition) throw new Error(`固定装備マスター: ${message}`);
}
function freezeDeep(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezeDeep);
    Object.freeze(value);
  }
  return value;
}
const sameKeys = (a,b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Object.hasOwn(b,k));
const fixedNumber = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;

export function validateEquipmentStar(star) {
  if (!Number.isInteger(star) || star < 1 || star > 12) throw new RangeError('装備★は1〜12の整数です');
  return star;
}
export function validateEquipmentQuality(quality) {
  if (!Number.isInteger(quality) || quality < 0 || quality > 3) throw new RangeError('装備品質は0〜3の整数です');
  return quality;
}
function validateNumberMap(value, allowed, min, max, id) {
  requireCondition(isObject(value) && Object.entries(value).every(([k,v]) => allowed.has(k) && fixedNumber(v,min,max)), id);
}
const weaponDefense = new Map([
  ['守護剣','def'], ['盾刃の大剣','def'], ['封護の鎚','res'], ['護法杖','res'],
  ['不屈の拳','hp'], ['城塞槍','hp'],
]);
const sweepingWeapons = new Map([['scythe','大刈鎌'],['whip','大蛇鞭'],['bow','散射弓'],['gun','散弾銃'],['fan','大鉄扇']]);

function validateModel(row, category) {
  const id = row?.id ?? '?';
  requireCondition(isObject(row) && row.category === category && idPattern.test(id)
    && typeof row.name === 'string' && row.name.length > 0
    && typeof row.series === 'string' && idPattern.test(row.series)
    && typeof row.legacySourceId === 'string' && idPattern.test(row.legacySourceId), id);
  validateEquipmentStar(row.star);
  requireCondition(row.requiredLevel === Math.max(1,(row.star-1)*10), `${id}: 必要Lv`);
  const f = row.fixed;
  requireCondition(isObject(f) && Number.isSafeInteger(f.weight) && f.weight >= 0
    && fixedNumber(f.spd_pct,-100,100), `${id}: 重量・速度`);
  if (category === 'weapon') {
    requireCondition(row.slot === 'weapon' && WEAPONS.has(row.subtype) && f.type === row.subtype
      && [1,2].includes(f.hands) && typeof f.dual_eligible === 'boolean' && (!f.dual_eligible || f.hands === 1)
      && [f.str_ref,f.dex_ref,f.mag_ref].every(v => fixedNumber(v,0,1))
      && Math.abs(f.str_ref+f.dex_ref+f.mag_ref-(f.type==='gun'?0.8:1)) < 1e-8
      && typeof f.native_element === 'string' && f.native_element.split('|').every(e=>ELEMENTS.has(e))
      && fixedNumber(f.hit_pp,-100,100) && fixedNumber(f.crit_pp,-100,100), `${id}: 武器特性`);
    if (row.series.includes('_v6_')) {
      const sweep = sweepingWeapons.get(f.type) === f.series_name;
      requireCondition(typeof f.series_name==='string' && f.series_name.length>0
        && [0,5,20,40,60].includes(f.variance_pct)
        && (sweep ? f.normal_all_pct===65 && f.hands===2 : f.normal_all_pct==null)
        && (f.eva_pp==null || (f.type==='fan' && f.eva_pp===5))
        && [0,8,12].includes(f.crit_bonus_pp??0) && (f.crit_bonus_pp??0)<=f.crit_pp, id+'：武器系列');
    }
  } else {
    const legal = category === 'armor' ? ['head','body','arm'].includes(row.slot) && ARMOR.has(row.subtype) && row.subtype === f.group
      : category === 'shield' ? row.slot === 'shield' && SHIELDS.has(row.subtype) && row.subtype === f.group
      : category === 'cloak' ? row.slot === 'cloak' && row.subtype === 'cloak' && f.group === 'cloak'
      : row.slot === 'accessory' && ACCESSORIES.has(row.subtype) && f.group === 'accessory';
    requireCondition(legal && typeof f.kind === 'string' && fixedNumber(f.eva_pp,-100,100)
      && typeof f.tradeoff === 'string', `${id}: 装備区分`);
    validateNumberMap(f.element_resist_pp,ELEMENTS,-100,100,`${id}: 属性耐性`);
    validateNumberMap(f.status_resist_pp,STATUS,-100,100,`${id}: 状態耐性`);
    validateNumberMap(f.stat_penalty_pct,PENALTY,-100,0,`${id}: 能力ペナルティ`);
    requireCondition(isObject(f.special) && Object.entries(f.special).every(([k,v])=>SPECIAL.has(k)
      && (k==='exclude_instant_death'?typeof v==='boolean':Number.isSafeInteger(v)&&v>=0)), `${id}: 特殊効果`);
  }
  const values = row.qualityBase;
  requireCondition(Array.isArray(values) && values.length === 4, `${id}: 品質4段階が必要`);
  for (let q=0;q<4;q++) {
    const base=values[q];
    requireCondition(isObject(base) && Object.keys(base).length>0 && Object.entries(base).every(([k,v])=>ATTRS.has(k)&&Number.isSafeInteger(v)&&v>0)
      && sameKeys(base,values[0]), `${id}: 品質${q}能力値`);
    const keys=Object.keys(base);
    const legal = category==='weapon' ? Object.hasOwn(base,'weapon') && keys.every(k=>['weapon','spell','scythe_spell','mnd','mp',weaponDefense.get(f.series_name)].includes(k))
      : category==='armor'||category==='shield' ? keys.length===2 && Object.hasOwn(base,'def') && Object.hasOwn(base,'res')
      : category==='cloak' ? keys.length===1 && Object.hasOwn(base,'res')
      : keys.every(k=>['hp','mp','str','dex','mag','mnd','spd','luk'].includes(k));
    requireCondition(legal,`${id}: カテゴリと能力値`);
    if(q>0) requireCondition(Object.keys(base).every(k=>base[k]>=values[q-1][k])
      && Object.keys(base).some(k=>base[k]>values[q-1][k]), `${id}: 品質間同値または逆転`);
  }
}

/** All five categories are validated together. A failed load never exposes a partial catalog. */
export function buildFixedEquipmentCatalog(packs) {
  requireCondition(Array.isArray(packs) && packs.length === Object.keys(FIXED_EQUIPMENT_COUNTS).length,'5カテゴリが必要です');
  const byId=new Map(), byStar=new Map(), bySeries=new Map(), seen=new Set();
  for (const pack of packs) {
    const cat=pack?.category;
    requireCondition(pack?.schema===FIXED_EQUIPMENT_SCHEMA && pack.source_sha256===FIXED_EQUIPMENT_SOURCE
      && Object.hasOwn(FIXED_EQUIPMENT_COUNTS,cat) && !seen.has(cat)
      && Array.isArray(pack.models) && pack.models.length===FIXED_EQUIPMENT_COUNTS[cat],`${cat}: カテゴリ/世代/件数`);
    seen.add(cat);
    for (const input of pack.models) {
      validateModel(input,cat);
      const row=freezeDeep(structuredClone(input));
      requireCondition(!byId.has(row.id),`${row.id}: ID重複`);
      byId.set(row.id,row);
      if (!byStar.has(row.star)) byStar.set(row.star,[]);
      byStar.get(row.star).push(row);
      if (!bySeries.has(row.series)) bySeries.set(row.series,[]);
      bySeries.get(row.series).push(row);
    }
  }
  requireCondition(byId.size===1457 && bySeries.size===188 && byStar.get(12)?.length===188,'総数/シリーズ/★12件数');
  for(let star=1;star<=12;star++) {
    const list=byStar.get(star);
    requireCondition(list && Object.keys(FIXED_EQUIPMENT_COUNTS).every(c=>list.some(m=>m.category===c)),`★${star}: カテゴリ不足`);
    Object.freeze(list);
  }
  for(const models of bySeries.values()) {
    models.sort((a,b)=>a.star-b.star);
    requireCondition(models.at(-1).star===12,`${models[0].series}: ★12不在`);
    for(let i=1;i<models.length;i++) {
      const prev=models[i-1],next=models[i];
      requireCondition(prev.star<next.star && prev.category===next.category && prev.slot===next.slot
        && prev.subtype===next.subtype && sameKeys(prev.qualityBase[3],next.qualityBase[0])
        && Object.keys(prev.qualityBase[3]).every(k=>prev.qualityBase[3][k]<=next.qualityBase[0][k]), `${prev.series}: 次モデルの基礎値上限`);
    }
    Object.freeze(models);
  }
  const all=Object.freeze([...byId.values()]);
  // Never expose mutable Maps; callers receive immutable master rows.
  return Object.freeze({
    schema:FIXED_EQUIPMENT_SCHEMA, size:all.length, models:all,
    get:id=>byId.get(id),
    atStar:star=>byStar.get(validateEquipmentStar(star)),
    series:id=>bySeries.get(id)??Object.freeze([]),
  });
}

let cachedCatalog;
/** Browser release loader, deliberately opt-in while the new rules are staged. */
export function loadFixedEquipmentCatalog() {
  if (!cachedCatalog) {
    cachedCatalog=import('./data.js?v=skill-growth-2').then(({loadJson})=>
      Promise.all(FIXED_EQUIPMENT_FILES.map(async file=>(await loadJson(file)).data))
    ).then(buildFixedEquipmentCatalog);
    cachedCatalog.catch(()=>{cachedCatalog=undefined;});
  }
  return cachedCatalog;
}

export const isFixedEquipmentGear = gear => gear?.equipmentSchema === FIXED_EQUIPMENT_SCHEMA;

function modelFor(catalog, id) {
  const row=catalog?.get(id);
  if(!row || catalog.schema!==FIXED_EQUIPMENT_SCHEMA) throw new Error(`固定装備IDが存在しません: ${id}`);
  return row;
}

/** A gear instance stores only identity + quality + UID; no enhancement or affix payload.
 * Minting a batch validates every descriptor and available UIDs before any mutation.
 * Acquisition/save transaction commits remain the responsibility of the caller. */
export function mintFixedEquipmentBatch(catalog, game, descriptors) {
  if(!Array.isArray(descriptors)) throw new TypeError('固定装備の個体配列が必要です');
  const checked=descriptors.map(({id,quality})=>{const row=modelFor(catalog,id),q=validateEquipmentQuality(quality);if((catalog.noQualityV1||row.bossUnique)&&q!==0)throw Error("この装備では品質を指定できません。");return {id:row.id,quality:q};});
  if(!checked.length) return [];
  const uid=game.nextUid??1;
  if(!Number.isSafeInteger(uid)||uid<1||!Number.isSafeInteger(uid+checked.length)) throw new RangeError('固定装備UIDが不正です');
  const result=checked.map((gear,i)=>({uid:uid+i,equipmentSchema:FIXED_EQUIPMENT_SCHEMA,...gear}));
  game.nextUid=uid+checked.length;
  return result;
}
export const makeFixedEquipmentGear=(catalog,game,id,quality=0)=>mintFixedEquipmentBatch(catalog,game,[{id,quality}])[0];

/** Use explicitly tagged instances. Old or overlapping IDs must never
 * transparently resolve to new definitions. Saved legacy multipliers and traits
 * are not consulted; only the authoritative catalog and quality determine value. */
export function fixedEquipmentPerformance(catalog, gear) {
  if(!isFixedEquipmentGear(gear)) throw new Error('新固定装備ではありません');
  const row=modelFor(catalog,gear.id);
  const q=validateEquipmentQuality(gear.quality);
  if((catalog.noQualityV1||row.bossUnique)&&q!==0)throw Error("この装備では品質を指定できません。");
  // Separate scythe-specific spell power from general spell power.
  const base=Object.fromEntries(Object.entries(row.qualityBase[q]).map(([k,v])=>[k==='scythe_spell'?'scytheSpell':k,v]));
  return Object.freeze({
    id:row.id, name:row.name, star:row.star, requiredLevel:1,
    quality:q, ...(catalog.noQualityV1?{noQuality:true}:{}), ...(row.bossUnique?{bossUnique:true}:{}), category:row.category, slot:row.slot, subtype:row.subtype,
    series:row.series, legacySourceId:row.legacySourceId, base:Object.freeze(base),
    fixed:row.fixed, canEnhance:false,
  });
}
export function fixedEquipmentName(catalog,gear) {
  const m=fixedEquipmentPerformance(catalog,gear);
  return m.name+(m.quality?` +${m.quality}`:'');
}
