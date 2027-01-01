import { currentEncounterRole } from './enemy-placement-role.js';
import { BOUNTY_NAMED_RARITY_WEIGHTS, NAMED_BALANCE, namedBalanceActive, namedBalanceFor, namedBalanceDefinition, NAMED_BALANCE_GENERATION } from './named-drop-balance.js?v=named-balance-1';
import { WEAPON_LINEUP, commonWeaponAvailable } from './common-weapon-drops.js';
import {introTrialRow,introTrialDefinition,INTRO_EQUIPMENT_V1} from './intro-equipment-trial.js?v=gear12-1';
import { dropMintDefinition } from './drop-refresh-lineup.js?v=loot-search-1';
import { NAMED_DROP_GENERATION, namedDropRate, usesNamedRates } from './drop-refresh-named.js?v=gear12-1';
import { RARITY_FIRST, ordinaryBattleGearCount, rarityFirstTier, validRarityWeights, validateRarityFirst } from './rarity-first.js?v=ultimate-rarity-2';
// ★共通戦利品。部位・種別の抽選と装備名の抽選を分離する。
import { armorAcquisitionDefinition, ARMOR_DEFINITION_V1, individualDefinition, withCraftFixedEffects } from './individual-equipment.js?v=gear12-1';
import { affixV2CraftRating, AFFIX_V2, MND_AFFIX_GENERATION, ON_HIT_AFFIX_GENERATION, rollCraftAffixSlots } from './affix-rulebook-v2.js?v=alchemy-loot-1';
import { craftAccess } from './craft-access.js?v=loot-search-1';
import { makeGear } from './character.js?v=loot-search-1';
import { rollSet } from './enchantment-roll.js?v=alchemy-loot-1';
import { rollCommonAffixesV4, AFFIX_DESIGN_V4 } from './affix-design-v4.js';
import { adventureRarityWeights } from './adventure-effects-v4.js?v=magic-stone-economy-2';
import { pickWeighted } from './gear-drop-rules.js?v=gear12-1';

const bodySlots = new Set(['head','body','arm']);
const categories = ['weapon','armor','shield','cloak','accessory'];
const roles = ['normal','strong','midboss','boss','bounty'];
const cache = new WeakMap();
// Materialize only historical mint metadata at assembly time. Current drop
// identities are authored by intro/upper equipment, not the retired craft table.
export function snapshotLegacyDropCraft(data) {
  const recipes = new Map();
  for (const base of data.equipment.values()) {
    const def = definition(data, base.id);
    const recipe = craftAccess(data, def)?.recipe;
    if (recipe) recipes.set(base.id, Object.freeze({
      weaponBase: recipe.weaponBase, baseMultiplier: recipe.baseMultiplier,
      fixedEffects: recipe.fixedEffects && Object.freeze({...recipe.fixedEffects}),
    }));
  }
  data.legacyDropCraft = recipes;
}
const legacyDropRecipe = (data, def) => data.legacyDropCraft
  ? data.legacyDropCraft.get(def.id) : craftAccess(data, def)?.recipe;
const usesV2Identities = generation => generation === 2 || generation === WEAPON_LINEUP;
const uniform = (rows,rng) => rows[Math.floor(rng()*rows.length)];
const nameCategory = def => bodySlots.has(def.slot) ? 'armor' : def.slot;
const subtype = def => nameCategory(def)==='armor' ? `${def.armorWeight}:${def.slot}` : def.kind ?? def.slot;
const usable = def => def && !def.affixV2Unavailable && !def.starterIssued
  && (!def.armorStatus || def.armorStatus === 'public')
  && (!def.individualStatus || def.individualStatus === 'public');
