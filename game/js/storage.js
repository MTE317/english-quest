// ブラウザへの保存（localStorage）。
// 学習記録とゲームの進み具合は別のキーに保存する。全滅でゲームの進み具合を戻しても、学習記録はそのまま残すため。
//   学習記録   … LEARNING_KEY（単語ごとの状態・次の復習日・連続正解数・正誤の数、日ごとの合計）
//   進み具合   … SAVE_KEY（save.js が扱う。自動保存は1つだけ）

export const LEARNING_KEY = 'englishQuest.learning.v2';
export const SAVE_KEY = 'englishQuest.save.v2';
export const SAVE_V4_KEY = 'englishQuest.save.v4';
/** @deprecated SAVE_KEY と同じ */
export const PROGRESS_KEY = SAVE_KEY;
const DEBUG_DAY_OFFSET_KEY = 'englishQuest.debug.dayOffset';

// 1語ぶんの記録は配列で保存して小さくする（15,000語で1MB未満にするため）
// [s, d, last, due, correct, wrong, streak, streakDay, stage, grade, retryAfter?, retryDay?]
const STAGE_CODE = { learning: 1, learned: 2 };
const CODE_STAGE = { 1: 'learning', 2: 'learned' };

function pack(rec) {
  return [rec.s, rec.d, rec.last, rec.due, rec.correct, rec.wrong, rec.streak, rec.streakDay ?? -1, STAGE_CODE[rec.stage] ?? 1, ...(rec.retryAfter != null ? [rec.grade ?? null, rec.retryAfter, rec.retryDay] : rec.grade == null ? [] : [rec.grade])];
}
function unpack(a) {
  return {
    s: a[0], d: a[1], last: a[2], due: a[3], correct: a[4], wrong: a[5], streak: a[6],
    streakDay: a[7] < 0 ? null : a[7], stage: CODE_STAGE[a[8]] ?? 'learning',
    ...(a.length > 9 && a[9] != null ? { grade: a[9] } : {}),
    ...(a.length > 11 ? { retryAfter: a[10], retryDay: a[11] } : {}),
  };
}

