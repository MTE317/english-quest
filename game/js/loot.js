import { rollCraftRareBonus } from './crafting-loot-v1.js';
import { LOOT_SEARCH_KEY } from './loot-search.js?v=magic-stone-economy-2';
import { fixedEquipmentRun, assertFixedParty, hasIndividualDropRevision, fixedDropOptionsForRun, fixedVictoryEquipmentDescriptors } from './fixed-equipment-acquisition.js?v=loot-search-1';
import { mintFixedEquipmentBatch } from './fixed-equipment.js?v=fixed-equipment-v1';
import { materialAActive, rollBattleMaterialA } from './material-economy-a.js?v=magic-stone-economy-2';
import { materialCleanupActive } from "./material-cleanup.js?v=loot-search-1";
import { stoneV3Active, rollBattleStones } from './adventure-stones-v3.js';
import { worldEconomyActive, worldEnemyGold } from './world-economy.js?v=loot-search-1';
import { dungeonLootProfileForRun, dungeonLootCategoryWeight } from './dungeon-loot-profile.js';
import { fixedBossIds } from './world-fixed-bosses.js';
import { rareDefeat } from './rare-species.js';
import { rareRewards, addRareCrystals } from './rare-rewards.js?v=collection-xp-d-1';
import { rewardForAlchemyRun, stochasticExtra } from './alchemy-v2.js?v=step9-save-1';
import {introTrialRoute} from './intro-equipment-trial.js?v=gear12-1';
import { NAMED_DROP_GENERATION } from './drop-refresh-named.js?v=gear12-1';
import { MND_AFFIX_GENERATION, ON_HIT_AFFIX_GENERATION, randomMndActive, randomOnHitActive } from './affix-rulebook-v2.js?v=alchemy-loot-1';
import {essenceRefreshActive} from './essence-grades.js?v=essence-refresh-1';
import { rarityFirstForRun } from './rarity-first.js?v=ultimate-rarity-2';
import { rollRarityCrystals } from './rarity-items.js?v=affix-transfer-1';
import { rollDropRefreshMaterials, refreshBattlePowder } from './drop-refresh-materials.js?v=loot-search-1';
import { affixV4ForRun, AFFIX_DESIGN_V4, dungeonProfileV4, dungeonGearWeightV4 } from './affix-design-v4.js';
import { adventureSearchWeight, adventureEffectV4, activeAdventureEffectsV4, convertStarLuckDrops, starLuckCrystalId } from './adventure-effects-v4.js?v=collection-xp-d-1';
import { dropIncenseWeight } from './drop-refresh-incense.js?v=step9-save-1';
import { bossRushCommon, dropRefreshActive, dropRefreshRole, rollDropRefreshGearSet, rollOrdinaryBattleGear, rollRareGear, rollExtraNamedGear } from './drop-refresh.js?v=collection-xp-d-1';
import { rollIntroGathering, usesIntroCrafting } from './intro-crafting.js?v=intro-crafting-1';
import { ARMOR_DEFINITION_V1, individualDefinition, individualDropProfile, usesIndividualEquipment, individualWeaponRules } from './individual-equipment.js?v=gear12-1';
import { savedRareMultiplier, rollMonsterMaterials, usesMonsterMaterialDrops } from './monster-material-drops.js?v=step9-debug-cleanup-1';
import { map1WorkshopDrops, usesMap1Loot } from './map1-crafting.js?v=step9-debug-cleanup-1';
import { regionalCraftMaterial, usesRegionalCraftingLoot, regionalEssenceDrop, usesRegionalEssenceLoot } from './regional-crafting.js?v=gear12-1';
import { activeRewardProfile, savedPrefixReward } from './monster-rewards.js?v=step9-debug-cleanup-1';
import { roundGold } from './gold.js?v=skill-growth-2';
// 戦闘の報酬（お金・素材・装備）とバックパック。
// 式が data にないものは sim/world.py と同じ値を LOOT_FORMULAS に置く（docs/requests.md で依頼済み）。
import { evaluate } from './expr.js?v=skill-growth-2';
import { makeGear, offhandWeapon } from './character.js?v=collection-xp-d-1';
import { rollSet } from './enchantment-roll.js?v=alchemy-loot-1';
import { equipmentTier } from './equipment-scaling.js?v=rarity-release-1';
import { splitList } from './csv.js?v=skill-growth-2';
import { GEAR_SLOT_PROFILES, gearDropCount, isStrongGearEnemy, gearDropPool, gearDropProfile, pickGearDefinition, pickWeighted, STRONG_RARITY_WEIGHTS } from './gear-drop-rules.js?v=gear12-1';

