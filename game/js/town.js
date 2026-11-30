import { roundGold, goldScale, goldLimit } from './gold.js?v=skill-growth-2';
// 町の基本：暦と銀行融資・ギルドのクエストと冒険者ランク・各施設。
// data に数や式として書かれていないものは、シミュレーター（sim/world.py）と同じ値を TOWN_FORMULAS に置く（docs/requests.md で依頼済み）。
import { evaluate } from './expr.js?v=skill-growth-2';
import { makeGear, maxHp, maxMp, gearDef } from './character.js?v=playtest-bag-equip-1';
import { equipmentTier } from './equipment-scaling.js?v=crafted-redesign-1';
import { addItem } from './loot.js?v=gold-enhance-cost-1';
import { currentRank, allowedDungeons } from './dungeon.js?v=rank-up-fix-1';
import { monsterPool } from './encounter.js?v=guild-points-1';
import { unlockReportedHuntJobs } from './temple.js?v=skill-growth-2';

export const TOWN_FORMULAS = Object.freeze({
  days_per_month: 30, // balance.json の calendar.days_per_month があればそちらを使う
  board_size: 3, // quest_board.size が未設定の場合の既定値
  revive: '30 * Lv', // balance.json の temple.revive が文なので
  sell_price: 'run_income * 0.04 * (1 + 0.8 * rarity_index)',
});

// ---------------- 暦と月末 ----------------
export function daysPerMonth(data) {
  return data.balance.calendar?.days_per_month ?? TOWN_FORMULAS.days_per_month;
}
/** 今の季節（seasons.csv）と、何か月目か */
export function calendarOf(data, day) {
  const dpm = daysPerMonth(data);
  const monthIndex = Math.floor((day - 1) / dpm);
  const seasons = data.seasons ?? [];
  return {
    month: monthIndex + 1, dayOfMonth: ((day - 1) % dpm) + 1, daysLeft: dpm - ((day - 1) % dpm),
    season: seasons.length ? seasons[monthIndex % seasons.length] : null,
  };
}

/** 会費の段階：踏破したダンジョンのいちばん高い★（sim と同じ） */
export function feeTier(data, game) {
  const ranks = Object.keys(game.cleared ?? {}).map((id) => data.dungeons.get(id)?.rank ?? 1);
  return Math.max(1, ...ranks);
}
/**
 * 日数を進め、月末に銀行融資の利息を加える。
 * @returns 月末の知らせ（文の配列）
 */
export function advanceDays(data, game, n) {
  const notes = [];
  const dpm = daysPerMonth(data);
  for (let k = 0; k < n; k++) {
    game.day += 1;
    if ((game.day - 1) % dpm === 0) notes.push(...monthEnd(data, game));
  }
  game.notices = [...(game.notices ?? []), ...notes].slice(-10);
  return notes;
}

function monthEnd(data, game) {
  const bank = data.balance.bank ?? {};
  const interest = game.loan > 0 ? roundGold(data, game.loan * (bank.loan_interest_monthly ?? 0), 'ceil') : 0;
  if (!interest) return [];
  game.loan += interest;
  return [`月末：銀行融資の利息 ${interest} G`];
}

// ---------------- ギルド：クエスト ----------------
const questRules = (data) => data.balance.quest_board ?? {};
const finiteMoney = (n) => Number.isFinite(Number(n)) ? Math.max(0, Math.floor(Number(n))) : 0;

/** 掲示する未受注の件数。同時受注の上限とは別に管理する。 */
export function boardSize(data, game) {
  const configured = Number(questRules(data).size);
  if (Number.isSafeInteger(configured) && configured > 0) return configured;
  return TOWN_FORMULAS.board_size;
}

/** 数量違いでも同じ依頼として扱い、同じ討伐の重複報酬を避ける。 */
export function questKey(q) {
  if (q.special) return `special:${q.rank}:${q.dungeonId}`;
  if (q.type === 'gather' && q.materialIds?.length) return `gather:${q.rank}:${[...q.materialIds].sort().join('|')}`;
  return `${q.type}:${q.rank}:${q.targetMode === 'dungeon' ? `place:${q.dungeonId}` : q.target ?? '*'}`;
}

export function questRewardGold(data, game, q) {
  if (Number.isFinite(q.rewardGold)) return finiteMoney(q.rewardGold);
  const def = data.quests.find((x) => x.id === q.questId);
  const amount = (data.economy.get(q.rank)?.run_income ?? 0) * (def?.rewardGoldPct ?? 0) / 100 * (1 + currentRank(data, game).questBonus);
  return q.goldLegacyContract ? Math.round(amount / goldScale(data)) * goldScale(data) : roundGold(data, amount);
}

