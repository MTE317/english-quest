const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const key = 'englishQuest.save.v2';

async function testSave(dungeonId, state) {
  const { loadData }=await import('../../../sim/balance.mjs');
  const { createNewGame, defaultPartySpecs }=await import('../../js/game-state.js');
  const { maxHp,maxMp }=await import('../../js/character.js');
  const { worldNode }=await import('../../js/world-journey.js');
  const { GameSession }=await import('../../js/save.js');
  const { startRun,startNextBattle,chooseWorldBounty,afterBattle }=await import('../../js/dungeon.js');
  const { MemoryStorage }=await import('../../tests/helpers.js');
  const data=loadData(), storage=new MemoryStorage(), session=new GameSession({storage}), node=worldNode(data,dungeonId);
  const game=createNewGame(data,defaultPartySpecs(data));
  game.worldJourney.visited.push(node.key);
  game.party.forEach(m=>{m.lv=30;m.hp=maxHp(data,m);m.mp=maxMp(data,m);});
  session.startNew(game);
  startRun(data,session,{dungeonId,stoneId:'00',seed:1980,quizState:null});
  assert.ok(session.run.bounty);
  while (session.run.floor<session.run.bounty.floor) {
    startNextBattle(data,session);
    session.run.battle.enemies.forEach(e=>{e.hp=0});
    session.run.battle.result='win';
    afterBattle(data,session);
  }
  if (state==='retry') {
    startNextBattle(data,session);
    chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
    session.run.battle.enemies[0].hp=0;
    session.run.battle.result='fled';
    afterBattle(data,session);
  }
  return storage.getItem(key);
}

(async () => {
  const bundle=process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const executablePath=process.env.CHROMIUM_PATH ?? await bundle.executablePath();
  const base=process.env.BASE_URL??'http://127.0.0.1:8769';
  const cases=[['map1_grassland','ready'],['map1_hill','retry']];
  for (const width of [320,390]) {
    const browser=await chromium.launch({executablePath,args:bundle?.args??['--no-sandbox']});
    try {
      for (const [dungeonId,initial] of cases) {
        const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true});
        const page=await context.newPage(), errors=[];
        page.setDefaultTimeout(15000);
        page.on('pageerror',e=>errors.push(e.message));
        const fixture=await testSave(dungeonId,initial);
        await page.addInitScript(({key,fixture})=>{
          if (sessionStorage.getItem('map1-bounty-fixture')) return;
          localStorage.setItem(key,fixture);
          sessionStorage.setItem('map1-bounty-fixture','1');
        },{key,fixture});
        const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
        await page.goto(base+'/game/dungeon.html');
        if (initial==='ready') await page.getByRole('button',{name:'次の戦闘へ',exact:true}).tap();
        const title=initial==='ready'?'賞金首を発見':'賞金首との再戦';
        await page.getByRole('heading',{name:title,exact:true}).waitFor();
        const before=await read();
        await page.reload();
        await page.getByRole('heading',{name:title,exact:true}).waitFor();
        assert.deepEqual((await read()).run.bountyEncounter,before.run.bountyEncounter);
        const name=initial==='ready'?'見送って通常戦へ':'同じ賞金首へ再挑戦';
        await page.getByRole('button',{name,exact:true}).tap();
        await page.locator('.battle-enemy').first().waitFor();
        const after=await read();
        assert.equal(after.run.floor,before.run.floor);
        if (initial==='ready') {
          assert.ok(after.run.battle.enemies.every(e=>!e.bounty));
          assert.ok(!after.game.catalog.monsters.includes(before.run.bounty.id));
        } else {
          assert.deepEqual(after.run.battle.enemies.map(e=>[e.monsterId,e.hp,e.mp]),
            before.run.bountyEncounter.enemies.map(e=>[e.monsterId,e.hp,e.mp]));
        }
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        assert.deepEqual(errors,[]);
        console.log(JSON.stringify({width,dungeonId,initial,reload:true,floor:after.run.floor,enemyCount:after.run.battle.enemies.length}));
        await context.close();
      }
    } finally { await browser.close(); }
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