export const LOOT_FORMULAS = Object.freeze({
  gold_per_enemy: 'run_income * income_mul * gold_share / reward_budget', // 実際の遠征経路へ一周の基準収入を分配
  gold_rand: [0.8, 1.2],
  boss_common_materials: [1, 2], // ボスはふだんの素材を1〜2個
  boss_rare_rate: 0.3,
  item_max: 10, // 道具は種類ごとに10個まで
});

/** 乱数（0〜1）を返す関数 rng を受け取る */
const between = (rng, [lo, hi]) => lo + (hi - lo) * rng();
function weighted(rng, arr, w) {
  const total = arr.reduce((a, x) => a + w(x), 0);
  let r = rng() * total;
  for (const x of arr) { r -= w(x); if (r <= 0) return x; }
  return arr[arr.length - 1];
}

// ---------------- お金と素材 ----------------
/** 遠征の長さを変えても一周の基準収入を保つ。旧セーブは開始時の経路で計算する。 */
export function goldRewardBudget(data, dungeonId, route = null) {
  const rows = route ?? data.dungeonFloors.filter((row) => row.dungeonId === dungeonId);
  const bossWeight = data.dropTables.get(dungeonId)?.bossGoldMul ?? 1;
  const escorts = Number(/boss\s*\+\s*(\d+)/.exec(String(data.balance.dungeon?.boss_battle ?? ''))?.[1] ?? 0);
  return Math.max(1, rows.reduce((sum, row) => {
    const bosses = Number(row.lastBattleIsBoss);
    return sum + Math.max(0, row.battles - bosses) * row.enemiesPerBattle + bosses * (bossWeight * Math.max(1, fixedBossIds(row.worldFixedEncounter).length) + (row.introEncounter ? 0 : (row.bossEscorts ?? escorts)));
  }, 0));
}

/** 倒した敵1体ぶんのお金 */
export function goldForEnemy(data, dungeonId, enemy, rng, route = null, battleEnemies = [enemy]) {
  const dg = data.dungeons.get(dungeonId);
  if (worldEconomyActive(data) && data.worldRoutes.nodes.some(node => node.id === dungeonId))
    return roundGold(data, worldEnemyGold(data,dg.rank,enemy,battleEnemies) * between(rng, LOOT_FORMULAS.gold_rand));
  const dt = data.dropTables.get(dungeonId);
  const econ = data.economy.get(dg.rank);
  const formula = data.balance.loot?.gold_per_enemy ?? LOOT_FORMULAS.gold_per_enemy;
  let g = evaluate(formula, { run_income: econ.run_income, income_mul: dg.incomeMul, gold_share: dt.goldShare,
    reward_budget: goldRewardBudget(data, dungeonId, route) });
  if (enemy.boss) g *= dt.bossGoldMul;
  g *= Number(data.balance.loot?.battle_gold_multiplier ?? 1);
  if (enemy.eliteId) g *= savedPrefixReward(enemy.eliteId);
  return roundGold(data, g * between(rng, LOOT_FORMULAS.gold_rand));
}

const countInRange = (rng, min, max = min) => min === max ? min : min + Math.floor(rng() * (max - min + 1));

