const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const key = 'englishQuest.save.v2';

async function fixtures() {
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {maxHp,maxMp}=await import('../../js/character.js');
  const {GameSession}=await import('../../js/save.js');
  const {startRun,startNextBattle}=await import('../../js/dungeon.js');
  const {MemoryStorage,realGameData}=await import('../../tests/helpers.js');
  const data=realGameData({world:'map2'}), cases=[];
  for(const node of data.worldRoutes.nodes.filter(n=>n.region===2)) for (const [floor,B] of Object.entries(node.fixedBattles??{})) {
    const storage=new MemoryStorage(),session=new GameSession({storage});
    const game=createNewGame(data,defaultPartySpecs(data));
    game.worldJourney.stones.push('map_stone_2');
    const worldStoneId=data.worldRoutes.stones.find(s=>s.region===(node.region??1)).id;
    if(!game.worldJourney.stones.includes(worldStoneId))game.worldJourney.stones.push(worldStoneId);
    game.worldJourney.visited.push(node.key);
    game.party.forEach(m=>{m.lv=25;m.hp=maxHp(data,m);m.mp=maxMp(data,m);});
    session.startNew(game);
    startRun(data,session,{dungeonId:node.id,worldStoneId, stoneId:'00',seed:48391,quizState:null});
    Object.assign(session.run,{floor:Number(floor),battleIndex:0,battlesDone:Number(floor)-1});
    startNextBattle(data,session);
    assert.deepEqual(session.run.battle.enemies.map(e=>e.monsterId),[B.boss]);
    cases.push({id:B.boss,node:node.key,season:session.run.worldSeason,floor:Number(floor),
      enemyCount:1,native:B.label==='中ボス'?64:72,fixture:storage.getItem(key)});
  }
  assert.equal(cases.length,6);
  return cases;
}

(async () => {
 const bundled = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
 const executablePath = process.env.CHROMIUM_PATH ?? await bundled.executablePath();
 const cases = await fixtures();
 for (const width of [320,390]) {
  const browser = await chromium.launch({executablePath,args:bundled?.args ?? ['--no-sandbox']});
  try {
   const context = await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true});
   const page = await context.newPage(), errors=[];
   page.setDefaultTimeout(12000);
   page.on('pageerror',e=>errors.push(e.message));
   const filtered = cases.filter(c=>!process.env.EQ_ART_ID || c.id===process.env.EQ_ART_ID);
   for (const [i,{id,node,floor,season,enemyCount,native,fixture}] of filtered.entries()) {
    await page.addInitScript(({key,fixture,i})=>{
     if (Number(sessionStorage.getItem('art-case') ?? -1) < i) {
      localStorage.setItem(key,fixture);
      sessionStorage.setItem('art-case',i);
     }
    },{key,fixture,i});
    await page.goto(base+'/game/dungeon.html');
    const selector = `img.battle-enemy-sprite[src*="/${id}.png"]`;
    const tile = page.locator('.battle-enemy').filter({has:page.locator(selector)}).first();
    const im=tile.locator(selector);
    await im.waitFor();
    const all = page.locator('.battle-enemy img.battle-enemy-sprite');
    assert.equal(await all.count(),enemyCount,id);
    assert.ok((await all.evaluateAll(async images=>Promise.all(images.map(async i=>{await i.decode();return i.naturalWidth===Number(i.getAttribute('width'));})))).every(Boolean),id);
    assert.equal(await im.evaluate(i=>i.decode().then(()=>i.naturalWidth)),native,id);
    const rendered=await im.evaluate(i=>i.getBoundingClientRect().width);
    assert.equal(rendered,native,id);
    assert.ok(await tile.evaluate(card=>card.classList.contains('midboss'))===(native===64),id);
    await tile.tap();
    const dialog=page.getByRole('dialog');
    assert.ok(await dialog.locator(selector).isVisible(),id);
    await dialog.getByRole('button',{name:'閉じる',exact:true}).tap();
    await page.getByRole('button',{name:'通常攻撃',exact:true}).tap();
    const target=page.getByRole('button',{name:/対象に選ぶ$/}).filter({has:page.locator(selector)}).first();
    const answer=page.locator('.battle-answers button').first();
    await target.or(answer).first().waitFor();
    if (await target.isVisible()) await target.tap();
    await answer.waitFor();
    const quizMax=native===72?45:native===64?40:30;
    assert.equal(await im.evaluate(i=>i.getBoundingClientRect().width),quizMax,id);
    const question=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).run.battle.pending.question,key);
    const before=await question();
    await page.reload();
    await answer.waitFor();
    assert.deepEqual(await question(),before);
    assert.ok(await im.isVisible());
    const wide=await page.evaluate(()=>innerWidth);
    assert.equal(wide,width);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,id,node,floor,season,enemyCount,native,image:true,catalog:true,attack:true,reload:true}));
   }
  } finally { await browser.close(); }
 }
})().catch(e=>{console.error(e);process.exitCode=1});