const definition = (data,id) => armorAcquisitionDefinition(data,id) ?? individualDefinition(data,id);
export const dropRefreshActive = data => data.balance?.loot_refresh?.active === true;
export function dropRefreshRole(data,enemy) {
  if (data.currentBattleOnly) return currentEncounterRole(data,enemy);
  const role = data.monsterMaterialDrops?.drops.get(enemy.monsterId)?.role ?? enemy.rewardProfile?.role;
  if (enemy.bounty || role === 'bounty') return 'bounty';
  if (role === 'midboss') return 'midboss';
  if (enemy.boss || ['boss','regionalBoss','optionalBoss'].includes(role)) return 'boss';
  if (enemy.eliteId || role === 'strong') return 'strong';
  return 'normal';
}
export function dropRefreshPool(data,star,lineupGeneration=data.dropRefreshRoleIdentityVersion) {
  if (!cache.has(data)) cache.set(data,new Map());
  const pools=cache.get(data);
  const advanced=usesV2Identities(lineupGeneration) && data.dropRefreshLineupAdditionStars?.has(star);
  const key=star+':'+Boolean(advanced)+':'+(lineupGeneration === WEAPON_LINEUP);
  if (pools.has(key)) return pools.get(key);
  const publicLineup = data.currentEquipmentOnly && lineupGeneration === data.dropRefreshRoleIdentityVersion;
  const byCategory=new Map(categories.map(category=>[category,new Map()]));
  for (const base of data.equipment.values()) {
    if (base.star!==star) continue;
    const def=definition(data,base.id);
    const reissued=advanced && data.dropRefreshLineupAdditions?.has(base.id);
    if ((!reissued && !usable(def)) || def?.unique) continue;
    if (publicLineup) {
      if (!introTrialRow(data,def.id)) continue;
    } else if (!reissued && !def.armorStatus && !def.individualStatus && !legacyDropRecipe(data,def) && !def.source?.includes('ドロップ')) continue;
    // 先に種別を絞ると、残った武器種で武器枠の重みを等分できる。
    if (def.slot === 'weapon' && !commonWeaponAvailable(star, def.kind, lineupGeneration)) continue;
    const map=byCategory.get(nameCategory(def));
    if (!map) continue;
    const key=subtype(def);
    if (!map.has(key)) map.set(key,[]);
    map.get(key).push(def);
  }
  const weights=data.balance.loot_refresh.categoryWeights;
  const rows=[...byCategory].flatMap(([category,types])=>[...types].map(([kind,defs])=>({
    category,kind,defs,weight:weights[category]/types.size,
  })));
  pools.set(key,rows);
  return rows;
}
export function dropRefreshNamed(data,monsterId,star,generation=NAMED_DROP_GENERATION) {
  const promoted = data.promotedBountyDrops?.get(monsterId+':'+star);
  if (promoted) {
    const eligible = generation >= 2 && data.monsterMaterialDrops.drops.get(monsterId)?.role === 'bounty';
    return eligible ? [{def:promoted.def,weight:1}] : [];
  }
  const seen = new Map();
  const add = (id,weight) => {
    const def = definition(data,id);
    if (usable(def) && def.unique && def.star===star && !seen.has(id) && data.extraNamedDrops?.get(monsterId+':'+star)?.def.id!==id) seen.set(id,{def,weight});
  };
  const replacement=data.dropRefreshNamedOverrides?.get(monsterId+':'+star);
  if (replacement) {
    add(replacement,1);
    if (seen.size) return [...seen.values()];
  }
  for (const row of [data.armorEquipment?.drops?.get(monsterId), data.individualEquipment?.drops?.get(monsterId)]) {
    for (const [id,weight] of row?.candidates ?? []) add(id,weight);
  }
  if (!seen.size) for (const def of data.equipment.values()) {
    if (def.unique && def.source === monsterId) add(def.id,1);
  }
  return [...seen.values()];
}
// 同種別内で再配置・新規候補は標準の半分。既存の指名狙いへの影響を抑える。
export const dropRefreshBrandWeight = (data,def,generation) =>
  def.commonBrandWeight ?? (usesV2Identities(generation) && data.dropRefreshLineupAdditions?.has(def.id) ? .5 : 1);

export function selectDropRefreshCommon(data,star,rng,weightMultiplier=()=>1,lineupGeneration=data.dropRefreshRoleIdentityVersion) {
  const leaf=pickWeighted(dropRefreshPool(data,star,lineupGeneration),rng,row=>row.weight*weightMultiplier(row));
  if (!leaf) return undefined;
  return usesV2Identities(lineupGeneration) ? pickWeighted(leaf.defs,rng,d=>dropRefreshBrandWeight(data,d,lineupGeneration)) : uniform(leaf.defs,rng);
}
export function rollDropRefreshGear(data,game,enemy,star,rng,weightMultiplier,ranked=false) {
  return rollDropRefreshGearSet(data,game,enemy,star,rng,weightMultiplier,ranked,false,{lineupGeneration:ranked?data.dropRefreshRoleIdentityVersion:0})[0] ?? null;
}

