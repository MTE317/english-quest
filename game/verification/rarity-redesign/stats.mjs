// Read-only audit and candidate math; does not install any runtime rule.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {buildGameData} from '../../js/gamedata.js';
import {readJson} from '../../tests/helpers.js';
import {loadRaw} from '../monster-materials-v2/supply.mjs';
import {equipmentPerformance, gearDef, canEquip, affixSum} from '../../js/character.js';
import {equipmentTier, ceilEquipmentValue, equipmentBaseMultiplier} from '../../js/equipment-scaling.js';
import {armorAcquisitionDefinition, individualDefinition, ARMOR_DEFINITION_V1} from '../../js/individual-equipment.js';
import {craftAccess} from '../../js/craft-access.js';
import {craftGearStats} from '../legacy-adventure-v3/workshop.js';
import {activeHandsGeneration, weaponHandsForGeneration} from '../../js/equipment-rulebook.js';
import {DEX_COMBAT, stagedWeaponBalance} from '../../js/combat-rulebook.js';
import {commonAffixV2Candidates, affixV2CommonBasis, derivedAffixV2Value} from '../../js/affix-rulebook-v2.js';
import {dropRefreshPool} from '../../js/drop-refresh.js';

const raw = {...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
const data = buildGameData(raw);
const out = process.argv[2] ?? '/tmp/eq-rarity-stats';
mkdirSync(out,{recursive:true});
const write = (name,body) => writeFileSync(out+'/'+name,body);
const csv = (name,columns,rows) => {
  const quote = value => '"'+String(value ?? '').replaceAll('"','""')+'"';
  write(name,[columns,...rows].map(row=>row.map(quote).join(',')).join('\n')+'\n');
};
const tier = s=>equipmentTier(data,s);
const show = value=>Number.isFinite(value)?Number(value.toFixed(6)):value;
const pairs = obj=>Object.entries(obj).map(([key,value])=>key+'='+show(value)).join(';');
const rars=['common','uncommon','rare','epic','legendary','artifact','origin'];
const fill=[0,.15,.35,.60,.85,1,1.20], odds=[35,28,18,11,5,2.5,.5];
const stages=[0,3,5,7,10];
const methods=['A','B','C5','C6','C10'];
const e = (method,base,gap,r,l) => ceilEquipmentValue(method==='A'
  ? (base+gap*r)*(1+.1*l)
  : base+gap*(r+l*({B:.08,C5:.05,C6:.06,C10:.10}[method])));
const groupOf = def => def.slot==='weapon' ? 'weapon/'+def.kind : def.armorWeight
  ? 'armor/'+def.armorWeight+'/'+def.slot : def.slot+'/'+(def.kind ?? def.slot);
const short = def => def.slot==='weapon' ? def.kind : def.armorWeight ? def.armorWeight+'_'+def.slot : def.kind ?? def.slot;
const actual = (gear,apt=false,job) => equipmentPerformance(data,{job,equipmentRulesGeneration:activeHandsGeneration(data)},gear,DEX_COMBAT,{includeAptitude:apt});
const stars = [...Array(7)].map((_,i)=>i+1);
const anchorStars = [...stars,8];
const commonIds = new Set(anchorStars.flatMap(s=>dropRefreshPool(data,s).flatMap(row=>row.defs.map(def=>def.id))));
const safePublic = def=>!def.starterIssued && [def.armorStatus,def.individualStatus].every(s=>!s||s==='public');
const definitions = [...data.equipment.values()].filter(v=>v.star>=1&&v.star<=8).map(base=>armorAcquisitionDefinition(data,base.id)??individualDefinition(data,base.id));
const model = def=>{
  const {id}=def, recipe=craftAccess(data,def)?.recipe;
  const gears = {
    // Conditional #462/463 acquisition without rarity rating multiplier.
    assumedDrop: {id,rarity:'common',enh:0,effectSchema:2,dropRefresh:true,
      ...(def.armorStatus?{armorRulesGeneration:ARMOR_DEFINITION_V1}:{}),
      ...(recipe?.fixedEffects?{craftFixedEffects:recipe.fixedEffects}:{}),
      ...(recipe?.weaponBase!=null?{craftWeaponBase:recipe.weaponBase}:{})},
  };
  // #462 carried select legacy fields even after setting dropRefresh.
  gears.coreFixture = {...gears.assumedDrop,...(recipe?.baseMultiplier!=null?{craftBaseMultiplier:recipe.baseMultiplier}:{})};
  gears.existing = recipe ? {...gears.assumedDrop,...craftGearStats(def,recipe),dropRefresh:false}
    : {id,rarity:def.unique?'unique':'common',enh:0,effectSchema:2,...(def.armorStatus?{armorRulesGeneration:ARMOR_DEFINITION_V1}:{})};
  const effectiveDef = gearDef(data,gears.assumedDrop), hands = weaponHandsForGeneration(data,effectiveDef,activeHandsGeneration(data));
  const defaultPow = tier(def.star).weaponBase;
  const ownPow = effectiveDef.weaponBase ?? defaultPow;
  const staged = stagedWeaponBalance(data,def.kind,DEX_COMBAT);
  const wm = def.slot==='weapon' ? (staged?.power ?? data.weaponTypes.get(def.kind).powerMul) : 1;
  const two = hands===2 ? data.combatRulebook.weaponBalance.twoHandBase : 1;
  const cfg = data.basicJobRules.spell_equipment;
  const spellCore = s => (cfg.base??3)+(cfg.per_level??1.8)*tier(s).spellLevelBase;
  const measured = actual(gears.assumedDrop).base;
  const initial = def.slot==='weapon'
    ? {weapon:ownPow*wm*two,
      ...('spell' in measured ? {spell:spellCore(def.star)*(staged?.spell ?? 1)*two}:{}),
      ...('scytheSpell' in measured ? {scytheSpell:spellCore(def.star)}:{})}
    : effectiveDef.armorBaseStatsV1 ? Object.fromEntries(Object.entries(effectiveDef.armorBaseStatsV1).map(([k,v])=>[k.toLowerCase(),v])) : measured;
  const accessory = data.balance.accessory_enhancement?.[def.kind];
  if (def.slot==='accessory' && initial[accessory?.stat]>0) initial[accessory.stat]=measured[accessory.stat];
  for (const [key,value] of Object.entries(initial)) assert.equal(ceilEquipmentValue(value),measured[key],
    'unrounded base/display mismatch '+id+' '+key);
  return {def,recipe,gears,effectiveDef,hands,initial,wm,two,ownPow,defaultPow,spellCore,group:groupOf(def)};
};
const rows=definitions.filter(def=>safePublic(def)&&(commonIds.has(def.id)||def.unique||craftAccess(data,def))).map(model);
const audit=rows.filter(row=>row.def.star<=7);
assert.equal(odds.reduce((a,b)=>a+b),100);
assert.strictEqual(fill.length,rars.length);
const normalizeRoll = (value,lo,hi) => hi>lo ? Math.min(1,Math.max(0,(value-lo)/(hi-lo))) : null;
const quality = q => q==null ? 'fixed_value' : rars[[.35,.60,.78,.90,.97,.995].filter(t=>q>=t).length];
assert.deepEqual([0,.34999,.35,.60,.78,.90,.97,.995,1,null].map(quality),
 ['common','common','uncommon','rare','epic','legendary','artifact','origin','origin','fixed_value']);
assert.equal(quality(normalizeRoll(10.49998,0,30)),'common');
assert.equal(quality(normalizeRoll(10.5,0,30)),'uncommon');
const median = xs => { const s=[...xs].sort((a,b)=>a-b),mid=Math.floor(s.length/2); return s.length?s.length%2?s[mid]:(s[mid-1]+s[mid])/2:null; };
const groupRows = (group,star) => rows.filter(row=>row.group===group&&row.def.star===star&&!row.def.unique&&commonIds.has(row.def.id));
const benchmarks = new Map();
function rawMedian(group,star,key) {
  const cache=group+'/'+star+'/'+key;
  if(!benchmarks.has(cache)) benchmarks.set(cache,median(groupRows(group,star).flatMap(row=>row.initial[key]>0?[row.initial[key]]:[])));
  return benchmarks.get(cache);
}
function scenario(row,star1=30) {
  const star=row.def.star, next=star+1;
  const initial={...row.initial}, gaps={}, source={};
  for (const [key,base] of Object.entries(initial)) {
    let a, b;
    if(key==='weapon') {
      // Translate the old ★1 personal offset rather than replacing authored Iron Sword.
      // At reference 30, 21 stays +4.2 (+0 projected ≈35 at 1.00 aptitude).
      const delta=star===1 ? star1-tier(1).weaponBase : 0;
      initial.weapon=(row.ownPow+delta)*row.wm*row.two;
      a=star===1?star1:tier(star).weaponBase;
      b=tier(next).weaponBase;source[key]='tier_weapon';
    } else if(key==='spell'||key==='scytheSpell') {
      a=row.spellCore(star); b=row.spellCore(next); source[key]='tier_spell';
    } else {
      const accessory=data.balance.accessory_enhancement?.[row.def.kind];
      if (row.def.slot==='accessory' && key===accessory?.stat) {
        a=accessory.base[star-1]; b=accessory.base[next-1]; source[key]='accessory_profile';
      }
      if (!(b>0)) { a=rawMedian(row.group,star,key); b=rawMedian(row.group,next,key); source[key]='public_cohort'; }
      if (!(b>0&&a>0) && star===7) {
        const now=accessory?.stat===key?accessory.base[6]:a;
        const prior=accessory?.stat===key?accessory.base[5]:rawMedian(row.group,star-1,key);
        if (prior>0&&now>prior) { a=now; b=now+(now-prior); source[key]='extrapolated_tail_6_to_7'; }
      }
      if (!(b>0&&a>0)) { a=base; b=base; source[key]='no_observed_next_reference'; }
    }
    gaps[key] = a>0 ? Math.max(0,b-a)*initial[key]/a : 0;
  }
  return {initial,gaps,source};
}
function candidate(row,method,rarity,l,star1=30) {
  const {initial,gaps}=scenario(row,star1);
  return Object.fromEntries(Object.keys(initial).map(key=>[key,e(method,initial[key],gaps[key],rarity,l)]));
}
function floorValue(row,method,rarity,l) {
  const v=candidate(row,method,rarity,l), z=candidate(row,method,rarity,0);
  const primary=row.def.slot==='weapon'?'weapon':('res' in z && (row.def.slot==='cloak'||row.def.armorWeight==='light'))?'res':
    ('def' in z?'def':Object.keys(z)[0]);
  if(primary) v[primary]=Math.max(v[primary],z[primary]+l);
  return v;
}
const jobId = def=>[...data.jobsById.keys()].find(job=>def.slot==='weapon'
  ? data.jobWeaponApt.get(job)?.[def.kind]==='S' : def.slot==='shield'
  ? data.jobShieldApt?.get(job)?.[def.kind]==='S' : data.jobArmorApt.get(job)?.[def.armorWeight]==='S');
const valuesAt = (row,key,level)=>actual({...row.gears[key],enh:level});
const caps = s => data.rarityTable.find(x=>x.id===s);
csv('stats-equipment-audit.csv',[
  'star','group','id','name','classification','in_core_pool','hands','master_weapon','tier_weapon','tier_spell_level','tier_armor',
  'weapon_type_multiplier','hands_multiplier','live_craft_base_multiplier','live_acquisition','recipe_class','fixed_element',
  'live_base0_apt1','live_base0_job','apt_job','live_base3_apt1','live_base5_apt1','live_base7_apt1','live_base10_apt1',
  'live_fixed0','live_fixed5','live_fixed10','core_fixture_base0_apt1','draft_drop_base0_apt1','drop_model_fixed0','drop_model_fixed5','drop_model_fixed10',
  'projected_adjusted_base30','projected_generation_gap','gap_source'],audit.map(row=>{
  const {def,recipe,gears}=row, j=jobId(def), {initial,gaps,source}=scenario(row);
  const live=valuesAt(row,'existing',0);
  return [def.star,row.group,def.id,def.name,def.armorClassification??def.individualStatus,
    commonIds.has(def.id),row.hands,row.effectiveDef.weaponBase,tier(def.star).weaponBase,tier(def.star).spellLevelBase,tier(def.star).armorBase,
    row.wm,row.two,equipmentBaseMultiplier(data,gearDef(data,gears.existing),gears.existing),
    recipe?'craft':def.unique?'named_or_archived':'master_only',recipe?.materialClass,row.effectiveDef.addedElement,
    pairs(live.base),j?pairs(actual(gears.existing,true,j).base):'',j,...stages.slice(1).map(l=>pairs(valuesAt(row,'existing',l).base)),
    ...[0,5,10].map(l=>pairs(valuesAt(row,'existing',l).fixed)),pairs(valuesAt(row,'coreFixture',0).base),pairs(valuesAt(row,'assumedDrop',0).base),
    ...[0,5,10].map(l=>pairs(valuesAt(row,'assumedDrop',l).fixed)),pairs(initial),pairs(gaps),pairs(source)];
}));
const sampleFns=[
  ['A_10pct', 'A'], ['B_8pct_gap','B'], ['C_5pct_gap','C5'], ['C_6pct_gap','C6'], ['C_10pct_gap','C10'],
];
const groups=[...new Set(audit.map(row=>row.group))];
const representatives=groups.flatMap(group=>stars.flatMap(star=>{
  const cohort=groupRows(group,star);
  const by=(r)=>r.initial.weapon??r.initial.def??r.initial.res??Object.values(r.initial)[0]??0;
  const m=median(cohort.map(by));
  const standard = [...cohort].sort((a,b)=>Math.abs(by(a)-m)-Math.abs(by(b)-m)||a.def.id.localeCompare(b.def.id))[0];
  return standard?[standard]:[];
}));
csv('stats-projected-performance.csv',[
  'star','group','id','name','rarity','rarity_percent','exact_slots','fill_ratio','accessory_primary_min_plus_one','rule',
  ...stages.map(l=>'plus_'+l)],representatives.flatMap(row=>rars.flatMap((rarity,i)=>sampleFns.map(([label,method])=>
  [row.def.star,row.group,row.def.id,row.def.name,rarity,odds[i],i,fill[i],
    row.def.slot==='accessory'?pairs(floorValue(row,method,fill[i],10)):'',label,
    ...stages.map(l=>pairs(candidate(row,method,fill[i],l)))]))));
csv('stats-weapon-star1-sensitivity.csv',[
  'id','name','star1_reference','rarity','rule','plus0','plus10','live_plus0'],audit.filter(row=>row.def.star===1&&row.def.slot==='weapon')
  .flatMap(row=>[20,25,30,35].flatMap(x=>rars.flatMap((r,i)=>methods.map(m=>[
    row.def.id,row.def.name,x,r,m,pairs(candidate(row,m,fill[i],0,x)),pairs(candidate(row,m,fill[i],10,x)),pairs(actual(row.gears.existing).base)])))));
csv('stats-category-growth.csv',[
  'star','group','stat','current_public_count','next_public_count','current_drop_base_median_unrounded','next_drop_base_median_unrounded','observed_growth_pct','projected_base_for_representative','projected_gap','projection_source'],
  groups.flatMap(group=>stars.flatMap(star=>{
    const from=groupRows(group,star),to=groupRows(group,star+1),rep=representatives.find(r=>r.group===group&&r.def.star===star);
    if(!rep)return [];
    const p=scenario(rep);
    return Object.keys(rep.initial).map(key=>{
      const a=rawMedian(group,star,key),b=rawMedian(group,star+1,key);
      return [star,group,key,from.length,to.length,show(a),show(b),b!=null&&a>0?show((b/a-1)*100):'',show(p.initial[key]),show(p.gaps[key]),p.source[key]];
    });
  })));
const cfg=data.affixV2;
const weights= new Map();
for(const row of representatives) for(const effect of commonAffixV2Candidates(data,row.effectiveDef)){
  if(!weights.has(effect.id))weights.set(effect.id,[]);
  weights.get(effect.id).push(short(row.def)+':'+show(effect.weight));
}
const trait = {
  HP:'最大HP',MP:'最大MP',STR:'武器種依存の物理・複合',DEX:'武器種依存・命中等',MAG:'攻撃魔法・複合',DEF:'物理防御',RES:'魔法防御',SPD:'速度',LUK:'運・各種判定',
  CRT:'会心発生',CRIT_DMG:'会心倍率',HIT:'命中',EVA:'回避',DEF_PIERCE:'物防無視',RES_PIERCE:'魔防無視',WEAK_DMG:'弱点時加算',FIRST_HIT:'初撃',
  NORMAL_SKILL:'通常・技能',NORMAL_DMG:'通常',WEAPON_SKILL_DMG:'武技',MAGIC_DMG:'魔法',ELEMENT:'通常攻撃の属性',ELEM_DMG:'属性一致時',ELEM_RES:'属性被ダメージ',TYPE_BONUS:'種族一致時',
  VS_STATUS:'対象状態異常時',STATUS_RATE:'状態異常の付与',DOT_POWER:'継続ダメージ',STATUS_RES:'対象の状態異常耐性',PHYS_CUT:'物理軽減',MAGIC_CUT:'魔法軽減',
  EXTRA_HIT:'通常攻撃追加',COUNTER:'反撃',EVA_COUNTER:'回避反撃',HEAL_POWER:'対象となる回復行動',PARTY_BUFF_POWER:'対象の支援',SHIELD_POWER:'生成障壁',HEAL_RECEIVED:'被魔法回復',
  MP_SAVE:'MP消費',LIFESTEAL:'与ダメージ吸収',MP_ON_HIT:'命中時MP',CRIT_MP:'会心時MP',ATTACK_HEAL:'攻撃に伴う回復',OVERHEAL_SHIELD:'余剰回復→障壁',
  EXP:'獲得経験値',DROP:'素材系ドロップ・装備率とは別',FLEE:'逃走',FIRST_SPD:'開幕速度',BOUNTY_CHANCE:'賞金首遭遇',STATUS_ON_HIT:'命中時状態異常',
  VS_DEBUFFED:'弱体対象',REGEN:'HP継続回復',ENDURE:'致死耐え',NORMAL_ALL:'通常全体化',ALL_STATUS_RES:'全状態耐性',
};
const affixRows = [...cfg.registry.values()].map(row=>{
  const sampleWeapon=representatives.find(r=>r.hands===2 && r.def.star===1);
  const effectiveAt = (v,star,mul,hand=false)=>{
    const b=affixV2CommonBasis(data,{star},row,'common');
    const raw= (v*b.scale*b.rarity*(b.workshopScale?mul:1));
    const rounded=Math.round(raw*10)/10;
    return show(hand?derivedAffixV2Value(data,sampleWeapon.effectiveDef,{equipmentRulesGeneration:1},row.id,rounded):rounded);
  };
  // 8 slots/character is an upper bound (shield + 1H; 2H excludes shield).
  const stack = row.numeric&&row.common ? effectiveAt(row.max,7,cfg.workshop.at(-1))*8:null;
  return [row.id,row.name,row.family,row.unit,row.common,row.supported,row.fixedOnly,
    Object.entries(cfg.slotWeights[row.family]).filter(([,w])=>w>0).map(([k])=>k).join(';'),row.min,row.max,
    row.weight,pairs(cfg.slotWeights[row.family]),
    [...new Set(weights.get(row.id)??[])].join(';'),row.starScale,row.workshopScale,row.rarityScale,row.enhanceScale,row.twoHandScale,
    row.scope,row.cap,trait[row.family],
    ...stars.map(s=>effectiveAt(row.min,s,1)+':'+effectiveAt(row.max,s,1)),
    effectiveAt(row.min,7,cfg.workshop.at(-1))+':'+effectiveAt(row.max,7,cfg.workshop.at(-1)),
    effectiveAt(row.min,7,1,true)+':'+effectiveAt(row.max,7,1,true),stack,row.cap!=null&&stack!=null?stack>row.cap:''];
});
csv('stats-affix-register.csv',[
  'id','name','family','unit','common','handler_registered','fixed_only','eligible_categories_config','raw_min','raw_max','family_weight','category_weights',
  'effective_weight_by_sample_subtype','star_scale','workshop_scale','old_rarity_scale','configured_enhance_scale_flag','two_hand_scale',
  'cap_scope','configured_cap','applies_to','star1_w1','star2_w1','star3_w1','star4_w1','star5_w1','star6_w1','star7_w1',
  'star7_w11','star7_w1_two_hand','theoretical_8slot_upper_bound','upper_bound_gt_individual_cap'],affixRows);
// Synthetic best-case equipment only: max roll for SAME affix on every legal matching slot.
const stress = [];
const slotsFor = {offhand:'shield',weapon:'weapon',head:'head',body:'body',arm:'arm',cloak:'cloak',accessory1:'accessory',accessory2:'accessory'};
const legalRows=audit.filter(r=>r.def.star===7&&commonIds.has(r.def.id));
const ids=['STR','DEX','MAG','HP','MP','DEF','RES','CRT','CRIT_DMG','ELEM_DMG:fire','ELEM_RES:fire','STATUS_ON_HIT:poison','EXTRA_HIT','HEAL_POWER','HEAL_RECEIVED','MP_SAVE','EXP','DROP','BOUNTY_CHANCE'];
for(const id of ids){
  const af=cfg.registry.get(id);
  if(!af)continue;
  let best=null;
  const eligibleIds=new Set(legalRows.filter(r=>af.common&&commonAffixV2Candidates(data,r.effectiveDef).some(row=>row.id===id)).map(r=>r.def.id));
  for (const job of data.jobsById.keys()){
    for (const main of legalRows.filter(r=>r.def.slot==='weapon').filter((r,i,a)=>a.findIndex(s=>s.hands===r.hands&&s.def.kind===r.def.kind&&eligible(s)===eligible(r))===i)) {
      const m={job,equipmentRulesGeneration:1,equip:{weapon:roll(main)}};
      for (const [slot,kind] of Object.entries(slotsFor)){
        if(slot==='weapon')continue;
        const found=legalRows.find(r=>r.def.slot===kind&&eligible(r)&&canEquip(data,m,slot,r.gears.assumedDrop).ok);
        if(found)m.equip[slot]=roll(found);
      }
      const without={...m,equip:Object.fromEntries(Object.entries(m.equip).map(([s,g])=>[s,{...g,affixes:{}}]))};
      const base=affixSum(without,id,data,{includeFixed:false});
      const points=affixSum(m,id,data,{includeFixed:false})-base;
      const hitSlots=Object.entries(m.equip).flatMap(([s,g])=>g.affixes?.[id]!=null?[s]:[]);
      if(!best || points>best.points) best = {id,job,hands:main.hands,points:show(points),hitSlots:hitSlots.join(';'),
        registryCappedPct:af.cap!=null?show(Math.min(af.cap,points)):null,
        configuredCap:af.cap,scope:af.scope};
    }
  }
  if(best)stress.push(best);
  function eligible(r){ return eligibleIds.has(r.def.id); }
  function roll(r){
    const b=affixV2CommonBasis(data,r.def,af,'common');
    const max=Math.round(10*b.max*b.scale*b.rarity*(b.workshopScale?cfg.workshop.at(-1):1))/10;
    // Fixed traits may also contribute; report only the random effect by subtracting a zero-affix loadout.
    return {...r.gears.assumedDrop,craftFixedEffects:undefined,affixes:eligible(r)?{[id]:max}:{}};
  }
}
csv('stats-stack-bound.csv',['id','job','hands','points','hitSlots','registryCappedPct','configuredCap','scope'],
  stress.map(r=>Object.values(r)));
const summary={
  commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  active:{dex:data.combatRulebook.activeGeneration,hands:activeHandsGeneration(data),armor:data.equipmentRules.activeArmorGeneration,
    affix:data.equipmentRules.activeAffixGeneration,healing:data.combatRulebook.healing.activeGeneration,dropRefresh:data.balance.loot_refresh.active},
  equipmentCount:audit.length,namedCount:audit.filter(row=>row.def.unique).length,groupCount:groups.length,
  representativeCount:representatives.length,projectionCount:representatives.length*35,projectionValueCells:representatives.length*35*stages.length,
  missingGroups:groups.flatMap(g=>stars.filter(s=>!representatives.some(r=>r.group===g&&r.def.star===s)).map(s=>g+':'+s)),
  affixCount:affixRows.length, affixFamilies:cfg.families.length,commonNumeric:affixRows.filter(r=>r[4]&&r[3]!=='flag'&&r[3]!=='toggle').length,
  defaultCraftMultiplier:data.balance.crafting.base_multiplier, rarity:rars.map((id,i)=>({id,odds:odds[i],slots:i,fill:fill[i],oldBase:caps(id)?.baseMul,oldEffect:caps(id)?.effectMul})),
  stack:stress, healingStaffProfiles:[...data.healingStaffMnd].map(([id,profile])=>[id,profile]),
  workshop:cfg.workshop,twoHandAffix:cfg.twoHand,limits:cfg.combatLimits,
  notes:{familyDuplicate:false,fixedIdExcluded:true,passThroughEnhanceFlag:'gearAffixValue calls derivedAffixV2Value (hands only), not enhanceScale'},
  spot: ['sword_t2','sword_t4','sword_t6','staff_t2','heavy_body_t2','ring_t2','u_well_maul'].map(id=>audit.find(r=>r.def.id===id)).filter(Boolean).map(row=>({
    id:row.def.id,name:row.def.name,live0:actual(row.gears.existing).base,live10:actual({...row.gears.existing,enh:10}).base,draftDrop0:actual(row.gears.assumedDrop).base,coreFixture0:actual(row.gears.coreFixture).base,
    fixed:actual(row.gears.assumedDrop).fixed,reference30:scenario(row),c0:candidate(row,'B',0,0),l0:candidate(row,'B',.85,0),
    a0:candidate(row,'B',1,0),o0:candidate(row,'B',1.2,0),o10A:candidate(row,'A',1.2,10),o10B:candidate(row,'B',1.2,10),o10C6:candidate(row,'C6',1.2,10),
  })),
};
write('stats-summary.json',JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary,null,2));
