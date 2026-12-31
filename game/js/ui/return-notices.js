import { el } from '../dom.js?v=step9-debug-cleanup-1';
import { JOB_ARENA_NAME, pendingArenaUnlockTiers } from '../arena-jobs.js?v=inheritance-gates-2';
import { isRecipeUnlocked } from '../recipe-unlocks.js?v=loot-search-1';
import { pendingMagicStoneRecipeNotice } from '../magic-stone-unlocks.js';

export function showReturnNotices(view, data, session) {
  if (session.inDungeon || session.readOnly || view.querySelector('.return-notice-dialog[open]')) return;
  const trials=pendingArenaUnlockTiers(session.game);
  if(trials.length){
    showNotice(view,session,'arena-unlock-title',JOB_ARENA_NAME+' 解放！',[
      el('p',{},trials.map(t=>t.name).join('・')+'に挑戦できるようになりました。'),
    ],game=>{delete game.pendingArenaUnlocks;},()=>showReturnNotices(view,data,session));
    return;
  }
  const magic=pendingMagicStoneRecipeNotice(data,session.game);
  if(magic){
    const band=magic.fromStar===magic.toStar?'★'+magic.toStar:'★'+magic.fromStar+'〜'+magic.toStar;
    showNotice(view,session,'magic-recipe-unlock-title','魔石レシピ解放！',[
      el('p',{},band+'の新しい魔石レシピを'+magic.count+'件解放しました。'),
      el('p',{},'工房で制作レシピを確認できます。'),
    ],game=>{game.magicStoneRecipeProgress.pendingFrom=null;},()=>showReturnNotices(view,data,session));
    return;
  }
  if (data.balance?.loot_refresh?.active === true) return;
  const recipes = (session.game?.pendingRecipeUnlocks ?? [])
    .filter(id => isRecipeUnlocked(data, session.game, id))
    .map(id => data.equipment.get(id))
    .filter(Boolean)
    .sort((a, b) => a.star - b.star);
  if (!recipes.length) return;
  showNotice(view, session, 'recipe-unlock-title', '新しいレシピを解放！', [
    el('p', {}, `工房に${recipes.length}件のレシピが追加されました。`),
    el('ul', { class: 'recipe-unlock-list small' }, recipes.map(recipe =>
      el('li', {}, `★${recipe.star}　${recipe.name}`))),
  ], game => { delete game.pendingRecipeUnlocks; });
}

function showNotice(view, session, titleId, title, content, acknowledge, showNext) {
  const error = el('p', { class: 'error small', role: 'alert', hidden: true });
  function dismiss(event) {
    event.preventDefault();
    try {
      session.transactTown(acknowledge);
    } catch (failure) {
      error.hidden = false;
      error.textContent = failure.message;
      return;
    }
    dialog.close();
    dialog.remove();
    showNext?.();
  }
  const dialog = el('dialog', {
    class: 'return-notice-dialog', 'aria-labelledby': titleId, oncancel: dismiss,
  },
  el('h2', { id: titleId }, title),
  content,
  error,
  el('button', { type: 'button', class: 'primary', autofocus: true, onclick: dismiss }, '閉じる'));
  view.append(dialog);
  dialog.showModal();
}
