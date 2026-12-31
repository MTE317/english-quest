import { curedBy } from '../skill-cure-targets.js';

// 道具屋の表示専用。アイコンの種類とは独立して、商品の用途で分類する。
export function itemShopCategory(item) {
  const effect = item.effect ?? '';
  if (effect.startsWith('heal_hp')) return 'hp';
  if (effect.startsWith('heal_mp')) return 'mp';
  if (effect.startsWith('cure')) return 'cure';
  if (effect.startsWith('revive')) return 'revive';
  return 'other';
}

const categoryOrder = ['hp', 'mp', 'cure', 'revive', 'other'];
const amount = item => Number.isFinite(item.value) ? item.value : 0;

// 固定値と割合、単体と全体は直接比較できないので、効果形式を揃えてから比較する。
function healingForm(item) {
  const all = item.effect.includes('_all') || item.target === 'allies' || item.target === 'party';
  return (all ? 2 : 0) + (item.effect.endsWith('_pct') ? 1 : 0);
}

function cureStrength(data, item) {
  if (item.valueText === 'all') return Infinity;
  // valueText の略記ではなく、実際の戦闘が参照する治療対象を数える。
  return [...(data.statusEffects?.values() ?? [])].filter(status => curedBy(status, item.name)).length;
}

function compareStrength(a, b) {
  return a === b ? 0 : a < b ? -1 : 1;
}

export function sortItemShopStock(data, stock) {
  return stock.map(entry => {
    const { item } = entry;
    const category = itemShopCategory(item);
    const healing = category === 'hp' || category === 'mp';
    return {
      entry,
      category: categoryOrder.indexOf(category),
      form: healing ? healingForm(item) : 0,
      strength: category === 'cure' ? cureStrength(data, item)
        : category === 'other' ? 0 : amount(item),
    };
  }).sort((a, b) => a.category - b.category || a.form - b.form
    || compareStrength(a.strength, b.strength)
    || a.entry.price - b.entry.price || a.entry.item.id.localeCompare(b.entry.item.id))
    .map(({ entry }) => entry);
}