export function rollDropRefreshGearSet(data,game,enemy,star,rng,weightMultiplier,ranked=false,bonusCommon=true,generations={}) {
  if (ranked && generations.lineupGeneration === undefined)
    generations = {...generations, lineupGeneration:data.dropRefreshRoleIdentityVersion};
  const role=dropRefreshRole(data,enemy);
  const config=data.balance.loot_refresh;
  const candidate=ranked?config.rarityFirst:null;
  if (rng()>=(candidate??config).equipmentChance[role]) return [];
  const named=['midboss','boss','bounty'].includes(role) ? dropRefreshNamed(data,enemy.monsterId,star,generations.namedGeneration) : [];
  const newNamed=Boolean(candidate && usesNamedRates(generations.namedGeneration) && data.extraNamedDrops);
  const hasNamedRoll=named.length>0 && (!newNamed || rng()<namedDropRate(role,enemy.monsterId));
  const namedDef=hasNamedRoll ? pickWeighted(named,rng,row=>row.weight)?.def : undefined;
  const def=namedDef ?? selectDropRefreshCommon(data,star,rng,weightMultiplier,generations.lineupGeneration??0);
  // The guaranteed bounty identity has its own rarity distribution. The
  // accompanying common drop, escorts and all other enemy classes keep theirs.
  const namedRule = candidate && namedDef && role==='bounty' && namedBalanceActive(generations.namedGeneration)
    ? {...candidate,weights:BOUNTY_NAMED_RARITY_WEIGHTS} : candidate;
  const result=[makeDrop(data,game,star,rng,def,namedRule,namedDef?candidate?.namedMinimum:undefined,namedDef?{...generations,namedDedicated:true}:generations)];
  // The second item is from the regular pool. Incense never weights the named roll.
  if(candidate&&bonusCommon&&namedDef&&['boss','bounty'].includes(role)){
    result.push(makeDrop(data,game,star,rng,selectDropRefreshCommon(data,star,rng,weightMultiplier,generations.lineupGeneration??0),candidate,undefined,generations));
  }
  return result;
}

export function rollExtraNamedGear(data,game,enemy,star,rng,generations) {
  if(!usesNamedRates(generations.namedGeneration)) return null;
  const target=data.extraNamedDrops?.get(enemy.monsterId+':'+star);
  if(!target || !['normal','strong'].includes(dropRefreshRole(data,enemy)) || rng()>=namedDropRate(target.role,enemy.monsterId)) return null;
  const rule=data.balance.loot_refresh.rarityFirst;
  return makeDrop(data,game,star,rng,target.def,rule,rule.namedMinimum,{...generations,namedDedicated:true});
}

export function rollRareGear(data,game,star,rng,weight,generations,weights) {
  const rule={...data.balance.loot_refresh.rarityFirst,weights};
  return Array.from({length:3},()=>makeDrop(data,game,star,rng,
    selectDropRefreshCommon(data,star,rng,generations.affixDesignVersion===AFFIX_DESIGN_V4?()=>1:weight,generations.lineupGeneration),rule,'epic',{...generations,rareDedicated:true}));
}

// 通常戦のない連戦地点だけに、固有枠と独立した共通装備を戦闘単位で追加。
export function bossRushCommon(data,node) {
  const rule=data.balance.loot_refresh.bossRushCommon?.[node.key];
  return rule && rule.region===node.region && rule.star===node.rank && !node.pending && (node.sections?.length===0||node.strongExpansionBossRush===true) ? rule : null;
}

// Run after all published regions have been assembled. A new fixed-only
// site must explicitly define its shared reward; no ordinary-battle fallback.
export function validateBossRushCoverage(data) {
  const entries=data.balance.loot_refresh.bossRushCommon??{};
  const nodes=data.worldRoutes.nodes.filter(node=>!node.pending);
  for(const node of nodes) {
    if ((node.sections?.length===0||node.strongExpansionBossRush===true) && !bossRushCommon(data,node))
      throw Error('連戦の共通装備設定がありません：'+node.id);
  }
  for(const key of Object.keys(entries)) {
    const node=nodes.find(n=>n.key===key);
    if(!node||!bossRushCommon(data,node))throw Error('連戦の報酬対象が不正です：'+key);
  }
}
export function rollOrdinaryBattleGear(data,game,star,rng,weightMultiplier,generations={},count) {
  const rule=data.balance.loot_refresh.rarityFirst;
  if (generations.lineupGeneration === undefined)
    generations = {...generations, lineupGeneration:data.dropRefreshRoleIdentityVersion};
  const weights=generations.ordinaryWeights===undefined ? rule.ordinaryWeights : generations.ordinaryWeights;
  const ordinary=validRarityWeights(weights)?{...rule,weights}:rule;
  return Array.from({length:count??ordinaryBattleGearCount(rule,rng)},()=>
    makeDrop(data,game,star,rng,selectDropRefreshCommon(data,star,rng,weightMultiplier,generations.lineupGeneration??0),ordinary,undefined,generations));
}

