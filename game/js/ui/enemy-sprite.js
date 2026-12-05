import { el } from '../dom.js?v=skill-growth-2';

// まずは川沿いの草原の敵3種だけ。対象外・素材のない敵は今までの絵文字表示を保つ。
const grasslandSprites = new Map([
  ['slime', new URL('../../assets/enemies/slime.png', import.meta.url).href],
  ['nut_squirrel', new URL('../../assets/enemies/nut_squirrel.png', import.meta.url).href],
  ['pollen_bug', new URL('../../assets/enemies/pollen_bug.png', import.meta.url).href],
]);

export function enemySpriteUrl(dungeonId, monsterId) {
  return dungeonId === 'region1_a' ? grasslandSprites.get(monsterId) : undefined;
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
