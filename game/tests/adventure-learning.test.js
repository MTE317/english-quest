import test from 'node:test';
import assert from 'node:assert/strict';
import { Scheduler } from '../js/srs.js';
import { LearningStore, LEARNING_KEY, saveSettings } from '../js/storage.js';
import { QuestionPicker, REASON } from '../js/picker.js';
import { learningStatistics } from '../js/learning-stats.js';
import { realLearningCatalog, readJson, MemoryStorage, T0, DAY } from './helpers.js';

const catalog = realLearningCatalog();
const lex = catalog.lexicon;
const sch = new Scheduler(readJson('srs.json'));
const day = sch.dayOf(T0);
const create = (store, extra = {}) => new QuestionPicker({ lex, store, scheduler: sch, stoneId: '00', nowMs: T0, ...extra });
function answer(picker, store, correct = true, time = T0) {
  const q = picker.next(time);
  assert.ok(q?.word);
  store.recordAnswer(q.word.id, sch.review(store.get(q.word.id), correct, time), sch.dayOf(time), correct);
  picker.report(q.word.id, correct);
  return q;
}
function fillDue(store, count, time = T0 - 30 * DAY) {
  for (const word of lex.words.slice(300, 300 + count)) store.words.set(word.id, sch.review(null, true, time));
  store.save();
}

for (const limit of [100, 300, 500]) {
  test(`新規${limit}語は遠征・教材変更・再読込を通算し、上限後も回答できる`, () => {
    const memory = new MemoryStorage();
    saveSettings({ newDailyLimit: String(limit) }, memory);
    let store = new LearningStore(memory);
    let picker = create(store);
    const newIds = new Set();
    for (let i = 0; i < limit * 2 + 20; i++) {
      if (i === 70 || i === 140) {
        store = new LearningStore(memory);
        picker = create(store, { stoneId: i === 70 ? '01' : '00' });
      }
      const q = answer(picker, store);
      if (q.reason === REASON.NEW) {
        assert.ok(!newIds.has(q.word.id));
        newIds.add(q.word.id);
      }
    }
    assert.equal(newIds.size, limit);
    assert.equal(new LearningStore(memory).introducedCount(day), limit);
    for (let i = 0; i < 10; i++) assert.notEqual(answer(picker, store).reason, REASON.NEW);
  });
}

test('未回答の初回表示も枠を使い、再表示・別タブで二重計上しない', () => {
  const memory = new MemoryStorage();
  const a = new LearningStore(memory), b = new LearningStore(memory);
  const q = create(a).next();
  assert.equal(a.introducedCount(day), 1);
  b.refresh();
  b.markIntroduced(q.word.id, day);
  assert.equal(new LearningStore(memory).introducedCount(day), 1);
  b.markIntroduced(lex.words[100].id, day);
  a.markIntroduced(lex.words[101].id, day);
  assert.equal(new LearningStore(memory).introducedCount(day), 3);
  const returned = create(new LearningStore(memory)).next();
  assert.notEqual(returned.reason, REASON.NEW);
});

test('新規枠の保存失敗時は未記録の単語を表示せず、復旧後に同じ初回枠を一度だけ使用', () => {
  const memory = new MemoryStorage();
  const set = memory.setItem.bind(memory);
  let block = true;
  memory.setItem = (key, value) => {
    if (block && key === LEARNING_KEY) throw Error('injected learning write failure');
    set(key, value);
  };
  const store = new LearningStore(memory);
  const picker = create(store);
  const initial = picker.toState();
  assert.throws(() => picker.next(), /学習記録を保存できませんでした/);
  assert.deepEqual(picker.toState(), initial);
  assert.equal(store.introducedCount(day), 0);
  assert.equal(new LearningStore(memory).introducedCount(day), 0);
  block = false;
  const q = picker.next();
  assert.equal(q.reason, REASON.NEW);
  assert.equal(q.word.id, lex.wordsByStone.get('00')[0].id);
  assert.equal(new LearningStore(memory).introducedCount(day), 1);
});

