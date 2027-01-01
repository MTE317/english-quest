import { MAGIC_IMPRINT_MATERIALS, MAGIC_CORE_MATERIALS } from './magic-stone-economy.js?v=magic-stone-economy-2';
import { fixedEquipmentRun } from './fixed-equipment-acquisition.js?v=loot-search-1';
import { materialAActive, guildMaterialA, GUILD_MILESTONES } from './material-economy-a.js?v=magic-stone-economy-2';
import { stoneV3Active, STONE_MATERIALS, guildStoneReward, guildStoneChoices } from './adventure-stones-v3.js';
import { affixV4Active } from './affix-design-v4.js';
import { starLuckRewardV4, STAR_LUCK_MATERIALS } from './adventure-rewards-v4.js?v=collection-xp-d-1';
import { currentMonsterRole } from './enemy-placement-role.js';
import { fixedBossIds } from './world-fixed-bosses.js';
import { guildHabitatInfos, habitatPaidPrice } from './guild-habitat.js?v=loot-search-1';
import { catalogMonster, monsterUnlocks } from './monster-catalog.js?v=enemy-category-icons-1';
import { RARITY_CRYSTAL_IDS, PROMOTION_CRYSTAL_ID, TRANSFER_CRYSTAL_ID } from './rarity-items.js?v=affix-transfer-1';

export const EXPLORATION_REWARD = 'site:map1_old_road:observe';
export const EXPLORATION_RATE = 0.05;
export const EXPLORATION_TEXT = `探索の心得（パーティー永続） 戦闘でのエッセンス基礎抽選率を相対で${EXPLORATION_RATE * 100}%上げる。装備・魔素・粉は対象外。`;

// 受取済みの記録そのものを参照し、旧セーブでも素材の再請求なしで有効化する。
export function explorationBonus(game) {
  return ![1,2].includes(game.materialCleanupVersion) && Array.isArray(game.habitatRewardClaims) && game.habitatRewardClaims.includes(EXPLORATION_REWARD)
    ? EXPLORATION_RATE : 0;
}

