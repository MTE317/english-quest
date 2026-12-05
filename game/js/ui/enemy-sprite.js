import { el } from '../dom.js?v=skill-growth-2';

// 草原・井戸・小道・旧道の通常敵。対象外・素材のない敵は今までの絵文字表示を保つ。
const sprites = new Map([
  ['slime', new URL('../../assets/enemies/slime.png?v=style-b-1', import.meta.url).href],
  ['nut_squirrel', new URL('../../assets/enemies/nut_squirrel.png?v=style-b-1', import.meta.url).href],
  ['pollen_bug', new URL('../../assets/enemies/pollen_bug.png?v=style-b-1', import.meta.url).href],
  ['snow_hare', new URL('../../assets/enemies/snow_hare.png?v=style-b-1', import.meta.url).href],
  ['cave_rat', new URL('../../assets/enemies/cave_rat.png?v=style-b-1', import.meta.url).href],
  ['cave_bat', new URL('../../assets/enemies/cave_bat.png?v=style-b-1', import.meta.url).href],
  ['m01_001', new URL('../../assets/enemies/m01_001.png?v=style-b-1', import.meta.url).href],
  ['poison_cap', new URL('../../assets/enemies/poison_cap.png?v=style-b-1', import.meta.url).href],
  ['prank_pixie', new URL('../../assets/enemies/prank_pixie.png?v=style-b-1', import.meta.url).href],
  ['mushroom_soldier', new URL('../../assets/enemies/mushroom_soldier.png?v=style-b-1', import.meta.url).href],
  ['glowmoss_sprite', new URL('../../assets/enemies/glowmoss_sprite.png?v=style-b-1', import.meta.url).href],
  ['wolf_pup', new URL('../../assets/enemies/wolf_pup.png', import.meta.url).href],
  ['goblin', new URL('../../assets/enemies/goblin.png', import.meta.url).href],
  ['m01_002', new URL('../../assets/enemies/m01_002.png', import.meta.url).href],
]);
const byDungeon = new Map([
  ['region1_a', new Set(['slime', 'nut_squirrel', 'pollen_bug', 'snow_hare'])],
  ['region1_b', new Set(['slime', 'cave_rat', 'cave_bat', 'm01_001'])],
  ['region1_c', new Set(['slime', 'nut_squirrel', 'poison_cap', 'prank_pixie', 'mushroom_soldier', 'glowmoss_sprite'])],
  ['region1_d', new Set(['wolf_pup', 'goblin', 'm01_002', 'cave_rat'])],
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