function dropProfile(data,star,def,candidate,{lineupGeneration=0,onHitGeneration=0,mndGeneration=0,introEquipmentTrial=false,cloakAccessoryTrial=false,namedGeneration=0}={}) {
  if (!def) throw new Error(`★${star}の装備候補がありません。`);
  const row=candidate&&introEquipmentTrial?introTrialRow(data,def.id):null;
  const trial=row?.decor&&!cloakAccessoryTrial ? null : row;
  const recipe=trial ? undefined : legacyDropRecipe(data,def);
  const identity=candidate?data.dropRefreshFixedIdentity?.get(def.id):undefined;
  const roleIdentity=candidate ? data.dropRefreshLineups?.get(lineupGeneration)?.get(def.id) : undefined;
  const fixed=roleIdentity?.fixed ? {...identity,...recipe?.fixedEffects,...roleIdentity.fixed}
    : identity ? {...identity,...recipe?.fixedEffects} : recipe?.fixedEffects;
  const standard=withCraftFixedEffects(dropMintDefinition(data,def,candidate?lineupGeneration:0),fixed);
  const original=trial?introTrialDefinition(standard,trial):standard;
  const namedBalanceGeneration=candidate && namedBalanceActive(namedGeneration) && namedBalanceFor(def) ? NAMED_BALANCE_GENERATION : undefined;
  const source=namedBalanceDefinition(original,namedBalanceGeneration);
  const selected = candidate ? {...source,
    ...(onHitGeneration===ON_HIT_AFFIX_GENERATION && data.affixV2?.randomOnHit ? {onHitAffixGeneration:onHitGeneration} : {}),
    ...(mndGeneration===MND_AFFIX_GENERATION && data.affixV2?.randomMnd ? {mndAffixGeneration:mndGeneration} : {}),
  } : standard;
  return {selected,def,candidate,trial,recipe,roleIdentity,lineupGeneration,fixed,namedBalanceGeneration};
}

function applyDropProfile(gear,tier,{def,candidate,trial,recipe,roleIdentity,lineupGeneration,fixed,namedBalanceGeneration}) {
  gear.dropRefresh=true;
  if(namedBalanceGeneration)gear.namedBalanceGeneration=namedBalanceGeneration;
  if(trial)gear.introEquipmentTrial=INTRO_EQUIPMENT_V1;
  if(tier) {
    gear.dropRarityGeneration=RARITY_FIRST;
    gear.dropRarityFill=tier.fill;
    gear.dropRarityEnhance=candidate.enhanceGapPerLevel;
    gear.dropRarityStarOneBase=candidate.starOneWeaponBase;
  }
  if (!trial && recipe?.weaponBase != null) gear.craftWeaponBase=recipe.weaponBase;
  const baseMultiplier=roleIdentity?(def.dropBaseMultiplier??1)*roleIdentity.baseMultiplier:def.dropBaseMultiplier;
  if (!trial && baseMultiplier != null) gear.dropBaseMultiplier=baseMultiplier;
  if (!trial && usesV2Identities(lineupGeneration) && roleIdentity) {
    if (roleIdentity.name) gear.dropLineupName=roleIdentity.name;
    if (roleIdentity.element) gear.dropLineupElement=roleIdentity.element;
    if (def.slot==='accessory' && roleIdentity.baseMultiplier!==1)
      gear.dropLineupAccessoryMultiplier=roleIdentity.baseMultiplier;
  }
  if (!tier && recipe?.baseMultiplier != null) gear.craftBaseMultiplier=recipe.baseMultiplier;
  if (!trial && fixed) gear.craftFixedEffects={...fixed};
  return gear;
}

// 図鑑では実際のドロップと同じ銘柄・最低等級を使い、UID発行と付与抽選は行わない。
export function dropRefreshPreview(data,def,options) {
  const rule=data.balance.loot_refresh.rarityFirst;
  const candidate=rule?.enabled ? rule : null;
  const profile=dropProfile(data,def.star,def,candidate,{lineupGeneration:data.dropRefreshRoleIdentityVersion,namedGeneration:NAMED_DROP_GENERATION,...options});
  const tier=candidate ? rarityFirstTier(candidate,()=>0,def.unique?candidate.namedMinimum:undefined) : null;
  const gear={id:def.id,enh:0,rarity:tier?.rarity??'common',affixes:{},effectSchema:AFFIX_V2};
  if(def.armorStatus)gear.armorRulesGeneration=ARMOR_DEFINITION_V1;
  return applyDropProfile(gear,tier,profile);
}

