// 学習教材の集計は learning-stats.js で行う。冒険者ランクは学習履歴と独立。
// 闘技場の問題プールだけ、従来の出題仕様を維持する。
export function arenaReviewWords(lex, store) {
  return lex.words.filter((word) => store.isRead(word.id));
}
