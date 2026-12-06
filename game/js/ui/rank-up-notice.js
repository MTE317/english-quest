import { el } from '../dom.js?v=skill-growth-2';

export function showRankUpNotice(view, data, session) {
  if (session.inDungeon || session.readOnly || view.querySelector('.adventurer-rank-dialog[open]')) return;
  const id = session.game?.pendingRankUp;
  const rank = data.ranks.find(entry => entry.id === id);
  if (!rank) return;
  const error = el('p', { class: 'error small', role: 'alert', hidden: true });
  function dismiss(event) {
    event.preventDefault();
    try {
      session.transactTown(game => { if (game.pendingRankUp === id) delete game.pendingRankUp; });
      dialog.close();
      dialog.remove();
    } catch (failure) {
      error.hidden = false;
      error.textContent = failure.message;
    }
  }
  const dialog = el('dialog', {
    class: 'adventurer-rank-dialog', 'aria-labelledby': 'adventurer-rank-title', oncancel: dismiss,
  },
  el('h2', { id: 'adventurer-rank-title' }, '冒険者ランクアップ！'),
  el('p', {}, el('strong', {}, `${rank.id}・${rank.title}`), ' に昇格しました。'),
  error,
  el('button', { type: 'button', class: 'primary', autofocus: true, onclick: dismiss }, '閉じる'));
  view.append(dialog);
  dialog.showModal();
}
