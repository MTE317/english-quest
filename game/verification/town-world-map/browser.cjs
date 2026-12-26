const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const saveKey = 'englishQuest.save.v5';

(async () => {
  const packaged = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? await packaged.executablePath(),
    args: packaged?.args ?? ['--no-sandbox'],
  });
  try {
    for (const width of [320, 390, 1000]) {
      const context = await browser.newContext({viewport: {width, height: 844}});
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base + '/game/index.html');
      await page.getByRole('link', {name:'パーティーを作る', exact:false}).waitFor();
      assert.equal(await page.locator('#facility-list').count(), 0);
      await page.evaluate(async () => {
        const {loadGameData} = await import('./js/gamedata.js?v=step7-load-1');
        const {GameSession} = await import('./js/save.js');
        const {createNewGame, defaultPartySpecs} = await import('./js/game-state.js');
        const data = await loadGameData();
        if (!new GameSession().startNew(createNewGame(data, defaultPartySpecs(data)))) throw Error('fixture save failed');
      });
      await page.reload();
      const list = page.locator('#facility-list');
      await list.waitFor();
      const links = list.getByRole('link');
      assert.deepEqual((await links.allTextContents()).map(s => s.trim()), [
        'ギルド酒場', 'ワールドマップ', 'パーティー', '神殿',
        '道具屋', '工房', '学習日誌', '闘技場',
      ]);
      const map = list.getByRole('link', {name:'ワールドマップ', exact:true});
      assert.equal(await map.getAttribute('href'), 'dungeon.html');
      assert.equal(await page.getByRole('link',{name:'冒険先を選ぶ',exact:true}).count(),0);
      assert.equal(await page.locator('.scene-header a[href="dungeon.html"]').count(),0);
      assert.equal(await page.locator('.scene-header a[href="party.html"]').count(),1);
      const guildBox = await links.first().boundingBox(), mapBox = await map.boundingBox();
      assert.ok(mapBox.x > guildBox.x && mapBox.y === guildBox.y);
      const icon = map.locator('.pixel-icon--world-map');
      assert.equal(await icon.getAttribute('aria-hidden'),'true');
      const asset = await icon.evaluate(async node => {
        const css = getComputedStyle(node);
        const url = css.backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
        const img = new Image();
        img.src = url;
        await img.decode();
        return {url, w:img.naturalWidth, h:img.naturalHeight, render:css.imageRendering};
      });
      assert.ok(asset.url.endsWith('/game/art/ui/world-map.png'));
      assert.deepEqual([asset.w,asset.h,asset.render],[32,32,'pixelated']);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if (process.env.RESULT_DIR) await page.screenshot({path:process.env.RESULT_DIR+'/town-'+width+'.png',fullPage:true});
      const snapshot = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)),saveKey);
      const before = await snapshot();
      await map.click();
      await page.waitForURL('**/game/dungeon.html');
      await page.getByRole('heading',{name:'ワールドマップ',exact:true}).waitFor();
      await page.locator('.page-heading a[href="index.html"]').click();
      await list.waitFor();
      const after = await snapshot();
      assert.deepEqual(after.game.party,before.game.party);
      assert.equal(after.game.gold,before.game.gold);
      assert.deepEqual(after.game.storage,before.game.storage);
      assert.equal(after.run,null);
      assert.deepEqual(errors,[]);
      console.log(width+'px: 施設案内の順序・地図の表示・冒険先選択・町への帰還・セーブ維持を確認');
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