test('古いタブも上限到達を取り込み、新しい教材から上限を超えて出さない', () => {
  const memory = new MemoryStorage();
  const old = new LearningStore(memory), current = new LearningStore(memory);
  const picker = create(old, { stoneId: '01', newDailyLimit: 100 });
  for (const w of lex.words.slice(0, 100)) current.markIntroduced(w.id, day, false);
  current.save();
  const q = picker.next();
  assert.equal(old.introducedCount(day), 100);
  assert.notEqual(q.reason, REASON.NEW);
});

test('午前4時を戦闘中に越えると新規枠と期限到来の復習を更新する', () => {
  const before = new Date(2026, 10, 22, 3, 59).getTime();
  const after = new Date(2026, 10, 22, 4, 0).getTime();
  const oldDay = sch.dayOf(before);
  const store = new LearningStore(new MemoryStorage());
  for (const w of lex.words.slice(0, 100)) store.markIntroduced(w.id, oldDay, false);
  const dueWord = lex.words[100];
  store.set(dueWord.id, { ...sch.review(null, true, before), due: oldDay + 1 });
  const picker = create(store, { nowMs: before, newDailyLimit: 100 });
  assert.notEqual(answer(picker, store, true, before).reason, REASON.NEW);
  const next = answer(picker, store, true, after);
  assert.equal(next.word.id, dueWord.id);
  assert.equal(next.reason, REASON.DUE);
  let fresh;
  for (let i = 0; i < 4 && !fresh; i++) {
    const q = answer(picker, store, true, after);
    if (q.reason === REASON.NEW) fresh = q;
  }
  assert.ok(fresh);
  assert.equal(store.introducedCount(oldDay), 100);
  assert.equal(store.introducedCount(oldDay + 1), 1);
  assert.ok(create(new LearningStore(store.storage), { nowMs: after, state: picker.toState() }).next(after));
});

for (const [count, expected] of [[40, 3], [100, 1]]) {
  test(`復習${count}語なら10通常問に新規${expected}語を混ぜる`, () => {
    const store = new LearningStore(new MemoryStorage());
    fillDue(store, count);
    const picker = create(store);
    const questions = Array.from({ length: 10 }, () => answer(picker, store));
    assert.equal(questions.filter(q => q.reason === REASON.NEW).length, expected);
    assert.equal(questions.filter(q => q.reason === REASON.DUE).length, 10 - expected);
    assert.equal(picker.newLimit, 300);
  });
}

test('復習が50語以下に減ったら新規の割合を戻す', () => {
  const store = new LearningStore(new MemoryStorage());
  fillDue(store, 51);
  const picker = create(store);
  const first = answer(picker, store);
  assert.equal(first.reason, REASON.DUE);
  assert.equal(Array.from({ length: 10 }, () => answer(picker, store)).filter(q => q.reason === REASON.NEW).length, 3);
});

test('100語の復習があっても誤答は他の3問を挟んで再出題する', () => {
  const store = new LearningStore(new MemoryStorage());
  fillDue(store, 100);
  const picker = create(store);
  const wrong = answer(picker, store, false);
  for (let i = 0; i < 3; i++) assert.notEqual(answer(picker, store).word.id, wrong.word.id);
  const retry = answer(picker, store);
  assert.equal(retry.word.id, wrong.word.id);
  assert.equal(retry.reason, REASON.RETRY);
});

test('誤答の待ち時間は帰還・別教材・再読込をまたいでも引き継ぐ', () => {
  const memory = new MemoryStorage();
  let store = new LearningStore(memory);
  fillDue(store, 100);
  let picker = create(store);
  const wrong = answer(picker, store, false);
  answer(picker, store);
  store = new LearningStore(memory);
  picker = create(store, { stoneId: '01' });
  for (let i = 0; i < 2; i++) assert.notEqual(answer(picker, store).word.id, wrong.word.id);
  const retry = answer(picker, store);
  assert.equal(retry.word.id, wrong.word.id);
  assert.equal(retry.reason, REASON.RETRY);
  assert.equal(store.get(wrong.word.id).due, day + 1);
  assert.equal(store.get(wrong.word.id).retryAfter, undefined);
});

