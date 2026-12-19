// 全教材×方向×習熟段階×乱数を変えた出題の検証。node scripts/audit-quiz-choices.mjs [各条件の回数]
import assert from 'node:assert/strict';
import { realLexicon, seededRng } from '../game/tests/helpers.js';
import { makeQuestion, makePracticeQuestion, choiceConflict, quizPartOfSpeech, DIRECTION } from '../game/js/quiz.js';
import { QUIZ_EXCLUSION_GROUPS, QUIZ_POS_BY_ID } from '../game/js/quiz-choice-data.js';

const lex = realLexicon();
const trials = Number(process.argv[2] ?? 32);
assert.ok(Number.isInteger(trials) && trials >= 8);
const rng = seededRng(20261219);
const stats = {
  words: lex.words.length, reviewedPosOverrides: QUIZ_POS_BY_ID.size,
  exclusionGroups: QUIZ_EXCLUSION_GROUPS.length,
  meaningQuestions: 0, practiceQuestions: 0, checkedPairs: 0,
  choiceCountErrors: 0, answerErrors: 0, semanticConflicts: 0,
  samePosChoices: 0, sameKindChoices: 0, sameDifficultyChoices: 0, otherStoneChoices: 0, totalDistractors: 0,
  answerPositions: [0, 0, 0, 0], uniqueCombinationsSum: 0, minUniqueCombinations: trials,
  minDiversity: [], modes: {},
};
const combo = q => q.choices.map(c => c.id).sort().join('|');
function check(q) {
  if (q.choices.length !== 4 || new Set(q.choices.map(c => c.text)).size !== 4
      || new Set(q.choices.map(c => c.id)).size !== 4) stats.choiceCountErrors++;
  if (q.choices[q.answerIndex]?.id !== q.word.id || q.choices.filter(c => c.id === q.word.id).length !== 1) stats.answerErrors++;
  for (let a = 0; a < q.choices.length; a++) {
    for (let b = a + 1; b < q.choices.length; b++) {
      stats.checkedPairs++;
      if (choiceConflict(lex.wordsById.get(q.choices[a].id), lex.wordsById.get(q.choices[b].id))) stats.semanticConflicts++;
    }
  }
}
for (const word of lex.words) {
  for (const direction of Object.values(DIRECTION)) {
    for (const familiar of [false, true]) {
      const combinations = new Set();
      for (let i = 0; i < trials; i++) {
        const q = makeQuestion(word, lex, { direction, familiar, rng });
        check(q);
        combinations.add(combo(q));
        stats.meaningQuestions++;
        stats.answerPositions[q.answerIndex]++;
        for (const c of q.choices.filter(c => c.id !== word.id)) {
          const w = lex.wordsById.get(c.id);
          stats.totalDistractors++;
          if (quizPartOfSpeech(w) === quizPartOfSpeech(word)) stats.samePosChoices++;
          if (w.kind === word.kind) stats.sameKindChoices++;
          if (w.star === word.star) stats.sameDifficultyChoices++;
          if (w.stoneId !== word.stoneId) stats.otherStoneChoices++;
        }
      }
      stats.uniqueCombinationsSum += combinations.size;
      if (combinations.size < stats.minUniqueCombinations) {
        stats.minUniqueCombinations = combinations.size;
        stats.minDiversity = [];
      }
      if (combinations.size === stats.minUniqueCombinations) {
        stats.minDiversity.push({ id: word.id, word: word.en, direction, familiar });
      }
    }
  }
  // 実例文がある熟語では、穴埋め・場面形式も同じ衝突排除を通ることを確認。単語は意味へフォールバック。
  for (const format of ['cloze', 'situation', 'mixed']) {
    for (let i = 0; i < 4; i++) {
      const q = makePracticeQuestion(word, lex, { direction: DIRECTION.JA_EN, format, rng });
      check(q);
      stats.practiceQuestions++;
      stats.modes[q.format ?? 'meaning'] = (stats.modes[q.format ?? 'meaning'] ?? 0) + 1;
    }
  }
}
const meanDistinct = stats.uniqueCombinationsSum / (lex.words.length * 4);
const pct = n => (100 * n / stats.totalDistractors).toFixed(2) + '%';
console.log(JSON.stringify({
  ...stats, trials, averageUniqueCombinations: Number(meanDistinct.toFixed(2)),
  samePosRate: pct(stats.samePosChoices), sameKindRate: pct(stats.sameKindChoices), sameDifficultyRate: pct(stats.sameDifficultyChoices), otherStoneRate: pct(stats.otherStoneChoices),
  minDiversity: stats.minDiversity.slice(0, 10),
}, null, 2));
assert.equal(stats.choiceCountErrors, 0);
assert.equal(stats.answerErrors, 0);
assert.equal(stats.semanticConflicts, 0);
assert.ok(stats.minUniqueCombinations >= Math.ceil(trials * 0.5));
assert.ok(meanDistinct >= trials * 0.95);
assert.ok(stats.samePosChoices / stats.totalDistractors >= 0.95);
const viability = lex.words.find(w => w.en === 'viability');
console.log('viabilityの例:', Array.from({length: 5}, () => makeQuestion(viability, lex, {
  direction: DIRECTION.EN_JA, rng,
}).choices.map(c => c.text)));
