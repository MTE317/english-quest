import { fixedBossIds } from './world-fixed-bosses.js';
import {enemyActionDataForRun} from './enemy-action-order.js';
import {encounterStatsForRun} from './encounter-stat-preview.js?v=enemy-redesign-runtime-3';

function validBossGroup(data, node, battle) {
  const bosses = fixedBossIds(battle);
  if (bosses.length === 1) {
    return battle.enemies.slice(1).every(id => data.monsters.has(id) && !data.monsters.get(id).isBoss);
  }
  return battle === node.fixedBattles[node.battles] && battle.boss === node.bossId
    && bosses.length === battle.enemies.length
    && bosses.every((id, i) => id === battle.enemies[i] && data.monsters.get(id)?.role === 'boss');
}

// 世界の接続と永続の地図記録。教材のstoneIdとは別に扱う。
export const DIRECTIONS = Object.freeze({ left: '左', forward: '直進', right: '右' });

export function regionName(data, region) {
  return data.worldRoutes?.regions?.[region]?.name ?? '冒険の地';
}

export function stoneArrival(stone, discovered) {
  return discovered && stone.regionName
    ? `新たな地域「${stone.regionName}」を発見した！${stone.name}へのワープを解放した。`
    : `${stone.name}に到着した。${discovered ? 'ワープを解放した。' : ''}`;
}

// 改名前に転移石で保存した遠征でも、現在の地名で案内する。
export function frontierNotice(stone, notice) {
  if (!notice || notice.includes('ワールドストーン')) {
    return stoneArrival(stone, Boolean(notice?.includes('発見')));
  }
  return notice;
}

export function worldNode(data, id) {
  return data.worldRoutes?.nodes.find(node => node.id === id || node.key === id);
}

/** 旧地図の進行を誤って現行地図に変換せず、正本に手を加える前に拒否する。 */
export function assertCurrentWorldProgress(data, game, run) {
  if (!data.currentWorldOnly) return;
  if (data.worldDiscovery) {
    for (const map of [game?.worldJourney, run?.snapshot?.worldJourney]) {
      if (map && map.discoveryVersion !== data.worldDiscovery.version)
        throw Error('現行v5の新しい探索方式に対応していないセーブです。セーブ管理から初期化してください。');
    }
    if (run?.worldVersion && run.worldDiscoveryVersion !== data.worldDiscovery.version)
      throw Error('旧探索方式の遠征です。セーブ管理から初期化してください。');
  }
  if (run?.training) throw Error('この育成遠征は廃止された旧戦闘仕様です。');
  for (const map of [game?.worldJourney, run?.snapshot?.worldJourney]) {
    if (map && (map.version !== data.worldRoutes.version || map.layout !== data.worldRoutes.layout)) {
      throw Error('この地図記録は現行ワールドマップに対応していません。');
    }
  }
  if (data.currentBattleOnly && run?.worldVersion === 2 && run.worldLayout &&
      run.worldEncounterRevision !== data.worldRoutes.encounterRevision) {
    throw Error('この遠征はv5公開前の旧敵編成、または未対応の敵編成です。');
  }
  if (run?.worldVersion === 1 || (run?.worldVersion === 2 && !run.worldLayout)) {
    throw Error('この遠征は廃止されたワールドマップの進行です。');
  }
}

/** 旧遠征の定義は帰還まで固定し、帰還後のみ新しい地図を使う。 */
export function worldDataForRun(data, run) {
  assertCurrentWorldProgress(data, null, run);
  if (data.currentBattleOnly) return enemyActionDataForRun(encounterStatsForRun(data,run),run);
  if(run?.worldLayout==='map1' && data.previousEnemyRedesignWorld && run.worldEncounterRevision!==data.worldRoutes.encounterRevision) {
    const previous=data.previousEnemyRedesignWorld;
    return worldDataForRun(data.encounterStatPreview
      ? {...previous,encounterStatPreview:data.encounterStatPreview}
      : previous,run);
  }
  if (run?.worldLayout === 'map1' && !run.worldEncounterRevision && data.previousMap1Encounter) {
    return enemyActionDataForRun(encounterStatsForRun({ ...data, ...data.previousMap1Encounter },run),run);
  }
  const config = run?.worldVersion === 1 ? data.legacyWorldRoutes
    : run?.worldVersion === 2 && !run.worldLayout ? data.previousWorldRoutes : null;
  return enemyActionDataForRun(encounterStatsForRun(config && data.worldRoutes !== config ? { ...data, worldRoutes: config } : data,run),run);
}

