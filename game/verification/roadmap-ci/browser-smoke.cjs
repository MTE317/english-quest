const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8781';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const bundle = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? await bundle.executablePath(), args: bundle?.args ?? ['--no-sandbox'] });
  try {
    for (const width of [320, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      page.setDefaultTimeout(9000);
      const failed = [], errors = [], moduleUrls = new Map();
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', r => {
        if (r.status() >= 400) failed.push(r.url());
        const u = new URL(r.url());
        if (u.pathname.endsWith('.js')) {
          if (!moduleUrls.has(u.pathname)) moduleUrls.set(u.pathname, new Set());
          moduleUrls.get(u.pathname).add(u.search);
        }
      });
      const btn = name => page.getByRole('button', { name, exact: typeof name === 'string' });
      const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.save.v2')));
      await page.goto(base + '/game/index.html');
      await page.getByRole('link', { name: 'パーティーを作る' }).click();
      await btn('この6人で冒険をはじめる').click();
      await page.locator('#facility-list').getByRole('link', { name: 'ワールドマップ', exact: true }).click();
      await btn('出発する').click();
      await page.locator('.dungeon-entrance').waitFor({ state: 'detached' });
      let answered = 0, reloadedDuring = false, reloadedVictory = false;
      let observedLoot = 0;
      const began = Date.now();
      const returning = btn(/町に帰る（拾った物は持ち帰る）|^町に帰る$/);
      while (Date.now() - began < 110000) {
        const answers = page.locator('.battle-answers button');
        const enabled = page.locator('.battle-answers button:not(:disabled)').first();
        if (await enabled.isVisible()) {
          const before = await state(), pending = before.run.battle.pending.question;
          if (!reloadedDuring) {
            await page.reload();
            await page.locator('.battle-answers button:not(:disabled)').first().waitFor();
            assert.deepEqual((await state()).run.battle.pending.question, pending);
            reloadedDuring = true;
          }
          await answers.nth(pending.answerIndex).click();
          answered++;
        } else if (await btn('次へ').isVisible()) {
          await btn('次へ').click();
        } else if (await returning.first().isVisible()) {
          const before = await state();
          observedLoot = before.run.backpack.gear.length;
          await returning.first().click();
          await btn('冒険先一覧へ').waitFor();
          assert.ok(!(await state()).run);
          const after = await state();
          assert.equal(after.game.storage.gear.length - before.game.storage.gear.length, observedLoot);
          await page.reload();
          assert.deepEqual((await state()).game.storage.gear, after.game.storage.gear);
          break;
        } else if (await btn('次の戦闘へ').isVisible()) {
          if (!reloadedVictory) {
            const won = await state();
            assert.ok(won.run.backpack.gear.length >= 2);
            await page.reload();
            await btn('次の戦闘へ').waitFor();
            assert.deepEqual((await state()).run.backpack.gear, won.run.backpack.gear);
            reloadedVictory = true;
          }
          await btn('次の戦闘へ').click();
          await page.locator('.dungeon-entrance').waitFor({ state: 'detached' });
        } else if (await page.locator('.battle-enemy.targetable').first().isVisible()) {
          await page.locator('.battle-enemy.targetable').first().click();
        } else if (await btn('通常攻撃').isVisible()) {
          await btn('通常攻撃').click();
        } else {
          await delay(75);
        }
      }
      assert.ok(reloadedDuring && reloadedVictory && observedLoot > 0 && answered > 0);
      for (const facility of ['workshop', 'items']) await page.goto(base + '/game/index.html?facility=' + facility);
      assert.deepEqual(failed, []);
      assert.deepEqual(errors, []);
      assert.deepEqual([...moduleUrls].filter(([, variants]) => variants.size > 1).map(([url]) => url), []);
      console.log(JSON.stringify({ width, answered, reloadedDuring, reloadedVictory, returned: true, observedLoot, duplicateModules: 0, errors: 0 }));
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
