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
    for (const width of [320, 375, 390, 1000]) {
      const height = width === 320 ? 568 : width === 375 ? 667 : 844;
      const context = await browser.newContext({viewport: {width, height}, isMobile: width < 500, hasTouch: width < 500, reducedMotion: 'reduce'});
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(base + '/game/index.html');
      await page.getByRole('link', {name:'パーティーを作る', exact:false}).waitFor();
      assert.equal(await page.locator('#facility-list').count(), 0);
      assert.equal(await page.getByRole('heading',{name:'冒険者の町',exact:true}).count(),1);
      const levels = width === 320 ? [1, 1, 1, 1, 1, 1] : width === 390 ? [12, 12, 13, 13, 13, 14] : [120, 120, 120, 120, 120, 120];
      const destination = await page.evaluate(async levels => {
        const {loadGameData} = await import('./js/gamedata.js?v=step7-load-1');
        const {GameSession} = await import('./js/save.js');
        const {createNewGame, defaultPartySpecs} = await import('./js/game-state.js');
        const data = await loadGameData({fixedEquipmentPublicRelease:true});
        const game = createNewGame(data, defaultPartySpecs(data));
        game.party.forEach((member, i) => { member.lv = levels[i]; });
        if (!new GameSession().startNew(game)) throw Error('fixture save failed');
        const stone = data.worldRoutes.stones.find(s => s.id === data.worldRoutes.startStone);
        return data.worldRoutes.nodes.find(n => n.key === stone.entries[0]).name;
      }, levels);
      await page.reload();
      const list = page.locator('#facility-list');
      await list.waitFor();
      const links = list.getByRole('link');
      assert.deepEqual((await links.allTextContents()).map(s => s.trim()), [
        'ワールドマップ', 'パーティー', 'ギルド酒場', '神殿',
        '工房', '道具屋', '闘技場', '学習日誌',
      ]);
      const map = list.getByRole('link', {name:'ワールドマップ', exact:true});
      assert.equal(await map.getAttribute('href'), 'dungeon.html');
      assert.equal(await page.getByRole('link',{name:'冒険先を選ぶ',exact:true}).count(),0);
      assert.equal(await page.locator('.scene-header a[href="dungeon.html"]').count(),0);
      assert.equal(await page.locator('.scene-header a[href="party.html"]').count(),0);
      assert.equal(await page.getByRole('heading',{name:'施設案内',exact:true}).count(),0);
      const townTitle = page.getByRole('heading',{name:'冒険者の町',exact:true});
      assert.equal(await townTitle.count(),1);
      const nav = page.getByRole('navigation', {name:'冒険メニュー'});
      assert.deepEqual((await nav.getByRole('link').allTextContents()).map(s=>s.trim()), ['町','パーティー','工房','ワールドマップ']);
      assert.deepEqual(await nav.getByRole('link').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),
        ['index.html','party.html','index.html?facility=workshop','dungeon.html']);
      assert.equal(await nav.locator('[aria-current="page"]').textContent(),'町');
      const utility = page.getByRole('navigation',{name:'補助メニュー'});
      assert.deepEqual(await utility.getByRole('link').allTextContents(),['手帳','デバッグメニュー','バックアップ']);
      assert.deepEqual(await utility.getByRole('link').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),['records.html','debug.html','backup.html']);
      assert.equal(await page.locator('.game-mast a[href="debug.html"]').count(),0);
      assert.equal(await page.getByRole('region',{name:'施設案内',exact:true}).count(),1);
      assert.deepEqual(await links.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href'))),[
        'dungeon.html', 'party.html', 'index.html?facility=guild', 'index.html?facility=temple',
        'index.html?facility=workshop', 'index.html?facility=items', 'challenge.html', 'study.html',
      ]);
      const boxes = await Promise.all(Array.from({length:8},(_,i)=>links.nth(i).boundingBox()));
      for(const start of [0,4]) for(let i=start+1;i<start+4;i++){
        assert.ok(boxes[i].x > boxes[i-1].x && boxes[i].y === boxes[start].y);
      }
      assert.ok(boxes[4].y > boxes[0].y && boxes[4].x === boxes[0].x);
      const utilityBox = await utility.boundingBox();
      const navBox = await nav.boundingBox();
      assert.ok(utilityBox.y >= Math.max(...boxes.map(b=>b.y+b.height)));
      const visibleBottom = width < 500 ? navBox.y : height;
      assert.ok(boxes.every(b=>b.y >= 0 && b.y+b.height<=visibleBottom), '8 facilities fit above the bottom nav');
      const hero = await page.locator('.town-home-hero').boundingBox();
      if (width < 500) {
        assert.ok(hero.height >= (width === 320 ? 216 : 255), 'town scenery is enlarged');
        assert.equal(await nav.evaluate(node=>getComputedStyle(node).backgroundColor), 'rgb(16, 28, 48)', 'bottom nav is opaque');
        assert.ok(utilityBox.y >= visibleBottom - 1 && utilityBox.y <= visibleBottom + 2, 'utility links start immediately underneath the bottom nav');
        // Scrolling exposes the secondary links above the fixed nav, rather than making them inaccessible.
        await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
        const scrolled = await utility.boundingBox();
        assert.ok(scrolled.y >= 0 && scrolled.y+scrolled.height <= visibleBottom, 'utility links accessible after scrolling');
        assert.ok(await utility.getByRole('link').evaluateAll(nodes => nodes.every(node => {
          const r=node.getBoundingClientRect();
          return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        })));
        await page.evaluate(()=>window.scrollTo(0,0));
      } else {
        assert.ok(hero.height >= 270, 'desktop scenery returns to original height');
        assert.ok(utilityBox.y + utilityBox.height <= visibleBottom, 'desktop utility links remain directly available');
      }
      assert.equal(await page.evaluate(()=>scrollY),0);
      const status = page.locator('.scene-header .town-status');
      const titleBox = await townTitle.boundingBox(), statusBox = await status.boundingBox();
      assert.ok(titleBox.y >= hero.y && titleBox.y+titleBox.height <= statusBox.y, 'town title is inside scenery and above status');
      assert.ok(titleBox.x >= hero.x && titleBox.x+titleBox.width <= hero.x+hero.width, 'town title fits within scenery');
      assert.ok(statusBox.y+statusBox.height <= hero.y+hero.height, 'status fits within scenery');
      assert.deepEqual(await status.locator('dt').allTextContents(),['所持金','パーティーLv']);
      assert.deepEqual(await status.locator('dd').allTextContents(),['10,000 G','Lv.'+Math.floor(levels.reduce((a,b)=>a+b,0)/levels.length)]);
      const goldBox=await status.locator('div').nth(0).boundingBox(), levelBox=await status.locator('div').nth(1).boundingBox();
      assert.ok(levelBox.x > goldBox.x && levelBox.y === goldBox.y);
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
      if (process.env.RESULT_DIR) await page.screenshot({path:process.env.RESULT_DIR+'/town-'+width+'.png',fullPage:false});
      const snapshot = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)),saveKey);
      const before = await snapshot();
      await map.click();
      await page.waitForURL('**/game/dungeon.html');
      await page.getByRole('heading',{name:'ワールドマップ',exact:true}).waitFor();
      assert.equal(await nav.locator('[aria-current="page"]').textContent(),'ワールドマップ');
      assert.ok(await nav.isVisible());
      assert.ok(await nav.locator('.pixel-icon--world-map').isVisible());
      await nav.getByRole('link',{name:'町',exact:true}).click();
      await list.waitFor();
      const after = await snapshot();
      assert.deepEqual(after.game.party,before.game.party);
      assert.equal(after.game.gold,before.game.gold);
      assert.deepEqual(after.game.storage,before.game.storage);
      assert.equal(after.run,null);
      assert.equal(await status.locator('dd').nth(1).textContent(),'Lv.'+Math.floor(levels.reduce((a,b)=>a+b,0)/levels.length));
      if (width === 320) {
        await nav.getByRole('link',{name:'パーティー',exact:true}).click();
        await page.waitForURL('**/game/party.html');
        assert.equal(await nav.locator('[aria-current="page"]').textContent(),'パーティー');
        await nav.getByRole('link',{name:'工房',exact:true}).click();
        await page.getByRole('heading',{name:'工房',exact:true}).waitFor();
        assert.equal(await nav.locator('[aria-current="page"]').textContent(),'工房');
        await nav.getByRole('link',{name:'町',exact:true}).click();
        await list.waitFor();
        await utility.getByRole('link',{name:'手帳',exact:true}).click();
        await page.getByRole('heading',{name:'英語学習の統計'}).waitFor();
        await nav.getByRole('link',{name:'町',exact:true}).click();
        await list.waitFor();
        const normalSave = await snapshot();
        await utility.getByRole('link',{name:'デバッグメニュー',exact:true}).click();
        await page.getByRole('heading',{name:'開発用メニュー'}).waitFor();
        const debugSave = await snapshot();
        assert.deepEqual(debugSave.game,normalSave.game);
        assert.deepEqual(debugSave.run,normalSave.run);
        await page.getByRole('link',{name:'← 通常の町へ'}).click();
        await list.waitFor();
        await nav.getByRole('link',{name:'ワールドマップ',exact:true}).click();
        await page.getByRole('combobox',{name:'冒険する地域'}).waitFor();
        await page.getByRole('button',{name:new RegExp(destination)}).click();
        await page.getByRole('button',{name:'出発する',exact:true}).click();
        await page.waitForFunction(k=>!!JSON.parse(localStorage.getItem(k)).run,saveKey);
        await page.locator('.travel-nav').waitFor({state:'hidden'});
        await page.reload();
        await page.locator('.battle-screen').waitFor({timeout:15000});
        assert.equal(await page.locator('.travel-nav').isVisible(),false);
      }
      assert.deepEqual(errors,[]);
      console.log(width+'×'+height+': 背景の拡大・8施設の初期表示・補助メニューの導線・共通タブ・セーブ維持を確認');
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
