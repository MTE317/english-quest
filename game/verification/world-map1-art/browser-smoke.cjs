const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const key = 'englishQuest.save.v2';

async function fixtures() {
  const { loadData } = await import('../../../sim/balance.mjs');
  const { createNewGame, defaultPartySpecs } = await import('../../js/game-state.js');
  const { maxHp, maxMp } = await import('../../js/character.js');
  const { GameSession } = await import('../../js/save.js');
  const { startRun, startNextBattle, seededRng } = await import('../../js/dungeon.js');
  const { createBattle, makeEnemy } = await import('../../js/battle.js');
  const { makeEncounter } = await import('../../js/encounter.js');
  const { MemoryStorage } = await import('../../tests/helpers.js');
  const data = loadData();
  const seen = new Set(), cases = [];
  for (const node of data.worldRoutes.nodes) {
    const ids = [...new Set([...node.pool, node.bossId].filter(Boolean))];
    // 新種は全種。使い回しの多いノードにも、少なくとも1ケースを割り当てる。
    const targets = ids.filter(id => !seen.has(id));
    if (!targets.length) targets.push(ids[0]);
    const profiles=targets.map(id=>({id}));
    if (node.bossId) profiles.push({id:node.bossId,mixed:true});
    if (node.key==='14') profiles.push({id:'map1_valley_wisp',size:5,deep:7});
    for (const {id,size,deep,mixed=false} of profiles) {
      seen.add(id);
      const monster = data.monsters.get(id);
      const season = monster.season === 'all' ? 'spring' : monster.season;
      const floor = data.dungeonFloors.find(row => row.dungeonId === node.id && (!deep || row.floor === deep) && (monster.isBoss ? row.lastBattleIsBoss : row.worldEncounter?.pool.includes(id)));
      assert.ok(floor, id);
      let rng;
      for (let i = 1; i <= 2000; i++) {
        const seed = Math.imul(i, 2654435761) >>> 0;
        const enemies = makeEncounter(data, node.id, floor.floor, seededRng({rng:seed}), {
          boss: floor.lastBattleIsBoss, season, elites:true,
        });
        if ((!size || enemies.length===size) && enemies.some(e => e.monsterId === id)) { rng=seed; break; }
      }
      assert.ok(rng, id);
      const storage=new MemoryStorage(), session=new GameSession({storage});
      const game=createNewGame(data,defaultPartySpecs(data));
      // 表示を検証するためのテスト専用セーブ。本番の強さや育成条件ではない。
      game.worldJourney.visited.push(node.key);
      game.party.forEach(m => { m.lv=30; m.hp=maxHp(data,m); m.mp=maxMp(data,m); });
      session.startNew(game);
      startRun(data,session,{dungeonId:node.id,stoneId:'00',seed:rng,quizState:null});
      Object.assign(session.run,{floor:floor.floor,battleIndex:0,worldSeason:season,rng,battlesDone:floor.floor-1});
      startNextBattle(data,session);
      assert.ok(session.run.battle.enemies.some(e => e.monsterId===id),id);
      if (mixed) {
        // 配置のみの確認用。ゲームデータのボスは取り巻きなしのまま。
        const boss=session.run.battle.enemies[0];
        const sides=['slime','cave_rat','cave_bat','goblin'].map(id=>makeEnemy(data,id,{dungeonId:node.id}));
        session.setBattle(createBattle(data,session.game,{enemies:[boss,...sides],seed:rng}));
      }
      const dimensions=monster.isBoss ? (node.bossKind==='中ボス' ? [64,40] : [72,45]) : [48,30];
      cases.push({id,node:node.key,season,floor:floor.floor,dimensions,mixed,enemyCount:session.run.battle.enemies.length,fixture:storage.getItem(key)});
    }
  }
  assert.equal(seen.size,32);
  assert.equal(new Set(cases.map(c=>c.node)).size,9);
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
   const filtered = cases.filter((c,i)=>(c.dimensions[0] !== 48 || (i%2 ? 390 : 320)===width)
     && (!process.env.EQ_ART_ID || c.id===process.env.EQ_ART_ID) && (process.env.EQ_BOSS_ONLY!=='1' || c.dimensions[0]!==48));
   for (const [i,{id,node,floor,season,enemyCount,dimensions,mixed,fixture}] of filtered.entries()) {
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
    assert.equal(await im.evaluate(i=>i.decode().then(()=>i.naturalWidth)),dimensions[0],id);
    const normalWidth=await im.evaluate(i=>i.getBoundingClientRect().width);
    assert.ok(normalWidth>=dimensions[0]-12 && normalWidth<=dimensions[0],id);
    if (mixed) {
      const positions=await page.locator('.battle-enemy').evaluateAll(cards=>cards.map(card=>{
        const box=card.getBoundingClientRect();
        return {x:box.x, right:box.right, y:box.y, bottom:box.bottom, boss:card.classList.contains('boss')};
      }));
      const sorted=positions.sort((a,b)=>a.x-b.x);
      assert.equal(sorted.length,5);
      assert.ok(sorted[2].boss);
      assert.ok(Math.min(...sorted.map(card=>card.bottom)) > Math.max(...sorted.map(card=>card.y)));
      assert.ok(sorted.every((card,i)=>!i || card.x>=sorted[i-1].right-1));
    }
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
    const quizWidth=await im.evaluate(i=>i.getBoundingClientRect().width);
    assert.ok(quizWidth>=dimensions[1]-10 && quizWidth<=dimensions[1],id);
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
    console.log(JSON.stringify({width,id,node,floor,season,enemyCount,mixed,normalWidth,quizWidth,image:true,catalog:true,attack:true,reload:true}));
   }
  } finally { await browser.close(); }
 }
})().catch(e=>{console.error(e);process.exitCode=1});
