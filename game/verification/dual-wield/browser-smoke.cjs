// Fresh isolated browser context; never touches a user's save. Run from repository root.
// CHROMIUM_PATH=/usr/bin/chromium node game/verification/dual-wield/browser-smoke.cjs
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const types = { '.js':'text/javascript', '.html':'text/html', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp' };
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH});
  try {
    for (const width of [1280,390]) {
      const context = await browser.newContext({viewport:{width,height:900}});
      await context.route('**/*', async route => {
        const file=path.resolve(root, '.'+new URL(route.request().url()).pathname);
        if (!file.startsWith(root+path.sep)) return route.fulfill({status:403,body:''});
        try { await route.fulfill({status:200,contentType:types[path.extname(file)]??'text/plain',body:fs.readFileSync(file)}); }
        catch { await route.fulfill({status:404,body:''}); }
      });
      const page = await context.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto('http://game.test/game/party.html');
      const gear = await page.evaluate(async () => {
        const [{loadGameData},{createNewGame,defaultPartySpecs},{GameSession},{makeGear,equipFromStorage},{learnAndEquipSkill}] = await Promise.all([
          import('/game/js/gamedata.js'),import('/game/js/game-state.js'),import('/game/js/save.js'),import('/game/js/character.js'),import('/game/js/growth.js')]);
        const data=await loadGameData(),g=createNewGame(data,defaultPartySpecs(data)),m=g.party[0];
        m.visitedJobs.push('gladiator');m.ap=100;
        learnAndEquipSkill(data,m,'gladiator_P06');
        const sub=makeGear(g,'sword_t1',{enh:7,rarity:'rare',affixes:{STR:5}});
        g.storage.gear.push(sub);equipFromStorage(data,g,m,'offhand',sub.uid);
        new GameSession().startNew(g);return sub;
      });
      await page.reload();await page.locator('.roster-card').first().click();
      await page.getByRole('button',{name:'セット',exact:true}).click();
      await page.getByRole('tab',{name:/パッシブ/}).click();
      await page.locator('[data-item="gladiator_P06"]').click();
      await page.getByRole('button',{name:'取り外す',exact:true}).click();
      await page.getByRole('status').filter({hasText:'二刀流の条件を満たさなくなったため'}).waitFor();
      await page.screenshot({path:path.join(__dirname,`remove-${width}.png`),fullPage:true});
      await page.getByRole('button',{name:'装備',exact:true}).click();
      await page.locator('.equipment-slots button').filter({hasText:'サブ装備'}).click();
      const blocked=page.locator('.equipment-items button').filter({hasText:'習得してセットする必要がある'});
      assert.equal(await blocked.count(),1);assert.equal(await blocked.first().isDisabled(),true);
      await page.screenshot({path:path.join(__dirname,`blocked-${width}.png`),fullPage:true});
      const saved=await page.evaluate(async () => { const {GameSession}=await import('/game/js/save.js');return new GameSession().game; });
      assert.equal(saved.party[0].equip.offhand,null);
      assert.deepEqual(saved.storage.gear.filter(x=>x.uid===gear.uid),[gear]);
      assert.deepEqual(errors,[]);
      console.log(`PASS ${width}px: removal notice, disabled candidate reason, exact gear persisted; no page errors`);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
