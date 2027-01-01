const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8765';
(async () => {
  const [{ loadPublicGameData }, { createNewGame, defaultPartySpecs }, { GameSession }, { startRun, startNextBattle }, { MemoryStorage }] = await Promise.all([
    import('../difficulty-design/live-data.mjs'), import('../../js/game-state.js'), import('../../js/save.js'),
    import('../../js/dungeon.js'), import('../../tests/helpers.js'),
  ]);
  const data = await loadPublicGameData();
  const memory = new MemoryStorage();
  const session = new GameSession({ storage: memory });
  const game = createNewGame(data, defaultPartySpecs(data));
  game.chants = { records: { legacy: { s: 100, stage: 'learned', due: 1 } },
    masteredIds: ['legacy'], dailyHistory: { 1: { answered: 100 } } };
  session.startNew(game);
  const townFixture = [...memory.m];
  startRun(data, session, { dungeonId: 'map1_grassland', stoneId: '00', seed: 12345, quizState: null });
  startNextBattle(data, session);
  // Keep this fixture's first fight alive for the five-answer retry check.
  session.run.battle.enemies.forEach(e => { e.hp = e.maxHp = 99999; });
  session.save();
  const fixture = [...memory.m];
  const packaged = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? await packaged.executablePath(), headless: true, args: packaged?.args ?? ['--no-sandbox'] });
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      page.setDefaultTimeout(45000);
      const goto = path => page.goto(base + path, { waitUntil: 'domcontentloaded' });
      const reload = () => page.reload({ waitUntil: 'domcontentloaded' });
      const errors = [], failed = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', r => { if (r.url().startsWith(base + '/') && r.status() >= 400 && !r.url().endsWith('/favicon.ico')) failed.push([new URL(r.url()).pathname, r.status()]); });
      await goto('/game/index.html');
      await page.evaluate(rows => { localStorage.clear(); for (const [k, v] of rows) localStorage.setItem(k, v); }, townFixture);
      await goto('/game/records.html?tab=settings');
      const limit = page.locator('label').filter({ hasText: '1日の新規単語上限' }).locator('select');
      await limit.waitFor();
      assert.equal(await limit.inputValue(), '300');
      assert.deepEqual(await limit.locator('option').evaluateAll(options => options.map(o => o.value)), ['100', '300', '500']);
      for (const value of ['100', '500', '300']) {
        await limit.selectOption(value);
        await reload();
        await limit.waitFor();
        assert.equal(await limit.inputValue(), value);
      }
      await page.screenshot({ path: `/tmp/adventure-learning-settings-${width}.png`, fullPage: true });
      await page.getByRole('button', { name: '学習記録', exact: true }).click();
      const text = await page.locator('#view').innerText();
      assert.doesNotMatch(text, /英作文|チャンク|言えるようになった英文/);
      assert.match(text, /0 \/ 300語/);
      await goto('/game/dungeon.html');
      await page.getByRole('button', { name: /川沿いの草原/ }).click();
      const lesson = page.locator('label').filter({ hasText: '学習する教材' }).locator('select');
      await lesson.selectOption('01');
      await reload();
      const grassland = page.getByRole('button', { name: /川沿いの草原/ });
      await lesson.or(grassland).first().waitFor();
      if (!(await lesson.isVisible())) await grassland.click();
      await lesson.waitFor();
      assert.equal(await lesson.inputValue(), '01');
      await page.evaluate(rows => { for (const [k, v] of rows) localStorage.setItem(k, v); }, fixture);
      await reload();
      const question = () => page.evaluate(async () => {
        return JSON.parse(localStorage.getItem('englishQuest.save.v5')).run.battle.pending.question;
      });
      const records = () => page.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.learning.v2')));
      let original;
      for (let i = 0; i < 5; i++) {
        await page.getByRole('button', { name: '攻撃', exact: true }).click();
        const target = page.getByRole('button', { name: /対象に選ぶ$/ }).first();
        const answers = page.locator('.battle-answers button');
        await target.or(answers.first()).first().waitFor();
        if (await target.isVisible()) await target.click();
        await answers.first().waitFor();
        const q = await question();
        if (i === 0) {
          original = q;
          assert.equal(q.reason, 'new');
          const before = await records();
          assert.equal(Object.values(before.introduced).flat().length, 1);
          await reload();
          await answers.first().waitFor();
          assert.deepEqual(await question(), q);
          assert.deepEqual((await records()).introduced, before.introduced);
          assert.deepEqual((await records()).questionOrder, before.questionOrder);
        } else if (i < 4) assert.notEqual(q.wordId, original.wordId);
        else { assert.equal(q.wordId, original.wordId); assert.equal(q.reason, 'retry'); }
        await answers.nth(i === 0 ? (q.answerIndex + 1) % 4 : q.answerIndex).click();
        await page.getByRole('button', { name: '次へ', exact: true }).click();
      }
      const learned = (await records()).words[original.wordId];
      assert.equal(learned[3], learned[2] + 1, 'retry success remains due tomorrow');
      assert.equal(learned[8], 1, 'same-day retry is still learning');
      await goto('/game/records.html');
      await page.getByRole('heading', { name: '英語学習の統計', exact: true }).waitFor();
      assert.match(await page.locator('#view').innerText(), /単語 5問/);
      assert.doesNotMatch(await page.locator('#view').innerText(), /英作文|チャンク/);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: `/tmp/adventure-learning-records-${width}.png`, fullPage: true });
      assert.deepEqual(errors, []);
      assert.deepEqual(failed, []);
      console.log(JSON.stringify({ width, defaultLimit: 300, settingsSaved: [100, 500, 300], answered: 5,
        lessonSaved: true, pendingReload: true, retryAfterThreeQuestions: true, phrasesExcluded: true, errors, failed }));
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
