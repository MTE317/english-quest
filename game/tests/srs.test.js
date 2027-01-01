import test from 'node:test';
import assert from 'node:assert/strict';
import { Scheduler, STAGE, dayIndex, dayToString } from '../js/srs.js';
import { LearningStore, LEARNING_KEY, SAVE_KEY } from '../js/storage.js';
import { GameSession } from '../js/save.js';
import { readJson, MemoryStorage, DAY, T0 } from './helpers.js';

const sch = new Scheduler(readJson('srs.json'));

test('srs.json の desired_retention を使う', () => {
  assert.equal(sch.retention, readJson('srs.json').desired_retention);
  assert.ok(!sch.usedFallbacks.includes('desired_retention'));
  assert.ok(!sch.usedFallbacks.includes('new_daily_default'));
});

test('次の復習日は、思い出せる確率が約9割に下がるころ', () => {
  const rec = sch.review(null, true, T0);
  const t = rec.due - rec.last;
  const r = sch.retrievability(t, rec.s);
  assert.ok(Math.abs(r - 0.9) < 0.03, `R=${r}`);
});

test('正解が続くと間隔が伸び、間違えると縮む', () => {
  let rec = null;
  let t = T0;
  const intervals = [];
  for (let i = 0; i < 4; i++) {
    rec = sch.review(rec, true, t);
    intervals.push(rec.due - rec.last);
    t += (rec.due - rec.last) * DAY;
  }
  for (let i = 1; i < intervals.length; i++) assert.ok(intervals[i] > intervals[i - 1], intervals.join(','));
  const before = rec.s;
  rec = sch.review(rec, false, t);
  assert.ok(rec.s < before);
  assert.equal(rec.due - rec.last, 1);
});

test('習得には安定度30日と異なる学習日で3回以上の連続正解が必要', () => {
  assert.equal(sch.stageOf({ s: 29.99, streak: 3, grade: 3 }), STAGE.LEARNING);
  assert.equal(sch.stageOf({ s: 30, streak: 3, grade: 3 }), STAGE.LEARNED);
  assert.equal(sch.stageOf({ s: 50, streak: 1, grade: 3 }), STAGE.LEARNING);
  assert.equal(sch.stageOf({ s: 50, streak: 3, grade: 1 }), STAGE.LEARNING);
  const first = sch.reviewGrade(null, 4, T0);
  const second = sch.reviewGrade(first, 4, T0);
  assert.equal(second.stage, STAGE.LEARNING);
  assert.equal(second.s, first.s);
  assert.equal(second.due, first.due);
});

test('自己評価で間隔を決め、4択の正誤はそのまま保存する', () => {
  const store = new LearningStore(new MemoryStorage());
  const first = sch.review(null, true, T0);
  const time = T0 + 4 * DAY;
  const again = sch.reviewGrade(first, 1, time, true);
  const good = sch.reviewGrade(first, 3, time, true);
  const easy = sch.reviewGrade(first, 4, time, true);
  assert.ok(easy.due > good.due && good.due > again.due);
  store.recordAnswer('word', again, sch.dayOf(time), true);
  const restored = new LearningStore(store.storage);
  assert.deepEqual(restored.dailyTotal(sch.dayOf(time)), { answered: 1, correct: 1 });
  assert.equal(restored.get('word').correct, 2);
  assert.equal(restored.get('word').wrong, 0);
  assert.equal(restored.get('word').grade, 1);
});

test('旧版の習得済み記録は現在の安定度で判定しても累積実績に残る', () => {
  const memory = new MemoryStorage();
  memory.setItem(LEARNING_KEY, JSON.stringify({ words: { word: [14, 4, 5, 19, 3, 0, 3, 5, 2] } }));
  const store = new LearningStore(memory);
  assert.equal(sch.stageOf(store.get('word')), STAGE.LEARNING);
  store.recordAnswer('word', sch.review(store.get('word'), false, T0), sch.dayOf(T0), false);
  assert.ok(new LearningStore(memory).everLearned.has('word'));
});

