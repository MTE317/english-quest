const assert=require('node:assert/strict');
const { readFileSync }=require('node:fs');
const { resolve,extname }=require('node:path');
const { chromium }=require('playwright');
const origin='http://english-quest.test';
const reportWidths=(process.env.EQ_BOUNTY_WIDTHS??'320,390').split(',').map(Number);
const reportPlaces=(process.env.EQ_BOUNTY_PLACES??'').split(',').filter(Boolean);
const root=resolve(__dirname,'../../..');
const types={'.html':'text/html','.json':'application/json','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp',
  '.csv':'text/csv','.mp3':'audio/mpeg','.svg':'image/svg+xml'};

async function fixtures(){
  const { loadData }=await import('../../../sim/balance.mjs');
  const { GameSession }=await import('../../js/save.js');
  const { MemoryStorage }=await import('../../tests/helpers.js');
  const { createNewGame,defaultPartySpecs }=await import('../../js/game-state.js');
  const { startRun,startNextBattle }=await import('../../js/dungeon.js');
  const data=loadData({worldLayout:'map5'});
  const out=[];
  for(const node of data.worldRoutes.nodes.filter(n=>n.region===3)) for(const option of node.bounties){
    const storage=new MemoryStorage();
    const session=new GameSession({storage});
    const game=createNewGame(data,defaultPartySpecs(data));
    const worldStoneId=data.worldRoutes.stones.find(s=>s.region===(node.region??1)).id;
    if(!game.worldJourney.stones.includes(worldStoneId))game.worldJourney.stones.push(worldStoneId);
    game.worldJourney.visited.push(node.key);
    session.startNew(game);
    startRun(data,session,{dungeonId:node.id,worldStoneId, stoneId:'00',seed:30081,quizState:null});
    const floor=option.floors[0];
    Object.assign(session.run,{floor,battleIndex:0,battlesDone:floor-1,
      worldSeason:'spring',bounty:{...option,monsterId:option.id,floor,battle:0,optional:true}});
    startNextBattle(data,session);
    assert.equal(session.run.state,'bounty_choice');
    assert.equal(session.run.bountyEncounter.enemies.find(e=>e.bounty).monsterId,option.id);
    const key=session.store.lastKey;
    out.push({key,id:option.id,place:node.key,name:data.monsters.get(option.id).name,fixture:storage.getItem(key)});
  }
  assert.equal(out.length,7);
  return out;
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/tmp/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--renderer-process-limit=2']});
  try{
    const cases=(await fixtures()).filter(c=>!reportPlaces.length||reportPlaces.includes(c.place));
    for(const width of reportWidths) for(const {key,id,place,name,fixture} of cases){
      const context=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
      try{
        await context.route('**/*',route=>{
          const url=new URL(route.request().url());
          if(url.origin!==origin)return route.abort();
          const filepath=resolve(root,'.'+decodeURIComponent(url.pathname));
          if(!filepath.startsWith(root+'/'))return route.abort();
          let body;
          try { body=readFileSync(filepath); } catch { return route.fulfill({status:404,body:'missing'}); }
          return route.fulfill({contentType:types[extname(filepath)]??'application/octet-stream',body});
        });
        await context.addInitScript(({key,fixture})=>{
          if(localStorage.getItem(key)==null)localStorage.setItem(key,fixture);
        },{key,fixture});
        const page=await context.newPage(), errors=[];
        page.setDefaultTimeout(12000);
        page.on('pageerror',e=>errors.push(e.message));
        await page.goto(origin+'/game/dungeon.html');
        const selector=`img.battle-enemy-sprite[src$="/${id}.png"]`;
        const tile=page.locator('.battle-enemy').filter({has:page.locator(selector)}).first();
        const sprite=tile.locator(selector);
        await sprite.waitFor();
        assert.equal(await sprite.evaluate(i=>i.decode().then(()=>i.naturalWidth)),48);
        const normalWidth=await sprite.evaluate(i=>Number.parseFloat(getComputedStyle(i).width));
        assert.ok(normalWidth>=36&&normalWidth<=48, `${width} ${id} ${place} normalWidth=${normalWidth}`);
        await tile.tap();
        const dialog=page.getByRole('dialog');
        assert.ok(await dialog.locator(selector).isVisible());
        await dialog.getByRole('button',{name:'閉じる',exact:true}).tap();
        await page.getByRole('button',{name:'通常攻撃',exact:true}).tap();
        const target=page.getByRole('button',{name:/対象に選ぶ$/}).filter({has:page.locator(selector)}).first();
        const answer=page.locator('.battle-answers button').first();
        await target.or(answer).first().waitFor();
        if(await target.isVisible())await target.tap();
        await answer.waitFor();
        const quizWidth=await sprite.evaluate(i=>Number.parseFloat(getComputedStyle(i).width));
        assert.ok(quizWidth>=20&&quizWidth<=30, `${width} ${id} ${place} quizWidth=${quizWidth}`);
        const question=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).run.battle.pending.question,key);
        const before=await question();
        await page.reload();
        await answer.waitFor();
        assert.deepEqual(await question(),before);
        assert.deepEqual(errors,[]);
        console.log(JSON.stringify({id,place,name,width,normalWidth,quizWidth,reload:true}));
      }finally{await context.close();}
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
