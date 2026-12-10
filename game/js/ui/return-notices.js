import { el } from '../dom.js?v=skill-growth-2';
import { workshopEnhanceCap } from '../facilities.js';
import { itemShopStock } from '../town.js?v=difficulty-equipment-1';
import { rankJobCandidates, rankJobOffering } from '../temple.js?v=difficulty-equipment-1';
import { availableAlchemyRecipes } from '../workshop.js?v=difficulty-equipment-1';
import { facilityValueMul } from '../enchantment-roll.js?v=difficulty-equipment-1';
import { isRecipeUnlocked } from '../recipe-unlocks.js?v=difficulty-equipment-1';

function addedEntries(before, after) {
  const previouslyAvailable = new Set(before.map(entry => entry.id));
  return after.filter(entry => !previouslyAvailable.has(entry.id));
}

export function rankFacilityUnlockList(data, game, fromRank, toRank, { compact = false } = {}) {
  const before = { ...game, rank: fromRank };
  const after = { ...game, rank: toRank };
  const shopItems = state => itemShopStock(data, state).map(({ item }) => item);
  const cap = workshopEnhanceCap(data, after);
  const multiplier = facilityValueMul(data, after);
  const jobs = addedEntries(rankJobCandidates(data, before), rankJobCandidates(data, after))
    .filter(job => !(game.unlockedJobs ?? []).includes(job.id));
  const workshop = [
    cap > workshopEnhanceCap(data, before) ? `強化上限＋${cap}` : null,
    multiplier > facilityValueMul(data, before) ? `エンチャント数値${multiplier}倍` : null,
  ].filter(Boolean);
  const rows = [
    ['工房', workshop],
    ['道具屋', addedEntries(shopItems(before), shopItems(after)).map(item => item.name)],
    ['調合', addedEntries(availableAlchemyRecipes(data, before), availableAlchemyRecipes(data, after))
      .map(recipe => `${data.items.get(recipe.result)?.name ?? recipe.result}（${recipe.qty}個）`)],
    [jobs.some(job => rankJobOffering(data, job.id)) ? '神殿（素材納品で解放）' : '神殿', jobs.map(job => job.name)],
  ].filter(([, entries]) => entries.length > 0);
  if (!rows.length) return null;
  return el('ul', { class: 'small' }, rows.map(([label, entries]) => {
    const visible = compact ? entries.slice(0, 2) : entries;
    const remaining = entries.length - visible.length;
    return el('li', {}, el('strong', {}, label), '　', visible.join('、'), remaining ? ` ほか${remaining}件` : null);
  }));
}

export function showReturnNotices(view, data, session) {
  if (session.inDungeon || session.readOnly || view.querySelector('.return-notice-dialog[open]')) return;
  const id = session.game?.pendingRankUp;
  const rank = data.ranks.find(entry => entry.id === id);
  if (rank) {
    const fromRank = session.game.pendingRankUpFrom ?? data.ranks[data.ranks.indexOf(rank) - 1]?.id;
    const unlocks = rankFacilityUnlockList(data, session.game, fromRank, id, { compact: true });
    showNotice(view, session, 'adventurer-rank-title', '冒険者ランクアップ！', [
      el('p', {}, el('strong', {}, `${rank.id}・${rank.title}`), ' に昇格しました。'),
      unlocks,
    ], game => {
      if (game.pendingRankUp !== id) return;
      delete game.pendingRankUp;
      delete game.pendingRankUpFrom;
    }, () => showReturnNotices(view, data, session));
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
