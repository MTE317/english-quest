import { el } from '../dom.js?v=skill-growth-2';
import { workshopEnhanceCap } from '../facilities.js';
import { itemShopStock } from '../town.js?v=rank-facilities-1';
import { rankJobCandidates, rankJobOffering } from '../temple.js?v=job-materials-1';
import { availableAlchemyRecipes } from '../workshop.js?v=weapon-materials-1';
import { facilityValueMul } from '../enchantment-roll.js?v=rank-facilities-1';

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

export function showRankUpNotice(view, data, session) {
  if (session.inDungeon || session.readOnly || view.querySelector('.adventurer-rank-dialog[open]')) return;
  const id = session.game?.pendingRankUp;
  const rank = data.ranks.find(entry => entry.id === id);
  if (!rank) return;
  const fromRank = session.game.pendingRankUpFrom ?? data.ranks[data.ranks.indexOf(rank) - 1]?.id;
  const unlocks = rankFacilityUnlockList(data, session.game, fromRank, id, { compact: true });
  const error = el('p', { class: 'error small', role: 'alert', hidden: true });
  function dismiss(event) {
    event.preventDefault();
    try {
      session.transactTown(game => {
        if (game.pendingRankUp !== id) return;
        delete game.pendingRankUp;
        delete game.pendingRankUpFrom;
      });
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
  unlocks,
  error,
  el('button', { type: 'button', class: 'primary', autofocus: true, onclick: dismiss }, '閉じる'));
  view.append(dialog);
  dialog.showModal();
}