export function installWorldData(data, config, {append = false} = {}) {
  if (!config) return data;
  if (config.regions) {
    config = { ...config, stones: config.stones.map(stone => {
      const region = config.regions[stone.region];
      if (!region?.name || !region.stone) throw Error('地域名または転移石名が未設定です');
      return { ...stone, name: region.stone, regionName: region.name };
    }) };
  }
  const previousNodes = append ? data.worldRoutes.nodes : [];
  data.worldRoutes = config;
  for (const material of config.bountyMaterials ?? []) {
    if (data.materials.has(material.id) || data.monsters.get(material.sourceMonster)?.role!=='bounty') {
      throw new Error(`賞金首の固有素材が不正です：${material.id}`);
    }
    data.materials.set(material.id, material);
  }
  const redesigned = config.version === 2;
  if (redesigned) config.nodes = config.nodes.map(node => {
    if (node.pending) return { ...node, pool: [] };
    const sections = node.sections;
    if (!Array.isArray(sections)
      || (!sections.length && (!node.bossId || node.fixedBattles?.[node.battles]?.boss !== node.bossId))
      || sections.some(section => !Number.isInteger(section.battles) || section.battles < 1)
      || sections.reduce((sum, section) => sum + section.battles, Object.keys(node.fixedBattles ?? (node.bossId ? {final:true} : {})).length) !== node.battles) {
      throw new Error(`世界地図の区画設定が不正です：${node.key}`);
    }
    const habitat = node.fixedBattles && [...new Set([
      ...sections.flatMap(section => section.pool),
      ...Object.values(node.fixedBattles).flatMap(fixed => fixed.enemies),
      ...(node.bounties ?? []).map(bounty => bounty.id),
    ])].map(id => {
      const mon = data.monsters.get(id);
      if (!mon) throw new Error(`生息個体のIDが不正です：${id}`);
      // 旧通常敵の空欄は通年。編成に採用した個体だけを生息情報へ載せる。
      return {id,season:mon.season || 'all'};
    });
    return { ...node, ...(habitat ? { habitat } : {}), pool: [...new Set(sections.flatMap(section => section.pool))],
      counts: sections[0]?.counts };
  });
  if (append) config.nodes = [...previousNodes, ...config.nodes];
  const keys = new Set(config.nodes.map(node => node.key));
  const stones = new Set(config.stones.map(stone => stone.id));
  if (config.seasonalWeightMultiplier != null && (!Number.isFinite(config.seasonalWeightMultiplier) || config.seasonalWeightMultiplier < 1)) throw new Error('季節の出現倍率が不正です');
  if (config.maxHealersPerBattle != null && (!Number.isInteger(config.maxHealersPerBattle) || config.maxHealersPerBattle < 1)) throw new Error('回復役の上限が不正です');
  if (keys.size !== config.nodes.length || stones.size !== config.stones.length || !stones.has(config.startStone)) throw new Error('世界地図のIDが不正です');
  for (const stone of config.stones) if (stone.entries.some(key => !keys.has(key))) throw new Error('地域の入口が不正です');
  for (const node of config.nodes.slice(previousNodes.length)) {
    if (node.exits.some(e => !DIRECTIONS[e.direction] || (!keys.has(e.to) && !stones.has(e.to)))
      || new Set(node.exits.map(e => e.direction)).size !== node.exits.length) throw new Error(`世界地図の接続が不正です：${node.key}`);
    if (node.pending) continue;
    if (node.exits.some(exit => exit.requiresFinalBoss && (!node.bossId || node.fixedBattles?.[node.battles]?.boss !== node.bossId))) {
      throw new Error(`地域出口に最終ボスがいません：${node.key}`);
    }
    const source = data.worldSourceTemplates?.dungeons.get(node.source) ?? data.dungeons.get(node.source);
    if (!source || data.dungeons.has(node.id) || !Number.isInteger(node.battles) || node.battles < 1
      || (node.sections?.length !== 0 && !node.pool.length) || node.pool.some(id => !data.monsters.has(id)) || (node.bossId && !data.monsters.has(node.bossId))
      || (redesigned ? (node.battles > 10 || node.exits.length > 3) : node.exits.length !== 3)
      || new Set(node.exits.map(e => e.direction)).size !== node.exits.length
      || node.exits.some(e => !DIRECTIONS[e.direction] || (!keys.has(e.to) && !stones.has(e.to)))) throw new Error(`世界地図の設定が不正です：${node.key}`);
    for (const scale of [node.combatScale, node.bossCombatScale]) {
      if (scale != null && (![scale.hp, scale.power].every(value => Number.isFinite(value) && value > 0)
        || !redesigned)) throw new Error(`世界地図の戦闘倍率が不正です：${node.key}`);
    }
    for (const encounter of node.sections ?? [node]) {
      if (!encounter.pool.length || new Set(encounter.pool).size !== encounter.pool.length
        || encounter.pool.some(id => !data.monsters.has(id) || data.monsters.get(id).isBoss)
        || !Array.isArray(encounter.counts) || encounter.counts.length !== 2
        || encounter.counts.some(n => !Number.isInteger(n) || n < 1 || n > (encounter.formation && ['world-enemy-v2','world-enemy-v3','world-enemy-v4'].includes(config.encounterRevision)?8:5))
        || encounter.counts[0] > encounter.counts[1]
        || (encounter.maxCountLevel != null && (!Number.isInteger(encounter.maxCountLevel) || encounter.maxCountLevel < 1))
        || (encounter.weights && (Object.keys(encounter.weights).length !== encounter.pool.length
          || encounter.pool.some(id => !Number.isFinite(encounter.weights[id]) || encounter.weights[id] <= 0)))
        || (encounter.soloMonsters ?? []).some(id => !encounter.pool.includes(id))
        || ['spring','summer','autumn','winter'].some(season => !encounter.pool.some(id => ['all',season].includes(data.monsters.get(id).season)))) {
        throw new Error(`世界地図の出現設定が不正です：${node.key}`);
      }
    }
    data.dungeons.set(node.id, { ...source, id: node.id, name: node.name, rank: node.rank, ...(data.seasonCalendarRetired ? {} : {days: config.expeditionDays}),
      floors: node.battles, returnPointFloor: 0, bossId: node.bossId, worldKey: node.key, character: '',
      enemyMul: source.enemyMul, incomeMul: source.incomeMul });
    data.dropTables.set(node.id, { ...(data.worldSourceTemplates?.dropTables.get(node.source) ?? data.dropTables.get(node.source)), dungeonId: node.id });
    const sections = node.sections?.flatMap(section => Array(section.battles).fill(section));
    if (node.fixedBattles) {
      const expected = Array.from({length:node.battles},(_,i)=>i+1);
      const authored = [...node.sections.flatMap(s=>s.floorNumbers),...Object.keys(node.fixedBattles).map(Number)].sort((a,b)=>a-b);
      if (expected.some((f,i)=>f!==authored[i]) || expected.length!==authored.length
        || Object.values(node.fixedBattles).some(b=>!data.monsters.get(b.boss)?.isBoss || b.enemies[0]!==b.boss
          || b.enemies.length>5 || b.displayOrder?.length!==b.enemies.length
          || new Set(b.displayOrder).size!==b.enemies.length || b.displayOrder.some(id=>!b.enemies.includes(id))
          || b.displayOrder[Math.floor((b.enemies.length-1)/2)]!==b.boss
          || !validBossGroup(data, node, b))
        || node.bounties.some(b=>data.monsters.get(b.id)?.role!=='bounty'
          || b.floors.some(f=>!expected.includes(f)||node.fixedBattles[f]))) throw new Error(`戦闘番号の設定が不正です：${node.key}`);
    }
    for (const id of [...node.pool, node.bossId, ...Object.values(node.fixedBattles ?? {}).flatMap(fixedBossIds)].filter(Boolean)) {
      const monster = data.monsters.get(id);
      monster.dungeons = [...new Set([...monster.dungeons, node.id])];
    }
    for (let floor = 1; floor <= node.battles; floor++) {
      const section = node.fixedBattles ? node.sections.find(s=>s.floorNumbers.includes(floor)) : sections?.[floor - 1];
      const fixed = node.fixedBattles?.[floor];
      const counts = section?.counts ?? node.counts;
      const boss = node.fixedBattles ? Boolean(fixed) : Boolean(node.bossId) && floor === node.battles;
      const combatScale = boss ? node.bossCombatScale : node.combatScale;
      data.dungeonFloors.push({
        dungeonId: node.id, floor, enemyLevel: node.level, battles: 1,
        enemiesPerBattle: fixed ? fixed.enemies.length : section?.formation
          ? Object.entries(section.formation.counts).reduce((mean,[count,weight])=>mean+Number(count)*weight/100,0)
          : (counts[0] + counts[1]) / 2,
        lastBattleIsBoss: boss, returnPointAfter: false, bossEscorts: fixed ? fixed.enemies.length - fixedBossIds(fixed).length : 0,
        ...(fixed ? { worldFixedEncounter: structuredClone(fixed) } : {}),
        ...(section ? { worldEncounter: structuredClone(section) } : {}),
        ...(combatScale ? { worldCombatScale: structuredClone(combatScale) } : {}),
      });
    }
  }
  return data;
}

