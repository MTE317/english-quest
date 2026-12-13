/** ランクで自動解放し、旧セーブで利用できた段階も引き継ぐ。 */
export function facilityLevel(data, game, id) {
  // 現行施設は開始時から全機能を利用可能。神殿の旧移行用段階のみ保持する。
  if (['workshop', 'item_shop', 'alchemy'].includes(id)) return 11;
  const rankLevel = data.ranks?.find(rank => rank.id === game.rank)?.facilityCap ?? 1;
  const savedLevel = Number(game.facilities?.[id]);
  const maxLevel = data.facilities?.find(facility => facility.id === id)?.maxRank ?? Infinity;
  return Math.min(maxLevel, Math.max(rankLevel, Number.isFinite(savedLevel) ? savedLevel : 1));
}

export function rankForFacilityLevel(data, level) {
  return data.ranks?.find(rank => rank.facilityCap >= level);
}

export function workshopEnhanceCap(data, game) {
  return 10;
}