/** 倒した敵1体ぶんの素材 → [{ id, count }] */
export function materialsForEnemy(data, dungeonId, enemy, rng, dropBonus = 0, ruleSnapshot) {
  if(enemy.redesignCaptured)return [];
  if (dropRefreshActive(data) && data.worldRoutes?.nodes.some(node=>node.id===dungeonId)) {
    const star=data.dungeons.get(dungeonId).rank;
    const v4=affixV4ForRun(data,ruleSnapshot);
    const boost=materialCleanupActive(data)?false:v4?Boolean(adventureEffectV4(ruleSnapshot,dungeonId,'essence_gain')):Boolean(rewardForAlchemyRun(ruleSnapshot,star,'essence'));
    return rollDropRefreshMaterials(data,enemy,star,dropRefreshRole(data,enemy),rng,dropBonus,boost?.2:0,v4);
  }
  if (usesMonsterMaterialDrops(data, ruleSnapshot, dungeonId)) return rollMonsterMaterials(data,enemy,rng,dropBonus,usesIntroCrafting(data,ruleSnapshot,dungeonId));
  const dt = data.dropTables.get(dungeonId);
  const m = data.monsters.get(enemy.monsterId);
  const profile = activeRewardProfile(enemy);
  const out = new Map();
  const add = (id,count) => {
    if (id && data.materials.has(id)) out.set(id,(out.get(id) ?? 0) + count);
  };
  const addRoll = (row,id = row?.id,multiplier = 1) => {
    if (row && id && rng() < Math.min(1,row.chance * multiplier)) add(id,countInRange(rng,row.min,row.max));
  };
  const directRegional = usesRegionalEssenceLoot(data, ruleSnapshot, dungeonId);
  if (directRegional) {
    const row = regionalEssenceDrop(data, enemy.monsterId, dungeonId);
    if (row && rng() < Math.min(1, row.chance * Math.max(0, 1 + dropBonus))) add(row.id, row.count);
  }
  if (usesMap1Loot(data, ruleSnapshot, dungeonId)) {
    for (const row of data.map1Crafting.drops.get(enemy.monsterId) ?? []) {
      // 素材入手補正は通常枠のエッセンスのみ。固有素材と工房報酬は独立。
      const multiplier = data.essenceDefs.has(row.id) ? Math.max(0, 1 + dropBonus) : 1;
      if (rng() < Math.min(1, row.chance * multiplier)) add(row.id, row.count);
    }
    for (const row of map1WorkshopDrops(profile)) addRoll(row);
  } else if (profile?.role === 'bounty') {
    const common = profile.common;
    add(common.id,countInRange(rng,common.min,common.max));
    for (const row of profile.extras ?? []) addRoll(row);
  } else if (enemy.bountyUniqueMaterial) {
    // 固有素材は勝利精算で一回だけ。直接エッセンスがあれば保持する。
  } else if (enemy.boss) {
    if (usesRegionalCraftingLoot(data, ruleSnapshot, dungeonId)) add(regionalCraftMaterial(data, enemy.monsterId, dungeonId), 1);
    const guaranteed = profile?.role === 'boss' && profile.guaranteed;
    if (m.materialCommon && m.materialCommon !== guaranteed?.id) add(m.materialCommon,countInRange(rng,...LOOT_FORMULAS.boss_common_materials));
    if (guaranteed) add(guaranteed.id,guaranteed.count);
    if (m.materialRare && m.materialRare !== guaranteed?.id && rng() < LOOT_FORMULAS.boss_rare_rate) add(m.materialRare,1);
  } else {
    if (m.materialCommon && rng() < dt.materialRate * (directRegional ? 1 : 1 + dropBonus)) add(m.materialCommon,1);
    const rareMultiplier = savedRareMultiplier(enemy);
    if (profile?.role === 'normal') {
      const row = profile.rare;
      if (row?.type !== 'none') addRoll(row,row?.type === 'common' ? m.materialCommon : row?.id,rareMultiplier);
    } else if (m.materialRare && rng() < Math.min(1,dt.rareRate * rareMultiplier)) add(m.materialRare,1);
  }
  return [...out].map(([id,count])=>({id,count}));
}

// ---------------- 装備 ----------------
function rollRarity(data, rng, strong = false) {
  return pickWeighted(data.rarityTable, rng, row => strong ? STRONG_RARITY_WEIGHTS[row.id] ?? 0 : row.weight);
}

/** 対象を持つ付与系統を、実際に働く効果IDへ展開する。ドロップと工房で共通。 */
export function affixVariants(data, family) {
  if (family === 'TYPE_BONUS') return [...data.monsterTypes.keys()].map((id) => `TYPE_BONUS:${id}`);
  if (family === 'ELEMENT' || family === 'ELEM_RES') {
    return [...data.elements.values()].filter((e) => e.kind === '魔法' && (family === 'ELEM_RES' || e.id !== 'none')).map((e) => `${family}:${e.id}`);
  }
  if (family === 'VS_STATUS') {
    return [...new Set((data.enchantSources ?? []).flatMap((row) => splitList(row.families))
      .filter((key) => key.startsWith('VS_STATUS:') && (data.statusEffects.has(key.slice(10)) || key === 'VS_STATUS:statdown')))];
  }
  return [family];
}

