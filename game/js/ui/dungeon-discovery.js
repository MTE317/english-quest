import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { expeditionBattleScene } from './scenery.js?v=astraea-1';

// 発見記録は方向選択時に保存され、最初の戦闘開始時に消える。
export function dungeonDiscovery(run) {
  if (run.state !== 'ready' || run.worldFrontier || run.battle) return null;
  const match = /^「(.+)」を発見した。$/.exec(run.worldEntryNotice ?? '');
  if (!match) return null;
  const scene = expeditionBattleScene(run.dungeonId);
  return {
    name: match[1],
    title: `「${match[1]}」を発見した！`,
    image: `art/${scene === 'grassland' ? 'map1-grassland' : scene}.webp`,
  };
}

export function createDungeonDiscovery(run, floorLabel) {
  const discovery = dungeonDiscovery(run);
  if (!discovery) return null;
  return el('section', { class: 'ex-discovery', role: 'status' },
    el('h2', {}, discovery.title),
    el('img', { src: discovery.image, alt: `${discovery.name}の風景`, width: 320, height: 180 }),
    floorLabel ? el('small', { class: 'muted' }, floorLabel) : null);
}