export function safeStorage(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/** 読み込めなかった学習記録の写し（上書きで失わないように残す） */
export const LEARNING_BROKEN_KEY = `${LEARNING_KEY}.broken`;
/** 保存に失敗したときに window へ送る出来事。画面は案内を出す（ui/error-banner.js）。 */
export const STORAGE_ERROR_EVENT = 'englishquest:storage-error';

export function reportStorageError(kind, error) {
  console.warn('保存に失敗した', kind, error);
  try {
    globalThis.dispatchEvent?.(new CustomEvent(STORAGE_ERROR_EVENT, { detail: { kind, message: error?.message ?? String(error) } }));
  } catch {
    // 通知できない環境でもゲームは続ける。
  }
}

/** 容量不足などで書き込めなくても例外で画面を止めない。成功したら true。 */
export function writeStorage(storage, key, value, kind = key) {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch (error) {
    reportStorageError(kind, error);
    return false;
  }
}

let persistRequested = false;
/**
 * 保存領域を消されにくくするよう、ブラウザに永続化を頼む（Safari・Chrome）。
 * 許可されない場合も何もしない。Firefoxは確認画面が出るため頼まない。
 */
export function requestPersistentStorage(nav = globalThis.navigator) {
  if (persistRequested) return;
  persistRequested = true;
  try {
    const manager = nav?.storage;
    if (!manager?.persist || /Firefox\//.test(nav.userAgent ?? '')) return;
    Promise.resolve(manager.persisted?.() ?? false)
      .then(done => done || manager.persist())
      .catch(() => {});
  } catch {
    // 対応していないブラウザでは何もしない。
  }
}

/** 旧覚醒の達成日は確認テストの履歴として残す。点数や受験回数は推測しない。変えた試験のキーを返す。 */
function migrateConfirmationHistory(exams, awakened) {
  const changed = [];
  const ids = new Set([
    ...Object.keys(awakened),
    ...Object.keys(exams).filter((key) => key.startsWith('awakening:')).map((key) => key.slice('awakening:'.length)),
  ]);
  for (const id of ids) {
    const key = `confirmation:${id}`;
    if (exams[key]) continue;
    const legacy = exams[`awakening:${id}`] ?? {};
    const passedDays = [legacy.passedDay, awakened[id]?.day].filter(Number.isFinite);
    const passedDay = passedDays.length ? Math.min(...passedDays) : null;
    const lastFailDay = Number.isFinite(legacy.lastFailDay) ? legacy.lastFailDay : null;
    const days = [passedDay, lastFailDay].filter(Number.isFinite);
    exams[key] = {
      ...legacy, firstPassedDay: passedDay, passedDay,
      lastDay: days.length ? Math.max(...days) : null,
      lastPassed: passedDay != null && (lastFailDay == null || passedDay >= lastFailDay),
      legacyImported: true,
    };
    changed.push(key);
  }
  return changed;
}

const emptyPending = () => ({ words: new Set(), daily: new Map(), introduced: new Map(), read: new Set(), awakened: new Set(), exams: new Set() });

/**
 * 学習記録。get / set で1語ずつ扱い、set のたびに保存する。
 * 保存のたびに保存領域の最新の記録を読み直し、この画面で変えた分だけを重ねる。
 * 別のタブや戻る操作で残った古い画面が、新しい記録を古い・空の内容で上書きしないようにするため。
 */
export class LearningStore {
  constructor(storage) {
    this.storage = safeStorage(storage);
    this.words = new Map();
    this.everLearned = new Set();
    this.introduced = new Map(); // 学習日 → 初回出題した単語ID（未回答でも保持）
    this.daily = new Map(); // 学習の日付 → { answered, correct }
    this.read = new Set(); // 資料室で読み解いたルーン
    this.awakened = {}; // 旧版の覚醒履歴。能力・出題条件には使わず、互換のため保存する。
    this.exams = {}; // 試験 → { lastFailDay, passedDay }
    this.resetAt = 0; // 「学習記録をすべて消す」をした時刻。ほかの画面にも消去を伝える。
    this.pending = emptyPending(); // まだ保存できていない、この画面での変更
    this.saveError = null;
    this.load();
  }
  #clearMemory() {
    this.words.clear();
    this.everLearned = new Set();
    this.daily.clear();
    this.introduced.clear();
    this.read = new Set();
    this.awakened = {};
    this.exams = {};
    this.resetAt = 0;
  }
  /** 保存領域の学習記録を読む。壊れていたら写しを残して null。 */
  #readStored() {
    if (!this.storage) return null;
    let raw;
    try { raw = this.storage.getItem(LEARNING_KEY); } catch (e) { reportStorageError('learning-read', e); return null; }
    if (!raw) return null;
    try {
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('学習記録の形がおかしい');
      return obj;
    } catch (e) {
      console.warn('学習記録を読めなかった', e);
      try {
        if (!this.storage.getItem(LEARNING_BROKEN_KEY)) writeStorage(this.storage, LEARNING_BROKEN_KEY, raw, 'learning-broken');
      } catch {}
      return null;
    }
  }
  #apply(obj) {
    for (const [id, a] of Object.entries(obj.words ?? {})) if (Array.isArray(a)) this.words.set(id, unpack(a));
    for (const id of obj.everLearned ?? []) this.everLearned.add(id);
    for (const [id, rec] of this.words) if (rec.stage === 'learned') this.everLearned.add(id);
    for (const [day, a] of Object.entries(obj.daily ?? {})) this.daily.set(Number(day), { answered: a[0], correct: a[1] });
    for (const [day, ids] of Object.entries(obj.introduced ?? {})) {
      this.introduced.set(Number(day), new Set(ids));
    }
    for (const id of obj.read ?? []) this.read.add(id);
    Object.assign(this.awakened, obj.awakened ?? {});
    Object.assign(this.exams, obj.exams ?? {});
    this.resetAt = Math.max(this.resetAt, Number(obj.resetAt) || 0);
  }
  load() {
    this.#clearMemory();
    this.pending = emptyPending();
    try {
      const obj = this.#readStored();
      if (obj) this.#apply(obj);
      const migrated = migrateConfirmationHistory(this.exams, this.awakened);
      if (migrated.length) {
        for (const key of migrated) this.pending.exams.add(key);
        this.save();
      }
    } catch (e) {
      console.warn('学習記録を読めなかった', e);
    }
  }
  /** 他の画面が保存した最新の記録に、この画面の未保存の変更を重ねる。 */
  #merge(latest) {
    const latestReset = Number(latest.resetAt) || 0;
    if (latestReset > this.resetAt) {
      // 別の画面で学習記録が消された。この画面でまだ保存していない記録だけを残す。
      const words = [...this.pending.words].map(id => [id, this.words.get(id)]).filter(([, rec]) => rec);
      const daily = [...this.pending.daily];
      const introduced = [...this.pending.introduced];
      const read = [...this.pending.read].filter(id => this.read.has(id));
      const awakened = [...this.pending.awakened].map(id => [id, this.awakened[id]]).filter(([, value]) => value);
      const exams = [...this.pending.exams].map(key => [key, this.exams[key]]).filter(([, value]) => value);
      this.#clearMemory();
      this.#apply(latest);
      for (const [id, rec] of words) { this.words.set(id, rec); if (rec.stage === 'learned') this.everLearned.add(id); }
      for (const [day, delta] of daily) {
        const t = this.daily.get(day) ?? { answered: 0, correct: 0 };
        this.daily.set(day, { answered: t.answered + delta.answered, correct: t.correct + delta.correct });
      }
      for (const [day, ids] of introduced) {
        const merged = this.introduced.get(day) ?? new Set();
        for (const id of ids) merged.add(id);
        this.introduced.set(day, merged);
      }
      for (const id of read) this.read.add(id);
      for (const [id, value] of awakened) this.awakened[id] = value;
      for (const [key, value] of exams) this.exams[key] = value;
      return;
    }
    for (const [id, a] of Object.entries(latest.words ?? {})) {
      if (this.pending.words.has(id) || !Array.isArray(a)) continue;
      const theirs = unpack(a);
      const ours = this.words.get(id);
      if (!ours || (theirs.last ?? 0) >= (ours.last ?? 0)) this.words.set(id, theirs);
    }
    for (const id of latest.everLearned ?? []) this.everLearned.add(id);
    for (const [id, rec] of this.words) if (rec.stage === 'learned') this.everLearned.add(id);
    const days = new Set([...this.daily.keys(), ...Object.keys(latest.daily ?? {}).map(Number)]);
    for (const day of days) {
      const stored = latest.daily?.[day];
      const delta = this.pending.daily.get(day) ?? { answered: 0, correct: 0 };
      const mine = this.daily.get(day) ?? { answered: 0, correct: 0 };
      // 保存済みの合計（他の画面の分を含む）に、この画面の未保存の分を足す。
      // 保存領域の方が少ない（古い画面が上書きした）場合は、この画面が知っている合計を残す。
      const answered = Math.max(stored?.[0] ?? 0, mine.answered - delta.answered) + delta.answered;
      const correct = Math.max(stored?.[1] ?? 0, mine.correct - delta.correct) + delta.correct;
      this.daily.set(day, { answered, correct });
    }
    for (const [day, ids] of Object.entries(latest.introduced ?? {})) {
      const merged = this.introduced.get(Number(day)) ?? new Set();
      for (const id of ids) merged.add(id);
      this.introduced.set(Number(day), merged);
    }
    for (const id of latest.read ?? []) this.read.add(id);
    for (const [id, value] of Object.entries(latest.awakened ?? {})) if (!this.pending.awakened.has(id)) this.awakened[id] = value;
    for (const [key, value] of Object.entries(latest.exams ?? {})) if (!this.pending.exams.has(key)) this.exams[key] = value;
  }
  #serialize() {
    const words = {};
    for (const [id, rec] of this.words) words[id] = pack(rec);
    const daily = {};
    for (const [day, t] of this.daily) daily[day] = [t.answered, t.correct];
    return JSON.stringify({
      v: 2, words, introduced: Object.fromEntries([...this.introduced].map(([day, ids]) => [day, [...ids]])), everLearned: [...this.everLearned], daily, read: [...this.read], awakened: this.awakened, exams: this.exams,
      ...(this.resetAt ? { resetAt: this.resetAt } : {}),
    });
  }
  /** 保存できたら true。失敗しても変更は覚えておき、次の保存で書き込む。 */
  save() {
    if (!this.storage) return false;
    const latest = this.#readStored();
    if (latest) this.#merge(latest);
    if (!writeStorage(this.storage, LEARNING_KEY, this.#serialize(), 'learning')) {
      this.saveError = new Error('学習記録を保存できませんでした');
      return false;
    }
    this.pending = emptyPending();
    this.saveError = null;
    return true;
  }
  get(id) { return this.words.get(id) ?? null; }
  set(id, rec) {
    this.words.set(id, rec);
    this.pending.words.add(id);
    if (rec?.stage === 'learned') this.everLearned.add(id);
    this.save();
  }
  /** 1問答えたことを記録する：単語の記録を置きかえ、その日の合計（解いた数・正解数）を足して保存 */
  recordAnswer(id, rec, day, correct, { retryGap = 3 } = {}) {
    if (!this.words.has(id) && !this.wasIntroduced(id)) this.markIntroduced(id, day, false);
    const answered = this.dailyTotal(day).answered + 1;
    this.words.set(id, correct ? rec : { ...rec, retryAfter: answered + retryGap, retryDay: day });
    this.pending.words.add(id);
    if (rec?.stage === 'learned') this.everLearned.add(id);
    const t = this.daily.get(day) ?? { answered: 0, correct: 0 };
    this.daily.set(day, { answered: t.answered + 1, correct: t.correct + (correct ? 1 : 0) });
    const delta = this.pending.daily.get(day) ?? { answered: 0, correct: 0 };
    this.pending.daily.set(day, { answered: delta.answered + 1, correct: delta.correct + (correct ? 1 : 0) });
    this.save();
  }
  /** 初回表示を記録する。帰還・再読込・教材変更でも日次枠を戻さない。 */
  markIntroduced(id, day, save = true) {
    if (this.words.has(id) || this.wasIntroduced(id)) return;
    const ids = this.introduced.get(day) ?? new Set();
    ids.add(id);
    this.introduced.set(day, ids);
    const pending = this.pending.introduced.get(day) ?? new Set();
    pending.add(id);
    this.pending.introduced.set(day, pending);
    if (save) this.save();
  }
  wasIntroduced(id) { return [...this.introduced.values()].some(ids => ids.has(id)); }
  introducedCount(day) { return this.introduced.get(day)?.size ?? 0; }
  introducedIds() { return new Set([...this.introduced.values()].flatMap(ids => [...ids])); }
  /** 他の画面の変更を取り込み、未保存データは保持する。 */
  refresh() {
    const latest = this.#readStored();
    if (latest) this.#merge(latest);
  }
  /** その日の合計 */
  dailyTotal(day) { return this.daily.get(day) ?? { answered: 0, correct: 0 }; }
  entries() { return this.words.entries(); }
  get size() { return this.words.size; }
  /** 保存している文字数（容量の目安） */
  byteSize() { try { return this.storage?.getItem(LEARNING_KEY)?.length ?? 0; } catch { return 0; } }
  /** 資料室で読み解いた（予習カードを見た） */
  markRead(ids) { for (const id of ids) { this.read.add(id); this.pending.read.add(id); } this.save(); }
  isRead(id) { return this.read.has(id) || this.words.has(id); }
  /** @deprecated 旧データを扱う場合だけ使用。新しい確認テストは recordConfirmation で記録する。 */
  setAwakened(stoneId, day) {
    this.awakened[stoneId] = { day };
    this.pending.awakened.add(stoneId);
    for (const key of migrateConfirmationHistory(this.exams, this.awakened)) this.pending.exams.add(key);
    this.save();
  }
  confirmationResult(stoneId) { return this.exams[`confirmation:${stoneId}`] ?? null; }
  /** 任意テストは何度でも受けられる。結果だけを記録し、ゲームの進み具合は変えない。 */
  recordConfirmation(stoneId, { correct, total, day, passed }) {
    if (!Number.isInteger(total) || total <= 0 || !Number.isInteger(correct) || correct < 0 || correct > total) {
      throw new Error('確認テストの回答数が正しくありません。');
    }
    const previous = this.confirmationResult(stoneId) ?? {};
    const rate = correct / total;
    const best = previous.bestRate == null || rate > previous.bestRate;
    this.setExam(`confirmation:${stoneId}`, {
      attempts: (previous.attempts ?? 0) + 1,
      lastDay: day, lastCorrect: correct, lastTotal: total, lastPassed: passed,
      firstPassedDay: previous.firstPassedDay ?? previous.passedDay ?? (passed ? day : null),
      passedDay: passed ? day : previous.passedDay ?? null,
      lastFailDay: passed ? previous.lastFailDay ?? null : day,
      ...(best ? { bestRate: rate, bestCorrect: correct, bestTotal: total } : {}),
    });
  }
  setExam(key, value) {
    this.exams[key] = { ...(this.exams[key] ?? {}), ...value };
    this.pending.exams.add(key);
    this.save();
  }
  /** すべて消す。消した時刻を残し、ほかの画面の古い記録で復活させない。 */
  clear() {
    this.#clearMemory();
    this.pending = emptyPending();
    this.resetAt = Date.now();
    if (this.storage) writeStorage(this.storage, LEARNING_KEY, this.#serialize(), 'learning');
  }
}

/** ゲームの進み具合（自動保存）だけを消す。学習記録には触らない。 */
export function clearProgress(storage) {
  try { safeStorage(storage)?.removeItem(SAVE_KEY); } catch (error) { reportStorageError('progress-clear', error); }
}

// ---- 動作確認用：日付をずらす ----
export function getDebugDayOffset(storage) {
  try { return Number(safeStorage(storage)?.getItem(DEBUG_DAY_OFFSET_KEY) ?? 0) || 0; } catch { return 0; }
}
export function setDebugDayOffset(days, storage) {
  const s = safeStorage(storage);
  if (!s) return;
  if (days) s.setItem(DEBUG_DAY_OFFSET_KEY, String(days));
  else s.removeItem(DEBUG_DAY_OFFSET_KEY);
}
/** いまの時刻（動作確認用のずらしを含む） */
export function now(storage) {
  return Date.now() + getDebugDayOffset(storage) * 86400000;
}

const SETTINGS_KEY = 'englishQuest.settings.v1';

export function loadSettings(storage) {
  try { return JSON.parse(safeStorage(storage)?.getItem(SETTINGS_KEY) || '{}') ?? {}; }
  catch { return {}; }
}

export function saveSettings(settings, storage) {
  writeStorage(safeStorage(storage), SETTINGS_KEY, JSON.stringify(settings), 'settings');
}
