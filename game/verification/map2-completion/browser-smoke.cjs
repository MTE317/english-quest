const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const key = 'englishQuest.save.v2';

async function fixtures() {
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {maxHp,maxMp}=await import('../../js/character.js');
  const {GameSession}=await import('../../js/save.js');
  const {startRun,startNextBattle,chooseWorldBounty,seededRng}=await import('../../js/dungeon.js');
  const {makeEncounter}=await import('../../js/encounter.js');
  const {MemoryStorage,realGameData}=await import('../../tests/helpers.js');
  const data=realGameData({world:'map2'}),seen=new Set(),cases=[];
  for(const node of data.worldRoutes.nodes.filter(n=>n.region===2)) {
    const pool=[...new Set([...node.sections.flatMap(s=>s.pool),...Object.values(node.fixedBattles??{}).flatMap(f=>f.enemies)])];
    const known=pool.map(id=>({id,season:data.monsters.get(id).season??'all'}));
    const unique=known.filter(m=>!seen.has(m.id));
    if (!unique.length) unique.push(known[0]);
    for (const {id,season:restriction} of unique) {
      const season=restriction==='all'?'spring':restriction;
      const bounty=node.bounties?.find(b=>b.id===id);
      const floors=data.dungeonFloors.filter(r=>r.dungeonId===node.id);
      let row,seed;
      if (bounty) {
        row=floors.find(r=>r.floor===bounty.floors[0]);
        seed=1980;
      } else {
        search: for (const candidate of floors) {
          if (!candidate.worldFixedEncounter?.enemies.includes(id) && !candidate.worldEncounter?.pool.includes(id)) continue;
          for (let i=1;i<=1000;i++) {
            const rng=Math.imul(i,2654435761)>>>0;
            const pack=makeEncounter(data,node.id,candidate.floor,seededRng({rng}),{
              season,boss:candidate.lastBattleIsBoss,elites:true,
            });
            if (pack.some(e=>e.monsterId===id)){row=candidate;seed=rng;break search;}
          }
        }
      }
      assert.ok(row,id);
      seen.add(id);
      const storage=new MemoryStorage(),session=new GameSession({storage});
      const game=createNewGame(data,defaultPartySpecs(data));
      game.worldJourney.stones.push('map_stone_2');
      const worldStoneId=data.worldRoutes.stones.find(s=>s.region===(node.region??1)).id;
      if(!game.worldJourney.stones.includes(worldStoneId))game.worldJourney.stones.push(worldStoneId);
      game.worldJourney.visited.push(node.key);
      game.party.forEach(m=>{m.lv=30;m.hp=maxHp(data,m);m.mp=maxMp(data,m);});
      session.startNew(game);
      startRun(data,session,{dungeonId:node.id,worldStoneId, stoneId:'00',seed,quizState:null});
      Object.assign(session.run,{floor:row.floor,battleIndex:0,worldSeason:season,rng:seed,battlesDone:row.floor-1});
      // テストは抽選時刻を固定するが、候補編成・戦闘・戦闘UIには実装本体を使う。
      if (bounty) session.run.bounty={...bounty,monsterId:id,floor:row.floor,battle:0,optional:true};
      else delete session.run.bounty;
      startNextBattle(data,session);
      if (bounty) chooseWorldBounty(data,session,'challenge',session.run.bountyEncounter.instanceId);
      assert.ok(session.run.battle.enemies.some(e=>e.monsterId===id),id);
      cases.push({id,node:node.key,season,floor:row.floor,enemyCount:session.run.battle.enemies.length,fixture:storage.getItem(key)});
    }
  }
  assert.equal(seen.size,37);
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
   const filtered = cases.filter((c,i)=>(i%2 ? 390 : 320)===width && (!process.env.EQ_ART_ID || c.id===process.env.EQ_ART_ID));
   for (const [i,{id,node,floor,season,enemyCount,fixture}] of filtered.entries()) {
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
    const native=id.startsWith('map2_')&&!id.startsWith('map2_reservoir_') ? (id.endsWith('_verm')||id.endsWith('_bulk')?64:72) :48;
    assert.equal(await im.evaluate(i=>i.decode().then(()=>i.naturalWidth)),native,id);
    const rendered=await im.evaluate(i=>i.getBoundingClientRect().width);
    assert.ok(rendered>=native-16&&rendered<=native,id);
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
    assert.ok(await im.evaluate(i=>i.getBoundingClientRect().width)<=quizMax,id);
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
