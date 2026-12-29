const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8770';
(async()=>{
  const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try{
    for(const width of [320,390,520]){
      const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
      const page=await context.newPage(),errors=[],failed=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.url().startsWith(base+'/')&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))failed.push(r.url());});
      const btn=name=>page.getByRole('button',{name,exact:true});
      const overflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'px horizontal overflow');
      page.setDefaultTimeout(15000);
      await page.goto(base+'/docs/design/equipment-ui-20261229/ui4/preview.html');
      const detail=page.getByRole('region',{name:'図鑑詳細'}),list=page.getByRole('region',{name:'図鑑一覧'});
      await detail.getByText('品質別の基礎性能').waitFor();
      assert.match(await detail.innerText(),/未確認/);
      const full=page.getByLabel('設計全開示（ネタバレあり）');
      await full.check();assert.match(await page.locator('#count').innerText(),/判明 15件/);
      assert.doesNotMatch(await detail.innerText(),/未確認/);
      await page.locator('#query').fill('存在しない装備');assert.match(await page.locator('#count').innerText(),/該当 0件/);
      await page.locator('#query').fill('');
      await btn('魔石').click();assert.match(await page.locator('#count').innerText(),/判明 63件/);
      await page.locator('#group').selectOption('blade');await page.locator('#rank').selectOption('high');
      assert.match(await detail.innerText(),/上級・刀剣系/);assert.doesNotMatch(await detail.innerText(),/下級・/);
      await overflow();
      await btn('素材').click();await full.uncheck();assert.ok(await list.getByRole('button').count()<8);
      await btn('モンスター').click();assert.equal(await list.getByRole('button').count(),1);
      await btn('ダンジョン').click();assert.equal(await list.getByRole('button').count(),1);
      await full.check();assert.ok(await list.getByRole('button').count()>1);
      await overflow();assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage)),[]);
      // Actual fixed catalog: filters and undiscovered entries must not mutate the save.
      await page.goto(base+'/game/index.html');
      await page.getByRole('link',{name:/パーティーを作る/}).click();
      await btn('この6人で冒険をはじめる').click();
      await page.waitForURL('**/game/index.html');await page.locator('#facility-list').waitFor();
      await page.goto(base+'/game/index.html?facility=guild&tab=catalog');
      await btn('装備図鑑').click();
      const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).game);
      const equipmentStar=page.getByLabel('装備の★');await equipmentStar.waitFor();
      await equipmentStar.selectOption('2');await page.getByText(/0 \/ [0-9]+ 入手済み/).waitFor();await overflow();
      await btn('魔石図鑑').click();const magic=page.getByRole('region',{name:'魔石図鑑',exact:true});
      const magicSearch=magic.getByLabel('魔石検索');await magicSearch.fill('存在しない名前');await magicSearch.press('Tab');await magic.getByText('0件',{exact:true}).waitFor();
      await magic.getByLabel('魔石検索').fill('');await magic.getByLabel('魔石検索').press('Tab');await magic.locator('details').first().waitFor();await overflow();
      for(const [tab,label] of [['素材図鑑','素材図鑑の名前検索'],['モンスター図鑑','モンスター図鑑の名前検索']]){
        await btn(tab).click();const search=page.getByLabel(label);await search.waitFor();
        await search.fill('存在しない名前');await btn('検索を解除').click();assert.equal(await search.inputValue(),'');await overflow();
      }
      assert.equal(await btn('エンチャント図鑑').count(),0);
      await btn('戦利品図鑑').click();await page.getByText('購入済みのダンジョン情報がありません',{exact:false}).waitFor();
      await page.locator('#guild-tab-habitat').click();
      const dungeonSearch=page.getByLabel('ダンジョン情報の名前検索');
      if(await dungeonSearch.count()){await dungeonSearch.fill('存在しない地点');assert.match(await page.locator('.guild-habitat-panel').innerText(),/条件に合うダンジョンがありません/);await btn('検索を解除').click();}
      await overflow();
      assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).game),before);
      assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
      await context.close();console.log('UI4 catalog preview/current guild OK at '+width+'px');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
