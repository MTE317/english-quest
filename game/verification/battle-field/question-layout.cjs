const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8767';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
    args: ['--no-sandbox'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 844 }, hasTouch: true, isMobile: true });
    // Only Playwright serves this page. Production has no battle debug route.
    await page.route('**/game/__battle-test.html', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html lang="ja"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
        ${['style','battle','adventure','pixel-ui','skill-details'].map(name=>'<link rel="stylesheet" href="css/'+name+'.css">').join('')}
        </head><body><main class="app"><div id="view"></div></main></body></html>`,
    }));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const sprite = page.locator('.battle-enemy-sprite').first();
    const spriteWidth = () => sprite.evaluate(img => img.getBoundingClientRect().width);
    const answers = page.locator('.battle-answers button');
    const compact = page.locator('.battle-screen.answering-compact');

    for (const count of [5, 8]) {
      await page.setViewportSize({ width: 320, height: count === 5 ? 568 : 844 });
      await page.goto(`${base}/game/__battle-test.html`);
      await page.evaluate(async count => {
        const [{loadGameData},{loadJson},{loadWordCatalog},{Scheduler},{LearningStore,loadSettings},{createBattleView},{createEnemyCountDebugSession}] = await Promise.all([
          import('./js/gamedata.js'), import('./js/data.js'), import('./js/learning-catalog.js'), import('./js/srs.js'),
          import('./js/storage.js'), import('./js/ui/battle-view.js'), import('./tests/fixtures/debug-battle.js'),
        ]);
        const [data,srsFile,{lexicon:lex}] = await Promise.all([loadGameData(),loadJson('srs.json'),loadWordCatalog()]);
        const stoneId=lex.stones.find(stone=>stone.id==='00')?.id??lex.stones[0].id;
        const session=createEnemyCountDebugSession(data,{count,stoneId});
        createBattleView({view:document.getElementById('view'),data,lex,session,scheduler:new Scheduler(srsFile.data),
          store:new LearningStore(session.store.storage),settings:loadSettings(),onEnd:()=>{}}).start();
      }, count);
      await sprite.evaluate(img => img.decode());
      const normalWidth = await spriteWidth();
      await page.getByRole('button', { name: '攻撃', exact: true }).tap();
      await page.locator('.battle-targets button').first().tap();
      await answers.last().waitFor();
      assert.equal(await spriteWidth(), normalWidth);
      assert.equal(await compact.count(), 0);

      if (count === 8) {
        // 問題文の長さにかかわらず、最後の選択肢が少しだけはみ出る高さを使う。
        const answerBottom = () => answers.last().evaluate(button => button.getBoundingClientRect().bottom + scrollY);
        const height = Math.floor(await answerBottom()) - 8;
        await page.setViewportSize({ width: 320, height });
        await compact.waitFor();
        assert.ok(await spriteWidth() < normalWidth);
        assert.ok(await answerBottom() <= height);

        await page.setViewportSize({ width: 320, height: 844 });
        await compact.waitFor({ state: 'detached' });
        assert.equal(await spriteWidth(), normalWidth);

        await page.setViewportSize({ width: 320, height });
        await compact.waitFor();
      }
      await answers.first().tap();
      await page.locator('.battle-result').waitFor();
      assert.equal(await compact.count(), 0);
      assert.equal(await spriteWidth(), normalWidth);
    }
    assert.deepEqual(errors, []);
    console.log('PASS: enemy art stays full-size when answers fit, resizes with the viewport, and is restored on the result screen.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
