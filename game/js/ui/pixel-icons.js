import { el } from '../dom.js?v=skill-growth-2';

// 町で使うアトラスの12種類の印とワールドマップ。名前は隣のテキストで読み上げ、絵は装飾として扱う。
const icons = ['guild', 'inn', 'temple', 'party', 'items', 'gear',
  'workshop', 'storage', 'arena', 'bank', 'catalog', 'achievements'];

export function uiIcon(name) {
  if (name === 'world-map') return el('span', {
    class: 'pixel-icon pixel-icon--world-map',
    'aria-hidden': 'true',
  });
  const index = icons.indexOf(name);
  if (index < 0) return null;
  return el('span', {
    class: `pixel-icon pixel-icon--${name}`,
    style: `--icon-x:${index % 4};--icon-y:${Math.floor(index / 4)}`,
    'aria-hidden': 'true',
  });
}

