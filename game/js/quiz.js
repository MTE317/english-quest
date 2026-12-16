// 4択の問題を作る（英→日・日→英）。
// 誤答の選択肢：
//   慣れないうち … 別の石から（同じ種類 word / phrase を優先）
//   慣れたら     … 同じ石の似た単語から（つづりが似ている・同じ種類・同じ品詞・意味の語尾が同じ）

export const DIRECTION = Object.freeze({ EN_JA: 'en2ja', JA_EN: 'ja2en' });
export const DIRECTION_LABEL = Object.freeze({ en2ja: '英→日', ja2en: '日→英' });
const CHOICES = 4;

/** レーベンシュタイン距離（つづりの近さ） */
export function editDistance(a, b) {
  a = a.toLowerCase();
  b = b.toLowerCase();
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** 似ている度合い（大きいほど似ている） */
export function similarity(target, other) {
  const dist = editDistance(target.en, other.en);
  const spelling = 1 - dist / Math.max(target.en.length, other.en.length, 1);
  let score = spelling * 3;
  if (target.kind === other.kind) score += 2;
  if (target.pos && target.pos === other.pos) score += 1;
  if (target.ja.slice(-1) === other.ja.slice(-1)) score += 0.5; // 「〜する」「〜な」などがそろう
  return score;
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const GLOSS_ALIASES = new Map([
  ['おおよそ', '約'], ['およそ', '約'], ['大体', '約'], ['だいたい', '約'],
  ['制約', '制限'],
]);

function japaneseGlosses(ja) {
  // 「約・おおよそ」のような訳は、語義ごとに照合する。
  return ja.normalize('NFKC').split(/[・/]/u).map((gloss) => {
    // 「制限する」や「曖昧な／曖昧さ」は語幹をそろえて比較する。
    const term = gloss.trim().replace(/(\p{Script=Han})(?:(?:を)?する|な|さ)$/u, '$1');
    return GLOSS_ALIASES.get(term) ?? term;
  }).filter(Boolean);
}

function distinctChoices(word, shown) {
  const englishKey = (w) => w.en.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ');
  const usedText = new Set([shown(word)]);
  const usedEnglish = new Set([englishKey(word)]);
  const usedGlosses = new Set(japaneseGlosses(word.ja));
  return (candidate) => {
    const text = shown(candidate);
    if (!text || candidate.id === word.id) return false;
    const english = englishKey(candidate);
    const glosses = japaneseGlosses(candidate.ja);
    if (usedText.has(text) || usedEnglish.has(english) || glosses.some((gloss) => usedGlosses.has(gloss))) return false;
    usedText.add(text);
    usedEnglish.add(english);
    for (const gloss of glosses) usedGlosses.add(gloss);
    return true;
  };
}

/**
 * 誤答の選択肢にする単語を選ぶ。
 * @returns {{ words: object[], source: 'other_stones'|'same_stone' }}
 */
export function pickDistractors(word, lex, { familiar, direction, rng = Math.random, count = CHOICES - 1 }) {
  const shown = (w) => (direction === DIRECTION.EN_JA ? w.ja : w.en);
  const accept = distinctChoices(word, shown);
  const result = [];
  const take = (cands) => {
    for (const w of cands) {
      if (result.length >= count) break;
      if (accept(w)) result.push(w);
    }
  };

  const sameStone = lex.wordsByStone.get(word.stoneId) ?? [];
  const others = lex.words.filter((w) => w.stoneId !== word.stoneId);
  let source;
  if (familiar) {
    source = 'same_stone';
    // 似ている上位から少しばらつかせて選ぶ
    const ranked = sameStone
      .filter((w) => w.id !== word.id)
      .map((w) => ({ w, s: similarity(word, w) + rng() * 0.5 }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.w);
    take(ranked);
  } else {
    source = 'other_stones';
    const pool = shuffle(others, rng);
    take(pool.filter((w) => w.kind === word.kind));
    take(pool);
  }
  // 足りないとき（石が1つしかないなど）はほかから埋める
  if (result.length < count) take(shuffle(sameStone, rng));
  if (result.length < count) take(shuffle(lex.words, rng));
  return { words: result, source };
}

/**
 * 4択の問題を1つ作る。
 * @returns {{ word, direction, prompt, choices: {id, text}[], answerIndex, distractorSource }}
 */
export function makeQuestion(word, lex, { direction, familiar, rng = Math.random }) {
  const { words, source } = pickDistractors(word, lex, { familiar, direction, rng });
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
  const accept = distinctChoices(word, text);
  const alternatives = [];
  const pool = lex.words.filter((w) => w.kind !== 'word' && w.exampleJa !== word.exampleJa);
  for (const candidate of shuffle(pool, rng)) {
    if (accept(candidate)) alternatives.push(candidate);
    if (alternatives.length === CHOICES - 1) break;
  }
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
