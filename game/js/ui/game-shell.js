import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { uiIcon } from './pixel-icons.js?v=step9-debug-cleanup-1';
import { installErrorBanner } from './error-banner.js?v=step9-debug-cleanup-1';
import { requestPersistentStorage } from '../storage.js?v=step9-debug-cleanup-1';

const destinations = [
  ['town', '町', 'temple', 'index.html'],
  ['party', 'パーティー', 'party', 'party.html'],
  ['workshop', '工房', 'workshop', 'index.html?facility=workshop'],
  ['dungeon', 'ワールドマップ', 'world-map', 'dungeon.html'],
];

export function installGameShell(page, session) {
  // 例外で画面が止まったように見せず、再読み込みの手段を出す。
  installErrorBanner();
  requestPersistentStorage();
  const active = page === 'town' && new URLSearchParams(location.search).get('facility') === 'workshop' ? 'workshop' : page;
  const nav = el('nav', { class: 'travel-nav', 'aria-label': '冒険メニュー' },
    destinations.map(([id, label, mark, href]) => el('a', {
      href, 'aria-current': id === active ? 'page' : null,
    }, mark === 'world-map' ? el('span', { class: 'pixel-icon pixel-icon--world-map', 'aria-hidden': 'true' }) : uiIcon(mark), label)));
  const journal = el('a', { class: 'journal-link', href: 'records.html?tab=settings' },
    uiIcon('catalog'), ' 記録と設定');
  document.body.classList.add('quest-ui');
  document.body.dataset.page = page;
  const mast = el('header', { class: 'game-mast' }, el('div', { class: 'mast-inner' },
    el('a', { class: 'game-brand', href: 'index.html', 'aria-label': 'English Quest・町へ' },
      el('span', { class: 'compass', 'aria-hidden': 'true' }, '✦'), 'English Quest'),
    nav, journal));
  document.body.prepend(mast);
  function syncNavigation() {
    const canTravel = !!session.game?.party && !session.readOnly && !session.inDungeon &&
      page !== 'challenge';
    nav.hidden = !canTravel;
    journal.hidden = canTravel;
    document.body.classList.toggle('has-travel', canTravel);
  }
  syncNavigation();
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    session.load();
    if (page === 'town') syncNavigation();
    else window.location.reload();
  });
  return syncNavigation;
}

export function sceneHeader(title, scene, { detail, action, returnToTown = false, status } = {}) {
  return el('header', { class: `scene-header scene-${scene}` },
    returnToTown ? el('a', { class: 'scene-back', href: 'index.html' }, '町に戻る') : null,
    title || detail || action ? el('div', { class: 'scene-copy' },
      title ? el('h1', {}, title) : null, detail ? el('p', {}, detail) : null, action) : null,
    status);
}