test('前日以前の誤答は通常の期限到来復習に入り、新規を塞がない', () => {
  const store = new LearningStore(new MemoryStorage());
  for (const w of lex.words.slice(300, 400)) store.words.set(w.id, sch.review(null, false, T0 - DAY));
  store.save();
  const picker = create(store);
  const questions = Array.from({ length: 10 }, () => answer(picker, store));
  assert.equal(questions.filter(q => q.reason === REASON.NEW).length, 1);
});

test('同日に100回正解しても安定度・復習日・習得段階は上昇しない', () => {
  const first = sch.review(null, true, T0);
  let rec = first;
  for (let i = 0; i < 99; i++) rec = sch.review(rec, true, T0 + 1000 * i);
  assert.equal(rec.s, first.s);
  assert.equal(rec.due, first.due);
  assert.equal(rec.stage, 'learning');
  assert.equal(rec.streak, 1);
  assert.equal(rec.correct, 100);
});

test('期限前の反復で復習予定が先送りされず、期限到来の正解で間隔が伸びる', () => {
  const first = sch.review(null, true, T0);
  let rec = sch.review(first, true, T0 + DAY);
  assert.equal(rec.due, first.due);
  assert.equal(rec.s, first.s);
  rec = sch.review(rec, true, T0 + 2 * DAY);
  assert.equal(rec.due, first.due);
  rec = sch.review(rec, true, T0 + (first.due - day) * DAY);
  assert.ok(rec.s > first.s);
});

test('誤答直後に繰り返し正解しても翌日復習を維持する', () => {
  let rec = sch.review(null, true, T0 - 100 * DAY);
  rec = sch.review(rec, true, T0 - 50 * DAY);
  rec = sch.review(rec, true, T0);
  assert.equal(rec.stage, 'learned');
  rec = sch.review(rec, false, T0);
  const stability = rec.s;
  for (let i = 0; i < 30; i++) rec = sch.review(rec, true, T0);
  assert.equal(rec.s, stability);
  assert.equal(rec.due, day + 1);
  assert.equal(rec.stage, 'learning');
  assert.equal(rec.streak, 1);
});

test('新しい記録と旧形式は保存・再読込でき、リセットで新規枠も消える', () => {
  const memory = new MemoryStorage();
  memory.setItem(LEARNING_KEY, JSON.stringify({ words: { old: [34.7, 4, day, day + 35, 8, 0, 1, day, 2] } }));
  const oldTab = new LearningStore(memory);
  assert.equal(sch.stageOf(oldTab.get('old')), 'learning');
  assert.ok(oldTab.everLearned.has('old'));
  const current = new LearningStore(memory);
  const picker = create(current);
  const q = answer(picker, current, false);
  const loaded = new LearningStore(memory);
  assert.deepEqual(loaded.get(q.word.id), current.get(q.word.id));
  assert.equal(loaded.introducedCount(day), 1);
  loaded.clear();
  oldTab.save();
  assert.equal(new LearningStore(memory).introducedCount(day), 0);
});

test('英作文・チャンクは対象外。旧履歴は残すが復習・習得・回答日数に混ぜない', () => {
  const store = new LearningStore(new MemoryStorage());
  const game = { chants: { records: { phrase: { s: 100, stage: 'learned', due: day - 1 } },
    masteredIds: ['phrase'], dailyHistory: { [day]: { answered: 100 } } } };
  const snapshot = structuredClone(game);
  const stats = learningStatistics(catalog, store, game, sch, day);
  assert.deepEqual(catalog.activeLearningTypes, ['words']);
  assert.equal(stats.words.due, 0);
  assert.equal(stats.phrases, undefined);
  assert.equal(stats.chunks, undefined);
  assert.deepEqual(stats.days, []);
  assert.deepEqual(game, snapshot);
  assert.equal(catalog.phrases.length, 1183);
  assert.ok(catalog.words.some(w => w.exampleEn));
  assert.ok(catalog.lexicon.words.every(w => catalog.wordsById.has(w.id)));
});


