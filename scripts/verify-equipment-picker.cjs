const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..'), base = 'http://english-quest.test';
const out = process.env.RESULT_DIR || '/tmp/english-quest-equipment-picker';
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/tmp/chromium', headless: true, args: ['--no-sandbox'] });
  const results = [];
  try {
    for (const width of [320, 390, 1000]) {
      const context = await browser.newContext({ viewport: { width, height: 844 } });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        if (url.pathname === '/fixture') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' });
        const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'Not found' });
        const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.csv': 'text/csv', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };
        return route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
      });
      const game = () => page.evaluate(async () => {
        const { GameSession } = await import('/game/js/save.js?v=study-journal-1');
        return new GameSession().game;
      });
      const noOverflow = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.goto(base + '/fixture');
      await page.evaluate(async () => {
        const { loadGameData } = await import('/game/js/gamedata.js?v=comprehensive-audit-1');
        const { createNewGame, defaultPartySpecs } = await import('/game/js/game-state.js?v=individual-weapon-rules-1');
        const { makeGear } = await import('/game/js/character.js?v=individual-weapon-rules-1');
        const { GameSession } = await import('/game/js/save.js?v=study-journal-1');
        const data=await loadGameData(), g=createNewGame(data,defaultPartySpecs(data));
        g.party[0].equip.weapon.affixes={STR:3,'ELEM_RES:fire':10};
        g.party[0].equip.weapon.enchants=[{stat:'MAG',value:2}];
        g.storage.gear=Array.from({length:55},(_,i)=>makeGear(g,'sword_t1',{
          rarity:'rare',enh:5,effectSchema:2,affixGeneration:2,affixes:{STR:i+5},affixOrigins:{STR:'unique'}}));
        g.storage.gear.push(makeGear(g,'bow_t1'),makeGear(g,'staff_t1'));
        for(const kind of ['small_shield','shield','great_shield']) {
          const def=[...data.equipment.values()].find(d=>d.slot==='shield'&&d.kind===kind);
          g.storage.gear.push(makeGear(g,def.id));
        }
        new GameSession().startNew(g);
      });
      await page.goto(base+'/game/party.html');
      await page.locator('.party-roster button').first().click();
      await page.locator('.member-main-tabs').getByRole('button',{name:'装備',exact:true}).click();
      await page.locator('.equipment-slots > li > button').first().click();
      await page.locator('.equipment-current').waitFor();
      assert.match(await page.locator('.equipment-current').innerText(), /STR/);
      assert.match(await page.locator('.equipment-current').innerText(), /MAG \+2/);
      assert.match(await page.locator('.equipment-current').innerText(), /武器威力/);
      assert.doesNotMatch(await page.locator('.equipment-current').innerText(), /装備性能は強化込み|武器特性：/);
      const before=await game();
      await page.getByRole('combobox',{name:'武器種類',exact:true}).selectOption('sword');
      await page.getByRole('combobox',{name:'持ち方',exact:true}).selectOption('1');
      await page.getByRole('combobox',{name:'レアリティ',exact:true}).selectOption('rare');
      assert.equal(await page.locator('.equipment-items button').count(),24);
      await page.locator('[data-equipment-page="next"]').click();
      assert.match(await page.locator('.equipment-pagination').innerText(), /2 \/ 3/);
      const candidate=page.locator('.equipment-items button').nth(4);
      const uid=Number(await candidate.getAttribute('data-gear-uid'));
      await candidate.scrollIntoViewIfNeeded();
      const scrollY=await page.evaluate(()=>window.scrollY);
      await candidate.click();
      const dialog=page.getByRole('dialog',{name:'装備の比較'});
      await dialog.waitFor();
      assert.match(await dialog.innerText(), /装備そのものの性能/);
      assert.match(await dialog.innerText(), /失う効果/);
      assert.match(await dialog.innerText(), /変更前/);
      assert.deepEqual(await game(),before);
      assert.equal(await dialog.evaluate(el=>el.scrollWidth>el.clientWidth),false);
      assert.equal(await dialog.locator('th, td').evaluateAll(cells=>cells.some(cell=>cell.scrollWidth>cell.clientWidth+1)),false);
      await page.screenshot({path:path.join(out,`comparison-${width}.png`)});
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
      assert.equal(await page.evaluate(()=>window.scrollY),scrollY);
      assert.equal(await candidate.evaluate(el=>el===document.activeElement),true);
      await candidate.click();
      await page.getByRole('button',{name:'この装備に替える',exact:true}).click();
      await dialog.waitFor({state:'detached'});
      const after=await game();
      assert.equal(after.party[0].equip.weapon.uid,uid);
      assert.equal(after.storage.gear.length,before.storage.gear.length);
      assert.deepEqual(after.party.slice(1),before.party.slice(1));
      assert.equal(await page.getByRole('combobox',{name:'武器種類',exact:true}).inputValue(),'sword');
      assert.equal(await page.getByRole('combobox',{name:'レアリティ',exact:true}).inputValue(),'rare');
      assert.match(await page.locator('.equipment-pagination').innerText(), /2 \/ 3/);
      assert.equal(await page.evaluate(()=>document.documentElement.style.overflow),'');
      // 取り外し後もフィルター・ページは維持し、未装備から比較できる。
      await page.getByRole('button',{name:'外して所持品へ',exact:true}).click();
      assert.match(await page.locator('.equipment-current').innerText(),/未装備/);
      await page.locator('.equipment-items button').first().click();
      assert.match(await dialog.innerText(),/未装備/);
      await dialog.getByRole('button',{name:'この装備に替える',exact:true}).click();
      await dialog.waitFor({state:'detached'});
      // サブ枠には盾3種の絞り込み。二刀流未習得の武器は既定で非表示。
      await page.locator('.equipment-slots > li > button').nth(1).click();
      assert.equal(await page.locator('.equipment-items button').count(),3);
      await page.getByRole('combobox',{name:'装備種類',exact:true}).selectOption('great_shield');
      assert.equal(await page.locator('.equipment-items button').count(),1);
      await page.getByRole('combobox',{name:'装備種類',exact:true}).selectOption('sword');
      assert.equal(await page.locator('.equipment-items button').count(),0);
      await page.getByLabel('装備不可も表示',{exact:true}).check();
      await page.locator('.equipment-items button').first().click();
      assert.equal(await dialog.getByRole('button',{name:'この装備に替える',exact:true}).isDisabled(),true);
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
      await noOverflow();
      // 遠征中の閲覧は可能だが交換・取り外しはできない。
      await page.goto(base+'/fixture');
      await page.evaluate(async()=>{
        const {loadGameData}=await import('/game/js/gamedata.js?v=comprehensive-audit-1');
        const {GameSession}=await import('/game/js/save.js?v=study-journal-1');
        const {startRun}=await import('/game/js/dungeon.js?v=dungeon-flow-1');
        startRun(await loadGameData(),new GameSession(),{dungeonId:'map1_grassland',stoneId:'00',seed:48312,quizState:null});
      });
      await page.goto(base+'/game/party.html');
      await page.locator('.party-roster button').first().click();
      await page.locator('.member-main-tabs').getByRole('button',{name:'装備',exact:true}).click();
      await page.locator('.equipment-slots > li > button').first().click();
      assert.equal(await page.getByRole('button',{name:'外して所持品へ',exact:true}).isDisabled(),true);
      await page.locator('.equipment-items button').first().click();
      assert.equal(await dialog.getByRole('button',{name:'この装備に替える',exact:true}).isDisabled(),true);
      await page.keyboard.press('Escape');
      assert.deepEqual(errors,[]);
      results.push({width,currentDetails:true,filters:true,pagination:true,comparison:true,saveUnchangedByPreview:true,
        equip:true,preservedPage:true,escapeFocusAndScroll:true,unavailable:true,dungeonReadOnly:true,errors});
      await context.close();
    }
    fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2)+'\n');
    console.log(JSON.stringify(results));
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
