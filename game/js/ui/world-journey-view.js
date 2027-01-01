import { siteUniqueMaterialSummary } from './unique-material-hints.js?v=level-relative-playtest-5-star1-1';
import { expeditionBattleScene } from './scenery.js?v=astraea-1';
import { hasGuildHabitat } from '../guild-habitat.js?v=loot-search-1';
import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { regionName, worldGraph, worldEntries, warpShardEntries, warpShardSeasonLabel } from '../world-journey.js?v=enemy-redesign-runtime-3';
import { discoveryStatus } from '../world-discovery.js?v=exploration-3';

function svgElement(name, attrs, text) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  if (text) element.textContent = text;
  return element;
}

export function createJourneyMap({ data, game, season, currentKey, region }) {
  const graph = worldGraph(data, game, season);
  const current = [...graph.nodes, ...graph.stones].find(p => (p.key ?? p.id) === currentKey);
  region ??= current?.region ?? 1;
  const focusId = currentKey ?? data.worldRoutes.stones.find(s => s.region === region)?.id;
  const regionNodes = data.worldRoutes.nodes.filter(n => (n.region ?? 1) === region);
  const regionKeys = new Set(regionNodes.map(n => n.key));
  const regionStones = new Set(data.worldRoutes.stones.filter(stone => (stone.region ?? 1) === region
    || regionNodes.some(n => n.exits.some(e => e.to === stone.id))).map(s => s.id));
  const stones = data.worldRoutes.stones.filter(s => regionStones.has(s.id));
  const places = [
    ...graph.nodes.filter(n => regionKeys.has(n.key)),
    ...graph.stones.filter(s => regionStones.has(s.id)).map(s => region === 2 && s.id === 'map_stone_2' ? { ...s, y: -1 }
      : region === 5 && s.id === 'map_stone_5' ? { ...s, x: 2, y: -1 }
      : region === 6 && s.id === 'map_stone_6' ? { ...s, y: 0 }
      : region === 7 && s.id === 'map_stone_7' ? { ...s, y: 0 }
      : region === 7 && s.id === 'map_stone_10' ? { ...s, x: 0 }
      : region === 8 && s.id === 'map_stone_8' ? { ...s, x: 1, y: 0 }
      : region === 8 && s.id === 'map_stone_7' ? { ...s, x: 0, y: 4 }
      : region === 11 && s.id === 'map_stone_11' ? { ...s, x: 1, y: 0 }
      : region === 11 && s.id === 'map_stone_16' ? { ...s, x: 2, y: 3 }
      : region === 12 && s.id === 'map_stone_12' ? { ...s, x: 1, y: 0 }
      : region === 12 && s.id === 'map_stone_13' ? { ...s, x: 0, y: 3 }
      : region === 13 && s.id === 'map_stone_13' ? { ...s, x: 1, y: 0 }
      : region === 13 && s.id === 'map_stone_14' ? { ...s, x: 0, y: 3 }
      : region === 14 && s.id === 'map_stone_14' ? { ...s, x: 1, y: 0 }
      : region === 14 && s.id === 'map_stone_17' ? { ...s, x: 3, y: 3 }
      : region === 15 && s.id === 'map_stone_15' ? { ...s, x: 1, y: 0 }
      : region === 15 && s.id === 'map_stone_16' ? { ...s, x: 0, y: 2 }
      : region === 16 && s.id === 'map_stone_16' ? { ...s, x: 1, y: 0 }
      : region === 16 && s.id === 'map_stone_18' ? { ...s, x: 2, y: 3 }
      : region === 17 && s.id === 'map_stone_17' ? { ...s, x: 1, y: 0 }
      : region === 18 && s.id === 'map_stone_18' ? { ...s, x: 1, y: 0 }
      : region === 19 && s.id === 'map_stone_19' ? { ...s, x: 1, y: 0 }
      : region === 20 && s.id === 'map_stone_20' ? { ...s, x: 1, y: 0 }
      : region === 10 && s.id === 'map_stone_10' ? { ...s, x: 1, y: 0 }
      : region === 10 && s.id === 'map_stone_13' ? { ...s, x: 0, y: 1 }
      : region === 9 && s.id === 'map_stone_9' ? { ...s, x: 1, y: 0 }
      : region === 9 && s.id === 'map_stone_11' ? { ...s, x: 0, y: 1 }
      : region === 6 && s.id === 'map_stone_12' ? { ...s, x: 2 } : s),
  ];
  const point = id => places.find(p => (p.key ?? p.id) === id);
  const position = p => ({ x: 100 + p.x * 190, y: 65 + (p.y + 1) * 95 });
  const edges = graph.edges.filter(e => point(e.from) && point(e.to));
  const width = data.worldRoutes.layout ? 200 + 190 * Math.max(0, ...regionNodes.map(p => p.x), ...stones.map(p => [10,12,13,14,15,16,17,18,19,20].includes(region) ? point(p.id)?.x ?? 0 : p.x)) : 790;
  const top = places.length ? Math.min(...places.map(p => position(p).y)) - 65 : 0;
  const height = Math.max(225, ...places.map(p => position(p).y + 65 - top));
  const svg = svgElement('svg', { ...(data.worldRoutes.layout ? { class: width <= 390 ? 'journey-map-compact' : region === 20 ? 'journey-map-compact journey-map-fork' : 'journey-map-expanded' } : {}), viewBox: `0 ${top} ${width} ${height}`, role: 'img', 'aria-label': data.worldDiscovery ? '発見した場所と道。金色は踏破済みの道、点線は未踏破。' : '発見した場所と道。金色は通った道、点線は未通過、赤は閉鎖中。' });
  const defs = svgElement('defs', {});
  for (const [id, color] of [['open', '#8795aa'], ['passed', '#e7bd6c'], ['closed', '#c78181']]) {
    const marker = svgElement('marker', { id: `journey-arrow-${id}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' });
    marker.append(svgElement('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: color }));
    defs.append(marker);
  }
  svg.append(defs);
  // 同じ行き先の左右出口も記録は別々に保持。図では一本にまとめる。
  const grouped = new Map();
  for (const edge of edges.filter(edge => !edge.shard)) {
    const key = `${edge.from}:${edge.to}`;
    const prev = grouped.get(key);
    grouped.set(key, prev ? { ...edge, label: prev.label + '・' + edge.label, passed: prev.passed || edge.passed } : edge);
  }
  for (const edge of grouped.values()) {
    const from = point(edge.from), to = point(edge.to);
    if (!from || !to) continue;
    const a = position(from), b = position(to);
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const dx = (b.x - a.x) / length, dy = (b.y - a.y) / length;
    const type = !edge.open ? 'closed' : edge.passed ? 'passed' : 'open';
    const line = svgElement('path', { d: `M ${a.x + dx * 30 - dy * 6} ${a.y + dy * 30 + dx * 6} L ${b.x - dx * 34 - dy * 6} ${b.y - dy * 34 + dx * 6}`,
      class: `journey-edge ${type}`, 'marker-end': `url(#journey-arrow-${type})` });
    line.append(svgElement('title', {}, `${from.name} → ${to.name}：${edge.label}${edge.reason ? '・' + edge.reason : ''}`));
    svg.append(line);
  }
  for (const place of places) {
    const id = place.key ?? place.id, p = position(place), stone = !place.key;
    const reached = stone ? graph.map.stones.includes(place.id) : graph.map.visited.includes(place.key);
    const group = svgElement('g', { class: `journey-node${stone ? ' stone' : ''}${reached ? ' visited' : ''}${id === currentKey ? ' current' : ''}` });
    if (id === focusId) group.setAttribute('data-map-focus', '');
    group.append(svgElement('rect', { x: p.x - 82, y: p.y - 28, width: 164, height: 56, rx: stone ? 15 : 5 }));
    group.append(svgElement('text', { x: p.x, y: p.y - 4, 'text-anchor': 'middle' }, place.name));
    group.append(svgElement('text', { x: p.x, y: p.y + 16, class: 'journey-sub', 'text-anchor': 'middle' }, place.pending ? '未公開' : place.unknown ? '未踏の地' : stone
      ? reached ? 'ワープ解放済み' : '未到達'
      : id === currentKey ? '現在地' : data.worldDiscovery ? (game.cleared?.[place.id] > 0 ? '踏破済み' : '未踏破') : (graph.map.shards ?? []).includes(id) ? '到達済み・欠片あり' : reached ? '到達済み' : '未到達'));
    svg.append(group);
  }
  const routes = edges.map(edge => el('li', {}, `${point(edge.from)?.name} → ${point(edge.to)?.name}（${edge.label}・${!edge.open ? edge.reason : edge.passed ? (data.worldDiscovery ? '踏破済み' : '通過済み') : (data.worldDiscovery ? '未踏破' : '未通過')}）`));
  return el('section', { class: 'panel journey-map' },
    el('h3', {}, `${regionName(data, region)}の地図`), el('p', { class: 'muted small' }, data.worldDiscovery ? '金色：踏破済み ／ 点線：未踏破' : '金色：通った道 ／ 点線：未通過 ／ 赤：閉鎖中'),
    el('div', { class: 'journey-map-scroll', tabindex: '0', 'aria-label': '地図を左右にスクロール' }, svg),
    el('details', {}, el('summary', {}, '発見した道を一覧で見る'), el('ul', { class: 'journey-route-list' }, routes)));
}

// 閉じた details の幅は測れないため、初めて開いた時点で入口か現在地を表示する。
export function journeyMapDetails(options, className) {
  const map = createJourneyMap(options);
  let positioned = false;
  return el('details', { class: className, ontoggle(event) {
    if (positioned || !event.currentTarget.open) return;
    const panel = map.querySelector('.journey-map-scroll');
    const focus = map.querySelector('[data-map-focus]');
    if (!focus || !panel.clientWidth) return;
    positioned = true;
    const box = focus.getBoundingClientRect(), viewport = panel.getBoundingClientRect();
    if (box.left < viewport.left || box.right > viewport.right) {
      panel.scrollLeft += (box.left + box.right - viewport.left - viewport.right) / 2;
    }
  } }, el('summary', {}, '探索の地図を見る'), map);
}

export function createJourneyDeparture({ data, game, season, selectedStone, selectedDungeon, onStone, onDungeon }) {
  const stones = data.worldRoutes.stones.filter(stone => game.worldJourney.stones.includes(stone.id));
  const entries = worldEntries(data, game, selectedStone);
  const region = stones.find(stone => stone.id === selectedStone)?.region;
  const shardEntries = warpShardEntries(data, game, { stoneId: selectedStone, includeOutOfSeason: true });
  const usable = new Set(entries.map(node => node.key));
  const destinations = [...entries, ...shardEntries.filter(node => !usable.has(node.key))];
  const selectedPaths = new Set(game.worldJourney.paths ?? []);
  const discoveredExits = new Set(game.worldJourney.exits ?? []);
  const directions = [['left', '左'], ['forward', '中央'], ['right', '右']];
  const destinationButtons = () => el('div', { class: 'atlas-destinations', role: 'group', 'aria-label': '発見済みのダンジョン' }, destinations.map(node => {
    const season = warpShardSeasonLabel(data, node);
    const closed = !usable.has(node.key);
    const scene = expeditionBattleScene(node.id);
    const paths = directions.map(([direction, label]) => {
      const key = `${node.key}:${direction}`;
      // 旧仕様で町に戻った道は、通過記録ではなく調査記録だけが残る。
      const returnedToTown = data.worldRoutes.layout === 'map1' && discoveredExits.has(key)
        && !node.exits.some(exit => exit.direction === direction && exit.to !== null);
      return { label, chosen: selectedPaths.has(key) || returnedToTown };
    });
    const pathStatusId = `journey-path-status-${node.key}`;
    return el('button', {
      type: 'button', class: 'atlas-destination', disabled: closed, 'aria-pressed': String(selectedDungeon === node.id),
      'aria-describedby': pathStatusId,
      style: `--landscape:url("../art/${scene === 'grassland' ? 'map1-grassland' : scene}.webp")`,
      onclick: () => onDungeon(node.id),
    }, el('strong', {}, node.name),
    hasGuildHabitat(game, node.id)
      ? el('small', { class: 'ex-rank' }, '★' + node.rank, node.battles ? `　${node.battles}戦` : null)
      : null,
    data.worldDiscovery ? el('span', {class:'journey-destination-statuses'},
      el('span', {id:pathStatusId,class:'journey-discovery-status'}, discoveryStatus(data,game,node)),
      siteUniqueMaterialSummary(data,game,node.id)) : [el('span', { class: 'journey-paths', 'aria-hidden': 'true' },
      paths.map(({ label, chosen }) => el('span', { class: `journey-path${chosen ? ' is-chosen' : ''}` },
        chosen ? `✓${label}` : label))),
    el('span', { id: pathStatusId, hidden: true },
      paths.map(({ label, chosen }) => `${label}の道は${chosen ? '選択済み' : '未選択'}`).join('、')),
      siteUniqueMaterialSummary(data,game,node.id)],
    season || closed ? el('span', {}, `${season}${closed ? '（季節外）' : ''}`) : null);
  }));
  return el('section', { class: 'journey-departure' },
    el('label', { class: 'ex-box ex-lesson' }, '冒険する地域', el('select', { class: 'select', 'aria-label': '冒険する地域',
      onchange: event => onStone(event.target.value),
    }, stones.map(stone => el('option', { value: stone.id, selected: stone.id === selectedStone },
      stone.regionName ?? stone.name)))),
    el('h2', { class: 'chapter-title' }, regionName(data, region)),
    selectedStone !== data.worldRoutes.startStone
      ? el('p', { class: 'muted' }, `${stones.find(s => s.id === selectedStone)?.name}へワープして出発する。`) : null,
    destinations.length ? destinationButtons()
      : el('p', { class: 'panel', role: 'status' }, 'この地域の続きは準備中です。ワープの解放記録は保存されています。'),
    (!region || region === 1 || data.worldRoutes.nodes.some(n => n.region === region && !n.pending))
      ? journeyMapDetails({ data, game, season, region }) : null);
}