function migrateRegion1(data, game) {
  const cfg = data.worldRoutes;
  const old = game.worldJourney;
  if (old && old.version !== 2) {
    const mappings = cfg.legacyMigration ?? {};
    const next = key => Object.hasOwn(mappings.nodes ?? {}, key) ? mappings.nodes[key] : undefined;
    const stone = key => Object.hasOwn(mappings.stones ?? {}, key) ? mappings.stones[key] : undefined;
    const visited = (old.visited ?? []).map(next).filter(Boolean);
    const map = { version: 2, stones: (old.stones ?? []).map(stone).filter(Boolean), seen: [...visited], visited,
      exits: [], paths: [], shards: [], legacy: structuredClone(old) };
    // 旧地図の同じ文字は別地点にも使う。対応表にあり、向きと行き先も一致する道だけを移す。
    for (const node of data.legacyWorldRoutes?.nodes ?? []) {
      const newNode = next(node.key) && worldNode(data, next(node.key));
      if (!newNode) continue;
      const oldCount = game.cleared?.[node.id];
      if (Number.isInteger(oldCount) && oldCount > 0) game.cleared[newNode.id] = Math.max(game.cleared[newNode.id] ?? 0, oldCount);
      if (game.guildRecords?.clears?.includes(node.key) && !game.guildRecords.clears.includes(newNode.id)) {
        game.guildRecords.clears.push(newNode.id);
      }
      for (const exit of node.exits) {
        const target = next(exit.to) ?? stone(exit.to);
        if (!target || !newNode.exits.some(e => e.direction === exit.direction && e.to === target)) continue;
        const oldId = `${node.key}:${exit.direction}`, newId = `${newNode.key}:${exit.direction}`;
        if ((old.exits ?? []).includes(oldId)) {
          map.exits.push(newId);
          if (worldNode(data, target)) map.seen.push(target);
        }
        if ((old.paths ?? []).includes(oldId)) map.paths.push(newId);
      }
    }
    game.worldJourney = map;
  }
  // 羽を廃止していた7地点版に移行する場合だけ、旧所持分を精算する。
  if (!cfg.layout && !game.returnFeatherRetired) {
    game.items ??= {};
    const owned = game.items.return_feather;
    const count = Number.isSafeInteger(owned) && owned > 0 ? owned : 0;
    if (count) {
      const gold = count * (data.items.get('return_feather')?.price ?? 0);
      game.gold = (game.gold ?? 0) + gold;
      game.notices ??= [];
      game.notices.push(`帰還の羽 ${count}個を ${gold} G に換算しました。`);
    }
    delete game.items.return_feather;
    game.returnFeatherRetired = true;
  }
}