export function questDepositTotal(game) {
  return (game.quests ?? []).reduce((sum, q) => sum + finiteMoney(q.depositPaid), 0);
}

export function questAbandonRefund(data, q, day) {
  if (q.special && day > q.deadlineDay && !onTime(q)) return 0;
  const rate = Math.min(1, Math.max(0, Number(questRules(data).abandon_refund_rate ?? 0.8)));
  return Math.floor(finiteMoney(q.depositPaid) / goldScale(data) * rate) * goldScale(data);
}

export function questDestination(data, q) {
  const ids = q.destinationIds?.length ? q.destinationIds : q.dungeonId ? [q.dungeonId] : (data.monsters.get(q.target)?.dungeons ?? []);
  return [...new Set(ids)].map((id) => data.dungeons.get(id)?.name).filter(Boolean).join('・');
}

/** 今の季節・行ける場所で取り組める依頼を候補にする。 */
function questCandidates(data, game) {
  const season = calendarOf(data, game.day).season?.id;
  const dungeons = allowedDungeons(data, game);
  const ranks = new Set(dungeons.map(({ rank }) => rank));
  const definitions = data.quests.filter((q) => ranks.has(q.rank) && data.questTypes.some((t) => t.id === q.type));
  const places = dungeons.map((dungeon) => {
    const available = monsterPool(data, dungeon.id, season);
    const intro = data.balance.dungeon?.intro_routes?.[dungeon.id];
    // 季節が変わっても地域採集の契約対象を固定し、掲示を引き直さない。
    const residents = intro
      ? [...new Set([...intro.formations.flat(), ...Object.values(intro.seasonal ?? {})])]
        .filter(id => id !== dungeon.bossId).map(id => data.monsters.get(id)).filter(Boolean)
      : [...data.monsters.values()].filter((m) => ['normal', 'season'].includes(m.role) && m.dungeons.includes(dungeon.id));
    const materialIds = [...new Set(residents.map((m) => m.materialCommon))]
      .filter((id) => data.materials.get(id)?.kind === 'common' && data.materials.get(id)?.rank === dungeon.rank).sort();
    return { dungeon, available, residents, materialIds };
  });
  const candidates = [];
  for (const def of definitions) {
    if (def.type === 'bounty') {
      const monster = data.monsters.get(def.target);
      const destinations = dungeons.filter((d) => d.rank === def.rank && !data.balance.dungeon?.intro_routes?.[d.id] && monster?.role === 'bounty' && monster.dungeons.includes(d.id));
      if (destinations.length) candidates.push({ def, target: monster.id, dungeonId: destinations[0].id, destinationIds: destinations.map((d) => d.id) });
      continue;
    }
    for (const { dungeon, available, residents, materialIds } of places) {
      if (dungeon.rank !== def.rank || !available.length) continue;
      const base = { def, dungeonId: dungeon.id, destinationIds: [dungeon.id] };
      if (def.type === 'hunt') {
        candidates.push({ ...base, target: dungeon.id, targetMode: 'dungeon', targetIds: residents.map((m) => m.id) });
      } else if (def.type === 'gather' && materialIds.length && available.some((m) => materialIds.includes(m.materialCommon))) {
        candidates.push({ ...base, target: dungeon.id, materialIds });
      } else if (def.type === 'boss' && data.monsters.has(dungeon.bossId)
        && data.dungeonFloors.some(row => row.dungeonId === dungeon.id && row.lastBattleIsBoss)) {
        candidates.push({ ...base, target: dungeon.bossId });
      }
    }
  }
  return candidates;
}

// 旧地域別掲示を一時停止。発見済みの冒険先を一つの掲示板に集約する。
export function questBoardAreas(data, game) {
  return [{ id: 'available', dungeons: allowedDungeons(data, game) }];
}

export function selectQuestBoardArea(data, game, areaId, rng = Math.random) {
  if (areaId && areaId !== 'available') throw new Error('地域別掲示板は現在使用していません。');
  return fillBoard(data, game, rng);
}

function candidateKey(candidate) {
  return questKey({ ...candidate, type: candidate.def.type, rank: candidate.def.rank });
}

function createQuestOffer(data, game, candidate, rng) {
  const { def, ...target } = candidate;
  const q = {
    ...target, uid: (game.nextUid = (game.nextUid ?? 1) + 1), questId: def.id, type: def.type, rank: def.rank,
    count: def.countMin + Math.floor(rng() * (def.countMax - def.countMin + 1)), progress: 0, contractVersion: 1,
  };
  q.rewardGold = questRewardGold(data, game, q);
  q.depositGold = q.type === 'bounty' ? roundGold(data, q.rewardGold * Number(questRules(data).deposit_rate ?? 0.1), 'ceil') : 0;
  return q;
}

