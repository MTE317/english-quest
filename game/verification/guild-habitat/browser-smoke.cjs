const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';

(async () => {
  const {loadData}=await import('../../../sim/balance.mjs');
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {MemoryStorage}=await import('../../tests/helpers.js');
  const {GameSession}=await import('../../js/save.js');
  const {guildHabitatSlots,buyGuildHabitat}=await import('../../js/guild-habitat.js');
  const {encounterMonsters}=await import('../../js/monster-knowledge.js');
  const chrome=process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const key='englishQuest.save.v2';
  const data=loadData(), samples=[];
  for (const width of [320,390]) {
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH ?? await chrome.executablePath(),args:chrome?.args ?? ['--no-sandbox']});
    try {
      const context=await browser.newContext({viewport:{width,height:820},hasTouch:true,isMobile:true});
      const page=await context.newPage();
      const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
      const game=createNewGame(data,defaultPartySpecs(data));
      game.gold=450;
      const storage=new MemoryStorage();
      const session=new GameSession({storage});session.startNew(game);
      await page.addInitScript(({key, fixture})=>{
        if (!localStorage.getItem(key)) localStorage.setItem(key,fixture);
      },{key,fixture:storage.getItem(key)});
      const guild=base+'/game/index.html?facility=guild';
      await page.goto(guild);
      const area=page.getByRole('region',{name:'ダンジョンの生息情報'});
      await area.waitFor();
      assert.equal(await area.getByRole('button',{name:'街道の井戸',exact:true}).count(),0);
      assert.equal(await area.getByRole('button',{name:'荊冠の古城',exact:true}).count(),0);
      const buy=area.getByRole('button',{name:'生息情報を購入する（100 G）',exact:true});
      await buy.tap();
      const list=area.getByRole('list',{name:'生息モンスター一覧'});
      await list.waitFor();
      const snap=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      const purchased=(await snap()).game;
      assert.equal(purchased.gold,350);
      assert.equal(purchased.catalog,undefined);
      assert.deepEqual(purchased.habitatPurchases,['map1_grassland']);
      const count=guildHabitatSlots(data, {...game,habitatPurchases:['map1_grassland']},'map1_grassland','spring').length;
      assert.equal(await list.getByText('？？？',{exact:true}).count(),count);
      assert.equal(await list.getByRole('button').count(),0);
      assert.equal(await list.locator('img').count(),0);
      assert.match(await list.innerText(),/冬・対象季節外/);
      await page.reload();
      await list.waitFor();
      assert.equal((await snap()).game.gold,350);
      assert.equal(await buy.count(),0);
      // 後日に別の場所で出会って帰還したことを再現。ページのリロードが次の来店。
      const second=new GameSession({storage:new MemoryStorage()});
      second.startNew(purchased);
      second.update(g=>{g.worldJourney.seen.push('02');buyGuildHabitat(data,g,'map1_well');
        encounterMonsters(g,[{monsterId:'slime'}]); g.day=91;});
      await page.addInitScript(({key,fixture})=>{
        if (!sessionStorage.getItem('habitat-second')) {
          sessionStorage.setItem('habitat-second','1');localStorage.setItem(key,fixture);
        }
      },{key,fixture:second.store.storage.getItem(key)});
      await page.reload();
      await list.waitFor();
      const slime=list.getByRole('button',{name:/スライム/});
      await slime.locator('img').evaluate(i=>i.decode());
      await slime.tap();
      const detail=area.getByRole('region',{name:'モンスター図鑑の詳細'});
      assert.match(await detail.innerText(),/未解放/);
      assert.match(await detail.innerText(),/ドロップ・盗品候補/);
      assert.match(await list.innerText(),/冬・対象季節(?!外)/);
      await area.getByRole('button',{name:'街道の井戸',exact:true}).tap();
      await list.getByRole('button',{name:/スライム/}).waitFor();
      assert.doesNotMatch(await list.innerText(),/ボス|賞金首|討伐|階層/);
      assert.equal((await snap()).game.gold,200);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      assert.deepEqual(pageErrors,[]);
      samples.push({width,unknownSlots:count,retainedAfterReload:true,seenAcrossDungeons:true,seasonChanges:true,lockedDetails:true});
    } finally {await browser.close();}
  }
  console.log(JSON.stringify(samples));
})().catch(error=>{console.error(error);process.exitCode=1;});