export function ensureWorldJourney(data, game) {
  if (!data.worldRoutes) return null;
  const layout = data.worldRoutes.layout;
  if (data.worldDiscovery) {
    assertCurrentWorldProgress(data, game, null);
    const map = game.worldJourney ??= {
      version:data.worldRoutes.version, layout, discoveryVersion:data.worldDiscovery.version,
      stones:[data.worldRoutes.startStone], seen:[], visited:[], exits:[], paths:[],
    };
    for (const stone of data.worldRoutes.stones.filter(s => map.stones.includes(s.id))) {
      for (const key of stone.entries) if (!map.seen.includes(key)) map.seen.push(key);
    }
    return map;
  }
  if (data.currentWorldOnly && game.worldJourney) {
    const map = game.worldJourney;
    assertCurrentWorldProgress(data, game, null);
    // 旧地図の移行履歴のみ破棄する。現行の発見・踏破・道・ストーンはそのまま。
    delete map.previous;
    delete map.legacy;
  }
  if (!data.currentWorldOnly && layout === 'map1' && game.worldJourney && !game.worldJourney.layout) {
    // 7地点版の記録を保存し、変更した道・ストーンへ誤って対応付けない。
    game.worldJourney = { version: 2, layout, stones: [], seen: [], visited: [], exits: [], paths: [],
      previous: game.worldJourney };
    // 同じ地点を再訪しても名声の初回報酬は重複させない。中ボス追加の井戸は別扱い。
    const firstClears = game.guildRecords?.clears;
    for (const [before, after] of Object.entries({
      region1_a: 'map1_grassland', region1_c: 'map1_woods', region1_d: 'map1_old_road', region1_f: 'map1_hill',
    })) {
      if (firstClears?.includes(before) && !firstClears.includes(after)) firstClears.push(after);
    }
  }
  if (!data.currentWorldOnly && data.worldRoutes.version === 2) migrateRegion1(data, game);
  if (!game.worldJourney) {
    game.worldJourney = { version: data.worldRoutes.version, ...(layout ? { layout } : {}), stones: [data.worldRoutes.startStone], seen: [], visited: [], exits: [], paths: [] };
    // 旧ランクを使用する比較用 fixture に限る。公開版では依頼・掲示を生成しない。
    if (data.ranks?.length) {
      // 旧地域の依頼は行き先ごとに新しい候補へ対応付け、受注料と進捗を維持する。
      const archived = [];
      for (const quest of game.quests ?? []) {
        const old = quest.dungeonId;
        if (worldNode(data, old) || (!old && quest.type === 'gather')) continue;
        // 達成済みの契約は旧行き先のまま報告できる。
        if (quest.type !== 'gather' && quest.progress >= quest.count) continue;
        const matches = n => quest.targetMode === 'dungeon' ? n.source === old
          : quest.type === 'boss' ? n.bossId === quest.target
          : quest.type === 'bounty' ? false
          : quest.type === 'gather' ? n.pool.some(id => quest.materialIds?.includes(data.monsters.get(id)?.materialCommon))
          : n.pool.includes(quest.target);
        const published = data.worldRoutes.nodes.filter(n => !n.pending);
        const node = published.find(n => n.source === old && matches(n)) ?? published.find(matches);
        if (node) {
          quest.dungeonId = node.id;
          quest.destinationIds = [node.id];
          if (quest.targetMode === 'dungeon') { quest.target = node.id; quest.targetIds = [...node.pool]; }
        } else {
          archived.push(quest);
          game.gold += Math.max(0, Number(quest.depositPaid) || 0);
        }
      }
      if (archived.length) {
        game.worldJourney.archivedQuests = structuredClone(archived);
        game.quests = game.quests.filter(q => !archived.includes(q));
        game.notices ??= [];
        game.notices.push(`地図の更新に伴い、行き先を移せない依頼${archived.length}件を終了しました。預かり済みの保証金は全額返還し、契約記録は保存しました。`);
      }
      // 未受注の旧掲示を更新する。
      game.board = null;
      delete game.specialQuest;
    }
  }
  const map = game.worldJourney;
  for (const key of ['stones', 'seen', 'visited', 'exits', 'paths', 'shards']) map[key] = [...new Set(map[key] ?? [])];
  if (!map.stones.includes(data.worldRoutes.startStone)) map.stones.push(data.worldRoutes.startStone);
  for (const stone of data.worldRoutes.stones.filter(s => map.stones.includes(s.id))) {
    for (const key of stone.entries) if (!map.seen.includes(key)) map.seen.push(key);
  }
  return map;
}

