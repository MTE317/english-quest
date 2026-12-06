import { activeRewardProfile } from './monster-rewards.js?v=comprehensive-audit-1';
import { roundGold } from './gold.js?v=skill-growth-2';
// 戦闘の報酬（お金・素材・装備）とバックパック。
// 式が data にないものは sim/world.py と同じ値を LOOT_FORMULAS に置く（docs/requests.md で依頼済み）。
import { evaluate } from './expr.js?v=skill-growth-2';
import { makeGear, offhandWeapon } from './character.js?v=enhance-10pct-1';
import { rollSet } from './enchantment-roll.js?v=crafted-redesign-1';
import { equipmentTier } from './equipment-scaling.js?v=crafted-redesign-1';
import { splitList } from './csv.js?v=skill-growth-2';

export const LOOT_FORMULAS = Object.freeze({
  gold_per_enemy: 'run_income * income_mul * gold_share / reward_budget', // 実際の遠征経路へ一周の基準収入を分配
  gold_rand: [0.8, 1.2],
  boss_common_materials: [1, 2], // ボスはふだんの素材を1〜2個
  boss_rare_rate: 0.3,
  // 装備の部位の割合（武器・頭体腕・マント・アクセサリー）
  slot_share: { weapon: 0.35, armor: 0.45, cloak: 0.08, accessory: 0.12 },
  rarity_floor_bonus: 0.08, // 階ごと（レア以上の重みを増やす）
  rarity_rank_bonus: 0.15, // ★ごと
  stack_max: 99, // 素材は1種類で1枠、99個まで（docs/checklist.md 3章）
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
    return sum + Math.max(0, row.battles - bosses) * row.enemiesPerBattle + bosses * (bossWeight + (row.introEncounter ? 0 : (row.bossEscorts ?? escorts)));
  }, 0));
}

/** 倒した敵1体ぶんのお金 */
export function goldForEnemy(data, dungeonId, enemy, rng, route = null) {
  const dg = data.dungeons.get(dungeonId);
  const dt = data.dropTables.get(dungeonId);
  const econ = data.economy.get(dg.rank);
  const formula = data.balance.loot?.gold_per_enemy ?? LOOT_FORMULAS.gold_per_enemy;
  let g = evaluate(formula, { run_income: econ.run_income, income_mul: dg.incomeMul, gold_share: dt.goldShare,
    reward_budget: goldRewardBudget(data, dungeonId, route) });
  if (enemy.boss) g *= dt.bossGoldMul;
  g *= Number(data.balance.loot?.battle_gold_multiplier ?? 1);
  if (enemy.eliteId) g *= data.elitePrefixes.find((p) => p.id === enemy.eliteId)?.rewardMul ?? 1;
  return roundGold(data, g * between(rng, LOOT_FORMULAS.gold_rand));
}

const countInRange = (rng, min, max = min) => min === max ? min : min + Math.floor(rng() * (max - min + 1));

/** 倒した敵1体ぶんの素材 → [{ id, count }] */
export function materialsForEnemy(data, dungeonId, enemy, rng, dropBonus = 0) {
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
  if (profile?.role === 'bounty') {
    const common = profile.common;
    add(common.id,countInRange(rng,common.min,common.max));
    for (const row of profile.extras ?? []) addRoll(row);
  } else if (enemy.bountyUniqueMaterial) {
    return []; // 旧遠征の固有素材は、勝利精算で従来どおり一回だけ。
  } else if (enemy.boss) {
    const guaranteed = profile?.role === 'boss' && profile.guaranteed;
    if (m.materialCommon && m.materialCommon !== guaranteed?.id) add(m.materialCommon,countInRange(rng,...LOOT_FORMULAS.boss_common_materials));
    if (guaranteed) add(guaranteed.id,guaranteed.count);
    if (m.materialRare && m.materialRare !== guaranteed?.id && rng() < LOOT_FORMULAS.boss_rare_rate) add(m.materialRare,1);
  } else {
    if (m.materialCommon && rng() < dt.materialRate * (1 + dropBonus)) add(m.materialCommon,1);
    const rareMultiplier = enemy.eliteId === 'elite' ? data.monsterElites.rareMaterialMultiplier : 1;
    if (profile?.role === 'normal') {
      const row = profile.rare;
      if (row?.type !== 'none') addRoll(row,row?.type === 'common' ? m.materialCommon : row?.id,rareMultiplier);
    } else if (m.materialRare && rng() < Math.min(1,dt.rareRate * rareMultiplier)) add(m.materialRare,1);
  }
  return [...out].map(([id,count])=>({id,count}));
}

