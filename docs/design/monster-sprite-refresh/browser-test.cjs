const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 for(const width of [1280,390,320]){
  const page=await browser.newPage({viewport:{width,height:1000}});
  const errors=[], gets=[];
  page.on('pageerror',x=>errors.push(x.message)); page.on('request',r=>gets.push(r.url()));
  await page.goto('http://127.0.0.1:8768/docs/design/monster-sprite-refresh/compare.html');
  await page.waitForFunction(()=>document.querySelectorAll('#rack article').length===6);
  assert.equal(gets.filter(u=>/job_trial_v2_|A0[789]\.png|A10\.png|map1_castle_lord\.png|map1_well_keeper\.png|map3_city_zalk\.png|map1_bounty_grimgar\.png/.test(u)).length,0);
  await page.locator('#size').selectOption('battle');
  assert.deepEqual(await page.locator('#rack article .pair img').evaluateAll(x=>x.map(i=>i.width)),Array(12).fill(48));
  await page.locator('#size').selectOption('question');
  assert.deepEqual(await page.locator('#rack article .pair img').evaluateAll(x=>x.map(i=>i.width)),Array(12).fill(30));
  await page.locator('#bossOpt summary').click();
  await page.waitForFunction(()=>document.querySelectorAll('#rack article').length===10);
  assert.deepEqual(await page.locator('#rack article:nth-child(n+7) .pair img').evaluateAll(x=>x.map(i=>i.width)),[40,40,40,40,45,45,30,30]);
  await page.locator('#opt summary').click();
  await page.waitForFunction(()=>document.querySelectorAll('#refs img').length===15&&[...document.images].every(i=>i.complete&&i.naturalWidth>0));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  assert.deepEqual(errors,[]);
  console.log(width+'px: 6 initial / 10 opt-in; 5 arena references only by opt-in; image load and dimensions passed');
  await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
