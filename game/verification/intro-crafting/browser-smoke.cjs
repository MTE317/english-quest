const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL || 'http://127.0.0.1:8769';
(async()=>{
  const {buildGameData}=await import('../../js/gamedata.js');
  const {loadRaw}=await import('../monster-materials-v2/supply.mjs');
  const {readJson,MemoryStorage}=await import('../../tests/helpers.js');
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {GameSession}=await import('../../js/save.js');
  const {startRun,startNextBattle,afterBattle,returnToTown}=await import('../../js/dungeon.js');
  const {SAVE_V4_KEY,SAVE_KEY}=await import('../../js/storage.js');
  const cfg=readJson('material_craft_recipes_v2.json');
  const data=buildGameData({...loadRaw(),materialCraftRecipes:cfg,recipeUnlocks:readJson('legacy/recipe_unlocks.json')});
  const keys=[SAVE_V4_KEY,SAVE_KEY];
  function fixture(rank='E') {
    const storage=new MemoryStorage(), s=new GameSession({storage});
    const game=createNewGame(data,defaultPartySpecs(data));
    if(rank!=='E') {game.rank=rank;game.rankPoints=data.ranks.find(r=>r.id===rank).pointsRequired;}
    s.startNew(game);
    return {s,storage};
  }
  function openGrass(s) {startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:48312});}
  function forceWin(s) {
    startNextBattle(data,s);
    s.updateRun(run=>{
      run.battle.enemies.forEach(e=>{ e.hp=0; });
      run.battle.result='win';
    });
  }
  const mod=process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await mod.executablePath(),args:mod?.args??['--no-sandbox']});
  try{
    for(const width of [320,390]){
      const c=await browser.newContext({viewport:{width,height:820},hasTouch:true,isMobile:true});
      await c.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
      const p=await c.newPage(), errors=[];
      p.setDefaultTimeout(12000);
      p.on('pageerror',e=>errors.push(e.message));
      async function load(storage,path){
        await p.goto(base+'/fixture');
        await p.evaluate(entries=>{localStorage.clear();entries.forEach(([k,v])=>localStorage.setItem(k,v));},
          keys.flatMap(k=>storage.getItem(k)?[[k,storage.getItem(k)]]:[]));
        await p.goto(base+'/game/'+path);
      }
      const win=fixture();openGrass(win.s);forceWin(win.s);
      // Real dungeon page settles the saved victory and renders one gathering block.
      await load(win.storage,'dungeon.html');
      await p.getByText('探索で発見',{exact:true}).waitFor();
      assert.equal(await p.getByText('探索で発見',{exact:true}).count(),1);
      const entry=fixture();openGrass(entry.s);
      for(let i=0;i<3;i++){forceWin(entry.s);afterBattle(data,entry.s);}
      returnToTown(data,entry.s);
      const workshop='index.html?facility=workshop';
      await load(entry.storage,workshop);
      const craft=p.getByRole('button',{name:'制作する',exact:true});
      await craft.waitFor();
      const notice=p.locator('.return-notice-dialog[open]');
      while(await notice.count()) await notice.getByRole('button',{name:'閉じる',exact:true}).tap();
      await p.locator('label:has(> select > option[value="weapon"]) > select').selectOption('weapon');
      await p.locator('.workshop-subcategory select').selectOption('sword');
      await p.locator('[data-workshop-item="sword_t2"]').tap();
      await p.getByText(/採取クリスタルⅠ ×1/).waitFor();
      assert.ok(await craft.isEnabled());
      await craft.tap();
      await p.getByText(/鉄の剣を.*作った|鉄の剣を.*制作/).first().waitFor();
      await p.reload();
      const snap=await p.evaluate(keys=>JSON.parse(keys.map(k=>localStorage.getItem(k)).find(Boolean)),keys);
      assert.equal(snap.game.storage.gear.filter(x=>x.id==='sword_t2').length,1);
      assert.equal(snap.game.storage.gear.find(x=>x.id==='sword_t2').craftWeaponBase,21);
      await p.locator('label:has(> select > option[value="weapon"]) > select').selectOption('weapon');
      await p.locator('.workshop-subcategory select').selectOption('katana');
      assert.equal(await p.locator('[data-workshop-item="katana_t2"]').count(),0);
      await load(fixture('E+').storage,workshop);
      await p.locator('label:has(> select > option[value="weapon"]) > select').selectOption('weapon');
      await p.locator('.workshop-subcategory select').selectOption('katana');
      await p.locator('[data-workshop-item="katana_t2"]').waitFor();
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      console.log(width+'px：戦闘の採取、帰還済み素材での制作・再読込、E+の刀表示');
      await c.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
