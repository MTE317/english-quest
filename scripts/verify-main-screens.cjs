// 新規・旧熟練度ありのセーブで主要画面と最近変更した操作を確認する。
// 利用者のセーブではなく、隔離したブラウザのテストデータを使用する。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..'), base = 'http://english-quest.test';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/tmp/chromium', headless: true, args: ['--no-sandbox'] });
  try {
    for (const width of [390, 1000]) {
      const context = await browser.newContext({ viewport: { width, height: 844 } });
      const page = await context.newPage(), errors = [], missing = [], checked = [];
      page.setDefaultTimeout(10000);
      page.on('pageerror', error => errors.push(`${page.url()}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') errors.push(`${page.url()}: ${message.text()}`); });
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        if (url.pathname === '/fixture') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' });
        const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {
          missing.push(url.pathname); return route.fulfill({ status: 404, body: 'Not found' });
        }
        const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.csv': 'text/csv', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };
        return route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
      });
      async function healthy(label) {
        await page.waitForFunction(() => {
          const view = document.querySelector('#view');
          return view && view.textContent.trim() && !view.textContent.includes('読み込み中');
        });
        assert.doesNotMatch(await page.locator('#view').innerText(), /読み込みに失敗|undefined|NaN/);
        assert.deepEqual(errors, [], label);
        assert.deepEqual(missing, [], label);
        checked.push(label);
      }
      async function visit(url) {
        await page.goto(base + '/game/' + url);
        await healthy(url);
      }
      await visit('index.html');
      await page.getByRole('link', { name: 'パーティーを作る', exact: true }).click();
      await page.getByRole('button', { name: 'この6人で冒険をはじめる', exact: true }).click();
      await page.locator('#facility-list').waitFor();
      await healthy('new-party');
      // 旧セーブ由来の熟練度を残しても全員・全装備枠を閲覧できる。
      await page.goto(base + '/fixture');
      await page.evaluate(async () => {
        const { GameSession } = await import('/game/js/save.js?v=study-journal-1');
        new GameSession().update(game => {
          game.party.forEach(member => { member.mastery = { sword: 300 }; });
          game.gold = 100000;
          game.storage.materials.nut_squirrel_mat = 20;
          game.storage.materials.essence_life_1 = 5;
          game.storage.materials.essence_life_2 = 2;
        });
      });
      for (let member = 0; member < 6; member++) {
        await visit('party.html');
        await page.locator('.party-member-switch button').nth(member).click();
        for (const tab of ['スキル', '能力', '装備']) {
          await page.locator('.member-main-tabs').getByRole('button', { name: tab, exact: true }).click();
          await healthy(`member-${member}-${tab}`);
        }
        const slots = page.locator('.equipment-slots > li > button');
        for (let slot = 0; slot < await slots.count(); slot++) {
          await slots.nth(slot).click();
          await page.locator('.equipment-current').waitFor();
          await healthy(`member-${member}-slot-${slot}`);
        }
      }
      for (const url of ['party.html?tab=storage', 'index.html', 'index.html?facility=guild',
        'index.html?facility=temple', 'index.html?facility=items', 'index.html?facility=manage',
        'dungeon.html', 'challenge.html', 'records.html', 'records.html?tab=settings', 'save.html', 'debug.html']) await visit(url);
      await visit('index.html?facility=workshop');
      for (const name of ['制作', '装備強化・分解']) {
        await page.getByRole('button', { name, exact: true }).click();
        await healthy(`workshop-${name}`);
      }
      for (const name of ['調合台', '素材変換']) {
        assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0);
      }
      await visit('index.html?facility=items');
      for (const name of ['買う', '売る', '調合台', '素材変換']) {
        await page.getByRole('button', { name, exact: true }).click();
        await healthy(`item-shop-${name}`);
      }
      const convert = page.getByRole('button', { name: /一括変換/ });
      assert.equal(await convert.count(), 1);
      assert.equal(await page.getByText(/個使用可能/).count(), 0);
      await convert.click();
      await healthy('bulk-essence-conversion');
      const source = page.getByRole('combobox', { name: '交換元', exact: true });
      const target = page.getByRole('combobox', { name: '交換先', exact: true });
      await source.selectOption('essence_life_2');
      assert.equal(await target.locator('option[value="essence_spirit_1"]').count(), 0);
      assert.equal(await target.locator('option[value="essence_spirit_2"]').count(), 1);
      await source.selectOption('essence_life_1');
      const exchange = page.getByRole('button', { name: '交換する', exact: true });
      assert.equal(await exchange.isDisabled(), true);
      await target.selectOption('essence_spirit_1');
      const count = page.getByRole('spinbutton', { name: /獲得数/ });
      await count.fill('3');
      assert.equal(await exchange.isDisabled(), true);
      await count.fill('2');
      const confirmation = /消費 生命のエッセンス ×4 ／ 獲得 精霊のエッセンス ×2/;
      await page.getByText(confirmation).waitFor();
      const exchangeWithConfirmation = async accept => {
        const dialog = page.waitForEvent('dialog');
        const click = exchange.click();
        const prompt = await dialog;
        const message = prompt.message();
        await (accept ? prompt.accept() : prompt.dismiss());
        await click;
        assert.match(message, confirmation);
      };
      await exchangeWithConfirmation(false);
      assert.equal(await page.getByText('生命のエッセンス ×5', { exact: true }).count(), 1);
      await exchangeWithConfirmation(true);
      await healthy('essence-exchange');
      await page.reload();
      await page.getByRole('button', { name: '素材変換', exact: true }).click();
      await page.getByText('精霊のエッセンス ×2', { exact: true }).waitFor();
      assert.equal(await page.getByText('生命のエッセンス ×1', { exact: true }).count(), 1);
      await healthy('essence-exchange-reload');
      await visit('study.html');
      await page.getByRole('button', { name: '1時間にセット', exact: true }).click();
      await page.getByRole('button', { name: '記録する', exact: true }).click();
      for (const name of ['日別', '週別', '月別']) {
        await page.getByRole('button', { name, exact: true }).click();
        await healthy(`study-${name}`);
      }
      await page.getByRole('tab', { name: '素材ガチャ', exact: true }).click();
      await page.locator('#study-gacha-stone').click();
      await page.getByRole('dialog').waitFor();
      await page.getByRole('dialog').getByRole('button', { name: '閉じる', exact: true }).click();
      await page.getByRole('tab', { name: '学習履歴編集', exact: true }).click();
      await page.getByRole('button', { name: /を編集$/ }).click();
      await page.getByRole('button', { name: '15分増やす', exact: true }).click();
      await page.getByRole('button', { name: '変更を保存', exact: true }).click();
      await page.reload();
      await healthy('study-record-reward-edit-reload');
      assert.match(await page.locator('#view').innerText(), /1時間15分/);
      console.log(JSON.stringify({ width, checks: checked.length, checked, errors, missing }));
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
