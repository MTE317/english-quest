// Use isolated browser storage; never read or update a real save.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');

(async () => {
  const { loadLiveData } = await import('../difficulty-design/live-data.mjs');
  const { createNewGame, defaultPartySpecs } = await import('../../js/game-state.js');
  const { GameSession } = await import('../../js/save.js');
  const { SAVE_V4_KEY } = await import('../../js/storage.js');
  const { levelCap } = await import('../../js/character.js');
  const { MemoryStorage } = await import('../../tests/helpers.js');
  const data = await loadLiveData();
  const cap = levelCap(data), title = `全員をLv${cap}・AP999に設定`;
  const storage = new MemoryStorage();
  const game = createNewGame(data, defaultPartySpecs(data));
  Object.assign(game.party[0], { lv: 99, xp: 0 });
  new GameSession({ storage }).startNew(game);
  const key = SAVE_V4_KEY, raw = storage.getItem(key);
  assert.ok(raw);
  const base = process.env.BASE_URL ?? 'http://127.0.0.1:8767';
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 844 } });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base + '/game/debug.html');
      await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw });
      await page.reload();
      const read = () => page.evaluate(k => localStorage.getItem(k), key);
      assert.equal(JSON.parse(await read()).game.party[0].lv, 99);
      const button = page.getByRole('button', { name: title, exact: true });
      await button.waitFor();
      page.once('dialog', d => d.dismiss());
      await button.click();
      assert.equal(await read(), raw);
      page.once('dialog', d => d.accept());
      await button.click();
      await page.getByText(`${title}し、現在のセーブに保存しました。`, { exact: true }).waitFor();
      await page.reload();
      const boosted = JSON.parse(await read());
      assert.ok(boosted.game.party.every(m => m.lv === cap && m.xp === 0 && m.ap === 999));
      await page.goto(base + '/game/party.html');
      await page.locator('.roster-card').first().waitFor();
      assert.match(await page.locator('.roster-card').first().innerText(), new RegExp(`Lv\\s*${cap}`));
      assert.equal(await page.getByRole('button', { name: title, exact: true }).count(), 0);
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('PC/mobile: existing Lv99; cancellation; Lv120 action, save, reload and party display passed');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
