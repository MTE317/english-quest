const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';

(async () => {
  const {loadLiveData} = await import('../difficulty-design/live-data.mjs');
  const {createNewGame,defaultPartySpecs} = await import('../../js/game-state.js');
  const {GameSession} = await import('../../js/save.js');
  const {MemoryStorage} = await import('../../tests/helpers.js');
  const {equipmentCatalogRows} = await import('../../js/ui/drop-refresh-catalog.js');
  const data = await loadLiveData();
  const game = createNewGame(data,defaultPartySpecs(data));
  const rows = equipmentCatalogRows(data,game);
  const entries = rows.flatMap(row => row.entries);
  game.catalog = {gear: entries.filter((row,i) => i % 3 === 0 || row.def.unique).map(row => row.def.id)};
  game.worldJourney.seen = data.worldRoutes.nodes.filter(n=>!n.pending).map(n=>n.key);
  const storage = new MemoryStorage();
  new GameSession({storage}).startNew(game);
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH ?? '/usr/bin/chromium',args:['--no-sandbox']});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror',error=>{errors.push(error.message);console.error(error);});
    page.setDefaultTimeout(8000);
    await page.route(base+'/fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
    await page.goto(base+'/fixture');
    await page.evaluate(values=>{for(const [k,v] of values)localStorage.setItem(k,v);},[...storage.m]);
    await page.goto(base+'/game/index.html?facility=guild&tab=catalog');
    const button = name => page.getByRole('button',{name,exact:true});
    const grid = page.getByRole('group',{name:'装備一覧'});
    const panel = page.getByRole('region',{name:'装備の詳細'});
    await button('装備図鑑').click();
    for (const width of [320,390,1024]) {
      await page.setViewportSize({width,height:850});
      for (const {star,entries} of rows) {
        await button('★'+star).click();
        for (const [key,label] of Object.entries({weapon:'武器',armor:'防具',accessory:'アクセサリー'})) {
          await button(label).click();
          const expected = entries.filter(row=>row.category===key);
          assert.equal(await grid.locator('button').count(),expected.length);
          const hidden = grid.locator('button:disabled');
          assert.equal(await hidden.count(),expected.filter(row=>!game.catalog.gear.includes(row.def.id)).length);
          assert.equal(await hidden.locator('[data-item-icon]').count(),0);
          await grid.locator('button:enabled').first().click();
          assert.match(await panel.innerText(),/必要Lv/);
          assert.doesNotMatch(await panel.innerText(),/undefined|NaN/);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' '+star+label);
          if (width<=390) assert.ok((await panel.locator('h2').boundingBox()).y < 700);
          if (star===1 && key==='weapon') {
            if (process.env.CAPTURE) await page.locator('.catalog-view').screenshot({path:'/tmp/catalog-'+width+'.png'});
            const picker = panel.locator('select');
            await picker.selectOption('1');
            assert.match(await panel.innerText(),/森境の旧道/);
          }
        }
      }
    }
    await button('★1').click();
    await page.getByLabel('入手済みのみ').check();
    assert.equal(await grid.locator('button:disabled').count(),0);
    await grid.locator('button:enabled').last().click();
    const selection = await panel.locator('h2').textContent();
    await button('モンスター図鑑').click();
    await button('装備図鑑').click();
    assert.equal(await panel.locator('h2').textContent(),selection);
    await page.reload();
    await button('装備図鑑').click();
    assert.ok(await grid.locator('button:enabled').count());
    const empty = new MemoryStorage();
    new GameSession({storage:empty}).startNew(createNewGame(data,defaultPartySpecs(data)));
    await page.goto(base+'/fixture');
    await page.evaluate(values=>{localStorage.clear();for(const [k,v] of values)localStorage.setItem(k,v);},[...empty.m]);
    await page.goto(base+'/game/index.html?facility=guild&tab=catalog');
    await button('装備図鑑').click();
    assert.equal(await grid.locator('button:enabled').count(),0);
    assert.equal(await grid.locator('[data-item-icon]').count(),0);
    assert.doesNotMatch(await grid.innerText(),/鉄の剣/);
    await page.getByLabel('入手済みのみ').check();
    assert.equal(await grid.isVisible(),false);
    assert.match(await panel.innerText(),/まだ入手していません/);
    assert.deepEqual(errors,[]);
    console.log('装備図鑑の表示・絞り込み・再表示・再読込 OK');
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