test('学習初日は20問以上空くまで正解済みの単語を繰り返さない', () => {
  const memory = new MemoryStorage();
  const positions = new Map();
  for (let i = 0; i < 100; i++) {
    // 1問ごとに別遠征に出る最も厳しい場合でも共有履歴を使う。
    const store = new LearningStore(memory);
    const q = answer(create(store), store);
    if (positions.has(q.word.id)) assert.ok(i - positions.get(q.word.id) - 1 >= 20);
    if (i < 21) assert.equal(q.reason, REASON.NEW);
    positions.set(q.word.id, i);
  }
  assert.ok(positions.size >= 70);
  assert.equal(new LearningStore(memory).questionHistory(day).asked, 100);
});

test('候補が十分な場合、復習期限到来なしの10通常枠は新規7問', () => {
  const memory = new MemoryStorage();
  const store = new LearningStore(memory);
  for (const w of lex.words.slice(0, 100)) store.words.set(w.id, sch.review(null, true, T0));
  store.save();
  const qs = Array.from({ length: 10 }, () => {
    const nextStore = new LearningStore(memory);
    return answer(create(nextStore), nextStore);
  });
  assert.equal(qs.filter(q => q.reason === REASON.NEW).length, 7);
  assert.equal(qs.filter(q => q.reason === REASON.PRACTICE).length, 3);
});

test('狭い教材では全語を先に出し、候補不足時のみ間隔を短縮する', () => {
  const store = new LearningStore(new MemoryStorage());
  const stoneId = '01-04';
  const ids = lex.wordsByStone.get(stoneId).map(w => w.id);
  assert.equal(ids.length, 11);
  const picker = create(store, { stoneId });
  const qs = Array.from({ length: 33 }, () => answer(picker, store));
  assert.deepEqual(qs.slice(0, 11).map(q => q.word.id), ids);
  assert.deepEqual(qs.slice(11, 22).map(q => q.word.id), ids);
  assert.deepEqual(qs.slice(22).map(q => q.word.id), ids);
});

test('別タブの古い保存と学習日変更・学習記録全消去でも共有履歴を正しく扱う', () => {
  const memory = new MemoryStorage();
  const a = new LearningStore(memory);
  const b = new LearningStore(memory);
  const pa = create(a), pb = create(b);
  const first = answer(pa, a);
  const second = answer(pb, b);
  assert.notEqual(first.word.id, second.word.id);
  a.save();
  assert.equal(new LearningStore(memory).questionHistory(day).asked, 2);
  const next = T0 + DAY;
  answer(pa, a, true, next);
  assert.equal(new LearningStore(memory).questionHistory(day), null);
  assert.equal(new LearningStore(memory).questionHistory(day + 1).lastAskedAt.size, 1);
  a.clear();
  b.save();
  assert.equal(new LearningStore(memory).questionHistory(day + 1), null);
  assert.equal(answer(pb, b).word.id, lex.wordsByStone.get('00')[0].id);
});

test('新規上限を下げても既存枠は失わず、同じ遠征で上げれば追加できる', () => {
  const memory = new MemoryStorage();
  saveSettings({ newDailyLimit: '300' }, memory);
  const store = new LearningStore(memory);
  for (const w of lex.words.slice(0, 120)) store.markIntroduced(w.id, day, false);
  store.save();
  const picker = create(store);
  saveSettings({ newDailyLimit: '100' }, memory);
  for (let i = 0; i < 10; i++) assert.notEqual(answer(picker, store).reason, REASON.NEW);
  assert.equal(store.introducedCount(day), 120);
  saveSettings({ newDailyLimit: '500' }, memory);
  assert.ok(Array.from({ length: 10 }, () => answer(picker, store)).some(q => q.reason === REASON.NEW));
  assert.ok(store.introducedCount(day) > 120);
});