// 新しい掲示を無制限に引き直せないよう、この遠征間に引き受けた依頼は再掲しない。
// 受注中の契約・預かり金も game に保存され、全滅時は遠征開始前の状態へ戻る。
export function fillBoard(data, game, rng = Math.random) {
  game.quests ??= [];
  if (game.questBoardVersion !== 3) {
    game.board = []; // 旧地域の未受注分だけ更新。受注済み契約と預かり金は維持する。
    game.questBoardUsed = [];
    game.questBoardByArea = {};
    delete game.questBoardArea;
    delete game.specialQuest;
    game.questBoardVersion = 3;
  }
  game.board ??= [];
  game.questBoardUsed ??= [];
  const candidates = questCandidates(data, game);
  const validKeys = new Set(candidates.map(candidateKey));
  const taken = new Set([...game.quests.map(questKey), ...game.questBoardUsed]);
  const kept = [];
  for (const q of game.board) {
    const key = questKey(q);
    if (!validKeys.has(key) || taken.has(key)) continue;
    kept.push(q); taken.add(key);
    if (kept.length >= boardSize(data, game)) break;
  }
  game.board = kept;
  const types = questRules(data).type_slots ?? ['hunt', 'hunt', 'gather', 'gather', 'boss', 'bounty'];
  while (game.board.length < boardSize(data, game)) {
    const available = candidates.filter((candidate) => !taken.has(candidateKey(candidate)));
    if (!available.length) break;
    const counts = game.board.reduce((out, q) => ({ ...out, [q.type]: (out[q.type] ?? 0) + 1 }), {});
    const desired = types.find((type) => (counts[type] ?? 0) < types.filter((x) => x === type).length && available.some((c) => c.def.type === type));
    const choices = desired ? available.filter((c) => c.def.type === desired) : available;
    const candidate = choices[Math.min(choices.length - 1, Math.floor(rng() * choices.length))];
    const q = createQuestOffer(data, game, candidate, rng);
    game.board.push(q); taken.add(questKey(q));
  }
  const special = candidates.find(candidate => candidate.def.type === 'boss' && !taken.has(questKey({ ...candidate, rank: candidate.def.rank, special: true })));
  if (!special) delete game.specialQuest;
  else if (game.specialQuest?.dungeonId !== special.dungeonId) {
    const offer = createQuestOffer(data, game, special, () => 0);
    const days = data.dungeons.get(offer.dungeonId).days;
    Object.assign(offer, { special: true, daysToComplete: days >= 3 ? 12 : days === 2 ? 10 : 8,
      depositGold: roundGold(data, offer.rewardGold * .10, 'ceil') });
    game.specialQuest = offer;
  }
  return game.board;
}

/** 遠征から戻ると未受注の掲示が更新され、同じ依頼にも再挑戦できる。 */
export function refreshBoard(data, game, rng = Math.random) {
  game.board = [];
  game.questBoardByArea = {};
  delete game.specialQuest;
  game.questBoardUsed = [];
  return fillBoard(data, game, rng);
}

export function makeBoard(data, game, rng = Math.random) {
  return refreshBoard(data, game, rng);
}

export function questText(data, q) {
  const name = (id) => data.monsters.get(id)?.name ?? id;
  if (q.type === 'hunt' && q.targetMode === 'dungeon') return `${data.dungeons.get(q.dungeonId)?.name ?? q.dungeonId}の魔物を${q.count}体たおす`;
  if (q.type === 'hunt') return `${name(q.target)}を${q.count}体たおす`;
  if (q.type === 'bounty') return `賞金首「${name(q.target)}」を倒す`;
  if (q.type === 'boss') return `${q.special ? '特別依頼：' : ''}${name(q.target)}をたおす`;
  if (q.type === 'gather' && q.materialIds?.length) return `${data.dungeons.get(q.dungeonId)?.name ?? q.dungeonId}の通常素材を${q.count}個納品する`;
  if (q.type === 'gather') return `★${q.rank}の通常素材を${q.count}個納品する`;
  return q.questId;
}

export const QUEST_ACCEPT_LIMIT = 5;

export function canAcceptQuest(data, game, q) {
  if ((game.quests ?? []).some((active) => questKey(active) === questKey(q))) return { ok: false, reason: '同じ依頼を受注中です。' };
  if ((game.quests ?? []).length >= QUEST_ACCEPT_LIMIT) return { ok: false, reason: `同時に受注できる依頼は${QUEST_ACCEPT_LIMIT}件までです。報告または放棄してから受注してください。` };
  if (finiteMoney(q.depositGold) > game.gold) return { ok: false, reason: `保証金 ${q.depositGold} G が必要です。` };
  return { ok: true, reason: '' };
}

