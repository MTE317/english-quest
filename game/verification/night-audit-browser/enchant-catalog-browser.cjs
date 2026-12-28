// Current-format enchant encyclopedia UI. Fresh disposable save, no unlock/cost changes.
// Walk all 144 displayed variants in every viewport; all detailed skill/effect mechanics
// remain covered by other engine tests.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL||'http://127.0.0.1:8769';
(async()=>{
 const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
 try{
 for(const width of [320,390,1280]){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
  const page=await context.newPage(),errors=[],failed=[];
  page.setDefaultTimeout(35000);
  page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))failed.push([new URL(r.url()).pathname,r.status()])});
  try{
   await page.goto(base+'/game/index.html');await page.getByRole('link',{name:/パーティーを作る/}).click();
   await page.getByRole('button',{name:'この6人で冒険をはじめる',exact:true}).click();await page.locator('#facility-list').waitFor();
   const gameState=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')));
   const before=await gameState();
   await page.goto(base+'/game/index.html?facility=guild&tab=catalog');
   await page.getByRole('button',{name:'エンチャント図鑑',exact:true}).click();
   const catalog=page.getByRole('region',{name:'エンチャント図鑑'});await catalog.waitFor();
   const report=await page.evaluate(()=>{
    const root=document.querySelector('.enchant-catalog'), ids=new Set();let checks=0,overflow=0;
    for(const theme of root.querySelectorAll('[data-theme]')){
      theme.click();
      // Change the real family filter once, then back to all before enumerating.
      const family=root.querySelector('select[aria-label="系統"]');
      if(family.options.length>1){family.value=family.options[1].value;family.dispatchEvent(new Event('change',{bubbles:true}));}
      const reset=root.querySelector('select[aria-label="系統"]');reset.value='all';reset.dispatchEvent(new Event('change',{bubbles:true}));
      for(const row of root.querySelectorAll('[data-enchant]')){
       const id=row.dataset.enchant;row.click();ids.add(id);
       for(const star of ['1','12']){
        const select=root.querySelector('select[aria-label="装備の★"]');select.value=star;select.dispatchEvent(new Event('change',{bubbles:true}));
        const detail=root.querySelector('.enchant-catalog-detail');
        if(/NaN|undefined|Infinity/.test(detail.textContent))throw Error(id+' invalid label');
        if(detail.querySelectorAll('.enchant-catalog-ranges > div').length!==(id.startsWith('ELEMENT:')?1:7))throw Error(id+' rarity rows');
        if(detail.querySelectorAll('.enchant-catalog-material').length!==3)throw Error(id+' imprint materials');
        if(detail.querySelector('.enchant-catalog-site'))throw Error('fresh unpurchased site leaked');
        if(document.documentElement.scrollWidth>innerWidth+1||detail.scrollWidth>detail.clientWidth+1) overflow++;
        checks++;
       }
      }
    }
    return {variants:ids.size,checks,overflow};
   });
   assert.equal(report.variants,144);assert.equal(report.checks,288);assert.equal(report.overflow,0);
   const after=await gameState();assert.deepEqual(after.game,before.game);assert.deepEqual(after.run,before.run);assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
   console.log(JSON.stringify({width,...report,saveUnchanged:true,errors,failed}));
  }finally{await context.close()}
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
