const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const key = 'englishQuest.save.v2';
(async () => {
 const bundled = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
 const executablePath = process.env.CHROMIUM_PATH ?? await bundled.executablePath();
 for (const width of [320,390]) {
  const browser = await chromium.launch({executablePath,args:bundled?.args ?? ['--no-sandbox']});
  try {
   const context = await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true});
   const page = await context.newPage(), errors=[];
   page.setDefaultTimeout(14000);
   page.on('pageerror',e=>errors.push(e.message));
   const reloadWithFixture = async (data, marker) => {
    await page.addInitScript(({ key, data, marker })=>{
      if (!sessionStorage.getItem(marker)) {
        localStorage.setItem(key,data);
        sessionStorage.setItem(marker,'1');
      }
    }, {key,data,marker});
    await page.reload();
   };
   const btn = name=>page.getByRole('button',{name,exact:typeof name==='string'});
   await page.goto(base+'/game/index.html');
   await page.getByRole('link',{name:'パーティーを作る',exact:true}).tap();
   await btn('この6人で冒険をはじめる').tap();
   await page.locator('#facility-list').getByRole('link',{name:'ワールドマップ',exact:true}).tap();
   await page.getByRole('heading',{name:'ワールドマップ 1'}).waitFor();
   const list=page.getByRole('group',{name:'地域の入口'});
   const plan=page.locator('.departure-plan');
   assert.equal(await list.getByRole('button',{name:'川沿いの草原',exact:true}).count(),1);
   assert.doesNotMatch(await plan.innerText(),/★|敵Lv|[0-9]+戦|ボス/);
   await btn('出発する').tap();
   await btn('通常攻撃').waitFor();
   await page.locator('.dungeon-entrance').waitFor({state:'detached'});
   assert.equal(await page.locator('.battle-enemy .battle-enemy-sprite').first().evaluate(i=>i.decode().then(()=>i.naturalWidth)),48);
   // 08踏破だけをゲームと同じ保存形式で合成。方向操作、再読込、帰還は通常の画面から。
   const firstFixture = await page.evaluate(async key => {
    const [{loadGameData},{GameSession},{returnToTown,startRun}] = await Promise.all([
     import('/game/js/gamedata.js?v=world-map1-1'),
     import('/game/js/save.js?v=battle-checkpoints-1'),
     import('/game/js/dungeon.js?v=world-map1-1'),
    ]);
    const data = await loadGameData(), session=new GameSession();
    assertState(session.run.dungeonId==='map1_grassland');
    session.updateRun(run=>{run.battle=null; run.state='cleared';});
    returnToTown(data,session);
    session.update(game=>game.worldJourney.visited.push('08'));
    startRun(data,session,{dungeonId:'map1_highway',stoneId:'00',quizState:{asked:0},seed:14301});
    session.updateRun(run=>{run.state='cleared';run.cleared=true;run.floor=3;run.backpack.materials.slime_mat=2;});
    return localStorage.getItem(key);
    function assertState(flag) { if(!flag) throw Error('unexpected route'); }
   },key);
   await reloadWithFixture(firstFixture,'fixture1');
   await btn(/右.*未調査/).tap().catch(async e=>{console.error(await page.locator('body').innerText(),errors);throw e;});
   const preview = page.getByRole('region',{name:'行き先の確認'});
   await preview.getByText('★5・敵Lv23〜30・9戦・任意ボス').waitFor();
   await page.reload();
   await page.locator("main").waitFor();
   await preview.getByText(/荊冠の古城/).waitFor();
   await btn('見送る').tap();
   assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game.worldJourney.visited.includes('15'),key),false);
   await btn(/直進.*未調査/).tap();
   await preview.getByText(/MAP2へ/).waitFor();
   assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game.worldJourney.stones.includes('map_stone_2'),key),false);
   await btn('進む').tap();
   await page.getByText(/MAP2を発見した/).waitFor();
   await page.reload();
   await page.locator("main").waitFor();
   await page.getByText(/MAP2を発見した/).waitFor();
   await page.getByText('探索の地図を見る',{exact:true}).tap();
   assert.ok(await page.locator('.journey-node.stone.current').isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
   await btn('町に帰る（拾った物は持ち帰る）').tap();
   const returnActions = page.locator('#view > :first-child');
   assert.ok(await returnActions.getByRole('link',{name:'町へ',exact:true}).isVisible());
   assert.ok(await returnActions.getByRole('button',{name:'冒険先一覧へ',exact:true}).isVisible());
   assert.equal(await page.getByText(/町に帰った|町に帰還した|持ち帰った装備/).count(),0);
   assert.ok(await page.getByRole('heading',{name:'持ち帰った素材'}).isVisible());
   assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game.storage.materials.slime_mat,key),2);
   await btn('冒険先一覧へ').tap();
   await btn('ワールドストーン2').tap();
   await page.getByRole('heading',{name:'ワールドマップ 2'}).waitFor();
   await page.getByText(/この地域の続きは準備中/).waitFor();
   await btn('始まりのワールドストーン').tap();
   await btn(/古い街道/).tap();
   await btn('出発する').tap();
   await page.locator('.dungeon-entrance').waitFor({state:'detached'});
   const secondFixture = await page.evaluate(async key => {
    const {GameSession}=await import('/game/js/save.js?v=battle-checkpoints-1');
    const session=new GameSession();
    session.updateRun(run=>{run.battle=null;run.state='cleared';run.floor=3;run.backpack.materials.slime_mat=3;});
    return localStorage.getItem(key);
   },key);
   await reloadWithFixture(secondFixture,'fixture2');
   await btn(/左.*未調査/).tap();
   await page.getByText('道を進むと、町へ戻ってきた。').waitFor();
   const stored = await page.evaluate(k=>{
    const {game,run}=JSON.parse(localStorage.getItem(k));
    return {materials:game.storage.materials.slime_mat,record:game.worldJourney.exits.includes('08:left'),run};
   },key);
   assert.deepEqual(stored,{materials:5,record:true,run:null});
   // 13の踏破を再現し、谷の★・8戦・見送りを実UIで確認。
   const valleyFixture = await page.evaluate(async key => {
    const [{loadGameData},{GameSession},{startRun}] = await Promise.all([
     import('/game/js/gamedata.js?v=world-map1-1'),
     import('/game/js/save.js?v=battle-checkpoints-1'),
     import('/game/js/dungeon.js?v=world-map1-1'),
    ]);
    const data=await loadGameData(), session=new GameSession();
    session.update(game=>game.worldJourney.visited.push('13'));
    startRun(data,session,{dungeonId:'map1_field',stoneId:'00',quizState:{asked:0},seed:87122});
    session.updateRun(run=>{run.state='cleared';run.cleared=true;run.floor=4;});
    return localStorage.getItem(key);
   },key);
   await reloadWithFixture(valleyFixture,'valley-fixture');
   await btn(/直進.*未調査/).tap();
   await preview.getByText('★3・敵Lv5〜9・8戦・ボスなし').waitFor();
   await preview.getByText(/育成後向け/).waitFor();
   await btn('見送る').tap();
   assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game.worldJourney.visited.includes('14'),key),false);
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({width,passed:true,casualStart:true,previewReload:true,stoneReload:true,returnAndSettlement:true,valleyPreview:true,pageErrors:errors}));
  } finally { await browser.close(); }
 }
})().catch(e=>{console.error(e);process.exitCode=1});
