const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..'),base='http://english-quest.test';
(async()=>{
 const bundled=process.env.CHROME_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||await bundled.executablePath(),headless:true,args:bundled?.args??['--no-sandbox']});
 try{
  for(const width of [320,390,1000]){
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
    const data=await loadGameData(),game=createNewGame(data,defaultPartySpecs(data));
    if(game.adventureDesignVersion!==4)throw Error('V4 must be the public default');
    game.gold=20000;
    for(const [id,row] of data.materials)if(id.startsWith('adventure_jewel_')||id==='equipment_stone_sword')game.storage.materials[id]=20;
    new GameSession().startNew(game);
   });
   await page.goto(base+'/game/index.html?facility=items&tab=alchemy');
   await page.getByRole('region',{name:'道具屋の施設'}).waitFor();
   assert.equal(await page.getByRole('tab',{name:'エッセンス交換',exact:true}).count(),0);
   assert.equal(await page.getByRole('tab',{name:'調合台',exact:true}).count(),0);
   await page.getByRole('group',{name:'商品カテゴリ'}).getByRole('button',{name:'道具',exact:true}).click();
   await page.getByRole('button',{name:/帰還の羽、所持/}).click();
   await page.getByRole('button',{name:'1個買う',exact:true}).click();
   await page.getByRole('button',{name:'確定する',exact:true}).click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).game.items.return_feather===2);
   assert.equal((await saved()).game.gold,15000);
   await page.goto(base+'/game/index.html?facility=workshop');
   await page.getByRole('button',{name:'装備強化',exact:true}).waitFor();
   assert.equal(await page.locator('[data-workshop-tab="enchant"]').count(),0);
   await page.getByRole('button',{name:'分解',exact:true}).click();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.goto(base+'/game/dungeon.html');
   await page.getByRole('button',{name:/川沿いの草原/}).click();
   const before=await saved();
   await page.getByRole('button',{name:'追加効果 枠1 空き枠に追加',exact:true}).click();
   let dialog=page.getByRole('dialog');
   await dialog.getByRole('combobox',{name:'対象',exact:true}).selectOption({label:'武器・剣'});
   await dialog.getByRole('button',{name:'設定する',exact:true}).click();
   await page.getByRole('button',{name:'追加効果 枠2 空き枠に追加',exact:true}).click();
   dialog=page.getByRole('dialog');
   await dialog.getByRole('combobox',{name:'追加効果の種類'}).selectOption('offense');
   await dialog.getByRole('combobox',{name:'対象',exact:true}).selectOption({label:'物理'});
   await dialog.getByRole('button',{name:'設定する',exact:true}).click();
   assert.deepEqual(await saved(),before);
   const effects=page.getByRole('region',{name:'冒険追加効果',exact:true});
   await effects.getByText('2 / 3',{exact:true}).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByRole('button',{name:'出発する',exact:true}).click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).run?.affixDesignVersion===4);
   const result=await saved();
   assert.deepEqual(result.run.adventureLockedSlotsV4,['combat']);
   assert.equal(result.run.adventureEffectsV4[0].key,'precise');
   assert.equal(result.run.incense.combat2.key,'odmg:physical');
   assert.equal(result.run.incense.combat2.battles,3);
   assert.ok(result.run.adventurePaidV4.gold>0);
   assert.equal(result.game.gold,before.game.gold-result.run.expeditionFee-result.run.adventurePaidV4.gold);
   for(const [id,n] of Object.entries(result.run.adventurePaidV4.materials))assert.equal(result.game.storage.materials[id]??0,before.game.storage.materials[id]-n);
   assert.deepEqual(result.game.items,before.game.items);
   // Departure automatically starts the first battle. Use a deterministic
   // between-battle checkpoint to exercise the field payment contract separately.
   await page.goto(base+'/fixture');
   await page.evaluate(async()=>{
    const {GameSession}=await import('/game/js/save.js');
    const s=new GameSession();
    s.updateRun(r=>{delete r.battle;r.state='ready';r.battlesDone=1;r.battleIndex=1;});
   });
   await page.goto(base+'/game/dungeon.html');
   await page.getByRole('button',{name:'追加効果',exact:true}).waitFor();
   await page.getByRole('button',{name:'追加効果',exact:true}).click();
   await page.getByRole('dialog',{name:'冒険追加効果'}).getByRole('button',{name:'追加効果 枠3 空き枠に追加',exact:true}).click();
   dialog=page.getByRole('dialog');
   await dialog.getByRole('combobox',{name:'追加効果の種類'}).selectOption('element_guard');
   const preField=await saved();
   const failSave=async enabled=>page.evaluate(fail=>{
    if(!window.originalSetItem)window.originalSetItem=Storage.prototype.setItem;
    Storage.prototype.setItem=fail?function(key,value){
      if(key==='englishQuest.save.v5')throw new DOMException('test quota','QuotaExceededError');
      return window.originalSetItem.call(this,key,value);
    }:window.originalSetItem;
   },enabled);
   await failSave(true);
   await dialog.getByRole('button',{name:'素材を消費して発動'}).click();
   await dialog.getByRole('alert').waitFor();
   assert.deepEqual(await saved(),preField);
   await failSave(false);
   await dialog.getByRole('button',{name:'選び直す'}).click();
   await dialog.getByRole('button',{name:'素材を消費して発動'}).click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).run?.incense?.combat3?.adventureV4===true);
   const field=await saved();
   assert.equal(field.run.incense.combat3.battles,3);
   assert.ok(field.game.gold<preField.game.gold);
   await page.reload();
   await page.getByRole('button',{name:'追加効果',exact:true}).waitFor();
   assert.equal((await saved()).run.incense.combat3.key,field.run.incense.combat3.key);
   assert.deepEqual(errors,[]);
   await context.close();
   console.log('V4 adventure browser '+width+'px: pass');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