/** data つきが正式な呼び出し。旧 (game, uid) は保存済みの掲示情報で受注する。 */
export function acceptQuest(dataOrGame, gameOrUid, uid, rng = Math.random) {
  const withData = uid !== undefined;
  const data = withData ? dataOrGame : null;
  const game = withData ? gameOrUid : dataOrGame;
  const offerUid = withData ? uid : gameOrUid;
  const i = (game.board ?? []).findIndex((q) => q.uid === offerUid);
  const special = game.specialQuest?.uid === offerUid;
  if (i < 0 && !special) throw new Error('そのクエストはない');
  const q = special ? game.specialQuest : game.board[i];
  game.quests ??= [];
  const acceptance = canAcceptQuest(data, game, q);
  if (!acceptance.ok) throw new Error(acceptance.reason);
  const deposit = finiteMoney(q.depositGold);
  if (game.gold < deposit) throw new Error(`保証金 ${deposit} G が必要です。`);
  game.gold -= deposit;
  q.depositPaid = deposit;
  if (special) {
    q.deadlineDay = game.day + q.daysToComplete;
    delete game.specialQuest;
  } else game.board.splice(i, 1);
  game.quests.push(q);
  game.questBoardUsed ??= [];
  if (!game.questBoardUsed.includes(questKey(q))) game.questBoardUsed.push(questKey(q));
  if (data) fillBoard(data, game, rng);
  return q;
}

/** 戦闘勝利時だけ呼ぶ。地域討伐は場所も一致する必要がある。 */
export function countKills(game, enemies, dungeonId = null) {
  for (const q of game.quests ?? []) {
    if (!['hunt', 'boss', 'bounty'].includes(q.type)) continue;
    const defeated = q.targetMode === 'dungeon'
      ? (q.dungeonId === dungeonId ? enemies.filter(e => q.targetIds?.includes(e.monsterId)) : [])
      : enemies.filter(e => e.monsterId === q.target);
    if ((q.type === 'hunt' || q.type === 'bounty') && (q.progress ?? 0) < q.count) {
      const statuses = defeated.map(e => e.status).filter(Boolean);
      if (statuses.length) q.defeatedStatusIds = [...new Set([...(q.defeatedStatusIds ?? []), ...statuses])];
    }
    q.progress = Math.min(q.count, (q.progress ?? 0) + defeated.length);
    if (q.special && defeated.length && q.progress >= q.count) q.completedDay ??= game.day;
  }
}

function gatherable(data, game, q) {
  return Object.entries(game.storage.materials).filter(([id, n]) => n > 0 && data.materials.get(id)?.kind === 'common'
    && data.materials.get(id)?.rank === q.rank && (!q.materialIds?.length || q.materialIds.includes(id)));
}

export function questProgress(data, game, q) {
  return Math.min(q.count, q.type === 'gather' ? gatherable(data, game, q).reduce((sum, [, n]) => sum + n, 0) : q.progress ?? 0);
}

export function canReport(data, game, q) {
  return questProgress(data, game, q) >= q.count;
}

const onTime = q => q.completedDay != null && q.completedDay <= q.deadlineDay;

export function questRankPoints(data, game, q) {
  const base = data.balance.guild_points?.base_by_star?.[Number(q.rank) - 1] ?? 0;
  return base * (q.type === 'bounty' ? data.balance.guild_points?.bounty_multiplier ?? 5
    : q.type === 'boss' ? data.balance.guild_points?.boss_multiplier ?? 3 : 1);
}

/** 自主放棄。旧契約は預かり金0として扱う。 */
export function abandonQuest(data, game, uid, rng = Math.random) {
  const i = (game.quests ?? []).findIndex((q) => q.uid === uid);
  if (i < 0) throw new Error('その依頼は受注していません。');
  const q = game.quests[i];
  const refund = questAbandonRefund(data, q, game.day);
  const fee = finiteMoney(q.depositPaid) - refund;
  game.gold += refund;
  game.quests.splice(i, 1);
  game.questBoardUsed ??= [];
  if (!game.questBoardUsed.includes(questKey(q))) game.questBoardUsed.push(questKey(q));
  fillBoard(data, game, rng);
  return `依頼を取り下げた。${refund ? ` 保証金 ${refund} G を返還（手数料 ${fee} G）。` : ' 費用はかかりません。'}`;
}

