import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLexicon } from '../verification/legacy-learning/lexicon.js';
import { Scheduler } from '../js/srs.js';
import { LearningStore } from '../js/storage.js';
import { QuestionPicker, REASON } from '../js/picker.js';
import { makePracticeQuestion, makeQuestion, questionSpeech, DIRECTION, choiceConflict, quizPartOfSpeech } from '../js/quiz.js';
import { QUIZ_POS_BY_ID, QUIZ_EXCLUSION_GROUPS } from '../js/quiz-choice-data.js';
import { readJson, realLexicon, MemoryStorage, seededRng, DAY, T0 } from './helpers.js';

const lex = realLexicon();
const srs = readJson('srs.json');
const sch = new Scheduler(srs);

test('読み上げは表示した英語を使い、日本語の問題では回答まで正解を伏せる', () => {
  const prompt = 'I left my current job.';
  assert.deepEqual(questionSpeech({ direction: DIRECTION.EN_JA, prompt }), { prompt, answer: prompt });
  for (const format of ['meaning', 'situation']) {
    assert.deepEqual(questionSpeech({
      direction: DIRECTION.JA_EN, format, prompt: '今の仕事を辞めました。',
      choices: [{ text: 'I am looking for a job.' }, { text: prompt }], answerIndex: 1,
    }), { prompt: null, answer: prompt });
  }
});

test('穴埋めは空欄のまま出題を読み、回答後に完成した英文を読む', () => {
  const q = {
    direction: DIRECTION.JA_EN, format: 'cloze', prompt: '私はサポートを担当しています。\nI am ＿＿＿ support.',
    choices: [{ text: 'responsible for' }], answerIndex: 0,
  };
  assert.deepEqual(questionSpeech(q), { prompt: 'I am blank support.', answer: 'I am responsible for support.' });
});

test('4択：選択肢は4つ、正解は1つ、同じ表示はない', () => {
  const rng = seededRng(7);
  for (const w of lex.words) {
    for (const direction of [DIRECTION.EN_JA, DIRECTION.JA_EN]) {
      for (const familiar of [false, true]) {
        const q = makeQuestion(w, lex, { direction, familiar, rng });
        assert.equal(q.choices.length, 4);
        assert.equal(new Set(q.choices.map((c) => c.text)).size, 4);
        assert.equal(q.choices[q.answerIndex].id, w.id);
        assert.equal(q.prompt, direction === DIRECTION.EN_JA ? w.en : w.ja);
      }
    }
  }
});

test('戦闘の意味問題で roughly と approximately を同時に出さない', () => {
  const roughly = lex.wordsById.get('EQ00-B-W030');
  const approximately = lex.wordsById.get('EQ00-B-W031');
  for (const [word, excluded] of [[approximately, roughly], [roughly, approximately]]) {
    for (const direction of Object.values(DIRECTION)) {
      const question = makePracticeQuestion(word, lex, { direction, format: 'meaning', familiar: true, rng: seededRng(7) });
      assert.equal(question.choices.length, 4);
      assert.equal(question.choices[question.answerIndex].id, word.id);
      assert.ok(question.choices.every((choice) => choice.id !== excluded.id));
    }
  }
});

test('戦闘の意味問題で「曖昧な」と「曖昧さ」を同時に出さない', () => {
  const ids = ['EQ00-B-W042', 'EQ00-B-W043'];
  for (const id of ids) {
    const word = lex.wordsById.get(id);
    for (const direction of Object.values(DIRECTION)) {
      const question = makePracticeQuestion(word, lex, { direction, format: 'meaning', familiar: true, rng: seededRng(7) });
      assert.equal(question.choices.length, 4);
      assert.deepEqual(question.choices.filter((choice) => ids.includes(choice.id)).map((choice) => choice.id), [id]);
    }
  }
});

test('候補の補充でも「制限」と「制限する」を同じ問題に並べない', () => {
  const rows = [
    ['restriction', '制限'], ['restrict', '制限する'], ['limit', '制限をする'],
    ['constraint', '制約'], ['permission', '許可'], ['clarification', '明確化'],
    ['agreement', '合意'],
  ];
  const fixture = buildLexicon(rows.map(([id]) => ({ id })), rows.map(([en, ja]) =>
    ({ id: en, stone_id: en, kind: 'word', en, ja })));
  for (const direction of Object.values(DIRECTION)) {
    for (const familiar of [false, true]) {
      const question = makeQuestion(fixture.words[0], fixture, { direction, familiar, rng: seededRng(9) });
      assert.deepEqual(new Set(question.choices.map(({ id }) => id)),
        new Set(['restriction', 'permission', 'clarification', 'agreement']));
    }
  }
});

