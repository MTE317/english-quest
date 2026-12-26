// D案: 元ダンジョンの全踏破でのみ、既存の接続を独立抽選する。
// 旧比較用の方向・地形マスターは変更しない。通常プレイはこの規則だけを使う。
export function installWorldDiscovery(data) {
  const rules = data.balance.world_discovery;
  const nodes = data.worldRoutes.nodes.filter(n => !n.pending);
  const validRate = value => Number.isInteger(value) && value > 0 && value <= 100;
  if (rules?.version !== 1 || rules.mainByRegion?.length !== data.worldRoutes.stones.length
    || !rules.mainByRegion.every(validRate) || !validRate(rules.sub) || !validRate(rules.hidden)
    || Object.keys(rules.kindByKey ?? {}).length !== nodes.length
    || nodes.some(n => !['main','sub','hidden'].includes(rules.kindByKey[n.key]))
    || data.worldRoutes.stones.some(s => s.entries.some(k => rules.kindByKey[k] !== 'main'))) {
    throw Error('ダンジョン発見の設定が不正です。');
  }
  data.worldDiscovery = rules;
  return data;
}

const keyFor = (source, target) => `${source.key}:${target}`;
const findNode = (data, key) => data.worldRoutes.nodes.find(n => n.key === key);
const highestClearedStar = (data, game) => Math.max(0, ...data.worldRoutes.nodes
  .filter(n => (game.cleared?.[n.id] ?? 0) > 0).map(n => n.rank));

/** 既存の出口条件に加え、2★以上の任意ルートだけ再訪条件を適用する。 */
export function discoveryCandidates(data, game, source, { bossDefeated = false } = {}) {
  const map = game.worldJourney;
  const rules = data.worldDiscovery;
  const highest = highestClearedStar(data, game);
  return source.exits.flatMap(exit => {
    const target = findNode(data, exit.to);
    const stone = data.worldRoutes.stones.find(s => s.id === exit.to);
    if ((!target && !stone) || target?.pending) return [];
    if (target ? map.seen.includes(target.key) : map.stones.includes(stone.id)) return [];
    const kind = target ? rules.kindByKey[target.key] : 'region';
    const delayed = target && kind !== 'main' && target.rank - source.rank >= 2;
    const conditions = (!exit.requiresFinalBoss || bossDefeated)
      && (exit.clears ?? []).every(id => (game.cleared?.[findNode(data,id)?.id ?? id] ?? 0) > 0)
      && (exit.flags ?? []).every(flag => game.worldFlags?.[flag] === true)
      && (!delayed || highest >= target.rank - 1);
    const rate = kind === 'region' || delayed ? 100
      : kind === 'main' ? rules.mainByRegion[(source.region ?? 1) - 1] : rules[kind];
    return [{ target, stone, kind, rate, conditions, edge: keyFor(source, exit.to) }];
  });
}

export function discoveryStatus(data, game, node) {
  if (!(game.cleared?.[node.id] > 0)) return '未踏破';
  const candidates = discoveryCandidates(data, game, node, {bossDefeated:true});
  if (candidates.some(c => c.conditions)) return '未発見の道あり';
  return candidates.length ? '探索条件未達成' : '探索完了';
}

/** 最終戦の精算トランザクションの一部。再描画・帰還時には呼ばない。 */
export function discoverAfterClear(data, game, run, random) {
  if (!data.worldDiscovery || run.worldDiscoveryVersion !== data.worldDiscovery.version
    || !run.cleared || run.state !== 'cleared' || run.worldDiscoveries) return;
  const source = data.worldRoutes.nodes.find(n => n.id === run.dungeonId);
  if (!source) throw Error('発見元のダンジョンが不正です。');
  const map = game.worldJourney;
  run.worldDiscoveries = [];
  for (const c of discoveryCandidates(data, game, source, {bossDefeated:run.bossDefeated})) {
    if (!c.conditions || (c.rate < 100 && random() >= c.rate / 100)) continue;
    map.exits.push(c.edge);
    if (c.target) {
      map.seen.push(c.target.key);
      run.worldDiscoveries.push({key:c.target.key});
    } else {
      map.stones.push(c.stone.id);
      for (const key of c.stone.entries) if (!map.seen.includes(key)) map.seen.push(key);
      run.worldDiscoveries.push({stoneId:c.stone.id});
    }
  }
}
