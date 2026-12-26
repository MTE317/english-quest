import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { expeditionBattleScene } from './scenery.js?v=astraea-1';

// 発見結果は最終戦の精算で保存済み。画面を再描画しても抽選しない。
export function dungeonDiscoveries(data, run) {
  if (!run.cleared || run.state !== 'cleared' || run.battle) return [];
  return (run.worldDiscoveries ?? []).flatMap(record => {
    const stone = data.worldRoutes.stones.find(s => s.id === record.stoneId);
    const node = data.worldRoutes.nodes.find(n => n.key === (stone?.entries[0] ?? record.key));
    if (!node || node.pending) return [];
    const scene = expeditionBattleScene(node.id);
    const name = stone ? stone.regionName : node.name;
    return [{name, title:stone ? `新たな地域「${name}」を発見した！` : `「${name}」を発見した！`,
      image:`art/${scene === 'grassland' ? 'map1-grassland' : scene}.webp`,
      ...(stone ? {entry:node.name} : {})}];
  });
}

export function createDungeonDiscoveries(data, run) {
  const found = dungeonDiscoveries(data, run);
  if (!found.length) return null;
  return el('div', {class:'ex-discoveries',role:'status','aria-label':'新しい発見'},
    found.map(discovery => el('section', { class:'ex-discovery' },
      el('h3', {}, discovery.title),
      el('img', {src:discovery.image,alt:`${discovery.name}の風景`,width:320,height:180}),
      discovery.entry ? el('small', {}, `入口：${discovery.entry}`) : null)));
}