/** ランダム効果を n 個（同じ系統は1回まで） */
export function rollAffixes(data, slot, n, star, rarityIndex, rng) {
  const key = ['head', 'body', 'arm', 'shield'].includes(slot) ? 'armor' : slot;
  const pool = data.affixes.filter((a) => a.slot === key && a.stat !== 'ELEMENT');
  const out = {};
  for (let k = 0; k < n && pool.length; k++) {
    const a = weighted(rng, pool, (x) => x.weight);
    pool.splice(pool.indexOf(a), 1);
    let v = a.min + (a.max - a.min) * rng();
    if (a.scales) v *= equipmentTier(data, star).affixScale;
    v *= data.rarityTable[rarityIndex]?.effectMul ?? 1;
    let stat = a.stat;
    if (stat === 'TYPE_BONUS') stat = `特効:${[...data.monsterTypes.keys()][Math.floor(rng() * data.monsterTypes.size)]}`;
    if (stat === 'VS_STATUS' || stat === 'ELEM_RES') {
      const variants = affixVariants(data, stat);
      if (!variants.length) continue;
      stat = variants[Math.floor(rng() * variants.length)];
    }
    out[stat] = Math.round(((out[stat] ?? 0) + v) * 10) / 10;
  }
  return out;
}

/** 落ちた通常装備を1つ作る（地域の★と装備種別で選ぶ）。 */
export function rollGearDrop(data, game, dungeonId, floor, rng, { commonOnly = false, strong = false, pool = null, affixGeneration = game.affixRulesGeneration ?? 0, armorGeneration = 0 } = {}) {
  const dg = data.dungeons.get(dungeonId);
  const profile=GEAR_SLOT_PROFILES[individualDropProfile(data,dungeonId,affixGeneration)]??gearDropProfile(dungeonId);
  const def = pickGearDefinition(data, pool ?? gearDropPool(data, dg.rank, affixGeneration, armorGeneration), profile, rng, game.equipmentRulesGeneration ?? 0);
  if (!def) return null;
  const rar = commonOnly ? { id: 'common' } : rollRarity(data, rng, strong);
  const rolled = rollSet(data, def, rar.id, rng, {generation:affixGeneration});
  return makeGear(game, def.id, { rarity: rar.id, affixes: rolled.affixes, affixOrigins: rolled.origins, affixGeneration:rolled.generation,effectSchema:rolled.effectSchema,affixContext:rolled.context, ...armorInstanceOptions(data,def,armorGeneration) });
}

function armorInstanceOptions(data, def, armorGeneration) {
  return armorGeneration === ARMOR_DEFINITION_V1 && data.armorEquipment?.definitions.get(def.id) === def
    ? { armorRulesGeneration: ARMOR_DEFINITION_V1 }
    : {};
}

function publicUniqueArmor(data, id, armorGeneration) {
  const armor = armorGeneration === ARMOR_DEFINITION_V1 ? data.armorEquipment?.definitions.get(id) : null;
  return armor?.unique && armor.armorStatus === 'public' ? armor : null;
}

function rollUniqueGear(data,game,def,chance,rng, generation, { confirmed=false, armorGeneration=0 }={}) {
  if (!def?.unique || (!confirmed && rng() >= chance)) return null;
  const named = publicUniqueArmor(data, def.id, armorGeneration);
  const selected = named ?? individualDefinition(data,def.id,generation);
  // These archived non-public sources retain their original invalid/unknown legacy rolls.
  if(selected.affixV2Unavailable)generation=0;
  const rolled = rollSet(data,named ?? (generation?selected:def),'unique',rng,{generation});
  return makeGear(game,def.id,{rarity:'unique',affixes:rolled.affixes,affixOrigins:rolled.origins,affixGeneration:rolled.generation,effectSchema:rolled.effectSchema,affixContext:rolled.context,...armorInstanceOptions(data,selected,armorGeneration)});
}