/** 達成報告：受注時の金銭報酬と保証金の返還を分け、一度だけ受け取る。 */
export function reportQuest(data, game, uid, rng = Math.random) {
  const i = game.quests.findIndex((q) => q.uid === uid);
  const q = game.quests[i];
  if (!q || !canReport(data, game, q)) throw new Error('まだ報告できない');
  const def = data.quests.find((x) => x.id === q.questId);
  if (!def) throw new Error('依頼の報酬データが見つかりません。');
  const baseGold = questRewardGold(data, game, q);
  const gold = q.special && onTime(q) ? (q.goldLegacyContract ? Math.round(baseGold / goldScale(data) * 1.3) * goldScale(data) : roundGold(data, baseGold * 1.3)) : baseGold;
  const lines = [];
  if (q.type === 'gather') {
    let need = q.count;
    for (const [id, n] of gatherable(data, game, q).sort((a, b) => b[1] - a[1])) {
      const take = Math.min(n, need);
      game.storage.materials[id] -= take;
      if (game.storage.materials[id] <= 0) delete game.storage.materials[id];
      need -= take;
      if (!need) break;
    }
  }
  if (gold) { game.gold += gold; lines.push(`報酬 +${gold} G`); }
  const refund = !q.special || onTime(q) ? finiteMoney(q.depositPaid) : 0;
  if (q.special && !onTime(q) && q.depositPaid > 0) lines.push('期限超過のため保証金を没収');
  if (refund) { game.gold += refund; lines.push(`保証金 ${refund} G を返還`); }
  if (def.rewardItem.startsWith('まれな素材')) {
    const n = Number(/(\d+)/.exec(def.rewardItem)?.[1] ?? 1);
    // 依頼先に棲む通常・季節モンスターの素材に限定する。
    // 行き先を保存していない旧依頼も、現在行ける同ランクの地域だけを見る。
    const destinations = q.dungeonId ? [q.dungeonId]
      : allowedDungeons(data, game).filter((d) => d.rank === q.rank).map((d) => d.id);
    const season = calendarOf(data, game.day).season?.id;
    const rareIds = new Set(destinations.flatMap((id) => monsterPool(data, id, season)
      .map((monster) => monster.materialRare)));
    const rares = [...rareIds].map((id) => data.materials.get(id))
      .filter((m) => ['rare', 'season_rare'].includes(m?.kind) && m.rank === q.rank);
    const m = rares[Math.min(rares.length - 1, Math.floor(rng() * rares.length))];
    if (m) { game.storage.materials[m.id] = (game.storage.materials[m.id] ?? 0) + n; lines.push(`${m.name} ×${n}`); }
  }
  const pts = questRankPoints(data, game, q);
  game.rankPoints = (game.rankPoints ?? 0) + pts;
  lines.push(`名声ポイント +${pts}`);
  lines.push(...unlockReportedHuntJobs(data, game, q));
  if (game.worldJourney) {
    game.worldJourney.completedQuests ??= [];
    if (!game.worldJourney.completedQuests.includes(q.questId)) game.worldJourney.completedQuests.push(q.questId);
  }
  game.quests.splice(i, 1);
  game.questBoardUsed ??= [];
  if (!game.questBoardUsed.includes(questKey(q))) game.questBoardUsed.push(questKey(q));
  lines.push(...checkRankUp(data, game));
  fillBoard(data, game, rng);
  return lines;
}

/** ランクの次の段階（上がれるか・何が足りないか） */
function offeringMaterial(data, game, star) {
  const reachable = allowedDungeons(data, game).filter(dungeon => dungeon.rank === star);
  const places = new Set(reachable.map(dungeon => dungeon.id));
  const candidates = new Set([...data.monsters.values()]
    .filter(monster => monster.dungeons.some(id => places.has(id)))
    .flatMap(monster => [monster.materialCommon, monster.materialRare]));
  return [...candidates].filter(id => id && data.materials.get(id)?.rank === star && (game.storage?.materials?.[id] ?? 0) > 0)
    .sort((a, b) => Number(data.materials.get(a).kind !== 'common') - Number(data.materials.get(b).kind !== 'common') || a.localeCompare(b))[0] ?? null;
}

// ★2「崩れた砦」の野盗（通常敵）が落とす素材。後続ランクの個別素材は未決定。
export const D_PROMOTION_MATERIALS = Object.freeze([{ id: 'fort_bandit_mat', count: 2, dungeonId: 'ruined_fort' }]);

