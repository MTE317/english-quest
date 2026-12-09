import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLearningCatalog, LEARNING_V1_COUNTS, LEARNING_V1_FILES } from '../js/learning-catalog.js';
import { readCsv } from './helpers.js';

const raw = Object.fromEntries(
  Object.entries(LEARNING_V1_FILES).map(([key, filename]) => [key, readCsv(filename).rows]),
);
const catalog = buildLearningCatalog(raw);

test('基本教材v1.0は収録範囲・主キー・外部参照を検証して読み込める', () => {
  assert.equal(catalog.words.length, LEARNING_V1_COUNTS.words);
  assert.equal(catalog.phrases.length, LEARNING_V1_COUNTS.phrases);
  assert.equal(catalog.chunks.length, LEARNING_V1_COUNTS.chunks);
  assert.equal(catalog.subcategories.length, LEARNING_V1_COUNTS.categories);
  assert.equal(catalog.mainCategories.length, 7);
  assert.equal(catalog.wordsById.size, 1600);
  assert.equal(catalog.phrasesById.size, 1183);
  assert.equal(catalog.chunksById.size, 215);
  assert.equal(catalog.stones.length, 7);
  assert.equal(catalog.allStones.length, 67);
  assert.equal(catalog.stones[0].id, '00');
  assert.equal(catalog.lexicon.stones[0].id, '00');
  assert.equal(catalog.stonesById.has('00:S'), false);
  assert.equal(catalog.wordsByStone.has('00:S'), false);
  assert.equal(catalog.phrasesByStone.has('00:S'), false);
  assert.deepEqual(catalog.lexicon.problems, []);
});

test('00を単一コレクションとして扱い、優先度情報は教材属性のまま保存する', () => {
  assert.equal(catalog.wordsByStone.get('00').length, 807);
  assert.equal(catalog.phrasesByStone.get('00').length, 328);
  assert.equal(catalog.words.filter((w) => w.mainId === '00' && w.priority === 'S').length, 300);
  assert.equal(catalog.phrases.filter((p) => p.mainId === '00' && p.priority === 'S').length, 120);
  const id = catalog.wordsByStone.get('00')[0].id;
  const word = catalog.wordsById.get(id);
  assert.ok(catalog.wordsByStone.get(word.subcategoryId).some((w) => w.id === id));
  assert.equal(new Set(catalog.words.map((w) => w.id)).size, 1600);
  assert.equal(new Set(catalog.phrases.map((w) => w.id)).size, 1183);
  for (const words of catalog.wordsByStone.values()) assert.equal(words.length, new Set(words.map((w) => w.id)).size);
  for (const phrases of catalog.phrasesByStone.values()) assert.equal(phrases.length, new Set(phrases.map((p) => p.id)).size);
});

test('チャンクの例文は共通フレーズIDで参照でき、未連結フレーズも残す', () => {
  assert.equal(catalog.phrasesByChunk.get('C001').length, 54);
  assert.equal(catalog.phrasesByChunk.get('C001')[0].chunkId, 'C001');
  assert.equal(catalog.phrases.filter((p) => !p.chunkId).length, 364);
  assert.ok(catalog.chunks.every((c) => catalog.subcategoryById.has(c.subcategoryId)));
  assert.ok(catalog.phrasesByChunk.get('C001').every((p) => catalog.phrasesById.get(p.id) === p));
});

test('戦闘用の例文は全1,600件に教材IDで対応し、同じつづりの別語義を区別する', () => {
  const withExamples = catalog.words.filter(word => word.battleExample);
  assert.equal(withExamples.length, 1600);
  const counts = Object.fromEntries(catalog.mainCategories.map(({ id }) => [id, withExamples.filter(word => word.mainId === id).length]));
  assert.deepEqual(counts, { '00': 800, '01': 138, '02': 110, '03': 112, '04': 154, '05': 126, '06': 160 });
  const kindNoun = catalog.wordsById.get('EQ02-W0027');
  const kindAdjective = catalog.wordsById.get('EQ02-W0096');
  assert.equal(kindNoun.ja, '種類');
  assert.equal(kindAdjective.ja, '親切な');
  assert.match(kindNoun.battleExample.parts.join(''), /What kind of music/);
  assert.match(kindAdjective.battleExample.parts.join(''), /kind enough to drive/);
  assert.deepEqual(catalog.wordsById.get('EQ03-W0027').battleExample.parts,
    ["I'll ", 'hang', ' the towels ', 'up', ' outside after lunch.']);
  const [verb, noun] = withExamples.filter(word => word.en === 'report');
  assert.equal(verb.ja, '報告する');
  assert.equal(noun.ja, '報告書');
  assert.match(verb.battleExample.parts.join(''), /Please report any problems/);
  assert.match(noun.battleExample.parts.join(''), /weekly sales report/);
  assert.deepEqual(withExamples.find(word => word.en === 'pick up').battleExample.parts,
    ["I'll ", 'pick', ' you ', 'up', ' at the airport.']);
});

test('重複ID・参照欠損・件数不一致は黙って進行せずにエラーにする', () => {
  assert.throws(() => buildLearningCatalog({ ...raw, words: raw.words.slice(1) }), /1600/);
  assert.throws(() => buildLearningCatalog({ ...raw, words: [raw.words[0], ...raw.words.slice(0, -1)] }), /重複/);
  assert.throws(() => buildLearningCatalog({ ...raw, phrases: raw.phrases.map((p, i) => i === 0 ? { ...p, chunk_id: 'C404' } : p) }), /チャンクが不明/);
  const [example, ...rest] = raw.battleExamples;
  const [regional, ...regionalRest] = raw.regionalBattleExamples;
  assert.throws(() => buildLearningCatalog({ ...raw, regionalBattleExamples: regionalRest }), /regionalBattleExamples/);
  assert.throws(() => buildLearningCatalog({ ...raw, regionalBattleExamples: [{ ...regional, word_id: example.word_id }, ...regionalRest] }), /重複/);
  assert.throws(() => buildLearningCatalog({ ...raw, battleExamples: [regional, ...rest], regionalBattleExamples: [example, ...regionalRest] }), /戦闘例文の単語IDが不正/);
  assert.throws(() => buildLearningCatalog({ ...raw, battleExamples: [{ ...example, word_id: 'missing' }, ...rest] }), /戦闘例文の単語IDが不正/);
  assert.throws(() => buildLearningCatalog({ ...raw, battleExamples: [{ ...example, example_ja: '' }, ...rest] }), /戦闘例文の英文・和訳・強調範囲が不正/);
});