/** ボスの固有装備（uniques.csv の drop_rate） */
export function rollUniqueDrop(data, game, monsterId, rng, generation=game.affixRulesGeneration??0, armorGeneration=0) {
  const u = [...data.equipment.values()].find((e) => e.unique && e.source === monsterId);
  return rollUniqueGear(data,game,u,u?.dropRate,rng,generation,{armorGeneration});
}

function strongGearTable(data, monsterId, generation, armorGeneration) {
  const overlay = armorGeneration === ARMOR_DEFINITION_V1 ? data.armorEquipment?.drops?.get(monsterId) : null;
  return overlay ?? (usesIndividualEquipment(data,generation) ? data.individualEquipment.drops.get(monsterId) : null);
}

export function rollStrongEnemyGear(data,game,enemy,rng,generation=0,armorGeneration=0) {
  const newTable=strongGearTable(data,enemy.monsterId,generation,armorGeneration);
  if(newTable){
    if(!newTable.total||rng()>=newTable.total)return [];
    const selected=pickWeighted(newTable.candidates,rng,row=>row[1]);
    // One authored total chance only. Selection weights are not extra independent rolls.
    const id=selected?.[0];
    const def=publicUniqueArmor(data,id,armorGeneration) ?? individualDefinition(data,id,generation);
    return [rollUniqueGear(data,game,def,1,rng,generation,{confirmed:true,armorGeneration})].filter(Boolean);
  }
  const profile = activeRewardProfile(enemy);
  if (profile?.role !== 'boss') return [rollUniqueDrop(data,game,enemy.monsterId,rng,generation,armorGeneration)].filter(Boolean);
  const sourceIds = new Set([enemy.monsterId,profile.legacyUniqueSource].filter(Boolean));
  const gearById = new Map();
  for (const source of sourceIds) {
    const def = [...data.equipment.values()].find(e => e.unique && e.source === source);
    if (def) gearById.set(def.id,{def,chance:def.dropRate});
  }
  if (profile.unique) {
    const def = data.equipment.get(profile.unique.id);
    // 同じ品の旧枠は置き換え、異なる既存ユニークは引き続き旧確率で落とす。
    gearById.set(profile.unique.id,{def,chance:profile.unique.chance});
  }
  return [...gearById.values()].map(({def,chance})=>rollUniqueGear(data,game,def,chance,rng,generation,{armorGeneration})).filter(Boolean);
}

/**
 * 1回の戦闘に勝ったときの報酬
 * @returns { gold, materials: [{id,count}], gear: [gear] }
 */
