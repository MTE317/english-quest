const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8783';
const sizes=(process.env.EQ_COUNTS??'1000,5000,10000').split(',').map(Number);
const widths=(process.env.EQ_WIDTHS??'320,390').split(',').map(Number);

(async()=>{
 const [{loadData},{createNewGame,defaultPartySpecs},{makeGear},{GameSession},{MemoryStorage}]=await Promise.all([
  import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../js/character.js'),
  import('../../js/save.js'),import('../../tests/helpers.js'),
 ]);
 const data=loadData({worldLayout:'map5'}), key='englishQuest.save.v2';
 const bundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await bundle.executablePath(),args:bundle?.args??['--no-sandbox']});
 try{for(const count of sizes){
  const g=createNewGame(data,defaultPartySpecs(data));
  g.storage.gear=Array.from({length:count},(_,i)=>makeGear(g,i%2?'sword_t1':'shield_t1',
   {rarity:i%5?'common':'artifact',affixes:i%5?{}:{STR:2,HP:4},affixOrigins:i%5?{}:{STR:'common',HP:'common'}}));
  const ms=new MemoryStorage(), s=new GameSession({storage:ms});s.startNew(g);
  for(const width of widths){
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:true,isMobile:true});
   page.setDefaultTimeout(20000);
   const issues=[];
   page.on('dialog',d=>d.accept());
   page.on('pageerror',e=>issues.push(e.message));
   page.on('response',r=>{if(r.status()>=400)issues.push(r.url()+':'+r.status());});
   await page.addInitScript(({key,fixture})=>{
    if(!sessionStorage.getItem('r2-fixture')){
     localStorage.setItem(key,fixture);sessionStorage.setItem('r2-fixture','1');
    }
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
     if(k===key && window.rejectEqSave)throw new DOMException('R2 quota test','QuotaExceededError');
     return original.call(this,k,v);
    };
   },{key,fixture:ms.getItem(key)});
   const btn=name=>page.getByRole('button',{name,exact:typeof name==='string'});
   const millis=async fn=>{const start=performance.now();await fn();return Math.round(performance.now()-start);};
   const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   const shopMs=await millis(async()=>{
    await page.goto(base+'/game/index.html?facility=items');
    await btn('売る').click();
    await page.getByRole('navigation',{name:'商品ページ'}).waitFor();
   });
   assert.equal(await page.locator('.shop-grid .shop-slot').count(),48);
   const salePageMs=await millis(async()=>{
    await btn('最後').click();assert.ok(await page.locator('.shop-grid .shop-slot').count()<=48);
   });
   const before=await saved(), first=page.locator('.shop-grid .shop-slot').first();
   const sold=Number(await first.getAttribute('data-item'));
   assert.ok(Number.isSafeInteger(sold));
   const performSale=async()=>{await btn('売却する').click();await btn('確定する').click();};
   await page.evaluate(()=>{window.rejectEqSave=true;});
   await performSale();
   await page.getByText(/保存できなかったため操作を取り消しました。/).waitFor();
   assert.deepEqual(await saved(),before);
   assert.equal(await page.locator(`[data-item="${sold}"]`).count(),1);
   await page.evaluate(()=>{window.rejectEqSave=false;});
   const retryMs=await millis(performSale);
   const after=await saved();
   assert.equal(after.game.storage.gear.length,count-1);
   assert.ok(!after.game.storage.gear.some(x=>x.uid===sold));
   assert.ok(after.game.gold===before.game.gold+5||after.game.gold===before.game.gold+10);
   const forgeMs=await millis(async()=>{
    await page.goto(base+'/game/index.html?facility=workshop');
    await btn('装備強化・分解').click();
    await page.getByRole('navigation',{name:'工房の装備ページ'}).waitFor();
   });
   assert.equal(await page.locator('.workshop-grid [data-workshop-item]').count(),48);
   const forgePageMs=await millis(async()=>{
    await btn('最後').click(); assert.ok(await page.locator('.workshop-grid [data-workshop-item]').count()<=48);
   });
   assert.deepEqual((await saved()).game.storage.gear.map(g=>g.uid),after.game.storage.gear.map(g=>g.uid));
   const salvageCount=after.game.storage.gear.filter(g=>g.rarity==='artifact').length;
   const d=page.locator('details').filter({has:page.getByText('まとめて分解',{exact:true})});
   await d.locator('summary').click();
   await d.getByRole('checkbox',{name:'★1',exact:true}).check();
   await d.getByRole('checkbox',{name:'アーティファクト',exact:true}).check();
   const salvageMs=await millis(async()=>{
    await btn(`${salvageCount}個をまとめて分解`).click();
    await page.getByText(new RegExp(`装備${salvageCount}個を分解し`)).waitFor();
   });
   const final=await saved();
   assert.equal(final.game.gold,after.game.gold);
   assert.equal(final.game.storage.materials.enhancement_stone_fragment_2,salvageCount*2);
   assert.equal(final.game.storage.materials.enchant_powder,salvageCount);
   assert.deepEqual(final.game.storage.gear.map(g=>g.uid),after.game.storage.gear.filter(g=>g.rarity!=='artifact').map(g=>g.uid));
   assert.deepEqual(issues,[]);
   console.log(JSON.stringify({count,width,tradePageMax:48,forgePageMax:48,shopMs,salePageMs,retryMs,forgeMs,forgePageMs,salvageCount,salvageMs,
    rejectedSaveRolledBack:true,persistedOnce:true,savedBytes:Buffer.byteLength(JSON.stringify(after)),issues}));
   await page.close();
  }
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
