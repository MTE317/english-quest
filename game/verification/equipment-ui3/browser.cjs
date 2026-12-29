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
      await page.goto(base+'/docs/design/equipment-ui-20261229/ui3/preview.html');
      const list=page.getByRole('region',{name:'魔石制作候補'}),detail=page.getByRole('region',{name:'制作詳細'});
      await list.waitFor();
      assert.match(await list.innerText(),/全9品/);
      await page.getByLabel('武器系統',{exact:true}).selectOption('blade');
      await page.getByLabel('等級',{exact:true}).selectOption('high');
      assert.match(await detail.innerText(),/上級・刀剣系・炎の魔石/);
      assert.ok(await btn('魔石を1個制作').isDisabled());
      assert.match(await detail.innerText(),/素材不足/);
      await btn('レシピ 2').click();
      assert.ok(await btn('魔石を1個制作').isEnabled());
      await page.getByLabel('攻略到達★').selectOption('5');
      assert.ok(await btn('魔石を1個制作').isDisabled());
      await page.getByLabel('攻略到達★').selectOption('9');
      await btn('魔石を1個制作').click();
      await btn('キャンセル').click();
      assert.match(await page.locator('#gold').innerText(),/180,000 G/);
      await btn('魔石を1個制作').click();await btn('確定する').click();
      assert.match(await page.locator('#gold').innerText(),/80,000 G/);
      assert.match(await detail.innerText(),/所持 1個/);
      assert.ok(await btn('魔石を1個制作').isDisabled());
      await overflow();
      await btn('武器分解').click();await btn('対象をすべて選択').click();
      assert.match(await page.getByRole('region',{name:'分解対象'}).innerText(),/対象 2個/);
      await btn('分解の確認').click();await btn('確定する').click();
      assert.match(await page.getByRole('region',{name:'分解対象'}).innerText(),/保護中/);
      assert.match(await page.getByRole('region',{name:'分解対象'}).innerText(),/装備中/);
      await btn('道具屋・売却').click();await btn('対象をすべて選択').click();await btn('売却の確認').click();
      await btn('確定する').click();assert.match(await page.locator('#gold').innerText(),/87,200 G/);
      await overflow();assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage)),[]);
      // The current game gets only the search UI, with its existing transaction logic intact.
      await page.goto(base+'/game/index.html');
      await page.getByRole('link',{name:/パーティーを作る/}).click();
      await btn('この6人で冒険をはじめる').click();
      await page.waitForURL('**/game/index.html');await page.locator('#facility-list').waitFor();
      await page.goto(base+'/game/index.html?facility=items');
      const search=page.getByLabel('商品の名前検索');
      await search.waitFor();const gameBefore=await page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).game);
      await search.fill('存在しない商品');await btn('検索').click();
      assert.match(await page.getByRole('region',{name:'ショップ',exact:true}).innerText(),/該当0件/);
      await btn('絞り込み解除').click();assert.ok(await page.locator('.shop-slot').count()>0);await overflow();
      const gameAfter=await page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).game);
      assert.deepEqual(gameAfter,gameBefore);
      await page.goto(base+'/game/index.html?facility=workshop');await btn('分解').click();
      const workSearch=page.getByLabel('工房の装備の名前検索');await workSearch.waitFor();
      await workSearch.fill('存在しない装備');await btn('検索').click();
      assert.match(await page.locator('.workshop-view').innerText(),/該当0件/);
      await btn('絞り込み解除').click();assert.ok(await page.locator('.workshop-grid .shop-slot').count()>0);
      await overflow();assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
      await context.close();console.log('UI3 preview and current town facilities OK at '+width+'px');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
