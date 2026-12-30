const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8779';
(async()=>{
  const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try{
    for(const width of [320,390,520]){
      const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
      await context.addInitScript(()=>{
        localStorage.setItem('englishQuest.save.v5','UI9-old-save-sentinel');
        localStorage.setItem('englishQuest.learning.v2','UI9-learning-sentinel');
        localStorage.setItem('englishQuest.settings.v1','UI9-settings-sentinel');
        const operations=[];window.__ui9StorageOps=operations;
        for(const method of ['getItem','setItem','removeItem','clear']){
          const original=Storage.prototype[method];
          Storage.prototype[method]=function(...args){operations.push([method,args[0]]);return original.apply(this,args);};
        }
      });
      const page=await context.newPage(),errors=[],failed=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.url().startsWith(base+'/')&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))failed.push(r.url());});
      page.setDefaultTimeout(45000);
      await page.goto(base+'/docs/design/equipment-ui-20261229/ui9/preview.html');
      const list=page.getByRole('region',{name:'品質別装備候補'});
      await list.waitFor();
      const overflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'px horizontal overflow');
      await overflow();
      assert.match(await list.innerText(),/全3268件/);
      await page.getByLabel('装備の★',{exact:true}).selectOption('1');
      await page.getByLabel('品質',{exact:true}).selectOption('3');
      await page.getByLabel('種別',{exact:true}).selectOption('bow');
      const first=list.locator('.shop-slot').first();
      await first.focus();await first.press('Enter');
      const compare=page.getByRole('region',{name:'品質別装備比較'});
      await compare.waitFor();
      assert.match(await compare.innerText(),/武器威力|主武器威力/);
      assert.match(await page.locator('.ui9-compare').innerText(),/交換時に所持品へ戻る装備/);
      assert.match(await page.locator('.ui9-compare').innerText(),/サブ装備/);
      assert.match(await compare.innerText(),/交換時に所持品へ戻る魔石/);
      assert.match(await compare.innerText(),/炎の魔石/);
      assert.ok(await compare.getByRole('button',{name:'この装備に替える'}).isDisabled());
      await overflow();
      await page.getByLabel('検証レベル').selectOption('1');
      await page.getByLabel('装備の★',{exact:true}).selectOption('12');
      await page.getByLabel('品質',{exact:true}).selectOption('0');
      await list.locator('.shop-slot').first().click();
      assert.doesNotMatch(await compare.innerText(),/必要Lv/);
      assert.match(await compare.innerText(),/武器威力|主武器威力/);
      assert.ok(await compare.getByRole('button',{name:'この装備に替える'}).isDisabled());
      await page.getByLabel('装備できる候補だけ',{exact:true}).check();
      assert.ok(await list.locator('.shop-slot').count()>0);
      await page.getByLabel('検証レベル').selectOption('110');
      await page.getByLabel('比較する枠').selectOption('cloak');
      assert.match(await list.innerText(),/全516件/);
      await overflow();
      const untouched=await page.evaluate(()=>({
        save:localStorage['englishQuest.save.v5'],learning:localStorage['englishQuest.learning.v2'],
        settings:localStorage['englishQuest.settings.v1'],
        touched:window.__ui9StorageOps.filter(([m,k])=>m==='clear'||String(k).startsWith('englishQuest.')),
      }));
      assert.deepEqual(untouched,{save:'UI9-old-save-sentinel',learning:'UI9-learning-sentinel',settings:'UI9-settings-sentinel',touched:[]});
      assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
      await context.close();console.log('UI9 actual fixed equipment preview '+width+'px OK');
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
