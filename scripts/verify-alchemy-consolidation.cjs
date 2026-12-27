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
    // Archived alchemy contract: explicitly select V3 in the test fixture.
    if(url.pathname.endsWith('/data/balance.json')){const config=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));config.loot_refresh.adventureV4={enabled:false};return route.fulfill({contentType:'application/json',body:JSON.stringify(config)});}
    return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
   });
   const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')));
   await page.goto(base+'/fixture');
   await page.evaluate(async()=>{
    const {loadGameData}=await import('/game/js/gamedata.js');
    const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
    const {GameSession}=await import('/game/js/save.js');
    const data=await loadGameData(),game=createNewGame(data,defaultPartySpecs(data));
    game.gold=10000;game.storage.materials.mana_star_1=6;game.storage.materials.essence_v2_fire_1=3;
    game.items.status_guard_g1=1;game.items.reward_gold_g1=1;game.items.monster_lure_g1=1;
    new GameSession().startNew(game);
   });
   await page.goto(base+'/game/index.html?facility=items&tab=alchemy');
   await page.getByRole('button',{name:/属性結界の香・初級、所持/}).waitFor();
   await page.getByRole('button',{name:/属性結界の香・初級、所持/}).click();
   await page.getByRole('button',{name:'調合する',exact:true}).click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).game.items.element_guard_g1===1);
   assert.equal((await saved()).game.gold,9850);
   await page.locator('.brew-star select').selectOption('1');
   await page.getByRole('button',{name:/攻勢の香・初級、所持/}).click();
   await page.getByRole('button',{name:'調合する',exact:true}).click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).game.items.offense_g1===1);
   assert.equal((await saved()).game.gold,9690);
   await page.goto(base+'/game/index.html?facility=items&tab=buy');
   await page.getByRole('group',{name:'商品カテゴリ'}).getByRole('button',{name:'道具',exact:true}).click();
   await page.getByRole('button',{name:/帰還の羽、所持/}).click();
   await page.getByRole('button',{name:'1個買う',exact:true}).click();
   await page.getByRole('button',{name:'確定する',exact:true}).click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).game.items.return_feather===2);
   assert.equal((await saved()).game.gold,4690);

   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.goto(base+'/game/dungeon.html');
   await page.getByRole('button',{name:/川沿いの草原/}).click();
   await page.getByRole('heading',{name:/お香の準備.*0 \/ 3/}).waitFor();
   await page.getByRole('button',{name:'設定する ›'}).click();
   await page.getByRole('button',{name:'枠1',exact:true}).click();
   await page.getByRole('button',{name:/属性結界の香/}).click();
   await page.locator('label').filter({hasText:'耐性の対象'}).locator('select').selectOption('fire');
   await page.getByRole('button',{name:'枠2',exact:true}).click();
   await page.getByRole('button',{name:/攻勢の香・初級/}).click();
   await page.locator('label').filter({hasText:'攻勢の種類'}).locator('select').selectOption('weak');
   await page.getByRole('button',{name:'枠3',exact:true}).click();
   assert.equal(await page.getByRole('button',{name:/攻勢の香・初級/}).isDisabled(),true);
   await page.getByRole('button',{name:/財宝の香/}).click();
   // Confirm a slot can switch category, not acquire a fourth incense.
   await page.getByRole('button',{name:/魔物寄せの香/}).click();
   await page.getByRole('button',{name:'設定を反映'}).click();
   await page.getByRole('heading',{name:/お香の準備.*3 \/ 3/}).waitFor();
   assert.equal((await saved()).game.items.element_guard_g1,1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.getByRole('button',{name:'出発する',exact:true}).click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).run?.incense?.combat?.key==='eres:fire');
   const result=await saved();
   assert.equal(result.game.items.element_guard_g1,undefined);assert.equal(result.game.items.reward_gold_g1,1);
   assert.equal(result.run.incense.combat.value,.3);
   assert.equal(result.run.incense.combat2.key,'odmg:weak');
   assert.equal(result.run.incense.combat2.value,.2);
   assert.equal(result.run.incense.combat3,undefined);
   assert.equal(result.game.items.offense_g1,undefined);
   assert.equal(result.game.items.status_guard_g1,1);
   await page.reload();
   assert.equal((await saved()).run.incense.combat2.key,'odmg:weak');assert.equal(result.run.alchemySlots.combat3.key,'monster');
   // 現行の共通3枠の出発設定だけを再利用する。
   await page.goto(base+'/fixture');
   await page.evaluate(async()=>{
    const {loadGameData}=await import('/game/js/gamedata.js');
    const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
    const {GameSession}=await import('/game/js/save.js');
    const data=await loadGameData(),game=createNewGame(data,defaultPartySpecs(data));
    game.items={...game.items,element_guard_g1:2,status_guard_g1:1,search_g1:1,potion:8};
    game.worldJourney.lastDeparture={dungeonId:'map1_grassland',worldStoneId:'map_stone_1',
      slots:{combat:{id:'element_guard_g1',target:'fire'},combat2:{id:'status_guard_g1',target:'継続ダメージ'},combat3:{id:'search_g1',target:{category:'weapon',kind:null}}}};
    new GameSession().startNew(game);
   });
   await page.goto(base+'/game/dungeon.html');
   await page.getByRole('button',{name:/川沿いの草原/}).click();
   await page.getByRole('button',{name:'前回のお香を呼び出す'}).click();
   await page.getByRole('heading',{name:/お香の準備.*3 \/ 3/}).waitFor();
   assert.equal((await saved()).game.worldJourney.lastDeparture.slots.combat.target,'fire');
   assert.equal((await saved()).game.items.element_guard_g1,2);

   // Prepare a between-battle checkpoint; inject quota failure only for the v5 save.
   await page.goto(base+'/fixture');
   await page.evaluate(async()=>{
    const {loadGameData}=await import('/game/js/gamedata.js');
    const {GameSession}=await import('/game/js/save.js');
    const {startRun}=await import('/game/js/dungeon.js');
    const data=await loadGameData(),s=new GameSession();
    startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:48312});
    s.updateRun((r,g)=>{r.battlesDone=1;r.battleIndex=1;g.party[0].hp=1;g.party[1].hp=1;});
   });
   await page.goto(base+'/game/dungeon.html');
   await page.getByRole('button',{name:'お香',exact:true}).click();
   await page.getByRole('button',{name:/属性結界の香/}).click();
   await page.locator('label').filter({hasText:'耐性の対象'}).locator('select').selectOption('fire');
   const failSave=async enabled=>page.evaluate(fail=>{
    if(!window.originalSetItem)window.originalSetItem=Storage.prototype.setItem;
    Storage.prototype.setItem=fail?function(key,value){
      if(key==='englishQuest.save.v5')throw new DOMException('test quota','QuotaExceededError');
      return window.originalSetItem.call(this,key,value);
    }:window.originalSetItem;
   },enabled);
   const before=await saved();
   await failSave(true);
   await page.getByRole('button',{name:'1個使って焚く'}).click();
   await page.getByRole('dialog').getByRole('alert').filter({hasText:'保存できなかった'}).waitFor();
   assert.deepEqual(await saved(),before);
   await failSave(false);
   await page.getByRole('button',{name:'選び直す'}).click();
   await page.getByRole('button',{name:/属性結界の香/}).click();
   await page.locator('label').filter({hasText:'耐性の対象'}).locator('select').selectOption('fire');
   await page.getByRole('button',{name:'1個使って焚く'}).click();
   await page.getByRole('heading',{name:'発動中のお香'}).waitFor();
   assert.equal((await saved()).game.items.element_guard_g1,1);
   await page.getByRole('button',{name:'道具を使う'}).click();
   await page.getByRole('button',{name:/回復薬.*×/}).click();
   const party=(await saved()).game.party;
   const target=i=>page.getByRole('dialog').getByRole('button').filter({hasText:party[i].name});
   const beforeHeal=await saved();
   await failSave(true);
   await target(0).click();
   await page.getByRole('dialog').getByRole('status').filter({hasText:'保存できなかった'}).waitFor();
   assert.deepEqual(await saved(),beforeHeal);
   await failSave(false);
   await target(0).click();
   await target(1).click();
   await page.getByRole('dialog').getByRole('button',{name:'閉じる'}).click();
   assert.equal((await saved()).game.items.potion,beforeHeal.game.items.potion-2);
   await page.reload();
   await page.getByRole('heading',{name:'発動中のお香'}).waitFor();
   assert.equal((await saved()).game.items.element_guard_g1,1);
   assert.equal((await saved()).game.items.potion,beforeHeal.game.items.potion-2);
   assert.deepEqual(errors,[]);
   await context.close();
   console.log('alchemy browser '+width+'px: pass');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
