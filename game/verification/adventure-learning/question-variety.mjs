// 現行の出題・SRS処理で、上限を使い切る長時間プレイを検証する。
// 1戦30問・正答確率80%・7日・00教材。記憶定着の実測ではない。
import assert from 'node:assert/strict';
import { QuestionPicker } from '../../js/picker.js';
import { Scheduler } from '../../js/srs.js';
import { MemoryStorage, realLexicon, readJson, seededRng, T0, DAY } from '../../tests/helpers.js';
import { SingleWriterLearningStore } from '../step8-natural/single-writer.mjs';

const lex = realLexicon(), scheduler = new Scheduler(readJson('srs.json'));
const trials = Number(process.argv[2] ?? 3);
assert.ok(Number.isInteger(trials) && trials > 0);
function run(limit, questions, seed) {
  const store = new SingleWriterLearningStore(new MemoryStorage()), rng = seededRng(seed);
  const days = [];
  for (let d = 0; d < 7; d++) {
    const now = T0 + d * DAY, day = scheduler.dayOf(now);
    const counts = { new: 0, due: 0, practice: 0, retry: 0 };
    let picker;
    for (let i = 0; i < questions; i++) {
      if (i % 30 === 0) picker = new QuestionPicker({ lex, store, scheduler, stoneId: '00', nowMs: now, newDailyLimit: limit });
      const q = picker.next(now);
      assert.ok(q?.word);
      counts[q.reason]++;
      const correct = rng() < 0.8;
      store.recordAnswer(q.word.id, scheduler.review(store.get(q.word.id), correct, now), day, correct);
      picker.report(q.word.id, correct);
    }
    assert.equal(store.introducedCount(day), counts.new);
    assert.ok(counts.new <= limit);
    const remainingDue = [...store.entries()].filter(([, rec]) => scheduler.isDue(rec, day)).length;
    days.push({ ...counts, remainingDue });
  }
  return days;
}
for (const questions of [600, 900]) for (const limit of [300, 500]) {
  const runs = Array.from({ length: trials }, (_, i) => run(limit, questions, i + 1));
  const mean = values => Math.round(values.reduce((a, b) => a + b, 0) / values.length * 10) / 10;
  console.log(JSON.stringify({ questions, limit, trials,
    totalNew: mean(runs.map(days => days.reduce((sum, d) => sum + d.new, 0))),
    lastDayRemainingDue: mean(runs.map(days => days.at(-1).remainingDue)),
    maxRemainingDue: Math.max(...runs.flatMap(days => days.map(d => d.remainingDue))),
    daily: runs[0].map((_, i) => Object.fromEntries(Object.keys(runs[0][i]).map(k => [k, mean(runs.map(days => days[i][k]))]))),
  }));
}
