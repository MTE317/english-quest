import { materialAActive } from './material-economy-a.js?v=magic-stone-economy-2';
import { materialCleanupActive } from "./material-cleanup.js?v=loot-search-1";
import {essenceRefreshActive,essenceGrade,essenceGradeId,installEssenceGrades} from './essence-grades.js?v=essence-refresh-1';
import { STAR_STONES, starStoneActive } from './workshop-materials.js?v=step9-debug-cleanup-1';
import { materialCandidates, rollMonsterMaterials } from './monster-material-drops.js?v=step9-debug-cleanup-1';

export const DROP_REFRESH_MAX_STAR = 12;
export const manaMaterialId = star => `mana_star_${star}`;
const DEFAULT_COUNTS = Object.freeze({ normal: 1, strong: 2, midboss: 3, boss: 5, bounty: 5 });
const RANKED_INGREDIENT = /^★(\d+)以上の(?:通常|まれな|ボス)素材(?:（.+?）)?:(\d+)$/;
const BASIC_INGREDIENT = /^basic_any_(\d+):(\d+)$/;

/** 元の調合に残る旧素材指定だけを置換する。個数、G、エッセンスは維持。 */
function manaAlchemyIngredients(data, recipe) {
  const amounts = new Map();
  const parts=String(recipe.materials ?? '').split('|').filter(Boolean);
  if(essenceRefreshActive(data)){
    // 旧調合の公開範囲は★10まで。★11以降は新調合のレシピだけを使う。
    if(parts.some(part=>Number((BASIC_INGREDIENT.exec(part)??RANKED_INGREDIENT.exec(part))?.[1])>10))return null;
    const stages=parts.map(part=>data.essenceDefs.get(/^([a-z0-9_]+):\d+$/.exec(part)?.[1])?.essenceStage).filter(Boolean);
    if(stages.length){
      const stage=Math.max(...stages);
      return `${manaMaterialId(2*stage-1)}:${stage+1}`;
    }
  }
  for (const part of String(recipe.materials ?? '').split('|').filter(Boolean)) {
    const rankMatch = BASIC_INGREDIENT.exec(part) ?? RANKED_INGREDIENT.exec(part);
    const exact = /^([a-z0-9_]+):(\d+)$/.exec(part);
    const mat = data.materials.get(exact?.[1]);
    const star = rankMatch ? Number(rankMatch[1]) : mat?.sourceMonster ? mat.rank : null;
    const id = star ? manaMaterialId(star) : exact?.[1];
    if (star && !data.materials.has(id)) return null; // 供給対象外
    if (!id) throw new Error('魔素へ置換できない調合素材：' + part);
    const count = Number((rankMatch ?? exact)[2]);
    amounts.set(id, (amounts.get(id) ?? 0) + count);
  }
  return [...amounts].map(([id, count]) => `${id}:${count}`).join('|');
}

/** 素材の登録は報酬・工房・調合の参照前に一度だけ。旧セーブの素材は移行しない。 */
export function installDropRefreshMaterials(data) {
  const config = data.balance?.loot_refresh;
  if (config?.active !== true) return data;
  const counts = { ...DEFAULT_COUNTS, ...config.materialCounts };
  const chances = Object.fromEntries(Object.keys(DEFAULT_COUNTS).map(role => [role, config.materialChance?.[role] ?? 1]));
  for (const role of Object.keys(DEFAULT_COUNTS)) {
    if (!Number.isSafeInteger(counts[role]) || counts[role] < 1) throw new Error('魔素の獲得個数が不正：' + role);
    if (!Number.isFinite(chances[role]) || chances[role] < 0 || chances[role] > 1) throw new Error('魔素のドロップ率が不正：' + role);
  }
  data.dropRefreshMaterialCounts = counts;
  data.dropRefreshMaterialChance = chances;
  if (starStoneActive(data)) {
    const rule=data.balance.equipment_economy.starStones;
    if (rule.lowerRatio!==3 || rule.costs.length!==10 || rule.costs.some(n=>!Number.isSafeInteger(n)||n<1)
      || ['common','uncommon','rare','epic','legendary','artifact','origin'].some(key=>!Number.isSafeInteger(rule.salvage[key])||rule.salvage[key]<1))
      throw new Error('★別強化石の設定が不正です。');
    for (const stone of STAR_STONES) data.materials.set(stone.id,{id:stone.id,name:stone.name,rank:stone.star,kind:'workshop'});
  }
  for (let rank = 1; rank <= DROP_REFRESH_MAX_STAR; rank++) {
    const id = manaMaterialId(rank);
    data.materials.set(id, { id, name: `魔素 ★${rank}`, rank, kind: 'mana' });
  }

  installEssenceGrades(data);
  const overrides = { ...data.materialAlchemyRecipes };
  const individual = data.individualEquipment?.alchemyMaterials;
  data.alchemyRecipes = (data.alchemyRecipes ?? []).filter(recipe => {
    const current = individual?.get(recipe.id) ?? recipe;
    const ingredients = manaAlchemyIngredients(data, { ...current, materials: overrides[recipe.id] ?? current.materials });
    if (ingredients === null) return false;
    overrides[recipe.id] = ingredients;
    return true;
  });
  data.materialAlchemyRecipes = overrides;
  return data;
}

