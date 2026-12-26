import { loadSettings } from './storage.js?v=step9-debug-cleanup-1';

export const MATERIAL_PRIORITIES = [
  ['lower', '下級優先'], ['same', '同級優先'], ['exact', '同級のみ'],
];

export function materialPriority(key, settings = loadSettings()) {
  return MATERIAL_PRIORITIES.some(([id]) => id === settings[key]) ? settings[key] : 'lower';
}

// 下から順に「この★で使える整数個」を集計し、必要な分だけ上から逆算する。
// 例：★1の5個と★2の4個で★3の魔素1個分。途中の換算結果は在庫に書き込まない。
export function tierPayment(stock, idFor, star, count, ratio, priority) {
  if (!Number.isInteger(star) || star < 1 || star > 12 || !Number.isSafeInteger(count) || count < 1
      || !Number.isSafeInteger(ratio) || ratio < 2) throw Error('素材の必要数または等級が不正です。');
  const first = priority === 'exact' ? star : 1;
  const tiers = [];
  let available = 0;
  for (let level = first; level <= star; level++) {
    const id = idFor(level);
    const owned = stock[id] ?? 0;
    const lower = Math.floor(available / ratio);
    available = owned + lower;
    if (!Number.isSafeInteger(owned) || owned < 0 || !Number.isSafeInteger(available))
      throw Error('素材の所持数が不正です。');
    tiers.push({ id, owned, lower });
  }
  const missing = Math.max(0, count - available);
  const entries = [];
  if (!missing) {
    let need = count;
    for (const { id, owned, lower } of tiers.reverse()) {
      const take = priority === 'same' ? Math.min(owned, need) : Math.max(0, need - lower);
      if (take) entries.push([id, take]);
      need = (need - take) * ratio;
      if (!Number.isSafeInteger(need)) throw Error('素材の換算数が不正です。');
      if (!need) break;
    }
  }
  // 表示順も設定した優先順位にそろえる。
  if (priority === 'lower') entries.reverse();
  return { payment: Object.fromEntries(entries), available, missing, priority };
}

export function samePayment(current = {}, expected = {}) {
  const entries = Object.entries(current);
  return entries.length === Object.keys(expected).length && entries.every(([id, count]) => expected[id] === count);
}