// ---------------- 装備 ----------------
function rollRarity(data, dungeonId, floor, rng, rareWeightMultiplier = 1) {
  const dg = data.dungeons.get(dungeonId);
  const bonus = 1 + LOOT_FORMULAS.rarity_floor_bonus * (floor - 1) + LOOT_FORMULAS.rarity_rank_bonus * (dg.rank - 1);
  const table = data.rarityTable.map((r, i) => ({ ...r, i, w: r.weight * (i >= 2 ? bonus * rareWeightMultiplier : 1) }));
  return weighted(rng, table, (r) => r.w);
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
export function rollGearDrop(data, game, dungeonId, floor, rng, { commonOnly = false, rareWeightMultiplier = 1 } = {}) {
  const dg = data.dungeons.get(dungeonId);
  const share = LOOT_FORMULAS.slot_share;
  const kind = weighted(rng, Object.keys(share), (k) => share[k]);
  const slots = kind === 'armor' ? ['head', 'body', 'arm'] : [kind];
  const cands = [...data.equipment.values()].filter((e) => !e.unique && slots.includes(e.slot)
    && e.source.includes('ドロップ') && e.star === dg.rank);
  // 盾は防具枠の一部。敵ごとの装備抽選率と、それ以外の部位比率は変えない。
  const shields = kind === 'armor' && data.shieldDropWeight > 0
    ? [...data.equipment.values()].filter(e => e.slot === 'shield' && !e.unique
      && e.source.includes('ドロップ') && e.star === dg.rank) : [];
  // 既存部位のくじと同じ乱数回数にして、盾以外のロールをずらさない。
  const pool = shields.length ? [...cands, ...shields] : cands;
  if (!pool.length) return null;
  const shieldWeight = !cands.length ? 1 : shields.length
    ? cands.length * data.shieldDropWeight / (shields.length * (1 - data.shieldDropWeight)) : 0;
  const def = weighted(rng, pool, d => d.slot === 'shield' ? shieldWeight : 1);
  const rar = commonOnly ? { id: 'common' } : rollRarity(data, dungeonId, floor, rng, rareWeightMultiplier);
  const rolled = rollSet(data, def, rar.id, rng);
  return makeGear(game, def.id, { rarity: rar.id, affixes: rolled.affixes, affixOrigins: rolled.origins });
}

function rollUniqueGear(data,game,def,chance,rng) {
  if (!def?.unique || rng() >= chance) return null;
  const rolled = rollSet(data,def,'unique',rng);
  return makeGear(game,def.id,{rarity:'unique',affixes:rolled.affixes,affixOrigins:rolled.origins});
}

/** ボスの固有装備（uniques.csv の drop_rate） */
export function rollUniqueDrop(data, game, monsterId, rng) {
  const u = [...data.equipment.values()].find((e) => e.unique && e.source === monsterId);
  return rollUniqueGear(data,game,u,u?.dropRate,rng);
}

function rollStrongEnemyGear(data,game,enemy,rng) {
  const profile = activeRewardProfile(enemy);
  if (profile?.role !== 'boss') return [rollUniqueDrop(data,game,enemy.monsterId,rng)].filter(Boolean);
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
  return [...gearById.values()].map(({def,chance})=>rollUniqueGear(data,game,def,chance,rng)).filter(Boolean);
}

/** その戦場の1戦あたりの平均の敵数（装備の平均ドロップ数を、敵1体ごとの確率に直すため） */
export function averageEnemiesPerBattle(data, dungeonId, floor, route = null) {
  const node = data.worldRoutes?.nodes?.find((n) => n.id === dungeonId);
  const row = route?.find((r) => r.floor === floor)
    ?? data.dungeonFloors?.find((r) => r.dungeonId === dungeonId && r.floor === floor);
  if (!row?.worldEncounter?.formation && !row?.worldFixedEncounter && node?.counts?.length) {
    return Math.max(1, (node.counts[0] + node.counts[node.counts.length - 1]) / 2);
  }
  return Math.max(1, row?.enemiesPerBattle ?? 1);
}

/**
 * 1回の戦闘に勝ったときの報酬
 * @returns { gold, materials: [{id,count}], gear: [gear] }
 */
export function rollBattleLoot(data, game, dungeonId, floor, enemies, rng, { dropBonus = 0, route = null } = {}) {
  const dt = data.dropTables.get(dungeonId);
  let gold = 0;
  const mats = {};
  const gear = [];
  // 短剣の素材ドロップ補正はパーティ内で重複しない。他のドロップ補正とは加算。
  const daggerMul = Math.max(1, ...(game.party ?? []).filter((member) => member.hp > 0).flatMap((member) =>
    ['weapon', 'offhand'].map((slot) => {
      const gear = slot === 'offhand' ? offhandWeapon(data, member) : member.equip?.weapon;
      const def = data.equipment.get(gear?.id);
      return data.weaponTypes.get(def?.kind)?.traits.material_drop_mul ?? 1;
    })));
  const materialBonus = dropBonus + daggerMul - 1;
  for (const e of enemies) {
    gold += goldForEnemy(data, dungeonId, e, rng, route);
    for (const m of materialsForEnemy(data, dungeonId, e, rng, materialBonus)) mats[m.id] = (mats[m.id] ?? 0) + m.count;
  }
  const eliteMultiplier = data.monsterElites?.rareGearWeightMultiplier ?? 1;
  if (Number.isFinite(dt.gearPerBattle)) {
    // 敵1体ごとに抽選する。平均は gear_drops_per_battle 個で、敵が多い戦闘ほど複数落ちやすい。
    // ボスは従来どおり boss_gear_drop の確率（確定）。エリートはその敵のドロップだけ上位が出やすい。
    const chance = Math.min(1, Math.max(0, dt.gearPerBattle) / averageEnemiesPerBattle(data, dungeonId, floor, route));
    for (const enemy of enemies) {
      if (rng() >= (enemy.boss ? dt.bossGearDrop : chance)) continue;
      gear.push(rollGearDrop(data, game, dungeonId, floor, rng, { rareWeightMultiplier: enemy.eliteId === 'elite' ? eliteMultiplier : 1 }));
    }
  } else {
    const boss = enemies.find((e) => e.boss);
    const rareWeightMultiplier = enemies.some(e => e.eliteId === 'elite') ? eliteMultiplier : 1;
    if (rng() < (boss ? dt.bossGearDrop : dt.gearRate)) gear.push(rollGearDrop(data, game, dungeonId, floor, rng, { rareWeightMultiplier }));
  }
  for (const enemy of enemies.filter((e) => e.boss || e.bounty)) {
    gear.push(...rollStrongEnemyGear(data,game,enemy,rng));
  }
  return { gold, materials: Object.entries(mats).map(([id, count]) => ({ id, count })), gear: gear.filter(Boolean) };
}

// ---------------- バックパック ----------------
export function backpackSlots(data, game) {
  return data.backpackTiers.find((t) => t.tier === game.backpackTier)?.slots ?? data.backpackTiers[0].slots;
}

/** 使っている枠の数（装備1個で1枠、素材は1種類で1枠＝99個ごと） */
export function backpackUsed(pack) {
  const mats = Object.values(pack.materials).reduce((a, n) => a + Math.ceil(n / LOOT_FORMULAS.stack_max), 0);
  return pack.gear.length + mats;
}

/** 入れるのにもう1枠いるか */
function needsSlot(pack, entry) {
  if (entry.type === 'gear') return true;
  const cur = pack.materials[entry.id] ?? 0;
  return Math.ceil((cur + entry.count) / LOOT_FORMULAS.stack_max) > Math.ceil(cur / LOOT_FORMULAS.stack_max);
}

/**
 * バックパックに入れる。入りきらないものは返す（入れ替えるかあきらめるかをプレイヤーが選ぶ）
 * @param entries [{ type: 'gear', gear } | { type: 'material', id, count }]
 * @returns 入らなかったもの
 */
export function addToBackpack(data, game, pack, entries) {
  // バックパックの枠は廃止した。拾った物はすべて持ち帰る（全滅すると失う点は今までどおり）。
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


