// 冒険の単語4択。期限到来の復習と新規を混ぜ、誤答は3問後に優先する。
// 日次の新規枠・初回出題ID・誤答の待ち時間は LearningStore で遠征をまたいで保持する。
import { loadSettings } from './storage.js?v=step9-debug-cleanup-1';

export const REASON = Object.freeze({ DUE: 'due', RETRY: 'retry', NEW: 'new', PRACTICE: 'practice' });
export const REASON_LABEL = Object.freeze({
  due: 'かすれたルーン（復習）', retry: 'もう一度', new: '新しいルーン', practice: '練習',
});

export class QuestionPicker {
  constructor({ lex, store, scheduler, stoneId, nowMs, state = null, newDailyLimit }) {
    Object.assign(this, { lex, store, scheduler, stoneId, nowMs });
    this.newLimit = scheduler.dailyNewLimit(newDailyLimit ?? loadSettings(store.storage).newDailyLimit);
    this.today = scheduler.dayOf(nowMs);
    this.asked = state?.asked ?? 0;
    this.lastAskedAt = new Map(state?.today === this.today ? state.lastAskedAt : []);
    this.retry = (state?.retry ?? []).filter(x => lex.wordsById.has(x.id)).map(x => ({ ...x }));
    this.mixCredit = state?.version === 2 && state.today === this.today ? state.mixCredit ?? 0 : 0;
    this.store.refresh();
    this.restoreRetries();
  }

  stoneWords() { return this.lex.wordsByStone.get(this.stoneId) ?? []; }

  restoreRetries() {
    this.retry = this.retry.filter(x => {
      const rec = this.store.get(x.id);
      return !rec || (rec.grade ?? (rec.streak ? 3 : 1)) === 1;
    });
    const answered = this.store.dailyTotal(this.today).answered;
    for (const [id, rec] of this.store.entries()) {
      if (rec.last < this.today || !this.lex.wordsById.has(id) || (rec.grade ?? (rec.streak ? 3 : 1)) !== 1) continue;
      const remaining = rec.retryDay === this.today ? Math.max(0, rec.retryAfter - answered)
        : this.scheduler.retryGap;
      const queued = this.retry.find(x => x.id === id);
      if (!queued) this.retry.push({ id, after: this.asked + remaining });
      else if (rec.retryAfter != null) queued.after = Math.min(queued.after, this.asked + remaining);
    }
  }

  /** 呼出時の時計で判定するため、戦闘中に午前4時をまたいでも更新される。 */
  next(nowMs = this.nowMs) {
    this.nowMs = nowMs;
    this.store.refresh();
    const today = this.scheduler.dayOf(nowMs);
    if (today !== this.today) {
      this.today = today;
      this.lastAskedAt.clear();
      this.mixCredit = 0;
    }
    this.restoreRetries();
    const previousMixCredit = this.mixCredit;
    const pick = (id, reason) => {
      // 初回表示の日次枠を保存できないなら問題をまだ表示しない。
      // 画面の保存エラー経路で再読込できるよう未確定の状態を戻す。
      if (reason === REASON.NEW && !this.store.markIntroduced(id, today)) {
        this.store.load();
        this.mixCredit = previousMixCredit;
        throw new Error('学習記録を保存できませんでした。');
      }
      this.asked++;
      this.lastAskedAt.set(id, this.asked);
      return { word: this.lex.wordsById.get(id), reason };
    };
    this.retry = this.retry.filter(x => this.lex.wordsById.has(x.id));
    // 復習の残数にかかわらず、待ち時間が過ぎた誤答を優先する。
    const ri = this.retry.findIndex(x => x.after <= this.asked);
    if (ri >= 0) return pick(this.retry.splice(ri, 1)[0].id, REASON.RETRY);

    const introduced = this.store.introducedIds();
    const known = w => this.store.get(w.id) || introduced.has(w.id) || this.lastAskedAt.has(w.id);
    const waiting = new Set(this.retry.map(x => x.id));
    const due = [...this.store.entries()].filter(([id, rec]) => this.lex.wordsById.has(id)
      && this.scheduler.isDue(rec, today) && !waiting.has(id) && !this.lastAskedAt.has(id));
    const r = rec => this.scheduler.currentRetrievability(rec, today);
    due.sort((a, b) => r(a[1]) - r(b[1]) || a[0].localeCompare(b[0]));
    const fresh = this.store.introducedCount(today) < this.newLimit
      ? this.stoneWords().find(w => !known(w)) : null;
    let seen = this.stoneWords().filter(known);
    // 選択した教材が未学習でも、上限後は他教材の既習語で冒険を続ける。
    if (!seen.length) seen = this.lex.words.filter(known);
    let practice = seen.filter(w => !waiting.has(w.id));
    const recent = Math.min(this.scheduler.retryGap, Math.max(0, practice.length - 1));
    const notRecent = practice.filter(w => this.asked - (this.lastAskedAt.get(w.id) ?? -Infinity) >= recent);
    if (notRecent.length) practice = notRecent;
    practice.sort((a, b) => (this.lastAskedAt.get(a.id) ?? -1) - (this.lastAskedAt.get(b.id) ?? -1)
      || r(this.store.get(a.id)) - r(this.store.get(b.id)));

    // 10通常枠で新規3問（復習50語超なら1問）。誤答の再出題は枠外。
    this.mixCredit = Math.min(199, this.mixCredit + Math.round(this.scheduler.newQuestionRatio(due.length) * 100));
    if (fresh && (this.mixCredit >= 100 || (!due.length && !practice.length))) {
      this.mixCredit = Math.max(0, this.mixCredit - 100);
      return pick(fresh.id, REASON.NEW);
    }
    if (due.length) return pick(due[0][0], REASON.DUE);
    if (practice.length) return pick(practice[0].id, REASON.PRACTICE);
    // 学習済みが少なく3問挟めない場合だけ、早めの再出題を許す。
    if (this.retry.length) return pick(this.retry.shift().id, REASON.RETRY);
    return null;
  }

  toState() {
    return { version: 2, stoneId: this.stoneId, today: this.today, asked: this.asked,
      lastAskedAt: [...this.lastAskedAt], retry: this.retry.map(x => ({ ...x })), mixCredit: this.mixCredit };
  }
  report(id, correct) {
    this.retry = this.retry.filter(x => x.id !== id);
    if (!correct) this.retry.push({ id, after: this.asked + this.scheduler.retryGap });
  }
}
