// 実在する公開行先だけ採用する。町では前回の行先、なければLv推定。
export function validDestinationStar(data, dungeonId) {
  const node = data.worldRoutes?.nodes.find(n => n.id === dungeonId && !n.pending);
  return Number.isInteger(node?.rank) && node.rank >= 1 && node.rank <= 12 ? node.rank : null;
}

export function journeyTargetStar(data, game, currentDungeonId = null) {
  return validDestinationStar(data, currentDungeonId)
    ?? validDestinationStar(data, game.worldJourney?.lastDeparture?.dungeonId);
}

// おまかせ装備は行先やパーティー平均にかかわらず本人のLvだけで判定する。
export function equipmentTargetStar(member) {
  return Math.max(1, Math.min(12, Math.ceil(member.lv / 10)));
}

export function levelTargetStar(game) {
  const levels = (game.party ?? []).map(member => member.lv).filter(Number.isFinite);
  return Math.max(1, Math.min(12, Math.ceil((levels.reduce((a,b)=>a+b,0) / (levels.length || 1)) / 10)));
}
