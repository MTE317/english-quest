const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8769';

(async()=>{
  const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try{
    for(const width of [320,390,520]){
      const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
      const page=await context.newPage(),errors=[],failed=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.url().startsWith(base+'/')&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))failed.push(r.url());});
      page.setDefaultTimeout(15000);
      await page.goto(base+'/docs/design/equipment-ui-20261229/ui2/preview.html');
      await page.getByRole('region',{name:'品質別装備候補'}).waitFor();
      const top=name=>page.locator('nav[aria-label="画面"]').getByRole('button',{name,exact:true});
      const btn=name=>page.getByRole('button',{name,exact:true});
      const capacity=()=>page.locator('.quality-capacity');
      const checkWidth=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'px horizontal overflow');
      const storageBefore=await page.evaluate(()=>Object.entries(localStorage));
      const cards=page.locator('.quality-results .shop-slot');
      assert.equal(await cards.count(),24);
      await page.getByLabel('品質',{exact:true}).selectOption('3');
      assert.ok(await cards.count()>0);
      assert.ok(await cards.evaluateAll(list=>list.every(n=>n.dataset.quality==='3')));
      await btn('絞り込み解除').click();
      await checkWidth();
      await top('魔石').click();
      assert.equal(await page.locator('.magic-stone-row').count(),24);
      assert.match(await capacity().innerText(),/0 \/ 3/);
      await page.getByLabel('魔石の名前検索').fill('下級・刀剣系・炎の魔石');
      const row=page.locator('.magic-stone-row').filter({hasText:'下級・刀剣系・炎の魔石'});
      await row.getByRole('button',{name:'装着',exact:true}).click();
      assert.match(await capacity().innerText(),/1 \/ 3/);
      await checkWidth();
      await top('装備').click();
      await page.getByLabel('品質装備の名前検索').fill('試作 杖');
      await cards.first().click();
      const compare=page.getByRole('region',{name:'品質別装備比較'});
      assert.match(await compare.innerText(),/交換時に所持品へ戻る魔石/);
      await compare.getByRole('button',{name:'この装備に替える',exact:true}).click();
      await top('魔石').click();
      assert.match(await capacity().innerText(),/0 \/ 3/);
      assert.match(await row.innerText(),/主武器の系統が不適合/);
      assert.ok(await row.getByRole('button',{name:'装着',exact:true}).isDisabled());
      await page.getByLabel('攻略到達★').selectOption('9');
      assert.match(await capacity().innerText(),/0 \/ 4/);
      await top('所持品').click();
      await page.getByRole('group',{name:'所持品の種類'}).getByRole('button',{name:'魔石',exact:true}).click();
      const inventory=page.getByRole('region',{name:'所持品の魔石'});
      assert.equal(await inventory.locator('article').count(),48);
      assert.match(await inventory.innerText(),/全693種類/);
      await page.getByLabel('所持魔石の名前検索').fill('下級・刀剣系・炎の魔石');
      assert.match(await inventory.innerText(),/所持 1個 ／ 装着中 0個/);
      await checkWidth();
      assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage)),storageBefore,'fixture must not access game save');
      assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
      await context.close();
      console.log('UI2 browser preview OK at '+width+'px');
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
