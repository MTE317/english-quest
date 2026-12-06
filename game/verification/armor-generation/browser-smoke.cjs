// Isolated test saves. Serves the checkout from a synthetic origin, no real account.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '../../..');
const base = 'http://armor-eq.test';
const types = { html:'text/html', js:'application/javascript', css:'text/css', json:'application/json',
  csv:'text/csv', webp:'image/webp', png:'image/png', mp3:'audio/mpeg' };

(async () => {
  const c = process.env.CHROME_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? await c.executablePath(),
    args: c?.args ?? ['--no-sandbox'] });
  try {
    for (const width of [320, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile:true, hasTouch:true });
      const page = await context.newPage();
      const errors = [], missing = [];
      page.on('pageerror', e => errors.push(e.message));
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {
          missing.push(url.pathname);
          return route.fulfill({ status:404, body:'missing' });
        }
        return route.fulfill({ contentType:types[path.extname(file).slice(1)] ?? 'application/octet-stream',
          body:fs.readFileSync(file) });
      });
      await page.goto(base + '/game/index.html');
      await page.getByRole('link', { name:'パーティーを作る', exact:true }).click();
      await page.getByRole('button', { name:'この6人で冒険をはじめる', exact:true }).click();
      await page.locator('#facility-list').waitFor();
      const count = await page.evaluate(async () => {
        const { GameSession } = await import('/game/js/save.js?v=study-journal-1');
        const session = new GameSession();
        session.transactTown(g => {
          g.gold = 10000; g.facilities.workshop = 2;
          g.storage.materials.dark_crow_rare = 1; g.storage.materials.essence_dark_1 = 1;
        });
        return session.game.party.flatMap(m => Object.values(m.equip)).filter(g => g?.armorRulesGeneration === 1).length;
      });
      assert.equal(count, 18);
      await page.goto(base + '/game/index.html?facility=workshop');
      await page.locator('.workshop-filters select').first().selectOption('cloak');
      await page.locator('[data-workshop-item="cr_rook_mantle"]').click();
      assert.match(await page.locator('.workshop-detail').innerText(), /月鴉の肩掛け/);
      await page.getByRole('button', { name:'制作する', exact:true }).click();
      await page.reload();
      await page.locator('.workshop-view').waitFor();
      const result = await page.evaluate(async () => {
        const { GameSession } = await import('/game/js/save.js?v=study-journal-1');
        const g = new GameSession().game;
        return { gear:g.storage.gear.filter(a => a.id === 'cr_rook_mantle'), cost:10000-g.gold,
          raw:g.storage.materials.dark_crow_rare ?? 0, essence:g.storage.materials.essence_dark_1 ?? 0 };
      });
      assert.equal(result.gear.length, 1);
      assert.equal(result.gear[0].armorRulesGeneration, 1);
      assert.equal(result.cost, 750);
      assert.equal(result.raw, 0);
      assert.equal(result.essence, 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors, []);
      assert.deepEqual(missing, []);
      console.log(width + 'px: initial 18 pieces, craft, reload, exact gold/material, no overflow');
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