export function worldEntries(data, game, stoneId = data.worldRoutes?.startStone, { includeWarps = true } = {}) {
  if (!game.worldJourney?.stones.includes(stoneId)) return [];
  if (data.worldDiscovery) {
    const stone = data.worldRoutes.stones.find(s => s.id === stoneId);
    if (!stone) return [];
    return data.worldRoutes.nodes.filter(n => !n.pending && (n.region ?? 1) === stone.region
      && (stone.entries.includes(n.key) || (includeWarps && game.worldJourney.seen.includes(n.key))));
  }
  const season = !data.seasonCalendarRetired && data.worldRoutes.version === 2
    ? currentSeasonId(data, { day: (game.day ?? 1) + data.worldRoutes.expeditionDays }) : null;
  const entries = (data.worldRoutes.stones.find(s => s.id === stoneId)?.entries ?? []).map(key => worldNode(data, key))
    .filter(n => n && !n.pending && (data.worldRoutes.version !== 2 || !n.seasons?.length || n.seasons.includes(season)));
  if (!includeWarps) return entries;
  return [...entries, ...warpShardEntries(data, game, { stoneId }).filter(n => !entries.includes(n))];
}

/** 今日の季節（town.js の calendarOf と同じ計算。循環 import を避けるためここで持つ）。 */
export function currentSeasonId(data, game) {
  if (data.seasonCalendarRetired) return undefined;
  const dpm = data.balance?.calendar?.days_per_month ?? 30;
  const seasons = data.seasons ?? [];
  return seasons.length ? seasons[Math.floor(((game.day ?? 1) - 1) / dpm) % seasons.length]?.id : undefined;
}