function manaCandidate(data, star, role) {
  const id = manaMaterialId(star);
  const count = data.dropRefreshMaterialCounts?.[role] ?? DEFAULT_COUNTS[role];
  if (!data.materials.has(id) || !count) throw new Error(`魔素の報酬が未定義：★${star} ${role}`);
  return { id, chance: data.dropRefreshMaterialChance?.[role] ?? 1, min: count, max: count };
}

export function refreshEssenceRow(data,monsterId,star,role) {
  if(materialCleanupActive(data))return null;
  const old=data.monsterMaterialDrops?.drops.get(monsterId);
  const family=data.monsters.get(monsterId)?.essenceFamily ?? data.essenceDefs?.get(old?.essence)?.essenceFamily;
  if(!family)return null;
  const key=role==='normal'&&old?.role==='seasonal'?'seasonal':role;
  const [chance,count]=data.balance.loot_refresh.essenceRefresh.drops[key];
  return {id:essenceGradeId(family,essenceGrade(star)),chance,min:count,max:count};
}
export function refreshBattlePowder(data,roles) {
  return Math.max(0,...roles.map(role=>data.balance.loot_refresh.essenceRefresh.powder[role]??0));
}

export function rollDropRefreshMaterials(data, enemy, star, role, rng, bonus = 0, essenceBonus=0, v4=false) {
  if(materialAActive(data))return [];
  const mana = manaCandidate(data, star, role);
  const manaDrops = mana.chance === 1 || (mana.chance > 0 && rng() < mana.chance)
    ? [{ id: mana.id, count: mana.min }] : [];
  if(materialCleanupActive(data))return manaDrops;
  if(essenceRefreshActive(data)){
    const row=refreshEssenceRow(data,enemy.monsterId,star,role);
    const cap=v4&&essenceBonus>0?.9:data.balance.loot_refresh.essenceRefresh.maxChance;
    return [...manaDrops,...(row&&rng()<Math.min(cap,row.chance*Math.max(0,1+bonus)+essenceBonus)?[{id:row.id,count:row.min}]:[])];
  }
  return [
    ...manaDrops,
    ...rollMonsterMaterials(data, enemy, rng, bonus, false, { workshopOnly: true, noStone: starStoneActive(data) }),
  ];
}

/** 図鑑に示す候補は実際の抽選と同じ（装備などによるエッセンス補正を含まない基礎率）。 */
export function dropRefreshMaterialCandidates(data, monsterId, star, role) {
  if(materialAActive(data))return [];
  const mana = manaCandidate(data, star, role);
  if(materialCleanupActive(data))return [mana];
  if(essenceRefreshActive(data)){
    const row=refreshEssenceRow(data,monsterId,star,role);
    return [mana,...(row?[row]:[])];
  }
  return [mana,
    ...materialCandidates(data, monsterId, false, { workshopOnly: true, noStone: starStoneActive(data) })];
}
