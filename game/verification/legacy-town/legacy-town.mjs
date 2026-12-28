// 廃止した掲示板とバッグ拡張の検証用。公開ゲームからは読み込まない。
import { roundGold, goldScale } from '../../js/gold.js';
import { allowedDungeons } from '../../js/dungeon.js';
import { currentRank } from './rank.js';
import { monsterPool } from '../../js/encounter.js';
import { calendarOf } from '../../js/town.js';
import { matchesNeed, parseMaterialNeed } from './material-needs.js';

// ---------------- ギルド：クエスト ----------------
const questRules = (data) => data.balance.quest_board ?? {};
const finiteMoney = (n) => Number.isFinite(Number(n)) ? Math.max(0, Math.floor(Number(n))) : 0;

/** 掲示する未受注の件数。同時受注の上限とは別に管理する。 */
export function boardSize(data, game) {
  const configured = Number(questRules(data).size);
  if (Number.isSafeInteger(configured) && configured > 0) return configured;
  return 3;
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
  fillBoard(data, game, rng);
  return lines;
}

function unlockReportedHuntJobs(data, game, quest) {
  if (!['hunt', 'bounty'].includes(quest.type) || !quest.defeatedStatusIds?.length) return [];
  const messages = [];
  game.unlockedJobs ??= [];
  for (const rule of data.jobUnlocks.values()) {
    if (rule.method !== '討伐報告' || !quest.defeatedStatusIds.includes(rule.report_enemy_status)) continue;
    const job = data.jobsById.get(rule.job_id);
    if (!job?.publicRelease || job.skillsReady === false || game.unlockedJobs.includes(job.id)) continue;
    game.unlockedJobs.push(job.id);
    messages.push(`${job.name}を解放した！`);
  }
  return messages;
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

/** 会費の段階：踏破したダンジョンのいちばん高い★（sim と同じ） */
export function feeTier(data, game) {
  const ranks = Object.keys(game.cleared ?? {}).map((id) => data.dungeons.get(id)?.rank ?? 1);
  return Math.max(1, ...ranks);
}
