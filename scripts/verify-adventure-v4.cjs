const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),base='http://english-quest.test';
(async()=>{
 const bundled=process.env.CHROME_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||await bundled.executablePath(),headless:true,args:bundled?.args??['--no-sandbox']});
 try{
  for(const width of [390,1000]){
   const context=await browser.newContext({viewport:{width,height:844}});
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==base)return route.abort();
    if(url.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
    const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:'Not found'});
    const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.csv':'text/csv','.png':'image/png','.webp':'image/webp','.mp3':'audio/mpeg'};
    return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
   });
   const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')));
   await page.goto(base+'/fixture');
   await page.evaluate(async()=>{
    const {loadGameData}=await import('/game/js/gamedata.js');
    const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
    const {GameSession}=await import('/game/js/save.js');
    const {ADVENTURE_DESIGN_V4}=await import('/game/js/adventure-design-v4-data.js');
    const data=await loadGameData(),game=createNewGame(data,defaultPartySpecs(data));
    if(data.balance.loot_refresh.adventureV4?.enabled!==true||data.materials.has('enchant_powder')||data.items.has('offense_g1')||!data.materials.has('star_luck_low')||data.materials.has('star_luck_crystal_1')||game.adventureStoneVersion!==3)throw Error('retired/new material registry mismatch');
    game.gold=10000;game.storage.materials.mana_star_1=10;game.storage.materials.equipment_stone_sword=2;game.storage.materials.imprint_stone_warrior_mid=2;
    for(const f of Object.keys(ADVENTURE_DESIGN_V4.essenceNames))game.storage.materials['essence_v2_'+f+'_1']=10;
    new GameSession().startNew(game);
   });
   await page.goto(base+'/game/index.html?facility=items&tab=alchemy');
   await page.getByRole('tab',{name:'エッセンス交換'}).waitFor();
   assert.equal(await page.getByRole('tab',{name:'調合台'}).count(),0);
   await page.goto(base+'/game/index.html?facility=workshop');
   await page.getByRole('button',{name:'装備強化',exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'エンチャント',exact:true}).count(),0);
   await page.goto(base+'/game/dungeon.html');
   await page.getByRole('button',{name:/川沿いの草原/}).click();
   const select=async (i,key,targetText)=>{
     await page.getByRole('button',{name:`追加効果 枠${i} 空き枠に追加`,exact:true}).click();
     await page.getByLabel('追加効果の種類').selectOption(key);
     if(targetText)await page.getByLabel('対象',{exact:true}).selectOption({label:targetText});
     await page.getByRole('button',{name:'設定する',exact:true}).click();
   };
   await select(1,'precise','武器・剣');
   await select(2,'enchant','STR');
   await select(3,'element_guard','炎');
   assert.equal((await saved()).game.storage.materials.mana_star_1,10);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   const depart=page.getByRole('button',{name:'出発する',exact:true});
   assert.equal(await depart.isEnabled(),true);
   await depart.click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).run?.affixDesignVersion===4);
   const result=await saved();
   assert.deepEqual(result.run.adventureLockedSlotsV4,['combat','combat2']);
   assert.equal(result.run.adventureEffectsV4[1].target,'STR');
   assert.equal(result.run.incense.combat3.key,'eres:fire');
   assert.equal(result.game.storage.materials.mana_star_1,10-(result.run.adventurePaidV4.materials.mana_star_1??0));
   assert.equal(result.game.storage.materials.equipment_stone_sword,1);
   assert.equal(result.game.storage.materials.imprint_stone_warrior_mid,1);
   assert.equal(result.run.adventureEffectsV4[1].stoneGrade,1);
   // Create a true between-battles checkpoint; initial entry starts a battle automatically.
   await page.goto(base+'/fixture');
   await page.evaluate(async()=>{
     const {loadGameData}=await import('/game/js/gamedata.js');
     const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
     const {GameSession}=await import('/game/js/save.js');
     const {startRun}=await import('/game/js/dungeon.js');
     const {ADVENTURE_DESIGN_V4}=await import('/game/js/adventure-design-v4-data.js');
     const {adventureContextV4,quoteAdventureEffectsV4}=await import('/game/js/adventure-effects-v4.js');
     const data=await loadGameData(),s=new GameSession(),game=createNewGame(data,defaultPartySpecs(data));
     game.gold=10000;game.storage.materials={mana_star_1:10,equipment_stone_sword:2,imprint_stone_warrior_mid:2};
     for(const f of Object.keys(ADVENTURE_DESIGN_V4.essenceNames))game.storage.materials['essence_v2_'+f+'_1']=10;
     s.startNew(game);
     const adventureSelection=[{key:'precise',target:{category:'weapon',kind:'sword'}},{key:'enchant',target:'STR'},{key:'element_guard',target:'fire'}];
     const adventureQuote=quoteAdventureEffectsV4(s.game,adventureContextV4(data,s.game,'map1_grassland'),adventureSelection);
     startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:48312,adventureSelection,adventureQuote});
     s.updateRun(r=>{r.battlesDone=1;r.battleIndex=1;});
   });
   await page.goto(base+'/game/dungeon.html');
   await page.getByRole('button',{name:'追加効果',exact:true}).waitFor();
   await page.getByRole('button',{name:'追加効果',exact:true}).click();
   const dialog=page.getByRole('dialog',{name:'冒険追加効果'});
   await dialog.getByText('出発時固定',{exact:true}).first().waitFor();
   await dialog.getByRole('button',{name:/枠3/}).click();
   await page.getByLabel('追加効果の種類').selectOption('offense');
   await page.getByRole('button',{name:'素材を消費して発動'}).click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).run?.incense?.combat3?.key==='odmg:physical');
   assert.equal((await saved()).game.storage.materials.mana_star_1,8);
   assert.deepEqual(errors,[]);
   await context.close();
   console.log('V4 direct adventure, retired tabs, saved payment and field change OK: '+width+'px');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
