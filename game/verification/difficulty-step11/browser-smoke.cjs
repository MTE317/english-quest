const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8778';
const profiles = [[1280, 900, false], [390, 844, true], [320, 800, true]]
  .filter(([width]) => !process.env.TEST_WIDTH || Number(process.env.TEST_WIDTH) === width);
const key = 'englishQuest.save.v4';

(async () => {
  const packaged = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const launch = { executablePath: process.env.CHROMIUM_PATH ?? await packaged.executablePath(),
    args: packaged?.args ?? ['--no-sandbox'] };
  const results = [];
  for (const [width, height, mobile] of profiles) {
    const browser = await chromium.launch(launch);
    try {
      const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
      const page = await context.newPage();
      page.setDefaultTimeout(9000);
      const result = { width, height, mobile, checks: [], errors: [], failedResponses: [] };
      results.push(result);
      page.on('pageerror', e => result.errors.push(e.message));
      page.on('response', r => {
        if (r.status() >= 400 && r.url().startsWith(base + '/')) result.failedResponses.push([new URL(r.url()).pathname, r.status()]);
      });
      const url = path => base + '/game/' + path;
      const go = path => page.goto(url(path));
      const state = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
      const button = (name, exact = true) => page.getByRole('button', { name, exact });
      const overflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'horizontal overflow');
      const check = async (name, f) => {
        try { await f(); result.checks.push({ name, ok: true }); }
        catch (e) { result.checks.push({ name, ok: false, error: String(e.message).slice(0, 500), screen: (await page.locator('body').innerText()).slice(-460) }); }
      };
      await check('new-game', async () => {
        await go('index.html');
        assert.equal(await state(), null);
        await page.getByRole('link', { name: /パーティーを作る/ }).click();
        await button('この6人で冒険をはじめる').click();
        await page.waitForURL('**/game/index.html');
        const { game } = await state();
        assert.equal(game.gold, 10000);
        assert.equal(game.party.length, 6);
        assert.ok(game.party.every(m => m.ap === 20 && Object.values(m.equip).filter(Boolean).length === 2));
        await overflow();
      });
      await check('guild-once-reload', async () => {
        await go('index.html?facility=guild');
        const buy = button('生息情報を購入する（600 G）');
        const before = (await state()).game.gold;
        await buy.click();
        await page.waitForFunction(([k, amount]) => JSON.parse(localStorage.getItem(k)).game.gold === amount, [key, before - 600]);
        assert.equal(await buy.count(), 0);
        await page.reload();
        await page.getByRole('tab', { name: '図鑑', exact: true }).waitFor();
        const { game } = await state();
        assert.equal(game.gold, before - 600);
        assert.equal(game.habitatPurchases.filter(x => x === 'map1_grassland').length, 1);
        await page.getByRole('tab', { name: '図鑑', exact: true }).click();
        await overflow();
      });
      await check('shop-alchemy-selection', async () => {
        await go('index.html?facility=items');
        const region = page.getByRole('region', { name: '道具屋の施設' });
        const tab = name => region.getByRole('tab', { name, exact: true });
        await tab('調合台').click();
        const star = page.locator('.brew-star select');
        await star.selectOption('2');
        assert.equal(await star.inputValue(), '2');
        const item = button(/^技巧の薬 ★2/, false);
        await (mobile ? item.tap() : item.click());
        assert.equal(await item.getAttribute('aria-pressed'), 'true');
        const before = await page.evaluate(() => scrollY);
        await item.click();
        const after = await page.evaluate(() => scrollY);
        assert.ok(Math.abs(before - after) <= 2, 'reselecting moves the page');
        await tab('エッセンス交換').click();
        await tab('道具屋').click();
        await tab('調合台').click();
        assert.equal(await star.inputValue(), '2');
        const kind = page.locator('.brew-kind select');
        await kind.selectOption('single');
        await page.getByText('基礎威力：200', { exact: true }).waitFor();
        assert.equal(await page.getByText(/基礎威力（暫定）/).count(), 0);
        await overflow();
      });
      await check('shop-purchase-modal', async () => {
        await go('index.html?facility=items');
        const potion = button(/^回復薬[、×]/, false);
        await potion.click();
        const before = (await state()).game;
        const purchase = button('1個買う');
        const modal = page.getByRole('dialog', { name: '購入を確認' });
        await purchase.click();
        await modal.getByRole('button', { name: 'キャンセル' }).click();
        assert.equal((await state()).game.gold, before.gold);
        await purchase.click();
        const priceText = await modal.locator('#shop-confirm-summary').innerText();
        const price = Number(priceText.match(/合計 ([0-9,]+) G/)[1].replaceAll(',', ''));
        await modal.getByRole('button', { name: '確定する' }).click();
        const after = (await state()).game;
        assert.equal(after.gold, before.gold - price);
        assert.equal(after.items.potion, (before.items.potion ?? 0) + 1);
        assert.equal(await modal.count(), 0);
      });
      await check('workshop-no-gear-crafting', async () => {
        await go('index.html?facility=workshop');
        await button('装備強化').waitFor();
        assert.equal(await button('制作').count(), 0);
        await button('エンチャント').click();
        await button('分解').click();
        await overflow();
      });
      await check('temple-and-party', async () => {
        await go('index.html?facility=temple');
        await button('ジョブ解放').click();
        await button('ジョブチェンジ').click();
        await button('白魔道士').click();
        await page.getByText('得意武器', { exact: true }).waitFor();
        await overflow();
        await go('party.html');
        await button(/^アルス.*戦士/, false).click();
        await button('装備').click();
        await page.getByText(/^装備重量：/).waitFor();
        await button('おまかせ装備').click();
        await page.getByText(/^装備重量：/).waitFor();
        await button('スキル').click();
        await button('セット').click();
        await page.getByRole('heading', { name: 'スキルセット' }).waitFor();
        await overflow();
      });
      await check('records-and-journal', async () => {
        await go('records.html');
        await page.getByText('英語学習の統計', { exact: true }).waitFor();
        await overflow();
        await go('study.html');
        await button('記録する').waitFor();
        await overflow();
      });
      await check('quiz-and-save-reload', async () => {
        await go('dungeon.html');
        await button('出発する').click();
        const attack = button('攻撃');
        await attack.waitFor();
        const enemy = page.locator('.battle-enemy[aria-haspopup="dialog"]').first();
        await enemy.click();
        const detail = page.getByRole('dialog').filter({ has: page.locator('.enemy-detail-body') });
        await detail.getByRole('heading', { name: '使用技' }).waitFor();
        assert.match(await detail.innerText(), /未解放/);
        assert.equal(await detail.locator('.enemy-detail-action-name').count(), 0);
        await detail.getByRole('button', { name: '閉じる' }).click();
        await attack.click();
        const target = page.locator('.battle-enemy.targetable').first();
        if (await target.isVisible()) await target.click();
        const answers = page.locator('.battle-answers button');
        await answers.first().waitFor();
        const before = (await state()).run;
        assert.ok(before.battle.pending.question);
        await page.reload();
        await answers.first().waitFor();
        assert.deepEqual((await state()).run.battle.pending.question, before.battle.pending.question);
        await answers.nth(before.battle.pending.question.answerIndex).click();
        await overflow();
      });
      if (process.env.TEST_EXPEDITION === '1') await check('battle-reward-and-feather-return', async () => {
        const first = await state();
        const closeout = page.getByRole('button', { name: /^帰還の羽で帰る/ });
        const out = page.locator('.battle-answers button');
        let answered = 1;
        for (let clicks = 0; clicks < 150 && !(await closeout.isVisible()); clicks++) {
          const target = page.locator('.battle-enemy.targetable').first();
          if (await button('次へ').isVisible()) await button('次へ').click();
          else if (await out.first().isVisible()) {
            const pending = (await state()).run.battle.pending;
            await out.nth(pending.question.answerIndex).click();
            answered++;
          } else if (await target.isVisible()) await target.click();
          else if (await button('攻撃').isVisible()) await button('攻撃').click();
          else if (await button('あきらめる').isVisible()) await button('あきらめる').click();
          else await page.waitForTimeout(150);
        }
        await closeout.waitFor();
        const win = await state();
        assert.ok(win.run.battlesDone >= 1);
        const ids = win.run.backpack.gear.map(g => g.uid);
        if (process.env.TEST_CARRY_PANEL === '1') {
          const panel = page.getByRole('region', { name: '未持ち帰りの戦利品' });
          assert.match(await panel.innerText(), new RegExp(`未持ち帰り：装備 ${ids.length}個`));
          assert.match(await panel.innerText(), /帰還の羽 1個（使用できます）/);
          assert.equal(await closeout.count(), 1);
          const before = await state();
          if (ids.length) {
            await panel.getByText('遠征中に拾った装備を見る', { exact:true }).click();
            const gear = panel.getByRole('list', {name:'獲得装備一覧'});
            await gear.getByRole('button').first().waitFor();
            assert.equal(await gear.getByRole('button').count(), ids.length);
            await gear.getByRole('button').first().click();
            assert.equal(await gear.getByRole('button').first().getAttribute('aria-pressed'), 'true');
          }
          await panel.getByText('全滅時に失うもの', { exact:true }).click();
          assert.match(await panel.innerText(), /素材は約半分を持ち帰れます/);
          assert.deepEqual((await state()).run.backpack, before.run.backpack);
          await overflow();
          await page.reload();
          await closeout.waitFor();
          assert.match(await panel.innerText(), new RegExp(`未持ち帰り：装備 ${ids.length}個`));
          result.carry = { listed:ids.length, checkedAfterReload:true };
        }
        page.once('dialog', d => d.accept());
        await closeout.click();
        await page.waitForFunction(k => !JSON.parse(localStorage.getItem(k)).run, key);
        const returned = await state();
        assert.equal(returned.game.items.return_feather ?? 0, (first.game.items.return_feather ?? 0) - 1);
        assert.ok(ids.every(id => returned.game.storage.gear.some(g => g.uid === id)));
        await go('index.html');
        await page.getByText('冒険者の町', { exact: true }).waitFor();
        const town = await state();
        assert.equal(town.run, returned.run);
        assert.equal(town.game.gold, returned.game.gold);
        assert.deepEqual(town.game.storage.gear, returned.game.storage.gear);
        result.expedition = { answered, gearBanked: ids.length, gold: returned.game.gold - first.game.gold };
      });
    } finally { await browser.close(); }
  }
  console.log(JSON.stringify(results, null, 2));
  if (results.some(r => r.checks.some(c => !c.ok) || r.errors.length || r.failedResponses.length)) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