test('誤答候補同士でも共通する訳語を並べない', () => {
  const rows = [
    ['adjustment', '調整'], ['inspection', '点検・検査'], ['check', '点検する'],
    ['approval', '承認'], ['explanation', '説明'],
  ];
  const fixture = buildLexicon([{ id: 'test' }], rows.map(([en, ja]) =>
    ({ id: en, stone_id: 'test', kind: 'word', en, ja })));
  const question = makeQuestion(fixture.words[0], fixture, {
    direction: DIRECTION.EN_JA, familiar: true, rng: seededRng(2),
  });
  assert.equal(question.choices.length, 4);
  assert.equal(question.choices.filter(({ id }) => id === 'inspection' || id === 'check').length, 1);
});

test('viabilityとfeasibility・possibility・probabilityは英日両方向で同時に出ない', () => {
  const group = lex.words.filter(w => ['viability', 'feasibility', 'possibility', 'probability'].includes(w.en));
  assert.equal(group.length, 4);
  for (const w of group) {
    for (const direction of Object.values(DIRECTION)) {
      for (const familiar of [false, true]) {
        const rng = seededRng(317);
        const combinations = new Set();
        for (let i = 0; i < 100; i++) {
          const q = makeQuestion(w, lex, { direction, familiar, rng });
          assert.equal(q.choices.length, 4);
          assert.equal(q.choices[q.answerIndex].id, w.id);
          assert.deepEqual(q.choices.filter(c => group.some(other => other.id === c.id)).map(c => c.id), [w.id]);
          combinations.add(q.choices.map(c => c.id).sort().join('|'));
        }
        assert.ok(combinations.size >= 95, w.en + ': ' + combinations.size);
      }
    }
  }
});

test('除外マスターの語・IDは実教材に存在し、全1,600語の品詞を判定できる', () => {
  const names = new Set(lex.words.map(w => w.en.toLowerCase()));
  for (const group of QUIZ_EXCLUSION_GROUPS) {
    assert.ok(group.length > 1);
    for (const name of group) assert.ok(names.has(name.toLowerCase()), name);
    for (const a of lex.words.filter(w => group.includes(w.en))) {
      for (const b of lex.words.filter(w => group.includes(w.en))) assert.ok(choiceConflict(a, b));
    }
  }
  for (const id of QUIZ_POS_BY_ID.keys()) assert.ok(lex.wordsById.has(id), id);
  for (const w of lex.words) assert.ok(quizPartOfSpeech(w), w.en);
});

test('石・習熟度に依存せず、同じ品詞を優先して全教材から抽選する', () => {
  const w = lex.words.find(w => w.en === 'viability');
  const first = makeQuestion(w, lex, { direction: DIRECTION.EN_JA, familiar: false, rng: seededRng(7) });
  const later = makeQuestion(w, lex, { direction: DIRECTION.EN_JA, familiar: true, rng: seededRng(7) });
  assert.deepEqual(first, later);
  const rng = seededRng(19);
  const stones = new Set(), alternatives = new Set();
  for (let i = 0; i < 50; i++) {
    const q = makeQuestion(w, lex, { direction: DIRECTION.EN_JA, rng });
    assert.equal(q.distractorSource, 'global');
    for (const c of q.choices) {
      const candidate = lex.wordsById.get(c.id);
      assert.equal(quizPartOfSpeech(candidate), 'noun');
      assert.equal(candidate.star, w.star);
      if (c.id !== w.id) {
        stones.add(candidate.stoneId);
        alternatives.add(c.id);
      }
    }
  }
  assert.ok(stones.size >= 10);
  assert.ok(alternatives.size >= 50);
});

test('全文・括弧注記・派生語・同形英語を双方の方向で除外する', () => {
  const a = { id: 'a', en: 'inspection', ja: '点検（作業）・検査' };
  const b = { id: 'b', en: 'check', ja: '点検する' };
  const c = { id: 'c', en: 'INSPECTION', ja: '確認作業' };
  const d = { id: 'd', en: 'restriction', ja: '制限' };
  const e = { id: 'e', en: 'constraint', ja: '制約' };
  const f = { id: 'f', en: 'approval', ja: '承認' };
  assert.ok(choiceConflict(a, b));
  assert.ok(choiceConflict(a, c));
  assert.ok(choiceConflict(d, e));
  assert.ok(!choiceConflict(a, f));
});

test('全教材を複数回出題して4択・全6組の非重複・組み合わせの多様性を確認する', () => {
  const rng = seededRng(20261219);
  for (const w of lex.words) {
    for (const direction of Object.values(DIRECTION)) {
      const combinations = new Set();
      for (let i = 0; i < 8; i++) {
        const q = makeQuestion(w, lex, { direction, familiar: i % 2 === 0, rng });
        assert.equal(q.choices.length, 4, w.en);
        assert.equal(new Set(q.choices.map(c => c.text)).size, 4, w.en);
        assert.equal(q.choices[q.answerIndex].id, w.id);
        for (let a = 0; a < 4; a++) {
          for (let b = a + 1; b < 4; b++) {
            assert.ok(!choiceConflict(lex.wordsById.get(q.choices[a].id), lex.wordsById.get(q.choices[b].id)), w.en);
          }
        }
        combinations.add(q.choices.map(c => c.id).sort().join('|'));
      }
      assert.ok(combinations.size >= 6, w.en + ': ' + combinations.size);
    }
  }
});