/** 現行地図では実入場済みの地点へ、その地域の解放済みストーンから直接出発できる。
 *  旧地図の欠片と季節制限は従来の始まりのストーンで扱う。 */
export function warpShardEntries(data, game, { includeOutOfSeason = false, stoneId = data.worldRoutes.startStone } = {}) {
  if (data.worldDiscovery) return []; // 発見済み地点はworldEntriesから直接出発
  const routes = data.worldRoutes;
  const redesigned = routes.version === 2;
  const stone = routes.stones.find(s => s.id === stoneId);
  const regional = routes.layout === 'map1';
  if (!stone || !game.worldJourney?.stones.includes(stoneId) || (!regional && stoneId !== routes.startStone)) return [];
  const entryKeys = new Set(stone.entries);
  const shards = (redesigned ? game.worldJourney?.visited : game.worldJourney?.shards) ?? [];
  const season = currentSeasonId(data, redesigned
    ? { day: (game.day ?? 1) + data.worldRoutes.expeditionDays } : game);
  const restrictions = n => redesigned ? n.seasons : n.warpShardSeasons;
  return routes.nodes.filter(n => !n.pending && (!regional || (n.region ?? 1) === (stone.region ?? 1))
    && (redesigned ? !entryKeys.has(n.key) : n.warpShard) && shards.includes(n.key)
    && (includeOutOfSeason || !restrictions(n)?.length || restrictions(n).includes(season)));
}

