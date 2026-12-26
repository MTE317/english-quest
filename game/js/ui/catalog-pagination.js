import { el } from '../dom.js?v=step9-debug-cleanup-1';

/** 画面共通のページ操作。ページ移動は表示だけを変更する。 */
export function catalogPagination(page, label, goto) {
  if (page.pages <= 1) return null;
  const button = (id, text, target, disabled) => el('button', {
    type: 'button', 'data-catalog-page': id, disabled, onclick: () => goto(target, id),
  }, text);
  return el('nav', { class: 'storage-pagination', 'aria-label': label },
    button('first', '最初', 0, page.page === 0),
    button('prev', '前へ', page.page - 1, page.page === 0),
    el('span', { 'aria-live': 'polite' }, `${page.page + 1} / ${page.pages}`),
    button('next', '次へ', page.page + 1, page.page >= page.pages - 1),
    button('last', '最後', page.pages - 1, page.page >= page.pages - 1));
}
