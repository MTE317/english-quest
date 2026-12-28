// D案: 元ダンジョンの全踏破でのみ、既存の接続を独立抽選する。
// 旧比較用の方向・地形マスターは変更しない。通常プレイはこの規則だけを使う。
export function installWorldDiscovery(data) {
  const rules = data.balance.world_discovery;
  const nodes = data.worldRoutes.nodes.filter(n => !n.pending);
  const validRate = value => Number.isInteger(value) && value > 0 && value <= 100;
  if (rules?.version !== 1 || rules.mainByRegion?.length !== data.worldRoutes.stones.length
    || !validRate(rules.mainMissBonus) || !validRate(rules.explorationBonus)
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
    const baseRate = kind === 'region' || delayed ? 100
      : kind === 'main' ? rules.mainByRegion[(source.region ?? 1) - 1] : rules[kind];
    const edge = keyFor(source, exit.to);
    const misses = map.discoveryMisses?.[edge];
    const bonus = kind === 'main' && Number.isSafeInteger(misses) && misses > 0
      ? Math.min(100, misses * rules.mainMissBonus) : 0;
    const rate = Math.min(100, baseRate + bonus);
    return [{ target, stone, kind, rate, conditions, edge }];
  });
}

export function discoveryStatus(data, game, node) {
  if (!(game.cleared?.[node.id] > 0)) return '未踏破';
  const candidates = discoveryCandidates(data, game, node, {bossDefeated:true});
  if (candidates.some(c => c.conditions)) return '未発見の道あり';
  return candidates.length ? '探索条件未達成' : '探索完了';
}

// Evaluate conditions as of a successful clear; do not offer an effect
// when every eligible exit is already guaranteed or discovered.
export function hasDiscoveryBoost(data,game,source) {
  if(!data.worldDiscovery||!game.worldJourney)return false;
  const projected={...game,cleared:{...game.cleared,[source.id]:Math.max(1,game.cleared?.[source.id]??0)}};
  return discoveryCandidates(data,projected,source,{bossDefeated:true})
    .some(c=>c.conditions&&c.rate<100);
}

/** 最終戦の精算トランザクションの一部。再描画・帰還時には呼ばない。 */
export function discoverAfterClear(data, game, run, random) {
  if (!data.worldDiscovery || run.worldDiscoveryVersion !== data.worldDiscovery.version
    || !run.cleared || run.state !== 'cleared' || run.worldDiscoveries) return;
  const source = data.worldRoutes.nodes.find(n => n.id === run.dungeonId);
  if (!source) throw Error('発見元のダンジョンが不正です。');
  const map = game.worldJourney;
  run.worldDiscoveries = [];
  const boost=run.affixDesignVersion===4&&run.adventureSiteV4===source.id&&
    run.adventureEffectsV4?.some(e=>e.key==='discovery') ? data.worldDiscovery.explorationBonus : 0;
  for (const c of discoveryCandidates(data, game, source, {bossDefeated:run.bossDefeated})) {
    if (!c.conditions) continue;
    const rate=Math.min(100,c.rate+boost);
    if(rate<100&&random()>=rate/100){
      if(c.kind==='main'){
        const misses=map.discoveryMisses??={};
        const prior=misses[c.edge];
        misses[c.edge]=Math.min(10,(Number.isSafeInteger(prior)&&prior>0?prior:0)+1);
      }
      continue;
    }
    map.exits.push(c.edge);
    if (c.target) {
      map.seen.push(c.target.key);
      // Other sources leading to the newly discovered site are no longer relevant.
      for(const edge of Object.keys(map.discoveryMisses??{}))
        if(edge.endsWith(':'+c.target.key))delete map.discoveryMisses[edge];
      run.worldDiscoveries.push({key:c.target.key});
    } else {
      map.stones.push(c.stone.id);
      for (const key of c.stone.entries) if (!map.seen.includes(key)) map.seen.push(key);
      run.worldDiscoveries.push({stoneId:c.stone.id});
    }
  }
}