test('初回から新規と反復を混ぜ、1日の上限後は練習を続ける', () => {
  const store = new LearningStore(new MemoryStorage());
  const p = new QuestionPicker({ lex, store, scheduler: sch, stoneId: '00', nowMs: T0, newDailyLimit: 100 });
  const reasons = [];
  for (let i = 0; i < 200; i++) {
    const { word, reason } = p.next();
    reasons.push(reason);
    store.recordAnswer(word.id, sch.review(store.get(word.id), true, T0), sch.dayOf(T0), true);
    p.report(word.id, true);
  }
  assert.equal(reasons.filter(r => r === REASON.NEW).length, 100);
  assert.ok(reasons.slice(0, 21).every(r => r === REASON.NEW));
  assert.ok(reasons.slice(-20).every(r => r === REASON.PRACTICE));
  assert.equal(store.introducedCount(sch.dayOf(T0)), 100);
});

test('復習優先：かすれたルーン（ほかの石も）を先に出す', () => {
  const store = new LearningStore(new MemoryStorage());
  const dueIds = ['EQ00-S-W151', 'EQ00-S-W260', 'EQ00-S-W005'];
  for (const id of dueIds) store.set(id, sch.review(null, true, T0));
  store.set('EQ00-S-W006', sch.review(null, true, T0 + 30 * DAY)); // まだ時期ではない
  const p = new QuestionPicker({ lex, store, scheduler: sch, stoneId: '00', nowMs: T0 + 30 * DAY });
  const first = [p.next(), p.next(), p.next()];
  assert.deepEqual(new Set(first.map((x) => x.word.id)), new Set(dueIds));
  assert.ok(first.every((x) => x.reason === REASON.DUE));
  const fourth = p.next();
  assert.equal(fourth.reason, REASON.NEW);
  assert.ok(lex.wordsByStone.get('00').includes(fourth.word));
});

test('復習が多くても設定した日次上限は変えない', () => {
  const store = new LearningStore(new MemoryStorage());
  const n = srs.review_backlog_threshold + 1;
  for (const w of lex.words.filter((x) => !lex.wordsByStone.get('00').includes(x)).slice(0, n)) {
    store.words.set(w.id, sch.review(null, true, T0));
  }
  const p = new QuestionPicker({ lex, store, scheduler: sch, stoneId: '00', nowMs: T0 + 60 * DAY });
  assert.equal(p.newLimit, 300);
});

test('間違えた単語はあとでもう一度出る', () => {
  const store = new LearningStore(new MemoryStorage());
  const p = new QuestionPicker({ lex, store, scheduler: sch, stoneId: '00', nowMs: T0 });
  const first = p.next();
  store.set(first.word.id, sch.review(null, false, T0));
  p.report(first.word.id, false);
  const seq = [];
  for (let i = 0; i < sch.retryGap + 1; i++) {
    const x = p.next();
    seq.push(x);
    store.set(x.word.id, sch.review(store.get(x.word.id), true, T0));
    p.report(x.word.id, true);
  }
  const last = seq[seq.length - 1];
  assert.equal(last.word.id, first.word.id);
  assert.equal(last.reason, REASON.RETRY);
});

test('出題の状態を保存して戻すと、続きから同じ順で出る', () => {
  const store = new LearningStore(new MemoryStorage());
  const p = new QuestionPicker({ lex, store, scheduler: sch, stoneId: '00', nowMs: T0 });
  for (let i = 0; i < 4; i++) { const x = p.next(); store.set(x.word.id, sch.review(null, i % 2 === 0, T0)); p.report(x.word.id, i % 2 === 0); }
  const saved = JSON.parse(JSON.stringify(p.toState()));
  const copy = new MemoryStorage(); copy.m = new Map(store.storage.m);
  const restoredStore = new LearningStore(copy);
  const q = new QuestionPicker({ lex, store: restoredStore, scheduler: sch, stoneId: '00', nowMs: T0, state: saved });
  for (let i = 0; i < 6; i++) {
    const a = p.next(); const b = q.next();
    assert.equal(a.word.id, b.word.id); assert.equal(a.reason, b.reason);
    for (const [picker, target, x] of [[p, store, a], [q, restoredStore, b]]) {
      target.recordAnswer(x.word.id, sch.review(target.get(x.word.id), true, T0), sch.dayOf(T0), true);
      picker.report(x.word.id, true);
    }
  }
});
