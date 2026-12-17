const assert=require('node:assert/strict');
const { readFileSync }=require('node:fs');
const { resolve,extname }=require('node:path');
const { chromium }=require('playwright-core');
const manifests=require('./manifest.json');
const origin='http://english-quest.test';
const reportWidths=(process.env.EQ_STEP7_ART_WIDTHS??'320,390').split(',').map(Number);
const reportPlaces=(process.env.EQ_STEP7_ART_PLACES??'').split(',').filter(Boolean);
const root=resolve(__dirname,'../../..');
const types={'.html':'text/html','.json':'application/json','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp',
  '.csv':'text/csv','.mp3':'audio/mpeg','.svg':'image/svg+xml'};

async function fixtures(){
  const { GAME_FILES,buildGameData }=await import('../../js/gamedata.js');
  const { readCsv,readJson }=await import('../../tests/helpers.js');
  const { GameSession }=await import('../../js/save.js');
  const { MemoryStorage }=await import('../../tests/helpers.js');
  const { createNewGame,defaultPartySpecs }=await import('../../js/game-state.js');
  const { startRun,startNextBattle,seededRng }=await import('../../js/dungeon.js');
  const { makeEncounter }=await import('../../js/encounter.js');
  const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,path])=>[key,path.endsWith('.json')?readJson(path):readCsv(path).rows]));
  const data=buildGameData({...raw,worldEnemyRedesign:readJson('world_enemy_redesign.json')});
  const selected = Object.entries(manifests).filter(([key]) => !reportPlaces.length || reportPlaces.includes(key));
  const targets=new Set(selected.flatMap(([, ids]) => ids));
  const out=[];
  const covered=new Set();
  for(const node of data.worldRoutes.nodes.filter(n => selected.some(([key]) => key === n.key))) for(const id of manifests[node.key]){
    if(covered.has(id))continue;
    const rows=data.dungeonFloors.filter(f=>f.dungeonId===node.id&&!f.lastBattleIsBoss&&f.worldEncounter?.pool.includes(id));
    let picked;
    for(const row of rows) for(const season of ['spring','summer','autumn','winter']){
      if(picked) break;
      for(let k=1;k<=256;k++){
        const seed=Math.imul(k,0x9e3779b1)>>>0;
        const enemies=makeEncounter(data,node.id,row.floor,seededRng({rng:seed}),{season,elites:false,rowOverride:row});
        if(enemies.some(e=>e.monsterId===id) && (id!=='eq3_stingbee'||enemies.length===8)){picked={seed,season,row};break;}
      }
    }
    assert.ok(picked,id);
    const storage=new MemoryStorage(), session=new GameSession({storage});
    const game=createNewGame(data,defaultPartySpecs(data));
    const worldStoneId=data.worldRoutes.stones.find(s=>s.region===(node.region??1)).id;
    if(!game.worldJourney.stones.includes(worldStoneId))game.worldJourney.stones.push(worldStoneId);
    game.worldJourney.visited.push(node.key);
    session.startNew(game);
    startRun(data,session,{dungeonId:node.id,worldStoneId, stoneId:'00',seed:picked.seed,quizState:null});
    Object.assign(session.run,{floor:picked.row.floor,battleIndex:0,battlesDone:picked.row.floor-1,worldSeason:picked.season,rng:picked.seed});
    delete session.run.bounty;
    startNextBattle(data,session);
    assert.ok(session.run.battle.enemies.some(e=>e.monsterId===id),id);
    const key=session.store.lastKey;
    const fixture=storage.getItem(key);
    assert.ok(JSON.parse(fixture)?.run?.battle,id);
    out.push({key,id,place:node.key,name:data.monsters.get(id).name,fixture});
    covered.add(id);
  }
  assert.deepEqual(covered,targets);
  return out;
}
(async()=>{
  const pack = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await pack.executablePath(),headless:true,args:pack?.args??['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--renderer-process-limit=2']});
  try{
    const cases=(await fixtures()).filter(c=>!reportPlaces.length||reportPlaces.includes(c.place));
    const tests=reportWidths.flatMap(width=>cases.map(c=>({...c,width})));
    let cursor=0;
    await Promise.all(Array.from({length:Math.min(tests.length,4)},async()=>{
      for(let current=cursor++;current<tests.length;current=cursor++){
      const {key,id,place,name,fixture,width}=tests[current];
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
        assert.ok(normalWidth>=24&&normalWidth<=48, `${width} ${id} ${place} normalWidth=${normalWidth}`);
        if(id==='eq3_stingbee'){
          const rows=await page.locator('.battle-enemy').evaluateAll(tiles=>{
            const rows = {};
            for(const tile of tiles){
              const y=Math.round(tile.getBoundingClientRect().top);
              rows[y]=(rows[y]??0)+1;
            }
            return Object.values(rows);
          });
          assert.deepEqual(rows,[4,4],`${width} px: expected two rows of four`);
        }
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
        assert.ok(quizWidth>=16&&quizWidth<=30, `${width} ${id} ${place} quizWidth=${quizWidth}`);
        const question=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).run.battle.pending.question,key);
        const before=await question();
        await page.reload();
        await answer.waitFor();
        assert.deepEqual(await question(),before);
        assert.deepEqual(errors,[]);
        console.log(JSON.stringify({id,place,name,width,normalWidth,quizWidth,reload:true}));
      }finally{await context.close();}
    }
    }));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
