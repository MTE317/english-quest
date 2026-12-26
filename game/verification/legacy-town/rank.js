// Historical rank fixtures only; the public world has no adventurer rank.
export function currentRank(data, game) {
  return data.ranks?.find(r => r.id === game.rank) ?? data.ranks?.[0];
}
