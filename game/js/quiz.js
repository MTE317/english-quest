// 4択の問題を作る（英→日・日→英）。
// 学習段階や石の所属によらず、全教材から文法的に同等で意味の異なる候補を抽選する。
import { QUIZ_POS_BY_ID, QUIZ_EXCLUSION_GROUPS } from './quiz-choice-data.js?v=quiz-choice-v2';

export const DIRECTION = Object.freeze({ EN_JA: 'en2ja', JA_EN: 'ja2en' });
export const DIRECTION_LABEL = Object.freeze({ en2ja: '英→日', ja2en: '日→英' });
const CHOICES = 4;

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const normalized = (text) => String(text ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ');
const englishKey = (text) => normalized(text).replace(/[’‘]/gu, "'");

const GLOSS_ALIASES = new Map([
  ['おおよそ', '約'], ['およそ', '約'], ['大体', '約'], ['だいたい', '約'],
  ['制約', '制限'],
  ['実行可能性', '可能性'], ['実現可能性', '可能性'], ['確率', '可能性'],
  ['実行可能', '可能性'], ['実現可能', '可能性'],
  ['明瞭', '明確'], ['不明瞭', '不明確'],
]);

// 複数訳・括弧付き訳・品詞違い（制限する/制限、曖昧な/曖昧さ）の重複を検出する。
// 接尾辞の機械的な除去は漢字の直後に限定し、一般の活用語を過剰に同一視しない。
function japaneseGlosses(ja) {
  const noNotes = normalized(ja).replace(/\([^()]*\)/gu, '');
  const glosses = new Set();
  for (const raw of noNotes.split(/[・/、;；]/u)) {
    const term = raw.trim().replace(/^[~〜～]+/u, '').replace(/\s+/gu, '');
    if (!term) continue;
    const stem = term.replace(/(\p{Script=Han})(?:(?:を|に)?する|な|さ|的な|している|した|の)$/u, '$1');
    glosses.add(GLOSS_ALIASES.get(term) ?? term);
    glosses.add(GLOSS_ALIASES.get(stem) ?? stem);
  }
  return glosses;
}

const groupsByEnglish = new Map();
for (const [groupId, group] of QUIZ_EXCLUSION_GROUPS.entries()) {
  for (const term of group) {
    const key = englishKey(term);
    if (!groupsByEnglish.has(key)) groupsByEnglish.set(key, new Set());
    groupsByEnglish.get(key).add(groupId);
  }
}

// 教材の単語オブジェクトは読み込み後に固定。全教材の候補抽選時に毎回正規化しない。
const metadata = new WeakMap();
function choiceMetadata(word) {
  let meta = metadata.get(word);
  if (!meta) {
    const english = englishKey(word.en);
    meta = { english, glosses: japaneseGlosses(word.ja), groups: groupsByEnglish.get(english) ?? new Set() };
    metadata.set(word, meta);
  }
  return meta;
}

function intersects(a, b) {
  return [...a].some((value) => b.has(value));
}

/** ID、同形語、共通訳語、レビュー済みグループのいずれかが重なる問題は組み合わせない。 */
export function choiceConflict(a, b) {
  if (a.id === b.id) return true;
  const x = choiceMetadata(a), y = choiceMetadata(b);
  return x.english === y.english || intersects(x.glosses, y.glosses) || intersects(x.groups, y.groups);
}

const POS = new Map([
  ['名詞', 'noun'], ['名詞句', 'noun'],
  ['動詞', 'verb'], ['動詞句', 'verb'], ['句動詞', 'verb'],
  ['形容詞', 'adjective'], ['形容詞句', 'adjective'],
  ['副詞', 'adverb'], ['副詞句', 'adverb'],
  ['前置詞', 'preposition'], ['前置詞句', 'preposition'],
  ['接続詞', 'conjunction'], ['接続詞・前置詞', 'conjunction'],
  ['代名詞', 'pronoun'], ['間投詞', 'interjection'], ['定型表現', 'expression'],
]);

/** 選択肢の文法的な役割。教材の表記・kindを変えず、判断にだけ使う。 */
export function quizPartOfSpeech(word) {
  return QUIZ_POS_BY_ID.get(word.id) ?? POS.get(word.pos) ?? (
    ['noun', 'verb', 'adjective', 'adverb', 'preposition', 'conjunction', 'pronoun',
      'interjection', 'expression', 'modal', 'determiner'].includes(word.pos) ? word.pos : null
  );
}

const poolsByLexicon = new WeakMap();
function choicePools(lex) {
  let pools = poolsByLexicon.get(lex);
  if (!pools) {
    const byKind = new Map(), byPos = new Map(), byKindPos = new Map(), byKindPosStar = new Map();
    const add = (map, key, word) => {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(word);
    };
    for (const word of lex.words) {
      const pos = quizPartOfSpeech(word);
      add(byKind, word.kind, word);
      if (pos) {
        add(byPos, pos, word);
        add(byKindPos, word.kind + ':' + pos, word);
        if (word.star > 0) add(byKindPosStar, word.kind + ':' + pos + ':' + word.star, word);
      }
    }
    pools = { byKind, byPos, byKindPos, byKindPosStar };
    poolsByLexicon.set(lex, pools);
  }
  return pools;
}

/** 部分 Fisher-Yates: 必要な個数だけ非復元抽選する。通常は3回程度で終わる。 */
function* randomOrder(pool, rng) {
  const swaps = new Map();
  for (let i = 0; i < pool.length; i++) {
    const j = i + Math.floor(rng() * (pool.length - i));
    const chosen = swaps.get(j) ?? j;
    swaps.set(j, swaps.get(i) ?? i);
    yield pool[chosen];
  }
}

function distinctSelection(word, lex, { shown, rng, count, eligible = () => true }) {
  const result = [];
  const texts = new Set([normalized(shown(word))]);
  const seen = new Set();
  const canTake = (candidate, selected = result) => {
    const text = normalized(shown(candidate));
    return text && eligible(candidate) && !choiceConflict(word, candidate)
      && selected.every(other => !choiceConflict(other, candidate) && normalized(shown(other)) !== text)
      && normalized(shown(word)) !== text;
  };
  const take = (pool, limit = count) => {
    for (const candidate of randomOrder(pool, rng)) {
      if (result.length >= limit) break;
      if (seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      if (texts.has(normalized(shown(candidate))) || !canTake(candidate)) continue;
      result.push(candidate);
      texts.add(normalized(shown(candidate)));
    }
  };
  const pools = choicePools(lex);
  const pos = quizPartOfSpeech(word);
  const sameForm = pools.byKind.get(word.kind) ?? [];
  const samePos = pos ? pools.byPos.get(pos) ?? [] : [];
  const samePosForm = pos ? pools.byKindPos.get(word.kind + ':' + pos) ?? [] : [];
  const sameDifficulty = pos ? pools.byKindPosStar.get(word.kind + ':' + pos + ':' + word.star) ?? [] : [];
  // 品詞の候補が少なすぎる語では、3個すべてを固定化しない（稀な品詞も多様性を確保）。
  // 候補十分なら品詞・形式が一致するものから一様抽選。
  const narrow = samePos.length < 12 ? Math.max(0, count - 1) : count;
  // 難易度が同じ候補が十分ある場合は優先する。上級語だけに簡単な誤答を並べない。
  // 石・カテゴリーは制限しない。足りない場合は品詞の全範囲へ広げる。
  if (sameDifficulty.length >= 24) take(sameDifficulty, narrow);
  // 同じ形式の候補だけが少数の場合も、固定の2語を毎回含めないようにする。
  take(samePosForm, samePosForm.length < 12 ? Math.min(1, narrow) : narrow);
  take(samePos, narrow);
  take(sameForm);
  take(lex.words);
  if (result.length >= count) return result;

  // 小規模の追加教材などで、貪欲選択が制約を満たせなくなった場合も除外は緩めない。
  // 正解との衝突がない候補のみで、誤答同士の衝突を解消する組み合わせを探す。
  const candidates = [...randomOrder(lex.words, rng)].filter(candidate => canTake(candidate, []));
  const find = (selected, start) => {
    if (selected.length === count) return selected;
    for (let i = start; i <= candidates.length - (count - selected.length); i++) {
      if (!canTake(candidates[i], selected)) continue;
      const found = find([...selected, candidates[i]], i + 1);
      if (found) return found;
    }
    return null;
  };
  return find([], 0) ?? result;
}

/** 学習初期・習得後とも同じ全教材プールから、正解・誤答同士が衝突しない候補を選ぶ。 */
export function pickDistractors(word, lex, { direction, rng = Math.random, count = CHOICES - 1 }) {
  const shown = (w) => direction === DIRECTION.EN_JA ? w.ja : w.en;
  const words = distinctSelection(word, lex, { shown, rng, count });
  return { words, source: 'global' };
}

/**
 * 4択の問題を1つ作る。
 * @returns {{ word, direction, prompt, choices: {id, text}[], answerIndex, distractorSource }}
 */
export function makeQuestion(word, lex, { direction, rng = Math.random }) {
  const { words, source } = pickDistractors(word, lex, { direction, rng });
  if (words.length !== CHOICES - 1) throw new Error('重複しない4択候補が不足しています：' + word.id);
  const shown = (w) => (direction === DIRECTION.EN_JA ? w.ja : w.en);
  const options = shuffle([word, ...words], rng);
  return {
    word,
    direction,
    prompt: direction === DIRECTION.EN_JA ? word.en : word.ja,
    choices: options.map((w) => ({ id: w.id, text: shown(w) })),
    answerIndex: options.findIndex((w) => w.id === word.id),
    distractorSource: source,
  };
}

const CLOZE_BLANK = '＿＿＿';

/** 用例を使えるルーンでは、意味・穴埋め・場面の4択を混ぜる。 */
export function makePracticeQuestion(word, lex, options) {
  const { format = 'mixed', rng = Math.random } = options;
  const fallback = () => makeQuestion(word, lex, options);
  if (format === 'meaning' || word.kind === 'word' || !word.exampleEn || !word.exampleJa) return fallback();
  const mode = format === 'mixed' ? ['meaning', 'cloze', 'situation'][Math.floor(rng() * 3)] : format;
  if (mode === 'meaning') return fallback();

  const text = mode === 'cloze' ? (w) => w.en : (w) => w.exampleEn;
  let prompt = word.exampleJa;
  if (mode === 'cloze') {
    const fragment = word.en.trim().replace(/[.!?]+$/, '');
    const index = word.exampleEn.toLowerCase().indexOf(fragment.toLowerCase());
    if (index < 0 || !fragment) return fallback();
    prompt += '\n' + word.exampleEn.slice(0, index) + CLOZE_BLANK + word.exampleEn.slice(index + fragment.length);
  }
  const alternatives = distinctSelection(word, lex, {
    shown: text, rng, count: CHOICES - 1,
    eligible: (w) => w.kind !== 'word' && Boolean(w.exampleEn && w.exampleJa)
      && normalized(w.exampleJa) !== normalized(word.exampleJa)
      && normalized(w.exampleEn) !== normalized(word.exampleEn),
  });
  if (alternatives.length < 3) return fallback();
  const choices = shuffle([word, ...alternatives], rng).map((w) => ({ id: w.id, text: text(w) }));
  return { word, format: mode, prompt, direction: DIRECTION.JA_EN, choices, answerIndex: choices.findIndex((c) => c.id === word.id) };
}

/** 画面に出した英文を読み、和文の問題では回答後に英語の正解を読む。 */
export function questionSpeech(q) {
  if (q.direction === DIRECTION.EN_JA) return { prompt: q.prompt, answer: q.prompt };
  const answer = q.choices[q.answerIndex]?.text;
  if (q.format === 'cloze') {
    const blank = q.prompt.indexOf(CLOZE_BLANK);
    if (blank >= 0) {
      const sentence = q.prompt.slice(q.prompt.lastIndexOf('\n', blank) + 1);
      return { prompt: sentence.replace(CLOZE_BLANK, 'blank'), answer: sentence.replace(CLOZE_BLANK, () => answer ?? 'blank') };
    }
  }
  return { prompt: null, answer };
}

export function questionDirection(setting, rng = Math.random) {
  if (Object.values(DIRECTION).includes(setting)) return setting;
  return rng() < 0.5 ? DIRECTION.EN_JA : DIRECTION.JA_EN;
}
