import { PUBLIC_STUDY_GOLD } from './public-gold-economy.js';
import { magicStarImprints } from './magic-stone-economy.js?v=magic-stone-economy-2';
import { materialAActive, MATERIAL_A_CONFIG } from './material-economy-a.js?v=magic-stone-economy-2';
import { materialCleanupActive } from './material-cleanup.js?v=loot-search-1';
import { STONE_V3, equipStone, imprintStone, luckStone } from './adventure-stones-v3.js';
import {essenceRefreshActive,essenceGradeId,studyEssenceWeights} from './essence-grades.js?v=essence-refresh-1';
import {starStoneActive,starStoneId} from './workshop-materials.js?v=step9-debug-cleanup-1';
// 現実の学習時間と報酬台帳。ゲーム内の日付・名声・単語習熟度とは独立。
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function parseDate(value) {
  const d = new Date(`${value}T12:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(d.getTime()) || localDate(d) !== value)
    throw new Error('学習日を正しく入力してください。');
  return d;
}
export function journalOf(game) {
  return game.studyJournal ?? { version: 1, entries: [], ticketRanks: [], draws: [], nextId: 1 };
}
// 新規チケットは踏破済みダンジョンの最高★で固定する。旧チケットのキーはそのまま使用可能。
export function studyRewardKey(data, game, config) {
  const stars = Object.entries(game.cleared ?? {}).filter(([, count]) => count > 0).map(([id]) =>
    data?.worldRoutes?.nodes?.find(node => node.id === id)?.rank ?? data?.dungeons?.get(id)?.rank ?? 1);
  const star = Math.min(12, Math.max(1, ...stars));
  return config.ranks['star' + star] ? 'star' + star : Object.keys(config.ranks)[0];
}
export function studyRewardLabel(key) {
  return /^star\d+$/.test(key) ? '★' + key.slice(4) : '旧報酬';
}
export function journalStatus(game, config, data) {
  const journal = journalOf(game);
  const total = journal.entries.reduce((sum, row) => sum + row.minutes, 0);
  const earned = Math.floor(total / config.minutesPerDraw);
  return { total, earned, available: Math.max(0, earned - journal.draws.length),
    debt: Math.max(0, journal.draws.length - earned),
    next: (Math.max(earned, journal.draws.length) + 1) * config.minutesPerDraw - total,
    rank: journal.ticketRanks[journal.draws.length] ?? studyRewardKey(data, game, config) };
}
export function recordStudy(game, config, input, today = localDate(), data) {
  parseDate(input.date);
  if (input.date > today) throw new Error('未来の日付には記録できません。');
  if (!config.categories.includes(input.category)) throw new Error('学習内容を選択してください。');
  if (!Number.isSafeInteger(input.minutes) || input.minutes < 15 || input.minutes > 1440 || input.minutes % 15)
    throw new Error('学習時間は15分刻みで入力してください。');
  const old = journalOf(game);
  if (input.id != null && !old.entries.some(row => row.id === input.id)) throw new Error('記録が見つかりません。');
  const daily = old.entries.filter(row => row.date === input.date && row.id !== input.id).reduce((sum, row) => sum + row.minutes, 0);
  if (daily + input.minutes > 1440) throw new Error('1日の合計は24時間以内にしてください。');
  const key = studyRewardKey(data, game, config);
  const journal = game.studyJournal ??= old;
  const row = { id: input.id ?? journal.nextId++, date: input.date, category: input.category, minutes: input.minutes };
  const index = journal.entries.findIndex(item => item.id === row.id);
  if (index < 0) journal.entries.push(row); else journal.entries[index] = row;
  // 編集・削除で獲得済みチケットのランクを更新しない。使用済み回数も減らさない。
  const { earned } = journalStatus(game, config, data);
  while (journal.ticketRanks.length < earned) journal.ticketRanks.push(key);
  return row;
}
export function deleteStudy(game, id) {
  const journal = journalOf(game);
  const index = journal.entries.findIndex(row => row.id === id);
  if (index < 0) throw new Error('記録が見つかりません。');
  journal.entries.splice(index, 1);
}
function weighted(weights, rng) {
  const value = rng();
  if (!(value >= 0 && value < 1)) throw new Error('抽選に失敗しました。');
  let remaining = value * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) { remaining -= weights[i]; if (remaining < 0) return i; }
  throw new Error('抽選テーブルが不正です。');
}
export const studyStoneWeights = (data, table) => starStoneActive(data) ? table.stoneWeights : (table.legacyStoneWeights ?? table.stoneWeights);
export const STUDY_REWARDS_CURRENT=[['stone','強化石'],['equipment','装備魔石'],['imprint','刻印石'],['luck','星運の魔晶石']];
const STUDY_GRADE_WEIGHTS={
 imprint:[[90,9,1],[82,16,2],[70,25,5],[55,35,10]],
 luck:[[95,4.5,.5],[90,9,1],[82,16,2],[70,25,5]],
};
const studyBand=star=>star<=2?0:star<=4?1:star<=8?2:3;
const ticketStar=rank=>Math.max(1,Math.min(12,Number(/^star(\d+)$/.exec(rank)?.[1])||1));
export function studyMaterialKinds(data) {
 if(data.magicStoneRecipesV1)return [['gold','ゴールド'],['imprint','刻印石']];
 if(materialAActive(data))return [['gold','ゴールド'],['luck','星運の魔晶石']];
 return materialCleanupActive(data)?STUDY_REWARDS_CURRENT:[['stone','強化石'],['powder','エンチャント粉'],['essence','エッセンス']];
}
export const studyGoldReward = (rank,data)=>data?.magicStoneRecipesV1?PUBLIC_STUDY_GOLD[ticketStar(rank)-1]:Math.round(MATERIAL_A_CONFIG.referenceGoldByStar[ticketStar(rank)-1]*.1);
export function studyMaterialRange(data, table, kind, rank) {
 if(data.magicStoneRecipesV1&&kind==='imprint')return '1個';
 if(materialAActive(data)&&kind==='gold')return rank?studyGoldReward(rank,data).toLocaleString('ja-JP')+' G':'報酬★に応じた固定G';
 if(materialCleanupActive(data)&&kind!=='stone')return kind==='luck'?'1個':'1〜3個';
 return table.base[kind]+'〜'+table.base[kind]*5+'個';
}
export function studyGradeWeights(rank, kind) {
 return STUDY_GRADE_WEIGHTS[kind]?.[studyBand(ticketStar(rank))]??[];
}
export function drawStudyReward(game, data, config, kind, rng = Math.random) {
  if (!studyMaterialKinds(data).some(([id])=>id===kind)) throw new Error('ガチャを選択してください。');
  const status = journalStatus(game, config, data);
  if (!status.available) throw new Error('ガチャ回数がありません。');
  const table = config.ranks[status.rank];
  if (!table) throw new Error('報酬ランクを確認できません。');
  if(materialAActive(data)) {
    const gold=kind==='gold';
    let id='gold';
    if(!gold){
      if(kind==='imprint'){
        const ids=magicStarImprints(data,ticketStar(status.rank));
        id=ids[weighted(ids.map(()=>1),rng)];
      }else id=luckStone(weighted(studyGradeWeights(status.rank,'luck'),rng));
    }
    const count=gold?studyGoldReward(status.rank,data):1;
    const name=gold?'ゴールド':data.materials.get(id)?.name;
    const before=gold?game.gold:(game.storage.materials[id]??0);
    if (!name||!Number.isSafeInteger(count)||count<=0||!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(before+count))
      throw Error('学習報酬または所持数が不正です。');
    const result={id,name,count,tier:gold?'固定':kind==='imprint'?'刻印石抽選':'等級抽選',rank:status.rank,kind,at:new Date().toISOString()};
    if(gold)game.gold=before+count;else game.storage.materials[id]=before+count;
    game.studyJournal.draws.push(result);
    return result;
  }
  const tier = config.tiers[weighted(config.tiers.map(row => row.weight), rng)];
  let id = 'enchant_powder', count=table.base[kind]*tier.multiplier;
  if (kind === 'stone') {
    const stage=weighted(studyStoneWeights(data,table),rng)+1;
    id=starStoneActive(data)?starStoneId(stage):`enhancement_stone_${stage}`;
  }
  if(materialCleanupActive(data)&&kind!=='stone'){
    const star=ticketStar(status.rank);
    count=kind==='luck'?1:Math.min(3,tier.multiplier);
    if(kind==='equipment'){
      const kinds=STONE_V3.kindsByStar[star];
      id=equipStone(kinds[weighted(kinds.map(()=>1),rng)]);
    }else if(kind==='imprint'){
      const families=Object.keys(STONE_V3.imprintNames);
      const family=families[weighted(families.map(()=>1),rng)];
      id=imprintStone(family,weighted(studyGradeWeights(status.rank,kind),rng));
    }else id=luckStone(weighted(studyGradeWeights(status.rank,kind),rng));
  }
  if (kind === 'essence') {
    const families = data.essences.families;
    const family = families[weighted(families.map(() => 1), rng)];
    const grade=weighted(studyEssenceWeights(data,table),rng)+1;
    id=essenceRefreshActive(data)?essenceGradeId(family.id,grade):`essence_${family.id}_${grade}`;
  }
  const material = data.materials.get(id);
  if (!material) throw new Error('報酬素材が見つかりません。');
  const result = { id, name: material.name, count,
    tier: materialCleanupActive(data)&&kind==='luck'?'等級抽選':tier.name, rank: status.rank, kind, at: new Date().toISOString() };
  game.storage.materials[id] = (game.storage.materials[id] ?? 0) + result.count;
  game.studyJournal.draws.push(result);
  return result;
}
export function bucketStart(date, period) {
  const d = parseDate(date);
  if (period === 'week') d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  if (period === 'month') d.setDate(1);
  return localDate(d);
}
export function studyBuckets(entries, period, anchor = localDate(), count = 7) {
  const end = parseDate(bucketStart(anchor, period));
  const buckets = Array.from({ length: count }, (_, index) => {
    const d = new Date(end);
    const offset = index - count + 1;
    if (period === 'month') d.setMonth(d.getMonth() + offset); else d.setDate(d.getDate() + offset * (period === 'week' ? 7 : 1));
    return { date: localDate(d), minutes: 0, categories: {} };
  });
  const index = new Map(buckets.map(bucket => [bucket.date, bucket]));
  if (!index.size) return buckets;
  // Accumulate each entry once instead of parsing its date for every bucket.
  const totals = new Map(buckets.map(bucket => [bucket.date, new Map()]));
  for (const row of entries) {
    const key = bucketStart(row.date, period);
    const bucket = index.get(key);
    if (!bucket) continue;
    bucket.minutes += row.minutes;
    const categories = totals.get(key);
    categories.set(row.category, (categories.get(row.category) ?? 0) + row.minutes);
  }
  for (const bucket of buckets) bucket.categories = Object.fromEntries(totals.get(bucket.date));
  return buckets;
}
