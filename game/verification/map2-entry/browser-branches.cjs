const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const key='englishQuest.save.v2';
const base=process.env.BASE_URL??'http://127.0.0.1:8792';
async function makeSave(upstream) {
  const {realGameData,MemoryStorage}=await import('../../tests/helpers.js');
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {GameSession}=await import('../../js/save.js');
  const {startRun,startNextBattle,afterBattle,flushPendingLoot}=await import('../../js/dungeon.js');
  const {worldNode}=await import('../../js/world-journey.js');
  const d=realGameData({world:'map2'}), storage=new MemoryStorage(), s=new GameSession({storage});
  const game=createNewGame(d,defaultPartySpecs(d));
  game.worldJourney.visited.push(upstream);
  game.worldJourney.stones.push('map_stone_2');
  s.startNew(game);
  startRun(d,s,{dungeonId:worldNode(d,upstream).id,worldStoneId:'map_stone_2',stoneId:'00',seed:172903,quizState:null});
  while(s.run.state==='ready'){
    startNextBattle(d,s);
    s.run.battle.enemies.forEach(enemy=>{enemy.hp=0;});
    s.run.battle.result='win';
    afterBattle(d,s);flushPendingLoot(d,s);
  }
  return storage.getItem(key);
}
(async()=>{
  const bundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const exe=process.env.CHROMIUM_PATH??await bundle.executablePath();
  const cases=[
    ['10','右','map2_misty_marsh','★2・敵Lv6〜8・3戦・ボスなし',2,3],
    ['16','直進','map2_blue_crystal_cave','★2・敵Lv8〜10・4戦・ボスなし',1,2],
    ['05','右','map2_blue_crystal_cave','★2・敵Lv8〜10・4戦・ボスなし',1,2],
    ['16','右','map2_sealed_reservoir','★4・敵Lv16〜20・7戦・ボスなし',1,2],
  ];
  for(const width of [320,390]){
    const browser=await chromium.launch({executablePath:exe,args:bundle?.args??['--no-sandbox']});
    try{
      for(const [upstream,direction,destination,details,min,max] of cases){
        const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true});
        const page=await context.newPage(),errors=[];
        page.setDefaultTimeout(10000);
        page.on('pageerror',e=>errors.push(e.message));
        page.on('dialog',async d=>{errors.push(d.message());await d.dismiss();});
        const fixture=await makeSave(upstream);
        await page.addInitScript(({key,fixture})=>{
          if(sessionStorage.getItem('map2-branches-fixture')) return;
          localStorage.setItem(key,fixture);sessionStorage.setItem('map2-branches-fixture','1');
        },{key,fixture});
        const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
        await page.goto(base+'/game/dungeon.html');
        await page.getByRole('button',{name:new RegExp('^'+direction)}).tap();
        await page.getByText(details,{exact:true}).waitFor();
        await page.reload();
        await page.getByText(details,{exact:true}).waitFor();
        await page.getByRole('button',{name:'進む',exact:true}).tap();
        await page.getByRole('button',{name:'次の戦闘へ',exact:true}).tap();
        await page.locator('.battle-enemy').first().waitFor();
        const {run}=await read();
        assert.deepEqual([run.dungeonId,run.floor],[destination,1]);
        assert.ok(run.battle.enemies.length>=min&&run.battle.enemies.length<=max);
        assert.ok(run.battle.enemies.every(e=>!e.boss));
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        assert.deepEqual(errors,[]);
        console.log(JSON.stringify({width,upstream,direction,destination,reload:true,enemyCount:run.battle.enemies.length}));
        await context.close();
      }
    }finally{await browser.close();}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
