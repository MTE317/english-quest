const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8772';
const key = 'englishQuest.save.v2';
const regions = {
  3: { gate:'14', direction:'left', entry:'map3_wave_shore', title:'白波の浜' },
  4: { gate:'13', direction:'right', entry:'map4_ash_foothills', title:'灰の山麓' },
  5: { gate:'02', direction:'left', entry:'map5_transport', title:'地下搬送路' },
};
(async()=>{
  const region = Number(process.env.EQ_REGION ?? 3);
  const {gate,direction,entry,title} = regions[region];
  const [{loadData},{createNewGame,defaultPartySpecs},{GameSession},{MemoryStorage},{startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldBounty}] =
    await Promise.all([import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../js/save.js'),
      import('../../tests/helpers.js'),import('../../js/dungeon.js')]);
  const d = loadData({worldLayout:'map'+region});
  const storage = new MemoryStorage(), s = new GameSession({storage});
  s.startNew(createNewGame(d,defaultPartySpecs(d)));
  s.game.worldJourney.visited.push(gate);
  const source = d.worldRoutes.nodes.find(n=>n.key===gate);
  startRun(d,s,{dungeonId:source.id,worldStoneId:'map_stone_origin',seed:1980,quizState:null});
  while (s.run.state==='ready') {
    startNextBattle(d,s);
    if (s.run.state==='bounty_choice') chooseWorldBounty(d,s,'skip',s.run.bountyEncounter.instanceId);
    s.run.battle.enemies.forEach(e=>e.hp=0);
    s.run.battle.result='win';
    afterBattle(d,s);
    flushPendingLoot(d,s);
  }
  assert.equal(s.run.state,'cleared');
  const bundled = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await bundled.executablePath(), args:bundled?.args??['--no-sandbox']});
  try {
    for(const width of [320,390]){
      const page=await browser.newPage({viewport:{width,height:844},hasTouch:true,isMobile:true});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      page.on('dialog', dialog => { errors.push(dialog.message()); return dialog.dismiss(); });
      await page.addInitScript(({key,save})=>{
        if(!sessionStorage.getItem('world-region-entry-fixture')){
          localStorage.setItem(key,save);
          sessionStorage.setItem('world-region-entry-fixture','1');
        }
      },{key,save:storage.getItem(key)});
      await page.goto(base+'/game/dungeon.html');
      const directions={left:'左',right:'右'};
      const btn=(name)=>page.getByRole('button',{name,exact:typeof name==='string'});
      await btn(new RegExp('^'+directions[direction]+'\\s')).tap();
      const preview=page.getByRole('region',{name:'行き先の確認'});
      await preview.getByText(new RegExp('MAP'+region+'へ')).waitFor();
      await btn('進む').tap();
      await page.getByText(new RegExp('MAP'+region+'を発見した')).waitFor();
      await page.reload();
      const entrance=page.getByRole('region',{name:'次の地域へ入場'});
      await entrance.getByText(new RegExp(title)).waitFor();
      await entrance.getByRole('button',{name:'入場する',exact:true}).tap();
      const attack=btn('通常攻撃'), skip=btn('見送って通常戦へ'), next=btn('次の戦闘へ');
      await attack.or(skip).or(next).first().waitFor({timeout:10000}).catch(async e=>{ console.error(await page.locator('body').innerText(),errors); throw e; });
      if(await next.isVisible())await next.tap();
      await attack.or(skip).first().waitFor();
      if(await skip.isVisible())await skip.tap();
      await attack.waitFor();
      await page.locator('.dungeon-entrance').waitFor({state:'detached'});
      const state=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      assert.equal(state.run.dungeonId,entry);
      assert.ok(!state.game.worldJourney.stones.includes('map_stone_2'));
      assert.ok(await page.locator('.battle-enemy').count());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({region,width,gate,entry,frontierReload:true,battle:true,map2Unneeded:true,noOverflow:true}));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