/** 季節限定の欠片の表示名（「春のみ」）。 */
export function warpShardSeasonLabel(data, node) {
  const names = ((data.worldRoutes.version === 2 ? node.seasons : node.warpShardSeasons) ?? []).map(id => data.seasons?.find(s => s.id === id)?.name ?? id);
  return names.length ? `${names.join('・')}のみ` : '';
}

/** 欠片の地点を踏破したら、欠片を手に入れる（地図の記録と一緒に全滅で巻き戻る）。 */
export function gainWarpShard(data, game, run) {
  if (data.worldDiscovery) return false;
  const node = worldNode(data, run.dungeonId);
  if (!node?.warpShard) return false;
  const map = ensureWorldJourney(data, game);
  map.shards ??= [];
  if (map.shards.includes(node.key)) return false;
  map.shards.push(node.key);
  return true;
}

export function knownWorldDungeons(data, game) {
  return (game.worldJourney?.seen ?? []).map(key => worldNode(data, key)).filter(n => n && !n.pending).map(n => data.dungeons.get(n.id)).filter(Boolean);
}

export function worldDestinationInfo(data, node) {
  return node.pending ? '未公開' : data.seasonCalendarRetired ? '' : `${data.worldRoutes.expeditionDays}日`;
}

export function exitChoices(data, game, run, season) {
  const node = worldNode(data, run.dungeonId);
  if (!node) return [];
  const exits = data.worldRoutes.layout === 'map1'
    ? Object.keys(DIRECTIONS).map(direction => node.exits.find(exit => exit.direction === direction) ?? { direction, to: null })
    : node.exits;
  return exits.map(exit => {
    const target = worldNode(data, exit.to) ?? data.worldRoutes.stones.find(s => s.id === exit.to);
    const clears = id => (game.cleared?.[worldNode(data, id)?.id ?? id] ?? 0) + (run.worldClears?.[worldNode(data, id)?.id ?? id] ?? 0) > 0;
    const seasonSets = [exit.seasons, target?.seasons].filter(list => list?.length);
    const seasonal = seasonSets.every(list => list.includes(season));
    const seasonLabel = seasonSets.length ? seasonSets[0].filter(id => seasonSets.every(list => list.includes(id)))
      .map(id => data.seasons.find(s => s.id === id)?.name ?? id).join('・') : '';
    // クエストは廃止したので、クエスト達成を条件にする道はない（exit.quests は使わない）。
    const conditions = (exit.clears ?? []).every(clears) && (exit.flags ?? []).every(flag => game.worldFlags?.[flag] === true);
    const pending = Boolean(node.pending || target?.pending);
    const needsBoss = exit.requiresFinalBoss && run.bossDefeated !== true;
    return { ...exit, target, town: exit.to === null, label: DIRECTIONS[exit.direction], seasonLabel, open: seasonal && conditions && !pending && !needsBoss,
      reason: pending ? '未公開' : needsBoss ? '最終ボス撃破が必要' : !seasonal ? `${seasonLabel}のみ・閉鎖中` : !conditions ? '条件未達成' : '' };
  });
}

export function revealWorldExits(data, game, run) {
  if (data.worldDiscovery) throw Error('現行の発見は踏破精算時のみ行います。');
  const node = worldNode(data, run.dungeonId);
  const map = ensureWorldJourney(data, game);
  for (const exit of node.exits) {
    const id = `${node.key}:${exit.direction}`;
    if (!map.exits.includes(id)) map.exits.push(id);
    if (worldNode(data, exit.to) && !map.seen.includes(exit.to)) map.seen.push(exit.to);
  }
}

