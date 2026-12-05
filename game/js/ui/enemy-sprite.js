import { el } from '../dom.js?v=skill-growth-2';

// 草原・井戸の通常敵。対象外・素材のない敵は今までの絵文字表示を保つ。
const sprites = new Map([
  ['slime', new URL('../../assets/enemies/slime.png', import.meta.url).href],
  ['nut_squirrel', new URL('../../assets/enemies/nut_squirrel.png', import.meta.url).href],
  ['pollen_bug', new URL('../../assets/enemies/pollen_bug.png', import.meta.url).href],
  ['snow_hare', new URL('../../assets/enemies/snow_hare.png', import.meta.url).href],
  ['cave_rat', new URL('../../assets/enemies/cave_rat.png', import.meta.url).href],
  ['cave_bat', new URL('../../assets/enemies/cave_bat.png', import.meta.url).href],
  ['m01_001', new URL('../../assets/enemies/m01_001.png', import.meta.url).href],
]);
const byDungeon = new Map([
  ['region1_a', new Set(['slime', 'nut_squirrel', 'pollen_bug', 'snow_hare'])],
  ['region1_b', new Set(['slime', 'cave_rat', 'cave_bat', 'm01_001'])],
]);

export function enemySpriteUrl(dungeonId, monsterId) {
  return byDungeon.get(dungeonId)?.has(monsterId) ? sprites.get(monsterId) : undefined;
}

export function battleEnemyArt(dungeonId, enemy) {
  const icon = enemy.icon ?? '';
  const wrapper = el('span', { class: 'battle-enemy-icon', 'aria-hidden': 'true' });
  const src = enemySpriteUrl(dungeonId, enemy.monsterId);
  if (!src) wrapper.textContent = icon;
  else wrapper.append(el('img', {
    class: 'battle-enemy-sprite', alt: '', width: 48, height: 48, decoding: 'async',
    onerror: () => { wrapper.textContent = icon; }, src,
  }));
  return wrapper;
}
