const LEGACY_RANKS = [
  ['R01', 'E', 0], ['R01+', 'E+', 6],
  ['R02', 'D', 12], ['R02+', 'D', 20],
  ['R03', 'D+', 28], ['R03+', 'D+', 38],
  ['R04', 'C', 48], ['R04+', 'C', 60],
  ['R05', 'C+', 72], ['R05+', 'C+', 86],
  ['R06', 'B', 100], ['R06+', 'B', 116],
  ['R07', 'B', 132], ['R07+', 'B', 150],
  ['R08', 'B+', 168], ['R08+', 'B+', 188],
  ['R09', 'A', 208], ['R09+', 'A', 230],
  ['R10', 'A', 252], ['R10+', 'A', 276],
  ['R11', 'A+', 300], ['R11+', 'A+', 326],
  ['R12', 'S', 352], ['R12+', 'S', 380],
  ['S', 'S', 408],
];

/** One-time conversion; old purchases, completed exams and guild progress remain available. */
export function migrateRankFacilities(data, game) {
  game.facilities ??= {};
  if (game.rankFacilityVersion === 2) return;
  const legacy = LEGACY_RANKS.find(([id]) => id === game.rank);
  if (game.rankFacilityVersion !== 1 && legacy && data.ranks?.length) {
    const [, rankId, oldThreshold] = legacy;
    const rank = data.ranks.find(r => r.id === rankId);
    const next = data.ranks[data.ranks.indexOf(rank) + 1];
    const extra = Math.max(0, Number(game.rankPoints ?? 0) - oldThreshold);
    game.rankPoints = Math.min((next?.pointsRequired ?? Infinity) - 1,
      rank.pointsRequired + Math.round(extra * 10));
    if (!Number.isFinite(game.rankPoints)) game.rankPoints = rank.pointsRequired;
    game.rank = rankId;
    const previousWorkshop = ['weapon_workshop','armor_workshop','accessory_workshop'];
    game.facilities.workshop = Math.max(game.facilities.workshop ?? 1,
      ...previousWorkshop.map(id => game.facilities[id] ?? 1));
    game.facilities.alchemy = Math.max(game.facilities.alchemy ?? 1, game.facilities.item_shop ?? 1);
    game.notices ??= [];
    game.notices.push(`冒険者ランクを${rank.title}に移行しました。利用可能な施設と獲得済みの特典を引き継ぎました。`);
  }
  if (!data.ranks?.length) {
    // 旧工房の保存値は装備店補償・既存ジョブの移行用としてのみ保持する。
    const previousWorkshop = ['weapon_workshop','armor_workshop','accessory_workshop'];
    game.facilities.workshop = Math.max(game.facilities.workshop ?? 1, ...previousWorkshop.map(id => game.facilities[id] ?? 1));
    game.facilities.alchemy = Math.max(game.facilities.alchemy ?? 1, game.facilities.item_shop ?? 1);
  }
  for (const key of ['weapon_workshop','armor_workshop','accessory_workshop']) delete game.facilities[key];
  // 旧Lv12は新Lv11に統合。Lv11で★11と★12の両方を扱う。
  for (const id of ['equipment_shop', 'workshop', 'item_shop', 'alchemy', 'temple']) {
    if (game.facilities[id] > 11) game.facilities[id] = 11;
  }
  delete game.facilities.warehouse;
  game.rankFacilityVersion = 2;
}
