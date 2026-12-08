const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8767';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
    args: ['--no-sandbox'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 844 }, hasTouch: true, isMobile: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const sprite = page.locator('.battle-enemy-sprite').first();
    const spriteWidth = () => sprite.evaluate(img => img.getBoundingClientRect().width);
    const answers = page.locator('.battle-answers button');
    const compact = page.locator('.battle-screen.answering-compact');

    for (const count of [5, 8]) {
      await page.setViewportSize({ width: 320, height: count === 5 ? 568 : 844 });
      await page.goto(`${base}/game/battle-debug.html?enemies=${count}`);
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
