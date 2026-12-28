// Run with the repo's local static server on PORT=8769 and a Chromium executable.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8769';
(async()=>{
  const {loadLiveData}=await import('../difficulty-design/live-data.mjs');
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {GameSession}=await import('../../js/save.js');
  const {MemoryStorage,readJson}=await import('../../tests/helpers.js');
  const {SAVE_KEY}=await import('../../js/storage.js');
  const {recordStudy}=await import('../../js/study-journal.js');
  const data=await loadLiveData(), g=createNewGame(data,defaultPartySpecs(data));
  const id='map1_grassland';
  g.habitatPurchases=[id];g.habitatPurchasePrices={[id]:300};
  for(const k of data.materials.keys())g.storage.materials[k]=10;
  const config=readJson('study_rewards.json');
  recordStudy(g,config,{date:'2026-12-26',category:config.categories[0],minutes:120},'2026-12-26',data);
  const storage=new MemoryStorage(),session=new GameSession({storage});
  assert.equal(session.startNew(g),true);
  const mod=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await mod.executablePath(),args:mod?.args??['--no-sandbox']});
  try{
    for(const width of [320,390]){
      const context=await browser.newContext({viewport:{width,height:820},isMobile:true,hasTouch:true});
      await context.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
      const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
      await p.goto(base+'/fixture');await p.evaluate(([k,v])=>localStorage.setItem(k,v),[SAVE_KEY,storage.getItem(SAVE_KEY)]);
      const noOverflow=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow at '+width);
      const loaded=async(locator)=>{
        await locator.waitFor();
        const url=await locator.evaluate(e=>getComputedStyle(e).backgroundImage.slice(5,-2));
        assert.match(url,/material-icons\.png/);
        assert.ok((await p.request.get(url)).ok());
      };
      await p.goto(base+'/game/index.html?facility=guild&tab=habitat');
      const group=p.locator('.site-material-group');
      await group.first().waitFor();
      assert.equal(await group.locator('[data-item-icon]').count(),5);
      await loaded(group.locator('[data-item-icon="adventure_jewel_status_limit"]'));
      await noOverflow();
      if(process.env.SCREENSHOT_DIR)await p.locator('.site-loot-affixes').screenshot({path:process.env.SCREENSHOT_DIR+'/catalog-'+width+'.png'});
      await p.goto(base+'/game/party.html?tab=storage');
      await p.getByRole('group',{name:'所持品一覧'}).waitFor();
      await loaded(p.locator('.storage-grid [data-item-icon]').first());
      await noOverflow();
      await p.goto(base+'/game/study.html?tab=gacha');
      await p.locator('#study-gacha-luck').click();
      const dialog=p.getByRole('dialog');
      await loaded(dialog.locator('[data-item-icon^="star_luck_"]'));
      await noOverflow();
      if(process.env.SCREENSHOT_DIR)await dialog.screenshot({path:process.env.SCREENSHOT_DIR+'/study-'+width+'.png'});
      await dialog.getByRole('button',{name:'閉じる'}).click();
      await p.locator('#study-gacha-gold').click();
      await loaded(dialog.locator('[data-item-icon="gold"]'));
      await dialog.getByText('所持金に追加しました。').waitFor();
      await noOverflow();
      assert.deepEqual(errors,[]);
      console.log(width+'px: catalog, storage, study luck/gold sprites loaded; no page errors or horizontal overflow');
      await context.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
