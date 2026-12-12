const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8855';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',args:['--no-sandbox'],...(process.env.BROWSER_PROXY?{proxy:{server:process.env.BROWSER_PROXY}}:{})});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce',ignoreHTTPSErrors:!!process.env.BROWSER_PROXY});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(15000);
  const btn=name=>page.getByRole('button',{name,exact:typeof name==='string'});
  const goto=path=>page.goto(base+'/game/'+path,{waitUntil:'domcontentloaded'});
  const read=()=>page.evaluate(async()=>{const {GameSession}=await import(new URL('./js/save.js',location.href).href);const s=new GameSession();return {game:s.game,run:s.run};});
  await goto('index.html');
  await page.getByRole('link',{name:'パーティーを作る',exact:true}).click();
  await btn('この6人で冒険をはじめる').click();
  await page.waitForURL('**/game/index.html');
  assert.equal((await read()).game.party.length,6);
  await goto('dungeon.html');
  await btn('出発する').click();
  let questions=0,correct=0,reloaded=false;
  for(let step=0;step<700;step++){
   if(await page.locator('.dungeon-entrance').isVisible()){await page.waitForTimeout(150);continue;}
   if(await btn('町に帰る（拾った物は持ち帰る）').isVisible()){
    assert.equal((await read()).run.dungeonId,'map1_grassland');
    assert.equal((await read()).run.battlesDone,3);
    await btn('町に帰る（拾った物は持ち帰る）').click();
    await page.getByRole('link',{name:'町へ',exact:true}).first().waitFor();
    break;
   }
   const answers=page.locator('.battle-answers button');
   if(await answers.first().isVisible()){
    const before=(await read()).run.battle.pending;
    if(!reloaded){
     await page.reload({waitUntil:'domcontentloaded'});await answers.first().waitFor();
     assert.deepEqual((await read()).run.battle.pending,before);reloaded=true;
    }
    questions++;const right=questions%5!==0;correct+=Number(right);
    await answers.nth(right?before.question.answerIndex:(before.question.answerIndex+1)%4).click();
   }else if(await btn('次へ').isVisible())await btn('次へ').click();
   else if(await btn(/^(通常)?攻撃/).isVisible())await btn(/^(通常)?攻撃/).click();
   else if(await page.locator('.battle-enemy.targetable').first().isVisible())await page.locator('.battle-enemy.targetable').first().click();
   else if(await btn('先へ進む').isVisible()){
    try {await btn('先へ進む').click({timeout:1200});}
    catch(error){if(error.name!=='TimeoutError')throw error;}
    await page.waitForTimeout(150);
   }
   else await page.waitForTimeout(100);
  }
  const returned=await read();
  assert.ok(!returned.run, `grassland did not return after ${questions} questions: ${(await page.locator('#view').innerText()).slice(0,1200)}`);assert.ok(returned.game.cleared.map1_grassland);assert.ok(returned.game.storage.gear.length);
  assert.ok(questions>0&&reloaded);
  await page.reload({waitUntil:'domcontentloaded'});
  await btn('出発する').waitFor();
  assert.deepEqual((await read()).game.storage.gear.map(g=>g.uid),returned.game.storage.gear.map(g=>g.uid));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({base,viewport:390,site:'map1_grassland',questions,correct,carried:returned.game.storage.gear.length,afterReturnGold:returned.game.gold,pendingReload:reloaded,settlementReload:true,errors}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
