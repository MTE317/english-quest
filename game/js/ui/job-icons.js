import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { weaponIcon } from './weapon-icons.js?v=step9-debug-cleanup-1';

// 承認済みB案。ジョブIDと個別の背景透過PNGを対応させる。
const jobIds = new Set([
  'warrior', 'knight', 'monk', 'thief', 'hunter', 'black_mage',
  'white_mage', 'bard', 'paladin', 'dark_knight', 'berserker', 'samurai',
  'gladiator', 'warrior_monk', 'ascetic', 'executioner', 'ninja', 'assassin',
  'bounty_hunter', 'dragoon', 'gunner', 'pirate', 'spellblade', 'elementalist',
  'witch', 'hexer', 'necromancer', 'onmyoji', 'shrine_maiden', 'summoner',
  'druid', 'astrologer', 'beastmaster', 'puppeteer', 'dancer', 'strategist',
  'jester', 'gambler', 'apothecary', 'alchemist', 'machinist', 'merchant',
  'cook', 'archaeologist', 'hero', 'demon_lord', 'sword_saint', 'sage',
  'saint', 'overlord',
]);
const base = new URL('../../assets/jobs/', import.meta.url);

export function jobSpriteUrl(id) {
  return jobIds.has(id) ? new URL(`${id}.png?v=job-sprites-1`, base).href : undefined;
}

/** ジョブ名が隣にある場所で使う装飾画像。未登録・読込失敗時は武器アイコン。 */
export function jobIcon(job) {
  const src = jobSpriteUrl(job?.id);
  const fallback = () => weaponIcon(job?.startWeapon || 'tome');
  if (!src) return fallback();
  const image = el('img', {
    class: 'job-icon', src, width: 48, height: 48,
    alt: '', 'aria-hidden': 'true', draggable: 'false', decoding: 'async',
    onerror: () => image.replaceWith(fallback()),
  });
  return image;
}