export function promotionMaterialStatus(data, game, rank) {
  // 素材の納品は試験のあるランクだけ。試験のないランクは名声ポイントだけで上がる
  if (!rank?.materialStar || !rank.needsExam) return { ready: true, offered: true, needs: [], selected: [] };
  const offered = Boolean(game.promotionOfferings?.[rank.id]);
  if (rank.id === 'D') {
    const discovered = allowedDungeons(data, game).some(dungeon => dungeon.id === 'ruined_fort'
      || data.worldRoutes?.nodes.some(node => node.id === dungeon.id && node.pool.includes('fort_bandit')));
    const needs = D_PROMOTION_MATERIALS.map(row => ({ ...row,
      name: data.materials.get(row.id)?.name ?? row.id,
      have: game.storage?.materials?.[row.id] ?? 0 }));
    return { ready: offered || (discovered && needs.every(row => row.have >= row.count)),
      offered, needs, selected: offered ? [] : D_PROMOTION_MATERIALS };
  }
  const id = offered ? null : offeringMaterial(data, game, rank.materialStar);
  return { ready: offered || Boolean(id), offered, needs: [],
    selected: id ? [{ id, count: 1 }] : [] };
}

/** 受験前に一度だけ納品。失敗や再受験では消費しない。 */
export function offerPromotionMaterials(data, game, rankId) {
  const rank = data.ranks.find(row => row.id === rankId);
  if (!rank || data.ranks[data.ranks.findIndex(row => row.id === game.rank) + 1]?.id !== rankId ||
      (game.rankPoints ?? 0) < rank.pointsRequired) throw new Error('昇級条件を満たしていません。');
  const status = promotionMaterialStatus(data, game, rank);
  if (status.offered) return;
  if (!status.ready) throw new Error('昇級試験に必要な素材が足りません。');
  for (const { id, count } of status.selected) {
    game.storage.materials[id] -= count;
    if (!game.storage.materials[id]) delete game.storage.materials[id];
  }
  game.promotionOfferings ??= {};
  game.promotionOfferings[rankId] = true;
}

export function nextRankStatus(data, game) {
  const idx = data.ranks.findIndex((r) => r.id === game.rank);
  const next = data.ranks[idx + 1];
  if (!next) return null;
  const needs = [];
  if ((game.rankPoints ?? 0) < next.pointsRequired) needs.push(`名声ポイント ${game.rankPoints ?? 0} / ${next.pointsRequired}`);
  const material = promotionMaterialStatus(data, game, next);
  if (!material.ready) needs.push(next.id === 'D'
      ? `砦の野盗の素材：${material.needs.map(row => `${row.name} ${row.have}/${row.count}`).join('・')}`
    : `★${next.materialStar}のモンスター素材が1個必要`);

  if (next.needsExam && !(game.examsPassed ?? []).includes(next.id)) needs.push('英語試験に合格する');
  return { next, needs, examOnly: needs.length === 1 && next.needsExam && !(game.examsPassed ?? []).includes(next.id) };
}

/** ポイントがたまっていて試験のいらないランクなら上げる */
export function checkRankUp(data, game) {
  const lines = [];
  for (let st = nextRankStatus(data, game); st && st.needs.length === 0; st = nextRankStatus(data, game)) {
    if (st.next.materialStar) offerPromotionMaterials(data, game, st.next.id);
    game.rank = st.next.id;
    game.board = []; // 受けていない枠は新しいランクのクエストに入れかえる（町の画面か報告のときに補充）
    lines.push(`冒険者ランクが「${st.next.title}」に上がった！`);
  }
  return lines;
}

// ---------------- 宿屋 ----------------
/** 泊まる：倒れていない人の HP・MP が全回復。良い部屋は次の遠征のあいだ効果がある（inn_rooms.csv） */
export function stayInn(data, game, good) {
  const econ = data.economy.get(feeTier(data, game));
  const cost = good ? econ.inn_good : econ.inn_cheap;
  if (game.gold < cost) throw new Error('お金が足りない');
  game.gold -= cost;
  const fx = good ? data.innRooms.find((r) => r.innRank === (game.facilities?.inn ?? 1)) : null;
  for (const m of game.party) {
    m.room = fx ? { hp: fx.maxHpPct / 100, mp: fx.maxMpPct / 100, spd1: fx.firstBattleSpdPct / 100, sres: fx.statusResistPct / 100 } : null;
    if (m.hp > 0) { m.hp = maxHp(data, m); m.mp = maxMp(data, m); }
  }
  return cost;
}

// ---------------- 神殿（復活だけ。ほかはチェックリスト12番） ----------------
export function reviveCost(data, member) {
  return roundGold(data, goldScale(data) * evaluate(TOWN_FORMULAS.revive, { Lv: member.lv }));
}
export function revive(data, game, index) {
  const m = game.party[index];
  if (m.hp > 0) throw new Error('倒れていない');
  const cost = reviveCost(data, m);
  if (game.gold < cost) throw new Error('お金が足りない');
  game.gold -= cost;
  m.hp = maxHp(data, m);
  m.mp = maxMp(data, m);
  return cost;
}