export function rollBattleLoot(data, game, dungeonId, floor, enemies, rng, { dropBonus = 0, route = null, affixGeneration = game.affixRulesGeneration ?? 0, ruleSnapshot = game, equipmentRng = null, magicRng = rng } = {}) {
  const fixed=fixedEquipmentRun(ruleSnapshot);
  const crafting=ruleSnapshot?.craftingLootV1===true;
  const boss=ruleSnapshot?.bossCraftingV1===true;
  if(data.craftingNoQualityV1===true&&(!boss||!crafting||ruleSnapshot?.craftingNoQualityV1!==true))throw Error("品質廃止の検証遠征では装備を直接抽選できません。");
  if(boss&&(!crafting||data.bossCraftingV1!==true))throw Error("固有素材の遠征スナップショットが不正です。");
  if(crafting&&(!fixed||data.craftingLootV1!==true||!hasIndividualDropRevision(ruleSnapshot.fixedEquipmentDropSite?.revision)||typeof magicRng!=='function'||magicRng===rng||magicRng===equipmentRng))
    throw Error('制作素材の遠征スナップショットが不正です。');
  if(fixed){assertFixedParty(data,game,ruleSnapshot);if(typeof equipmentRng!=='function'||equipmentRng===rng)throw Error('装備専用の乱数が必要です。');}
  else if(fixedEquipmentRun(game))throw Error('固定装備の遠征スナップショットがありません。');
  const rareType=enemies.find(e=>e.rare)?.types?.[0];
  const special=rareDefeat(enemies);
  enemies=enemies.filter(e=>!e.rare);
  let gold = 0;
  const mats = {};
  const gear = [];
  // 短剣の素材ドロップ補正はパーティ内で重複しない。他のドロップ補正とは加算。
  const daggerMul = fixed||individualWeaponRules(data,ruleSnapshot) ? 1 : Math.max(1, ...(game.party ?? []).filter((member) => member.hp > 0).flatMap((member) =>
    ['weapon', 'offhand'].map((slot) => {
      const gear = slot === 'offhand' ? offhandWeapon(data, member) : member.equip?.weapon;
      const def = data.equipment.get(gear?.id);
      return data.weaponTypes.get(def?.kind)?.traits.material_drop_mul ?? 1;
    })));
  const materialBonus = dropBonus + daggerMul - 1;
  for (const e of enemies) {
    gold += goldForEnemy(data, dungeonId, e, rng, route, enemies);
    for (const m of materialsForEnemy(data, dungeonId, e, rng, materialBonus, ruleSnapshot)) mats[m.id] = (mats[m.id] ?? 0) + m.count;
  }
  const site = dropRefreshActive(data) && data.worldRoutes?.nodes.find(node=>node.id===dungeonId);
  if(fixed&&!site)throw Error('固定装備の報酬対象外です。');
  if (site) {
    const star=data.dungeons.get(dungeonId).rank;
    const ranked=rarityFirstForRun(data,ruleSnapshot);
    const v4=ranked&&affixV4ForRun(data,ruleSnapshot);
    const stoneV3=v4&&stoneV3Active(data)&&(!ruleSnapshot?.worldVersion||ruleSnapshot.adventureStonesV3===true);
    const lootSearch=fixed&&hasIndividualDropRevision(ruleSnapshot.fixedEquipmentDropSite?.revision)&&Boolean(adventureEffectV4(ruleSnapshot,dungeonId,LOOT_SEARCH_KEY));
    function awardStones() {
      // 石化勝利は生存中でも撃破扱い。逃走した敵は素材・装備のどちらからも除く。
      const defeated=enemies.filter(e=>!e.fled&&(e.hp==null||e.hp<=0||e.statuses?.petrify)).map(e=>({
        id:e.monsterId,role:dropRefreshRole(data,e),
        types:fixed&&ruleSnapshot.fixedEquipmentDropSite?.revision>=2?data.monsters.get(e.monsterId)?.types:undefined,
      }));
      const rare=special?{id:special.monsterId,reward:special.rare.reward}:null;
      const drops = materialAActive(data)
        ? rollBattleMaterialA(dungeonId,star,defeated,rng,{
            rare,rareType,multiplier:ruleSnapshot.jewelDropMultiplier??1,fixedEquipment:fixed,magicRng,perEnemy:fixed&&hasIndividualDropRevision(ruleSnapshot.fixedEquipmentDropSite?.revision),lootSearch,craftRng:crafting?equipmentRng:null,
          })
        : rollBattleStones(dungeonId,star,defeated,rng,rare);
      for (const [id,count] of Object.entries(drops)) mats[id]=(mats[id]??0)+count;
      return defeated;
    }
    const rewards = () => ({gold,materials:Object.entries(mats).map(([id,count])=>({id,count})),gear});
    if (fixed) {
      if (!stoneV3 || !materialAActive(data)) throw Error('固定装備の素材経済が未設定です。');
      if(crafting)fixedDropOptionsForRun(ruleSnapshot,dungeonId,star,null);
      const defeated = awardStones();
      if(crafting){
        // Equipment is created in the workshop. Never mint direct gear on a victory in this profile.
        const extra=rollCraftRareBonus(dungeonId,star,special?.monsterId,equipmentRng);
        gold+=extra.gold;
        for(const [id,count] of Object.entries(extra.materials))mats[id]=(mats[id]??0)+count;
        if(boss)for(const [id,count] of Object.entries(data.rollBossLegendDrops(dungeonId,star,floor,enemies,equipmentRng)))mats[id]=(mats[id]??0)+count;
        return rewards();
      }
      const descriptors = fixedVictoryEquipmentDescriptors(data.fixedEquipmentCatalog,ruleSnapshot,dungeonId,star,defeated.map(e=>e.role),equipmentRng,
        {rareEquipment:special?.rare.reward==='equipment',lootSearch});
      gear.push(...mintFixedEquipmentBatch(data.fixedEquipmentCatalog,game,descriptors));
      return rewards();
    }
    // 旧抽選は装備 → 素材 → 希少種・ボスラッシュ追加分の乱数順を維持する。
    if(!v4&&essenceRefreshActive(data)&&enemies.length) mats.enchant_powder=refreshBattlePowder(data,enemies.map(e=>dropRefreshRole(data,e)));
    const powderReward=!v4&&rewardForAlchemyRun(ruleSnapshot,star,'powder');
    if(!v4&&rewardForAlchemyRun(ruleSnapshot,star,'mana')&&mats['mana_star_'+star])mats['mana_star_'+star]+=stochasticExtra(mats['mana_star_'+star],.5,rng);
    if(powderReward&&mats.enchant_powder)mats.enchant_powder+=stochasticExtra(mats.enchant_powder,(powderReward.value??30)/100,rng);
    if(!v4&&rewardForAlchemyRun(ruleSnapshot,star,'gold'))gold=roundGold(data,gold*1.3);
    const profileV4=v4?dungeonProfileV4(dungeonId):null;
    const dungeonProfile=ranked&&!v4?dungeonLootProfileForRun(data,dungeonId,ruleSnapshot):null;
    const selected=v4?activeAdventureEffectsV4(ruleSnapshot,dungeonId):[];
    const search=selected.find(e=>e.key==='search'||e.key==='precise');
    const weight=row=>v4?dungeonGearWeightV4(profileV4,row.category)*adventureSearchWeight(row,search)
      : dungeonLootCategoryWeight(dungeonProfile,row.category)*dropIncenseWeight(ruleSnapshot,star,row.category,row.kind,row.category==='armor'?row.kind.split(':')[0]:undefined);
    const ordinary=enemies.length>0&&enemies.every(enemy=>['normal','strong'].includes(dropRefreshRole(data,enemy)));
    const generations={
      dungeonProfile,
      ...(v4?{affixDesignVersion:AFFIX_DESIGN_V4,dungeonProfileV4:profileV4,
        focusId:selected.find(e=>e.key==='enchant')?.target,focusGrade:selected.find(e=>e.key==='enchant')?.stoneGrade,rarityBoost:stoneV3?(selected.find(e=>e.key==='rarity')?.stoneGrade??false):selected.some(e=>e.key==='rarity')}:{}),
      cloakAccessoryTrial:ruleSnapshot?.cloakAccessoryTrial===1,
      introEquipmentTrial:introTrialRoute(ruleSnapshot,dungeonId,star),
      namedGeneration:ruleSnapshot?.worldVersion ? (ruleSnapshot.namedDropGeneration??0) : NAMED_DROP_GENERATION,
      lineupGeneration:ruleSnapshot?.worldVersion ? (ruleSnapshot.dropLineupGeneration??0) : (data.dropRefreshRoleIdentityVersion??0),
      // 開始済み遠征に新しい抽選率を遡及しない。フィールドのない旧保存は基準表。
      ordinaryWeights:ruleSnapshot?.worldVersion ? (ruleSnapshot.ordinaryRarityWeights??null) : undefined,
      mndGeneration:ruleSnapshot?.worldVersion ? (ruleSnapshot.mndAffixGeneration??0) : (randomMndActive(data)?MND_AFFIX_GENERATION:0),
      onHitGeneration:ruleSnapshot?.worldVersion ? (ruleSnapshot.onHitAffixGeneration??0) : (randomOnHitActive(data)?ON_HIT_AFFIX_GENERATION:0),
    };
    if(ranked&&ordinary)gear.push(...rollOrdinaryBattleGear(data,game,star,rng,weight,generations));
    else for (const enemy of enemies) gear.push(...rollDropRefreshGearSet(data,game,enemy,star,rng,weight,ranked,true,generations));
    if (ranked) for (const enemy of enemies) {
      const named=rollExtraNamedGear(data,game,enemy,star,rng,generations);
      if (named) gear.push(named);
    }
    if(stoneV3){
      awardStones();
    }else if(ranked){
      const ids=rollRarityCrystals(ruleSnapshot,enemies.map(e=>dropRefreshRole(data,e)),rng);
      if(v4)for(const [id,count] of Object.entries(convertStarLuckDrops(star,ids)))mats[id]=(mats[id]??0)+count;
      else for(const id of ids)mats[id]=(mats[id]??0)+1;
    }
    if(!stoneV3&&special?.rare.reward==='crystal'){
      if(v4){const id=starLuckCrystalId(star);mats[id]=(mats[id]??0)+2;}
      else addRareCrystals(star,mats,rng);
    }
    if (special?.rare.reward==='equipment') {
      gear.push(...rollRareGear(data,game,star,rng,weight,generations,rareRewards(star).weights));
    }
    const rush=ranked && !ordinary && bossRushCommon(data,site);
    if (rush && rush.star===star) {
      const roles=enemies.map(enemy=>dropRefreshRole(data,enemy));
      const count=roles.includes('boss') ? rush.boss : roles.includes('midboss') ? rush.midboss : 0;
      if(count)gear.push(...rollOrdinaryBattleGear(data,game,star,rng,weight,generations,count));
    }
    return rewards();
  }
  if (usesMonsterMaterialDrops(data, ruleSnapshot, dungeonId) || usesMap1Loot(data, ruleSnapshot, dungeonId) || usesRegionalCraftingLoot(data, ruleSnapshot, dungeonId)) {
    const gathered = enemies.length ? rollIntroGathering(data, ruleSnapshot, dungeonId, rng) : [];
    return { gold, materials: Object.entries(mats).map(([id, count]) => ({ id, count })), gear, ...(gathered.length ? {gathered} : {}) };
  }
  const armorGeneration = ruleSnapshot?.armorRulesGeneration ?? 0;
  const pool = gearDropPool(data, data.dungeons.get(dungeonId).rank, affixGeneration, armorGeneration);
  for (const enemy of enemies) {
    const count = gearDropCount(enemy, rng);
    const strong = isStrongGearEnemy(enemy);
    for (let n = 0; n < count; n++) {
      const item = rollGearDrop(data, game, dungeonId, floor, rng, { strong, pool, affixGeneration, armorGeneration });
      if (!item) throw new Error('装備ドロップ候補がありません。');
      gear.push(item);
    }
  }
  for (const enemy of enemies.filter((e) => e.boss || e.bounty || strongGearTable(data,e.monsterId,affixGeneration,armorGeneration))) {
    gear.push(...rollStrongEnemyGear(data,game,enemy,rng,affixGeneration,armorGeneration));
  }
  return { gold, materials: Object.entries(mats).map(([id, count]) => ({ id, count })), gear: gear.filter(Boolean) };
}

