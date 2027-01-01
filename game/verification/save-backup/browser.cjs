const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const key='englishQuest.save.v5', learning='englishQuest.learning.v2', settings='englishQuest.settings.v1', meta='englishQuest.backup.v1';
(async()=>{
  const packaged=process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH ?? await packaged.executablePath(),args:packaged?.args ?? ['--no-sandbox']});
  try {
    for(const width of [320,390]){
      const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
      const page=await context.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(base+'/game/');
      await page.getByRole('link',{name:'バックアップ',exact:true}).waitFor();
      await page.evaluate(async ({key,learning,settings,meta})=>{
        const {loadGameData}=await import('./js/gamedata.js?v=loot-search-1');
        const {createNewGame,defaultPartySpecs}=await import('./js/game-state.js?v=item-carry-2');
        const {GameSession}=await import('./js/save.js?v=item-carry-2');
        const data=await loadGameData({fixedEquipmentPublicRelease:true});
        const session=new GameSession();
        if(!session.startNew(createNewGame(data,defaultPartySpecs(data)))) throw Error('new game failed');
        localStorage.setItem(learning,JSON.stringify({v:2,words:{sample:[1,2,3,4,1,0,1,1,1]}}));
        localStorage.setItem(settings,JSON.stringify({music:'off'}));
        localStorage.setItem(meta,JSON.stringify({firstSeenAt:Date.now()-8*86400000}));
      },{key,learning,settings,meta});
      await page.reload();
      const footer=page.locator('.town-utility-links');
      await footer.getByText('7日以上バックアップを取っていません。').waitFor();
      await footer.getByRole('link',{name:'バックアップ',exact:true}).click();
      await page.getByRole('heading',{name:'バックアップ',exact:true}).waitFor();
      const initial=await page.evaluate(({key,learning,settings})=>[key,learning,settings].map(k=>localStorage.getItem(k)),{key,learning,settings});
      const downloadPromise=page.waitForEvent('download');
      await page.getByRole('button',{name:'バックアップを保存',exact:true}).click();
      const download=await downloadPromise;
      assert.match(download.suggestedFilename(),/^EnglishQuest_\d{8}_\d{6}\.json$/);
      const file=await download.path(), json=await readFile(file,'utf8');
      const backup=JSON.parse(json);
      assert.deepEqual(Object.values(backup.data),initial);
      await page.getByText(/バックアップファイルを出力しました/).waitFor();
      assert.equal(await page.getByText('7日以上バックアップを取っていません。').count(),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'backup layout overflow');
      const choose=page.getByLabel('バックアップファイル');
      await choose.setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{')});
      await page.getByRole('alert').waitFor();
      assert.deepEqual(await page.evaluate(({key,learning,settings})=>[key,learning,settings].map(k=>localStorage.getItem(k)),{key,learning,settings}),initial);
      await page.evaluate(({key,learning,settings})=>{
        const state=JSON.parse(localStorage.getItem(key));state.game.gold+=123;localStorage.setItem(key,JSON.stringify(state));
        localStorage.setItem(learning,JSON.stringify({v:2,words:{newer:[1,2,3,4,1,0,1,1,1]}}));
        localStorage.setItem(settings,'{"music":"on"}');
      },{key,learning,settings});
      await choose.setInputFiles({name:download.suggestedFilename(),mimeType:'application/json',buffer:Buffer.from(json)});
      await page.getByRole('heading',{name:'復元内容の確認'}).waitFor({timeout:30000});
      page.once('dialog',d=>d.dismiss());
      await page.getByRole('button',{name:'このデータを復元'}).click();
      assert.ok(await page.getByRole('heading',{name:'復元内容の確認'}).isVisible());
      assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game.gold,key),JSON.parse(initial[0]).game.gold+123);
      page.once('dialog',d=>d.accept());
      await page.getByRole('button',{name:'このデータを復元'}).click();
      await page.getByText(/復元しました。/).waitFor({timeout:30000});
      const after=await page.evaluate(({key,learning,settings})=>[key,learning,settings].map(k=>localStorage.getItem(k)),{key,learning,settings});
      const restored=JSON.parse(after[0]);delete restored.restoredAt;
      assert.deepEqual(restored,JSON.parse(initial[0]));
      const learned=JSON.parse(after[1]);delete learned.resetAt;
      assert.deepEqual(learned,JSON.parse(initial[1]));
      assert.equal(after[2],initial[2]);
      await page.getByRole('link',{name:'← 町へ'}).click();
      await page.locator('.town-utility-links').waitFor();
      assert.deepEqual(errors,[]);
      console.log(width+'px: town link, reminder, file download, cancel, invalid file, restore and reload OK');
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