// ---------------- 店 ----------------
export const discount = (data, game) => currentRank(data, game).shopDiscount;
const priceWith = (data, game, p) => roundGold(data, p * (1 - discount(data, game)));

/** 道具屋の品ぞろえ（items.csv の shop_rank が道具屋のランク以下で、店で売るもの） */
export function itemShopStock(data, game) {
  const rank = game.facilities?.item_shop ?? 1;
  return [...data.items.values()].filter((it) => it.source === '店' && it.price > 0 && it.shopRank <= rank)
    .map((it) => ({ item: it, price: priceWith(data, game, it.price) }));
}
export function buyItem(data, game, itemId, count = 1) {
  const e = itemShopStock(data, game).find((x) => x.item.id === itemId);
  if (!e) throw new Error('売っていない');
  const room = Math.min(count, Math.floor(game.gold / e.price));
  if (room <= 0) throw new Error('お金が足りない');
  const left = addItem(game, itemId, room);
  const bought = room - left;
  if (bought <= 0) throw new Error('これ以上持てない');
  game.gold -= bought * e.price;
  return bought;
}

/** 武器・防具屋の品ぞろえ：施設ランクに応じた★の通常の武器・防具（頭・体・腕）。 */
export function gearShopStock(data, game) {
  const level = game.facilities?.equipment_shop ?? 1;
  const maxStar = level >= 11 ? 12 : level;
  const out = [];
  for (let star = 1; star <= maxStar; star++) {
    const cands = [...data.equipment.values()].filter((e) => !e.unique && e.source.includes('店') && ['weapon', 'head', 'body', 'arm'].includes(e.slot));
    for (const e of cands.filter((x) => x.star === star)) out.push({ def: e, star, price: priceWith(data, game, gearPrice(data, e)) });
  }
  return out;
}
export function gearPrice(data, def) {
  return roundGold(data, goldScale(data) * (def.slot === 'weapon' ? equipmentTier(data, def.star).weaponBase : equipmentTier(data, def.star).armorBase) * 4.5);
}
export function buyGear(data, game, equipId) {
  const e = gearShopStock(data, game).find((x) => x.def.id === equipId);
  if (!e) throw new Error('売っていない');
  if (game.gold < e.price) throw new Error('お金が足りない');
  game.gold -= e.price;
  const g = makeGear(game, equipId);
  game.storage.gear.push(g);
  return g;
}

/** 所持装備を売る値段 */
export function sellPrice(data, gear) {
  const def = gearDef(data, gear);
  const star = Math.min(data.economy.size, Math.max(1, def.star));
  const ri = Math.max(0, data.rarityTable.findIndex((r) => r.id === gear.rarity));
  return roundGold(data, evaluate(TOWN_FORMULAS.sell_price, { run_income: data.economy.get(star).run_income, rarity_index: ri }));
}
export function sellGear(data, game, uid) {
  const i = game.storage.gear.findIndex((g) => g.uid === uid);
  if (i < 0) throw new Error('所持品にない');
  const p = sellPrice(data, game.storage.gear[i]);
  game.storage.gear.splice(i, 1);
  game.gold += p;
  return p;
}

