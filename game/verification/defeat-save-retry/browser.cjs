const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8855';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',args:['--no-sandbox'],...(process.env.BROWSER_PROXY?{proxy:{server:process.env.BROWSER_PROXY}}:{})});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,ignoreHTTPSErrors:!!process.env.BROWSER_PROXY});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(25000);
  await page.addInitScript(()=>{
   const original=Storage.prototype.setItem;
   Storage.prototype.setItem=function(key,value){
    if(this===localStorage&&sessionStorage.getItem('block-town-write')==='1'&&key==='englishQuest.save.v4'&&!JSON.parse(value).run)throw new DOMException('fixture quota failure','QuotaExceededError');
    return original.call(this,key,value);
   };
  });
  await page.goto(base+'/game/index.html',{waitUntil:'domcontentloaded'});
  await page.getByRole('link',{name:'パーティーを作る',exact:true}).click();
  await page.getByRole('button',{name:'この6人で冒険をはじめる',exact:true}).click();
  await page.waitForURL('**/game/index.html');
  await page.goto(base+'/game/dungeon.html',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'出発する',exact:true}).click();
  await page.getByRole('button',{name:'攻撃',exact:true}).waitFor();
  // Scoped test fixture for defeat and a failed browser-storage write; not a natural defeat.
  const stored=await page.evaluate(async()=>{
   const {GameSession}=await import(new URL('./js/save.js',location.href).href);
   const s=new GameSession();
   const defeated=s.run.battle.enemies[0];defeated.hp=0;
   for(const m of s.game.party)m.hp=0;
   s.run.battle.result='lose';
   if(!s.save())throw Error('fixture could not save');
   sessionStorage.setItem('block-town-write','1');
   return {id:defeated.monsterId,before:s.game.catalog.defeats?.[defeated.monsterId]??0,gold:s.run.snapshot.gold};
  });
  await page.reload({waitUntil:'domcontentloaded'});
  const retry=page.getByRole('button',{name:'帰還を再試行',exact:true});
  await retry.waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v4')).run.battle.result),'lose');
  await page.reload({waitUntil:'domcontentloaded'});
  await retry.waitFor();
  await page.evaluate(()=>sessionStorage.removeItem('block-town-write'));
  await retry.click();
  await page.getByRole('heading',{name:'パーティーは全滅した…',exact:true}).waitFor();
  const result=await page.evaluate(id=>{const s=JSON.parse(localStorage.getItem('englishQuest.save.v4'));return {run:s.run,gold:s.game.gold,defeats:s.game.catalog.defeats[id]};},stored.id);
  assert.equal(result.run,null);assert.equal(result.gold,stored.gold);assert.equal(result.defeats,stored.before+1);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({base,viewport:390,defeatRetained:true,reload:true,settledOnce:true,errors}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
