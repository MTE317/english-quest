// ゲーム内の学習統計は単語・熟語のみ。旧英作文・チャンクの保存履歴は変更しない。
export function masteredWordIds(store) {
  return new Set([...(store.everLearned ?? []),
    ...[...store.entries()].filter(([, record]) => record?.stage === 'learned').map(([id]) => id)]);
}
export function learningStatistics(catalog, store, game, scheduler, today) {
  const wordMasteredIds = masteredWordIds(store);
  const words = catalog.words;
  const uniqueKnownWords = words.filter((w) => store.get(w.id) != null);
  const dueWords = uniqueKnownWords.filter((w) => scheduler.isDue(store.get(w.id), today)).length;
  const currentWords = uniqueKnownWords.filter((w) => scheduler.stageOf(store.get(w.id)) === 'learned').length;

  const days = new Map();
  for (const [day, row] of store.daily) days.set(Number(day), {
    day: Number(day), words: row.answered, wordCorrect: row.correct,
  });
  const main = catalog.mainCategories.map((category) => {
    const wordSet = catalog.wordsByStone.get(category.id) ?? [];
    return {
      ...category, words: wordSet.length,
      wordLearned: wordSet.filter((w) => wordMasteredIds.has(w.id)).length,
    };
  });
  return {
    words: { total: words.length, started: uniqueKnownWords.length, masteredEver: words.filter((w) => wordMasteredIds.has(w.id)).length,
      masteredNow: currentWords, due: dueWords },
    days: [...days.values()].sort((a, b) => b.day - a.day),
    main,
  };
}