const EPIC = 'rarity_crystal_epic';
const GOLD = 'rarity_crystal_legendary';
const RED = 'rarity_crystal_artifact';
const RAINBOW = 'rarity_crystal_origin';
const TRANSFER = TRANSFER_CRYSTAL_ID;
const ORIGINAL_REGIONS = [1, 2, 3, 4, 5];
const REGION_IDS = [...ORIGINAL_REGIONS, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const BOOK_REWARDS = Object.freeze({
  1: { [EPIC]: 4 },
  2: { [EPIC]: 4, [GOLD]: 1 },
  3: { [EPIC]: 3, [GOLD]: 2 },
  4: { [GOLD]: 3, [TRANSFER]: 2 },
  5: { [GOLD]: 3, [RED]: 1, [TRANSFER]: 2 },
  6: { [GOLD]: 3, [RED]: 2, [TRANSFER]: 2 },
  7: { [RED]: 3, [RAINBOW]: 1, [TRANSFER]: 2 },
  8: { [RED]: 3, [RAINBOW]: 1, [TRANSFER]: 2 },
  9: { [RED]: 3, [RAINBOW]: 2, [TRANSFER]: 2 },
  10: { [RED]: 3, [RAINBOW]: 2, [TRANSFER]: 2 },
  11: { [RED]: 3, [RAINBOW]: 3, [TRANSFER]: 2 },
  12: { [RED]: 3, [RAINBOW]: 3, [TRANSFER]: 2 },
});
const LABELS = { observe: '全モンスター観測', boss: 'ボス初討伐', complete: '全図鑑完成' };
const MAP_LABELS = { observe: '全観測', boss: '全ボス討伐', complete: '全図鑑完成' };

export function habitatRewardsActive(data) {
  return data.seasonCalendarRetired === true && data.balance?.loot_refresh?.active === true
    && data.worldRoutes?.version === 2
    && (affixV4Active(data)?(stoneV3Active(data)?(data.magicStoneRecipesV1?[...MAGIC_CORE_MATERIALS,...MAGIC_IMPRINT_MATERIALS]:STONE_MATERIALS):STAR_LUCK_MATERIALS).every(row=>data.materials?.has(row.id)):RARITY_CRYSTAL_IDS.every(id => data.materials?.has(id)));
}

// Only an actual final fixed boss counts; mid-bosses and roaming bounties
// are included in the habitat book but do not get separate boss-clear rewards.
function hasFinalBoss(data,node) {
  const ids=node.fixedBattles?fixedBossIds(node.fixedBattles[node.battles]):[node.bossId].filter(Boolean);
  return ids.some(id=>currentMonsterRole(data,id)==='boss');
}

function row(claimed, key, label, current, total, materials) {
  return { key, label, current, total, materials, complete: total > 0 && current >= total,
    claimed: claimed.has(key) };
}

// Separate gold claims preserve previously received materials and credit the
// former half-price completion payout toward the new observation reward.
function goldStage(claimed, stage, gold) {
  const goldKey = stage.key + '-gold';
  if (!Number.isSafeInteger(gold) || gold <= 0)
    throw Error('調査報酬のG設定が不正です。');
  if (stage.claimed && !claimed.has(goldKey)) {
    return [stage, { ...row(claimed, goldKey, stage.label + '（追加報酬）',
      stage.total, stage.total, {}), gold, goldKey }];
  }
  return [{ ...stage, gold, goldKey }];
}

export function habitatCompletionMultiplier(rank) {
  return rank <= 4 ? 3 : rank <= 8 ? 4 : 5;
}

// Use precisely the existing purchased habitat list and shared monster
// unlock function. No new encounter/defeat counters, and no hidden IDs in UI.
export function habitatRewardState(data, game) {
  const result = { sites: new Map(), regions: new Map(), world: null, worldAll: null, milestones: [], rows: [] };
  if (!habitatRewardsActive(data)) return result;
  const claimed = new Set(Array.isArray(game.habitatRewardClaims) ? game.habitatRewardClaims : []);
  const nodes = data.worldRoutes.nodes.filter(n => !n.pending && REGION_IDS.includes(Number(n.region ?? 1))
    && Object.hasOwn(BOOK_REWARDS, n.rank));
  const metrics = new Map();
  const infos = guildHabitatInfos(data,game);
  const current = materialAActive(data);
  // 現行固定装備版は調査ゴールドを廃止。旧比較だけ旧金額補正を維持する。
  const withGold=(stage,gold)=>fixedEquipmentRun(game)?[stage]:goldStage(claimed,stage,gold);
  const stageRow = (key,label,progress,total,legacyMaterials) => {
    if (!current) return row(claimed,key,label,progress,total,legacyMaterials);
    const reward = guildMaterialA(key,game.storage?.materials,undefined,{fixedEquipment:fixedEquipmentRun(game),nodes});
    if (!reward) throw Error('現行調査報酬の設定がありません。');
    return {...row(claimed,key,label,progress,total,reward.materials),choices:reward.choices};
  };
  for (const node of nodes) {
    const info = infos.get(node.id);
    const hasBoss = hasFinalBoss(data,node);
    if (!info || !info.slots.length) {
      metrics.set(node.id, { observe: false, boss: false, complete: false, hasBoss });
      continue;
    }
    const seen = info.slots.filter(slot => slot.encounteredId);
    const complete = seen.filter(slot => {
      const id = slot.encounteredId;
      return monsterUnlocks(catalogMonster(data,id), game.catalog?.defeats?.[id] ?? 0).drops;
    }).length;
    const n = info.slots.length;
    // The final fixed boss is defeated only upon clearing this particular site.
    // Global monster defeats alone are not proof of this site's boss victory.
    const boss = hasBoss && (game.cleared?.[node.id] ?? 0) > 0;
    metrics.set(node.id, { observe: seen.length === n, boss, complete: complete === n, hasBoss });
    const prefix = 'site:' + node.id + ':';
    const paid = habitatPaidPrice(data, game, node.id);
    const formerRefund = claimed.has(prefix + 'refund') ? Math.floor(paid / 2) : 0;
    const rows = [
      ...withGold(stageRow(prefix + 'observe', LABELS.observe, seen.length, n,
        node.rank <= 6 ? { [EPIC]: 2 } : { [GOLD]: 1 }), paid - formerRefund),
      ...(hasBoss ? [stageRow(prefix + 'boss', LABELS.boss, Number(boss), 1,
        node.rank <= 6 ? { [GOLD]: node.rank <= 3 ? 1 : 2 } : { [RED]: node.rank <= 9 ? 1 : 2 })] : []),
      ...withGold(stageRow(prefix + 'complete', LABELS.complete, complete, n,
        BOOK_REWARDS[node.rank]), paid * habitatCompletionMultiplier(node.rank)),
    ];
    result.sites.set(node.id, rows);
    result.rows.push(...rows);
  }
  const regionComplete = [], allRegionComplete = [];
  for (const region of REGION_IDS) {
    const sites = nodes.filter(n => Number(n.region ?? 1) === region);
    if (!sites.length) continue;
    const bosses = sites.filter(n => metrics.get(n.id).hasBoss);
    const count = (list, kind) => list.filter(n => metrics.get(n.id)[kind]).length;
    const prefix = 'map:' + region + ':';
    const rows = [
      stageRow(prefix + 'observe', MAP_LABELS.observe, count(sites, 'observe'), sites.length, { [TRANSFER]: 3 }),
      ...(bosses.length ? [stageRow(prefix + 'boss', MAP_LABELS.boss, count(bosses, 'boss'), bosses.length, { [GOLD]: 3 })] : []),
      stageRow(prefix + 'complete', MAP_LABELS.complete, count(sites, 'complete'), sites.length,
        { [region <= 3 ? RED : RAINBOW]: 3 }),
    ];
    result.regions.set(region, rows);
    result.rows.push(...rows);
    allRegionComplete.push(rows.at(-1).complete);
    if (ORIGINAL_REGIONS.includes(region)) regionComplete.push(rows.at(-1).complete);
  }
  if (regionComplete.length === ORIGINAL_REGIONS.length) {
    result.world = stageRow('world:map1-5:complete', '最初の5地域の図鑑完成',
      regionComplete.filter(Boolean).length, ORIGINAL_REGIONS.length, { [PROMOTION_CRYSTAL_ID]: 1 });
    result.rows.push(result.world);
  }
  if (current && fixedEquipmentRun(game)) {
    for(const limit of [10,15]){
      if(!GUILD_MILESTONES[limit]||!REGION_IDS.slice(0,limit).every(region=>result.regions.has(region)))continue;
      const count=REGION_IDS.slice(0,limit).filter(region=>result.regions.get(region).at(-1).complete).length;
      result.rows.push(stageRow('world:map1-'+limit+':complete','最初の'+limit+'地域の図鑑完成',count,limit,{}));
    }
  }
  if (allRegionComplete.length === REGION_IDS.length) {
    result.worldAll = stageRow('world:map1-20:complete', '全20地域の図鑑完成',
      allRegionComplete.filter(Boolean).length, REGION_IDS.length, { [PROMOTION_CRYSTAL_ID]: 3 });
    result.rows.push(result.worldAll);
  }
  result.milestones=result.rows.filter(row=>row.key.startsWith("world:"));
  if(!current&&affixV4Active(data))for(const stage of result.rows){
    if(!Object.keys(stage.materials).length)continue; // gold-only corrections
    const [scope,id,type]=stage.key.split(':');
    let covered,count;
    if(scope==='site'){
      covered=nodes.filter(n=>n.id===id);
      count={observe:2,boss:3,complete:6}[type];
    }else if(scope==='map'){
      covered=nodes.filter(n=>Number(n.region??1)===Number(id)&&(type!=='boss'||metrics.get(n.id).hasBoss));
      count={observe:3,boss:6,complete:9}[type];
    }else if(scope==='world'){
      covered=id==='map1-5'?nodes.filter(n=>ORIGINAL_REGIONS.includes(Number(n.region??1))):nodes;
      count=id==='map1-5'?9:18;
    }
    if(stoneV3Active(data)){
      const reward=guildStoneReward(stage.key,game.storage?.materials);
      if(reward){stage.materials=reward;stage.choices=guildStoneChoices(stage.key);}
    }else if(covered?.length&&count)stage.materials=starLuckRewardV4(Math.max(...covered.map(n=>n.rank)),count);
  }
  return result;
}

/** Called exclusively inside the existing atomic town transaction. */
export function claimHabitatReward(data, game, key, choice) {
  if (game.habitatRewardClaims != null && !Array.isArray(game.habitatRewardClaims))
    throw new Error('調査報酬の受取記録が不正です。');
  if (game.habitatRewardClaims?.includes(key)) throw new Error('この調査報酬は受取済みです。');
  const reward = habitatRewardState(data, game).rows.find(r => r.key === key);
  if (!reward) throw new Error('受け取れる調査報酬ではありません。');
  if (reward.claimed) throw new Error('この調査報酬は受取済みです。');
  if (!reward.complete) throw new Error('調査条件を達成していません。');
  const stock = game.storage?.materials;
  if (!stock || typeof stock !== 'object' || Array.isArray(stock))
    throw new Error('素材の所持情報が不正です。');
  const selected=choice!==undefined&&stoneV3Active(data)?(materialAActive(data)?guildMaterialA(key,stock,choice,{fixedEquipment:fixedEquipmentRun(game),nodes:data.worldRoutes.nodes})?.materials:guildStoneReward(key,stock,choice)):reward.materials;
  if(!selected)throw Error('調査報酬が不正です。');
  if(choice!==undefined&&(!reward.choices?.includes(choice)))throw Error('選択できない調査報酬です。');
  const additions = Object.entries(selected).map(([id, count]) => {
    const material = data.materials.get(id);
    const before = stock[id] ?? 0;
    const validCrystal = fixedEquipmentRun(game)?(MAGIC_CORE_MATERIALS.some(row=>row.id===id)||MAGIC_IMPRINT_MATERIALS.some(row=>row.id===id)) : affixV4Active(data) ? (stoneV3Active(data)?STONE_MATERIALS:STAR_LUCK_MATERIALS).some(row => row.id === id) : RARITY_CRYSTAL_IDS.includes(id);
    if (!material || !validCrystal || !Number.isSafeInteger(count) || count <= 0
      || !Number.isSafeInteger(before) || before < 0 || !Number.isSafeInteger(before + count))
      throw new Error('調査報酬の素材設定または所持数が不正です。');
    return { id, name: material.name, count };
  });
  const gold = reward.gold ?? 0;
  const grantGold = gold > 0 && !game.habitatRewardClaims?.includes(reward.goldKey);
  if (grantGold && (!Number.isSafeInteger(game.gold) || game.gold < 0 || !Number.isSafeInteger(game.gold + gold)))
    throw Error('所持金または調査報酬額が不正です。');
  for (const { id, count } of additions) stock[id] = (stock[id] ?? 0) + count;
  if (grantGold) {
    game.gold += gold;
    additions.push({ id: 'gold', name: 'ゴールド', count: gold });
  }
  game.habitatRewardClaims = [...(game.habitatRewardClaims ?? []), key,
    ...(grantGold && reward.goldKey !== key ? [reward.goldKey] : [])];
  return additions;
}