function makeDrop(data,game,star,rng,def,candidate,minimum,generations) {
  const config=data.balance.loot_refresh;
  const profile=dropProfile(data,star,def,candidate,generations);
  const {selected}=profile;
  const v4=Boolean(candidate&&generations.affixDesignVersion===AFFIX_DESIGN_V4);
  const shared=!def.unique&&!generations.namedDedicated&&!generations.rareDedicated;
  const rule=v4&&shared&&(generations.rarityBoost===true||Number.isInteger(generations.rarityBoost))
    ? {...candidate,weights:adventureRarityWeights(star,generations.rarityBoost,candidate.weights)} : candidate;
  const tier=rule ? rarityFirstTier(rule,rng,minimum) : null;
  const slots=tier?.slots ?? rollCraftAffixSlots(data.map1Crafting.affixQuality,rng);
  const mul=config.affixMultiplier;
  // Named identity/fixed effects and dedicated rarity are retained, but their
  // random common portion uses the same immutable rarity-based range.
  const rolled=v4
    ? {...rollCommonAffixesV4(selected,tier.rarity,rng,{profile:shared?generations.dungeonProfileV4:null,
        focusId:shared?generations.focusId:null,focusGrade:shared?generations.focusGrade:null}),generation:AFFIX_V2,effectSchema:AFFIX_V2,
        context:{source:'drop',designVersion:AFFIX_DESIGN_V4}}
    : rollSet(data,selected,'common',rng,{generation:AFFIX_V2,craftSlots:slots,mul,source:'drop',captureQuality:Boolean(tier),
        dropTheme:!def.unique&&tier?generations.dungeonProfile:null});
  const gear=makeGear(game,def.id,{
    rarity:tier?.rarity,affixes:rolled.affixes,affixOrigins:rolled.origins,affixGeneration:rolled.generation,
    effectSchema:rolled.effectSchema,affixContext:rolled.context,
    armorRulesGeneration:def.armorStatus ? ARMOR_DEFINITION_V1 : undefined,
  });
  applyDropProfile(gear,tier,profile);
  if(tier&&!v4)gear.affixPositions=rolled.positions;
  else if(!tier)gear.craftRating=affixV2CraftRating(data,selected,gear.affixes,mul);
  return gear;
}

export function validateDropRefresh(data) {
  const config=data.balance?.loot_refresh;
  if (!config) return;
  validateRarityFirst(config.rarityFirst);
  for (const rule of Object.values(config.bossRushCommon??{})) {
    if (![rule.region,rule.star,rule.midboss,rule.boss].every(n=>Number.isSafeInteger(n)&&n>0)
        || rule.star>12) throw Error('連戦の共通装備設定が不正です。');
  }
  if (typeof config.active!=='boolean' || !roles.every(role=>config.equipmentChance[role]>=0 && config.equipmentChance[role]<=1)
    || !categories.every(key=>config.categoryWeights[key]>0) || categories.reduce((s,key)=>s+config.categoryWeights[key],0)!==100
    || !Number.isFinite(config.affixMultiplier) || config.affixMultiplier<=0) throw Error('新戦利品の設定が不正です。');
  if (!config.active) return;
  for (const star of new Set(data.worldRoutes?.nodes?.map(node=>node.rank) ?? [])) {
    if (!categories.every(cat=>dropRefreshPool(data,star).some(row=>row.category===cat))) throw Error(`★${star}の装備部位が不足しています。`);
  }
}

// The production world is assembled only after all regions are installed.
// Check the new profile against the real acquisition pool, not retired masters.
export function validateNamedDropBalance(data) {
  if(!dropRefreshActive(data)||!data.extraNamedDrops)return;
  if(!validRarityWeights(BOUNTY_NAMED_RARITY_WEIGHTS) || BOUNTY_NAMED_RARITY_WEIGHTS.slice(0,2).some(Boolean))
    throw Error('賞金首の固有レアリティ設定が不正です。');
  for(const node of data.worldRoutes.nodes) {
    for(const {id} of node.habitat??[]) {
      const monster=data.monsters.get(id);
      const role=dropRefreshRole(data,{monsterId:id,boss:monster.isBoss,bounty:monster.role==='bounty',rewardProfile:data.rewardProfiles?.[id]});
      const extra=data.extraNamedDrops.get(id+':'+node.rank);
      const candidates=['normal','strong'].includes(role) ? extra?[extra]:[] : dropRefreshNamed(data,id,node.rank);
      for(const {def} of candidates) {
        const row=NAMED_BALANCE.get(def.id);
        if(!row||row.star!==node.rank||row.role!==role||!row.concept||
          !Object.values(row.fixed).some(value=>value>0)||
          Object.entries(row.fixed).some(([key,value])=>!data.affixV2?.registry.get(key)?.supported||!Number.isFinite(value)))
          throw Error('固有装備の再査定設定が不正です：'+def.id);
      }
    }
  }
}
