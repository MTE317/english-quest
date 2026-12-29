const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const key = 'englishQuest.save.v5';

(async()=>{
  const {materialIconKey}=await import('../../js/ui/item-icons.js');
  const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try {
    for(const width of [320,390,1280]){
      const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
      const page=await context.newPage(),errors=[],failed=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.url().startsWith(base+'/')&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))failed.push([new URL(r.url()).pathname,r.status()]);});
      page.setDefaultTimeout(15000);
      const go=path=>page.goto(base+'/game/'+path);
      const state=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      const btn=name=>page.getByRole('button',{name,exact:true});
      const tab=name=>page.getByRole('tab',{name,exact:true});
      const available=n=>page.getByRole('heading',{name:'素材ガチャ：'+n+'回',exact:true}).waitFor();
      const overflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
      const noSaveRequests=[];
      const collectNoSave=r=>{if(new URL(r.url()).pathname.startsWith('/data/'))noSaveRequests.push(r.url());};
      page.on('request',collectNoSave);
      for(const path of ['save.html','study.html','challenge.html','dungeon.html','index.html']){
        await go(path);
        await page.getByRole('link',{name:/パーティーを作/}).waitFor();
      }
      page.off('request',collectNoSave);
      assert.deepEqual(noSaveRequests,[],'empty saves must not fetch game data');
      // Simulate the persisted pageshow path on a parked no-save town document.
      const parked=width===390?await context.newPage():null;
      if(parked){await parked.goto(base+'/game/index.html');await parked.getByRole('link',{name:/パーティーを作る/}).waitFor();}
      await page.getByRole('link',{name:/パーティーを作る/}).click();
      await btn('この6人で冒険をはじめる').click();
      await page.waitForURL('**/game/index.html');
      await page.locator('#facility-list').waitFor();
      assert.equal((await state()).game.party.length,6);
      if(parked){await parked.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));await parked.locator('#facility-list').waitFor();await parked.close();}
      const townLoad=await page.evaluate(()=>({ms:Math.round(performance.now()),dataRequests:performance.getEntriesByType("resource").filter(r=>new URL(r.name).pathname.startsWith("/data/")).length}));
      await page.locator('#facility-list').getByRole('link',{name:'学習日誌',exact:true}).click();
      await btn('記録する').waitFor();
      assert.equal(await page.locator('select option').count(),7);
      await btn('15分増やす').click();
      assert.equal(await page.locator('output').textContent(),'0時間45分');
      await btn('15分減らす').click();
      assert.equal(await page.locator('output').textContent(),'0時間30分');
      for(let i=0;i<3;i++){
        await btn('1時間にセット').click();
        await btn('記録する').click();
      }
      assert.equal((await state()).game.studyJournal.entries.length,3);
      await tab('素材ガチャ').click();
      await available(3);
      assert.equal(await page.locator('.study-gacha').count(),2);
      const gold=page.locator('#study-gacha-gold'),imprint=page.locator('#study-gacha-imprint');
      await gold.waitFor();
      const expected=Number((await gold.locator('small').innerText()).replace(/[^0-9]/g,''));
      assert.ok(expected>0);
      const before=(await state()).game;
      await gold.click();
      const goldDialog=page.getByRole('dialog',{name:'ゴールドを獲得！'});
      await goldDialog.waitFor();
      assert.equal(await goldDialog.locator('.study-reward-count').textContent(),expected.toLocaleString('ja-JP')+' G');
      assert.equal(await goldDialog.locator('.study-reward-symbol').textContent(),'G');
      assert.match(await goldDialog.innerText(),/所持金に追加しました/);
      assert.equal((await state()).game.gold,before.gold+expected);
      assert.deepEqual((await state()).game.storage,before.storage);
      await goldDialog.getByRole('button',{name:'閉じる',exact:true}).click();
      await available(2);
      await page.getByText('最近の報酬',{exact:true}).click();
      assert.ok(await page.getByText('ゴールド '+expected.toLocaleString('ja-JP')+' G',{exact:false}).isVisible());
      await page.reload();
      await available(2);
      assert.equal((await state()).game.gold,before.gold+expected);
      assert.equal(await page.locator('#study-gacha-luck').count(),0);
      await imprint.click();
      const materialDialog=page.getByRole('dialog',{name:'素材を獲得！'});
      await materialDialog.waitFor();
      const prize=(await state()).game.studyJournal.draws.at(-1);
      assert.equal(prize.kind,'imprint');
      assert.match(prize.id,/^ms_imprint_/);
      assert.equal(prize.count,1);
      assert.equal(await materialDialog.locator('[data-item-icon]').getAttribute('data-item-icon'),materialIconKey(prize.id));
      assert.equal((await state()).game.storage.materials[prize.id],(before.storage.materials[prize.id]??0)+1);
      await page.keyboard.press('Escape');
      await materialDialog.waitFor({state:'detached'});
      await available(1);
      await overflow();
      // Failed storage write must not consume a ticket, grant a reward or open a result.
      const prior=(await state()).game;
      await page.evaluate(k=>{
        window.originalSetItem=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){if(key===k)throw Error('test quota');return window.originalSetItem.call(this,key,value);};
      },key);
      await gold.click();
      await page.locator('#view [role="alert"]').waitFor();
      assert.equal(await page.getByRole('dialog').count(),0);
      await available(1);
      assert.deepEqual((await state()).game,prior);
      await page.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem;});
      await gold.click();await goldDialog.waitFor();
      await goldDialog.getByRole('button',{name:'閉じる',exact:true}).click();
      await available(0);
      assert.equal((await state()).game.studyJournal.draws.length,3);
      assert.equal((await state()).game.gold,before.gold+2*expected);
      await tab('学習日記').click();
      await btn('週別').click();
      assert.match(await page.getByRole('img').getAttribute('aria-label'),/3時間0分/);
      await btn('月別').click();await overflow();
      await tab('学習履歴編集').click();
      await page.getByRole('button',{name:/英会話を編集/}).first().click();
      await btn('30分にセット').click();
      await btn('変更を保存').click();
      await page.reload();
      await page.getByRole('tab',{name:'学習履歴編集',selected:true}).waitFor();
      await tab('素材ガチャ').click();
      await available(0);
      assert.match(await page.locator('#view').innerText(),/修正分を調整中/);
      assert.equal((await state()).game.studyJournal.draws.length,3);
      assert.equal((await state()).game.gold,before.gold+2*expected);
      await overflow();
      await go('records.html');
      await page.getByRole('heading',{name:'英語学習の統計'}).waitFor();
      assert.ok(await page.locator('.learning-meter progress').first().isVisible());
      await overflow();
      await btn('設定').click();
      const direction=page.getByLabel('翻訳の方向');
      await direction.selectOption('ja2en');
      await page.reload();
      await direction.waitFor();
      assert.equal(await direction.inputValue(),'ja2en');
      await overflow();
      assert.deepEqual(errors,[]);
      assert.deepEqual(failed,[]);
      console.log(JSON.stringify({width,checks:'no-save zero data requests, new game, journal gold/material, transaction rollback, history/edit/debt, records/settings, overflow',townLoad}));
      await context.close();
    }

    // Corrupt and future-v5 formats must never be interpreted or erased, even
    // when a player visits a direct URL instead of following the town menu.
    for(const [kind,raw] of [['broken','{bad save'],['future',JSON.stringify({version:999,game:null,run:{unknown:true}})]]){
      const context=await browser.newContext({viewport:{width:390,height:844}});
      await context.addInitScript(({key,raw})=>{if(localStorage.getItem(key)===null)localStorage.setItem(key,raw);},{key,raw});
      const page=await context.newPage(),errors=[],dataRequests=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/data/'))dataRequests.push(r.url());});
      for(const path of ['index.html','party.html','dungeon.html','challenge.html','study.html','save.html']){
        await page.goto(base+'/game/'+path);
        await page.locator('#view [role="alert"]').waitFor();
        assert.match(await page.locator('#view [role="alert"]').innerText(),kind==='broken'?/上書きせず/:/新しいバージョン/);
        assert.equal(await page.getByRole('button',{name:/冒険をはじめる|セーブを消す/}).count(),0);
        assert.equal(await page.getByRole('link',{name:/パーティーを作/}).count(),0);
        assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),raw);
      }
      if(kind==='broken')assert.equal(await page.evaluate(k=>localStorage.getItem(k+'.broken'),key),raw);
      assert.deepEqual(dataRequests,[]);
      assert.deepEqual(errors,[]);
      console.log('PASS '+kind+' save is protected on all six progress pages');
      await context.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
