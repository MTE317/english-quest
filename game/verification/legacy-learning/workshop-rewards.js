import { starStoneActive, STAR_STONES, STONE_STAGES, ENCHANT_POWDER_ID } from '../../js/workshop-materials.js';

export function availableStoneStages(data, game) {
  // 旧英作文の検証経路。公開版に冒険者ランク制限はない。
  const stages = starStoneActive(data) ? STAR_STONES.slice(0,5) : STONE_STAGES;
  if (!data.ranks?.length) return [...stages];
  const cap = Number(data.ranks.find(rank => rank.id === game.rank)?.facilityCap ?? 1);
  return stages.filter(stage => stage.minFacility <= cap);
}

// セットを最後まで英作文で完了した場合だけ、自己評価によらず石は問題数に応じて1～3個、粉は1個付与。
export function awardCompositionSet(data, game, { mode, count, answered, phrases, stoneId }) {
  if (!['phrases', 'chunks'].includes(mode) || ![5, 10, 15].includes(count)
    || answered !== count || phrases !== count) return null;
  const stage = availableStoneStages(data, game).find((entry) => entry.id === stoneId);
  if (!stage) throw new Error('この強化石はまだ受け取れません。');
  const amount = count / 5;
  const stock = game.storage.materials;
  stock[stage.id] = (stock[stage.id] ?? 0) + amount;
  stock[ENCHANT_POWDER_ID] = (stock[ENCHANT_POWDER_ID] ?? 0) + 1;
  return { stoneId: stage.id, stoneName: stage.name, stones: amount, powder: 1 };
}
