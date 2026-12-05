const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const key = 'englishQuest.save.v2';
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8791';

async function makeSave() {
  const { realGameData, MemoryStorage } = await import('../../tests/helpers.js');
  const { createNewGame, defaultPartySpecs } = await import('../../js/game-state.js');
  const { GameSession } = await import('../../js/save.js');
  const { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot } = await import('../../js/dungeon.js');
  const d=realGameData({world:'map2'}), storage=new MemoryStorage(), s=new GameSession({storage});
  const game=createNewGame(d,defaultPartySpecs(d));
  game.worldJourney.visited.push('08');
  s.startNew(game);
  startRun(d,s,{dungeonId:d.worldRoutes.nodes.find(n=>n.key==='08').id,stoneId:'00',seed:1980,quizState:null});
  while(s.run.state==='ready') {
    startNextBattle(d,s);
    if(s.run.state==='bounty_choice') chooseWorldBounty(d,s,'skip',s.run.bountyEncounter.instanceId);
    s.run.battle.enemies.forEach(e=>{e.hp=0;});
    s.run.battle.result='win';
    afterBattle(d,s);
    flushPendingLoot(d,s);
  }
  return storage.getItem(key);
}
(async()=>{
  const fixture=await makeSave();
  const bundle=process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const exe=process.env.CHROMIUM_PATH ?? await bundle.executablePath();
  for(const width of [320,390]) {
    const browser=await chromium.launch({executablePath:exe,args:bundle?.args??['--no-sandbox']});
    try{
      const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true});
      const page=await context.newPage(),errors=[];
      page.setDefaultTimeout(10000);
      page.on('pageerror',e=>errors.push(e.message));
      page.on('dialog',async d=>{errors.push(d.message());await d.dismiss();});
      await page.addInitScript(({key,fixture})=>{
        if(sessionStorage.getItem('map2-entry-fixture')) return;
        localStorage.setItem(key,fixture);
        sessionStorage.setItem('map2-entry-fixture','1');
      },{key,fixture});
      const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      await page.goto(base+'/game/dungeon.html');
      await page.getByRole('button',{name:/直進/}).tap();
      await page.getByRole('button',{name:'進む',exact:true}).tap();
      await page.getByRole('heading',{name:'ワールドマップ 2'}).waitFor();
      const {run}=await read();
      assert.deepEqual([run.worldFrontier,run.battle],['map_stone_2',null]);
      await page.reload();
      const entry=page.getByRole('region',{name:'次の地域へ入場'});
      await entry.getByText('★2・敵Lv5〜9・5戦・ボスなし',{exact:true}).waitFor();
      await page.getByText('探索の地図を見る',{exact:true}).tap();
      await page.getByRole('heading',{name:'MAP2の探索の地図'}).waitFor();
      assert.equal(await page.locator('.journey-map svg').getByText(/古い街道/).count(),0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      if(width===320){
        await page.getByRole('button',{name:'町に帰る（拾った物は持ち帰る）'}).tap();
        assert.equal((await read()).run,null);
        assert.ok(!(await read()).game.worldJourney.visited.includes('10'));
        // Return summary can link back to departure; select the stone there.
        await page.goto(base+'/game/dungeon.html');
        await page.getByRole('button',{name:'ワールドストーン2',exact:true}).tap();
        await page.getByRole('button',{name:'出発する',exact:true}).tap();
      }else {
        await entry.getByRole('button',{name:'入場する',exact:true}).tap();
        await page.getByRole('button',{name:'次の戦闘へ',exact:true}).tap();
      }
      await page.locator('.battle-enemy').first().waitFor();
      const save=await read();
      assert.deepEqual([save.run.dungeonId,save.run.floor,save.run.battle.enemies.length],['map2_sluice_ruins',1,1]);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,via:width===320?'return-warp':'confirm-from-stone',floor:save.run.floor,enemy:save.run.battle.enemies[0].monsterId}));
    }finally{await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
