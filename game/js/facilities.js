/** ランクで自動解放し、旧セーブで利用できた段階も引き継ぐ。 */
export function facilityLevel(data, game, id) {
  const rankLevel = data.ranks?.find(rank => rank.id === game.rank)?.facilityCap ?? 1;
  const savedLevel = Number(game.facilities?.[id]);
  const maxLevel = data.facilities?.find(facility => facility.id === id)?.maxRank ?? Infinity;
  return Math.min(maxLevel, Math.max(rankLevel, Number.isFinite(savedLevel) ? savedLevel : 1));
}

export function rankForFacilityLevel(data, level) {
  return data.ranks?.find(rank => rank.facilityCap >= level);
}

export function workshopEnhanceCap(data, game) {
  const level = facilityLevel(data, game, 'workshop');
  return Number(data.facilityRanks?.find(row => Number(row.rank) === level)?.enhance_cap ?? 0);
}