// ---------------- バックパックを広げる（道具屋） ----------------
/** backpack.csv の素材の条件「★1以上の通常素材（獣・人型）:5」を読む */
export function parseMaterialNeed(data, text) {
  const kinds = { 通常: 'common', まれな: 'rare', ボス: 'boss' };
  return String(text ?? '').split('|').filter(Boolean).map((part) => {
    const exact = /^([a-z0-9_]+):(\d+)$/.exec(part);
    if (exact) {
      const count = Number(exact[2]);
      if (count < 1 || !Number.isSafeInteger(count)) throw new Error('素材数が不正です。');
      const any = /^essence_any_([1-4])$/.exec(exact[1]);
      if (any) return { text: '第' + any[1] + '段階のエッセンス（種類不問）', kind: 'essence', exactStage: Number(any[1]), count };
      const material = data.materials.get(exact[1]);
      if (!material) throw new Error('素材が見つかりません：' + exact[1]);
      return { id: exact[1], count, text: material.name };
    }
    const m = /^★(\d+)以上の(通常|まれな|ボス)素材(?:（(.+?)）)?:(\d+)$/.exec(part);
    const element = /^★(\d+)以上の(.+?)属性の素材:(\d+)$/.exec(part);
    const status = /^★(\d+)以上の、「(.+?)」系の状態異常を使うモンスターの素材:(\d+)$/.exec(part);
    if (!m && !element && !status) throw new Error(`素材の条件が読めない：${part}`);
    if (element) {
      const id = [...data.elements.values()].find((entry) => entry.name === element[2])?.id;
      if (!id) throw new Error(`属性が見つからない：${part}`);
      return { text: part.split(':')[0], minRank: Number(element[1]), element: id, count: Number(element[3]) };
    }
    if (status) {
      if (![...data.statusEffects.values()].some((entry) => entry.group === status[2])) throw new Error(`状態異常の系統が見つからない：${part}`);
      return { text: part.split(':')[0], minRank: Number(status[1]), statusGroup: status[2], count: Number(status[3]) };
    }
    const typeNames = m[3] ? m[3].split('・') : null;
    const types = typeNames ? [...data.monsterTypes.values()].filter((t) => typeNames.includes(t.name)).map((t) => t.id) : null;
    return { text: part.split(':')[0], minRank: Number(m[1]), kind: kinds[m[2]], types, count: Number(m[4]) };
  });
}
export function matchesNeed(data, matId, need) {
  const mat = data.materials.get(matId);
  if (need.id) return Boolean(mat && matId === need.id);
  if (need.exactStage) return Boolean(mat?.kind === 'essence' && mat.essenceStage === need.exactStage);
  if (!mat || mat.kind === 'essence' || mat.rank < need.minRank || (need.kind && mat.kind !== need.kind && !(need.kind === 'rare' && mat.kind === 'season_rare'))) return false;
  if (need.element) return mat.element?.split('|').includes(need.element) ?? false;
  if (need.statusGroup) {
    const monster = data.monsters.get(mat.sourceMonster);
    return Boolean(monster?.status?.split('|').some((id) => data.statusEffects.get(id)?.group === need.statusGroup));
  }
  if (!need.types) return true;
  return need.types.some((t) => data.monsters.get(mat.sourceMonster)?.types.includes(t));
}
export function nextBackpackTier(data, game) {
  return data.backpackTiers.find((t) => t.tier === game.backpackTier + 1) ?? null;
}
/** 広げられるか → { ok, reasons } */
export function canExpandBackpack(data, game) {
  const t = nextBackpackTier(data, game);
  if (!t) return { ok: false, reasons: ['これ以上は広げられない'] };
  const reasons = [];
  if ((game.facilities?.item_shop ?? 1) < t.shopRank) reasons.push(`道具屋のランク${t.shopRank}が必要`);
  if (game.gold < t.gold) reasons.push(`お金 ${t.gold} が必要`);
  for (const need of parseMaterialNeed(data, t.materials)) {
    const have = Object.entries(game.storage.materials).filter(([id]) => matchesNeed(data, id, need)).reduce((a, [, n]) => a + n, 0);
    if (have < need.count) reasons.push(`${need.text}が ${have} / ${need.count}`);
  }
  return { ok: reasons.length === 0, reasons, tier: t };
}
export function expandBackpack(data, game) {
  const c = canExpandBackpack(data, game);
  if (!c.ok) throw new Error(c.reasons.join('・'));
  game.gold -= c.tier.gold;
  for (const need of parseMaterialNeed(data, c.tier.materials)) {
    let left = need.count;
    for (const [id, n] of Object.entries(game.storage.materials).filter(([x]) => matchesNeed(data, x, need)).sort((a, b) => b[1] - a[1])) {
      const take = Math.min(n, left);
      game.storage.materials[id] -= take;
      if (!game.storage.materials[id]) delete game.storage.materials[id];
      left -= take;
      if (!left) break;
    }
  }
  game.backpackTier = c.tier.tier;
  return c.tier.slots;
}

export function loanLimit(data, game) {
  const rank = currentRank(data, game).maxDungeonRank;
  const index = Math.max(0, data.ranks.findIndex((r) => r.id === game.rank));
  return goldLimit(data, 3 * data.economy.get(rank).guild_fee * (1 + 0.25 * index / 2));
}

export function borrow(data, game, amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('借りる金額を1 G以上で入力してください。');
  if ((game.loan ?? 0) + amount > loanLimit(data, game)) throw new Error('融資の上限を超えています。');
  game.loan = (game.loan ?? 0) + amount;
  game.gold += amount;
  return `${amount} G 借りた。`;
}

export function repayLoan(game, amount) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('返す金額を1 G以上で入力してください。');
  const paid = Math.min(amount, game.gold, game.loan ?? 0);
  if (paid <= 0) throw new Error('返済できる金額がありません。');
  game.gold -= paid;
  game.loan -= paid;
  return `${paid} G 返済した。`;
}