export function worldGraph(data, game, season) {
  const map = ensureWorldJourney(data, game);
  if (data.worldDiscovery) {
    const nodes = data.worldRoutes.nodes.filter(n => !n.pending && map.seen.includes(n.key));
    const stones = data.worldRoutes.stones.filter(s => map.stones.includes(s.id));
    const edges = stones.flatMap(s => s.entries.map(key => ({
      id:`${s.id}:${key}`, from:s.id, to:key, label:'入口', open:true, passed:(game.cleared?.[worldNode(data,key)?.id] ?? 0) > 0,
    })));
    for (const node of nodes) for (const exit of node.exits) {
      const id = `${node.key}:${exit.to}`;
      if (!map.exits.includes(id)) continue;
      const target = nodes.find(n => n.key === exit.to);
      if (target || stones.some(s => s.id === exit.to)) edges.push({
        id, from:node.key, to:exit.to, label:'発見済み', open:true,
        passed:target ? (game.cleared?.[target.id] ?? 0) > 0 : true,
      });
    }
    return {nodes, stones, edges, map};
  }
  const visibleStones = new Set(map.stones);
  const edges = [];
  const start = data.worldRoutes.startStone;
  // 旧セーブでは別地域への到達ワープも始まりのストーンからの通過として記録されていた。
  const passedFromStone = (stoneId, key) => map.paths.includes(`${stoneId}:${key}`)
    || (data.worldRoutes.layout === 'map1' && map.paths.includes(`${start}:${key}`));
  for (const stone of data.worldRoutes.stones.filter(s => map.stones.includes(s.id))) {
    for (const key of stone.entries) edges.push({ id: `${stone.id}:${key}`, from: stone.id, to: key, open: true, passed: passedFromStone(stone.id, key), label: '入口' });
    const availableWarps = new Set(warpShardEntries(data, game, { stoneId: stone.id }).map(n => n.key));
    for (const node of warpShardEntries(data, game, { stoneId: stone.id, includeOutOfSeason: true })) {
      const id = `${stone.id}:${node.key}`;
      if (edges.some(edge => edge.id === id)) continue;
      edges.push({ id, reason: !availableWarps.has(node.key) ? '季節外' : '', from: stone.id, to: node.key, open: availableWarps.has(node.key), passed: passedFromStone(stone.id, node.key), label: data.worldRoutes.version === 2 ? '到達ワープ' : '転移石の欠片', shard: true });
    }
  }
  for (const node of data.worldRoutes.nodes) {
    for (const exit of exitChoices(data, game, { dungeonId: node.id, bossDefeated: (game.cleared?.[node.id] ?? 0) > 0 }, season)) {
      const id = `${node.key}:${exit.direction}`;
      if (!map.exits.includes(id) || exit.town) continue;
      if (!worldNode(data, exit.to)) visibleStones.add(exit.to);
      edges.push({ id, from: node.key, to: exit.to, label: exit.label, open: exit.open, passed: map.paths.includes(id), reason: exit.reason });
    }
  }
  // 地図に名前を出すのは、訪れた場所と、解放済み転移石の入口だけ。
  // 見つけた道の先でまだ訪れていない場所は「？？？」として位置だけ示す。
  const entryKeys = new Set(data.worldRoutes.stones.filter(s => map.stones.includes(s.id)).flatMap(s => s.entries));
  const named = n => map.visited.includes(n.key) || entryKeys.has(n.key);
  const targets = new Set(edges.map(edge => edge.to));
  const nodes = data.worldRoutes.nodes.filter(n => named(n) || targets.has(n.key))
    .map(n => named(n) ? n : { ...n, name: '？？？', unknown: true });
  const stones = data.worldRoutes.stones.filter(s => visibleStones.has(s.id))
    .map(s => map.stones.includes(s.id) ? s : { ...s, name: '？？？', unknown: true });
  return { nodes, stones, edges, map };
}
