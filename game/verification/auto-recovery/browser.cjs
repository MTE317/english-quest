// 勝利画面の並び（報酬 → 次の戦闘へ／道具を使う・おまかせ回復 → パーティーの成長）と、
// おまかせ回復の動きを実際のページ（dungeon.html）で確かめ、スクリーンショットを残す。
//   node game/verification/auto-recovery/browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '../../..');
const out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const types = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html; charset=utf-8',
  '.csv': 'text/plain; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
const base = 'http://game.test';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await context.route('**/*', async route => {
    const file = path.resolve(root, '.' + decodeURIComponent(new URL(route.request().url()).pathname));
    try { await route.fulfill({ status: 200, headers: { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' }, body: fs.readFileSync(file) }); }
    catch { await route.fulfill({ status: 404, body: '' }); }
  });
  await context.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  try {
    // 白魔道士に回復魔法をセットし、道具を持たせて出発する。
    await page.goto(`${base}/game/index.html`);
    await page.evaluate(async () => {
      localStorage.clear();
      const v = '?v=total-test-1';
      const [{ loadGameData }, { createNewGame, defaultPartySpecs }, { GameSession }, { maxHp, maxMp }] = await Promise.all([
        import('/game/js/gamedata.js' + v), import('/game/js/game-state.js' + v), import('/game/js/save.js' + v), import('/game/js/character.js' + v)]);
      const data = await loadGameData();
      const session = new GameSession();
      session.startNew(createNewGame(data, defaultPartySpecs(data)));
      session.update(game => {
        const healer = game.party.find(m => m.job === 'white_mage');
        for (const id of ['white_mage_A01', 'white_mage_A02', 'white_mage_A03', 'white_mage_A04']) {
          healer.learned = [...new Set([...healer.learned, id])];
          healer.skillLevels = { ...(healer.skillLevels ?? {}), [id]: 1 };
          healer.loadout.actions = [...new Set([...healer.loadout.actions, id])];
        }
        for (const m of game.party) { m.lv = 15; m.hp = maxHp(data, m); m.mp = maxMp(data, m); }
        game.items = { potion: 10, ether: 5, antidote: 2, revive_salts: 1 };
      });
    });
    await page.goto(`${base}/game/dungeon.html`);
    await page.getByRole('button', { name: '出発する' }).click();
    await page.locator('.battle-command').first().waitFor({ timeout: 15000 });
    // 戦闘中の状態を書き換える：敵はHP1、仲間は傷つき・毒・戦闘不能。
    await page.goto(`${base}/game/blank-for-test.html`);
    await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('englishQuest.save.v2'));
      for (const enemy of save.run.battle.enemies) enemy.hp = 1;
      save.game.party.forEach((m, i) => { m.hp = Math.max(1, Math.round(m.hp * 0.3)); m.mp = Math.round(m.mp * 0.6); });
      save.game.party[1].hp = 0;
      save.game.party[3].persist = ['poison']; save.game.party[3].persistState = { poison: { turns: 3, n: 1 } };
      localStorage.setItem('englishQuest.save.v2', JSON.stringify(save));
    });
    await page.goto(`${base}/game/dungeon.html`);
    // 勝つまで通常攻撃で正解する
    for (let i = 0; i < 30 && !(await page.locator('.victory-screen').count()); i++) {
      const next = page.locator('.battle-next');
      if (await next.count()) { await next.click(); continue; }
      const command = page.getByRole('button', { name: /通常攻撃/ });
      if (await command.count()) {
        await command.click();
        const targets = page.locator('.battle-targets button');
        if (await targets.count()) await targets.first().click();
        await page.locator('.battle-answers button').first().waitFor();
        const index = await page.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.save.v2')).run.battle.pending.question.answerIndex);
        await page.locator('.battle-answers button').nth(index).click();
        await page.locator('.battle-next').waitFor();
        continue;
      }
      await page.waitForTimeout(200);
    }
    await page.locator('.victory-screen').waitFor({ timeout: 10000 });

    // 並び：報酬 → ボタン → パーティーの成長
    const order = await page.evaluate(() => [...document.querySelector('.victory-screen').children].map(node =>
      node.matches('.victory-rewards') ? 'rewards' : node.querySelector?.('.field-recovery-row') ? 'actions'
        : node.querySelector?.('#victory-party-title') ? 'party' : node.className || node.tagName));
    assert.ok(order.indexOf('rewards') < order.indexOf('actions') && order.indexOf('actions') < order.indexOf('party'), JSON.stringify(order));
    const row = await page.locator('.field-recovery-row button').allInnerTexts();
    assert.deepEqual(row, ['道具を使う', 'おまかせ回復']);
    const boxes = await page.locator('.field-recovery-row button').evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().top));
    assert.equal(Math.round(boxes[0]), Math.round(boxes[1]), '横に並ぶ');
    await page.screenshot({ path: path.join(out, 'victory-before.png'), fullPage: true });

    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.save.v2')).game.party.map(m => [m.hp, m.mp, m.persist]));
    const scroll = await page.evaluate(() => { document.querySelector('.field-recovery-row').scrollIntoView(); return scrollY; });
    await page.getByRole('button', { name: 'おまかせ回復' }).click();
    await page.locator('.auto-recovery-result').waitFor({ timeout: 10000 });
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.save.v2')).game.party.map(m => [m.hp, m.mp, m.persist]));
    assert.ok(after[1][0] > 0, '戦闘不能の仲間が蘇生');
    assert.ok(!after[3][2].includes('poison'), '毒が治った');
    assert.ok(after.some((m, i) => m[0] > before[i][0]), 'HPが回復');
    const text = await page.locator('.auto-recovery-result').innerText();
    assert.match(text, /おまかせ回復の結果/);
    assert.match(text, /魔法：/);
    // 結果は押したボタンの近くに出し、画面の先頭へ戻さない
    assert.ok(Math.abs((await page.evaluate(() => scrollY)) - scroll) < 400);
    // 画面のHPも更新されている
    const shown = await page.locator('.victory-member').nth(1).innerText();
    assert.match(shown, new RegExp(`${after[1][0]}/`));
    await page.locator('.auto-recovery-result details summary').click();
    await page.screenshot({ path: path.join(out, 'victory-after.png'), fullPage: true });

    // もう一度押しても、できることが残っていなければ何もしない
    await page.getByRole('button', { name: 'おまかせ回復' }).click();
    await page.waitForFunction(() => /回復が必要な仲間はいません|使える回復魔法・道具がありません/.test(document.querySelector('.auto-recovery-result')?.innerText ?? ''), null, { timeout: 10000 });
    const again = await page.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.save.v2')).game.party.map(m => [m.hp, m.mp, m.persist]));
    assert.deepEqual(again, after);
    assert.match(await page.locator('.auto-recovery-result').innerText(), /回復が必要な仲間はいません|使える回復魔法・道具がありません/);

    // 次の戦闘へ進める
    await page.getByRole('button', { name: /次の戦闘へ|ボスに挑む|先へ進む/ }).first().click();
    await page.locator('.battle-command, .battle-answers button').first().waitFor({ timeout: 15000 });
    assert.deepEqual(errors, []);
    console.log('ok - 勝利画面の並びとおまかせ回復');
    console.log('  並び:', order.join(' → '));
    console.log('  結果:', text.split('\n').slice(0, 4).join(' / '));
  } catch (error) {
    console.log('not ok -', error.message);
    await page.screenshot({ path: path.join(out, 'failure.png'), fullPage: true }).catch(() => {});
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