test('新規上限は100・300・500語、初期値300。復習量は出題割合だけを変える', () => {
  for (const n of [100, 300, 500]) assert.equal(sch.dailyNewLimit(String(n)), n);
  for (const n of [undefined, null, 0, 15, 50, 150, 999, 'oops']) assert.equal(sch.dailyNewLimit(n), 300);
  assert.equal(sch.newQuestionRatio(0), 0.7);
  assert.equal(sch.practiceGap, 20);
  assert.equal(sch.newQuestionRatio(50), 0.3);
  assert.equal(sch.newQuestionRatio(51), 0.1);
});

test('srs.json の数の項目を使い、説明の文だけの fsrs_w は FALLBACK を使う', () => {
  assert.deepEqual(sch.usedFallbacks, ['fsrs_w']);
  assert.equal(sch.w.length, 19);
  assert.equal(sch.dayBoundaryHour, readJson('srs.json').day_boundary_hour);
});

test('学習の日付は午前4時で切り替わる', () => {
  const night = new Date(2026, 10, 22, 3, 59).getTime();
  const morning = new Date(2026, 10, 22, 4, 0).getTime();
  assert.equal(sch.dayOf(night) + 1, sch.dayOf(morning));
  assert.equal(sch.dayOf(new Date(2026, 10, 21, 23, 0).getTime()), sch.dayOf(night));
});

test('日ごとの合計（解いた数・正解数）を残す', () => {
  const mem = new MemoryStorage();
  const store = new LearningStore(mem);
  const day = sch.dayOf(T0);
  store.recordAnswer('lx_r1_001', sch.review(null, true, T0), day, true);
  store.recordAnswer('lx_r1_002', sch.review(null, false, T0), day, false);
  store.recordAnswer('lx_r1_003', sch.review(null, true, T0 + DAY), day + 1, true);
  const again = new LearningStore(mem);
  assert.deepEqual(again.dailyTotal(day), { answered: 2, correct: 1 });
  assert.deepEqual(again.dailyTotal(day + 1), { answered: 1, correct: 1 });
  assert.equal(again.get('lx_r1_002').wrong, 1);
});

test('学習記録とゲームの進み具合は別のキー。進み具合を消しても学習記録は残る', () => {
  const mem = new MemoryStorage();
  const store = new LearningStore(mem);
  const rec = sch.review(null, true, T0);
  store.set('lx_r1_001', rec);
  const session = new GameSession({ storage: mem });
  assert.equal(session.startNew({ gold: 100, affixRulesGeneration: 2 }), true);
  assert.ok(mem.getItem(SAVE_KEY));
  assert.equal(session.deleteSave(), true);
  assert.equal(JSON.parse(mem.getItem(SAVE_KEY)).game, null);
  const again = new LearningStore(mem);
  assert.deepEqual(again.get('lx_r1_001'), rec);
  assert.ok(mem.getItem(LEARNING_KEY));
});

test('15,000語の学習記録が1MB未満', () => {
  const mem = new MemoryStorage();
  const store = new LearningStore(mem);
  let rec = sch.review(null, true, T0);
  rec = sch.review(rec, true, T0 + 5 * DAY);
  for (let i = 0; i < 15000; i++) store.words.set(`lx_r12_${String(i).padStart(5, '0')}`, rec);
  store.save();
  assert.ok(store.byteSize() < 1024 * 1024, `${store.byteSize()} bytes`);
});

test('dayIndex は（切り替わりの時刻を指定しなければ）0時で切り替わる', () => {
  const a = new Date(2026, 10, 21, 0, 1).getTime();
  const b = new Date(2026, 10, 21, 23, 59).getTime();
  assert.equal(dayIndex(a), dayIndex(b));
  assert.equal(dayIndex(b + 2 * 60000), dayIndex(a) + 1);
});


test('夏時間切替日も端末の午前4時で学習日が切り替わる', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    for (const [month, date, before, after] of [
      [2, 14, '2027-03-13', '2027-03-14'], // spring forward
      [10, 7, '2027-11-06', '2027-11-07'], // fall back
    ]) {
      assert.equal(dayToString(dayIndex(new Date(2027, month, date, 3, 59).getTime(), 4)), before);
      assert.equal(dayToString(dayIndex(new Date(2027, month, date, 4, 0).getTime(), 4)), after);
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});