// ---------------- バックパック ----------------
/**
 * 遠征戦利品を容量制限なく格納する。
 * @param entries [{ type: 'gear', gear } | { type: 'material', id, count }]
 * @returns 空配列（既存遠征の呼び出し契約を維持）
 */
export function addToBackpack(data, game, pack, entries) {
  // バックパックの枠は廃止した。拾った物はすべて収納し、帰還時に精算する。
  for (const entry of entries) {
    if (entry.type === 'gear') pack.gear.push(entry.gear);
    else pack.materials[entry.id] = (pack.materials[entry.id] ?? 0) + entry.count;
  }
  return [];
}

/** 遠征中に拾った物の数（装備の数・素材の種類） */
export function backpackSummary(pack) {
  return `装備${pack?.gear?.length ?? 0}個・素材${Object.keys(pack?.materials ?? {}).length}種類`;
}

/** バックパックの中身を1つ捨てて、拾ったものを入れる */
export function swapIntoBackpack(data, game, pack, drop, entry) {
  if (drop.type === 'gear') pack.gear = pack.gear.filter((g) => g.uid !== drop.uid);
  else delete pack.materials[drop.id];
  const left = addToBackpack(data, game, pack, [entry]);
  return left.length === 0;
}

/** 町に帰ったら、バックパックの中身はすべて所持品へ */
export function unloadBackpack(game, pack) {
  for (const g of pack.gear) game.storage.gear.push(g);
  for (const [id, n] of Object.entries(pack.materials)) game.storage.materials[id] = (game.storage.materials[id] ?? 0) + n;
  pack.gear = [];
  pack.materials = {};
}

/** 道具を足す（種類ごとに上限まで）→ 入らなかった数 */
export function addItem(game, id, count) {
  const cur = game.items[id] ?? 0;
  const room = Math.max(0, LOOT_FORMULAS.item_max - cur);
  const n = Math.min(room, count);
  if (n > 0) game.items[id] = cur + n;
  return count - n;
}



