const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright');
const assert=require('node:assert/strict');
const base=process.env.BASE_URL??'http://127.0.0.1:8853';
const revision=Number(process.env.EXPECTED_REVISION??2);
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',args:['--no-sandbox'],...(process.env.BROWSER_PROXY?{proxy:{server:process.env.BROWSER_PROXY}}:{})});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/game/index.html');
    await page.getByRole('link',{name:/パーティーを作る/}).click();
    await page.getByRole('button',{name:'この6人で冒険をはじめる',exact:true}).click();
    await page.waitForURL('**/game/index.html');
    await page.goto(base+'/game/dungeon.html');
    await page.getByText('川沿いの草原',{exact:false}).first().waitFor();
    await page.getByRole('button',{name:'出発する',exact:true}).click();
    await page.locator('.battle-enemy').first().waitFor();
    const read=()=>page.evaluate(async()=>{
      const {GameSession}=await import(new URL('./js/save.js',location.href).href);
      return new GameSession().run;
    });
    const run=await read();
    assert.equal(run.dungeonId,'map1_grassland');
    assert.equal(run.enemyTacticsRevision,revision);
    await page.reload();
    await page.locator('.battle-enemy').first().waitFor();
    const resumed=await read();
    assert.equal(resumed.enemyTacticsRevision,revision);
    assert.ok(resumed.battle.enemies.every(e=>e.skillProfile.skills.reduce((n,s)=>n+s.weight,0)===100));
    assert.deepEqual(resumed.battle.enemies.map(e=>e.skillProfile),run.battle.enemies.map(e=>e.skillProfile));
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({base,viewport:390,site:resumed.dungeonId,revision:resumed.enemyTacticsRevision,enemies:resumed.battle.enemies.map(e=>e.monsterId),reloaded:true,errors}));
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
