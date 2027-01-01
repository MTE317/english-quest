// 実際の公開ページをスマートフォン幅で操作する回帰確認。
// CHROME_PATH=/usr/bin/chromium node scripts/verify-item-carry.cjs
const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),base='http://english-quest.test';
(async()=>{
  const bundled=process.env.CHROME_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||await bundled.executablePath(),args:bundled?.args??['--no-sandbox']});
  try{
    for(const width of [320,390]){
      const context=await browser.newContext({viewport:{width,height:844}});
      const page=await context.newPage(),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin!==base)return route.abort();
        if(url.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
        const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
        if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404});
        const types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.csv':'text/csv','.png':'image/png','.webp':'image/webp','.mp3':'audio/mpeg'};
        return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
      });
      await page.goto(base+'/fixture');
      await page.evaluate(async()=>{
        const {loadGameData}=await import('/game/js/gamedata.js');
        const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
        const {GameSession}=await import('/game/js/save.js');
        const {loadWordCatalog}=await import('/game/js/learning-catalog.js');
        const {LEARNING_KEY}=await import('/game/js/storage.js');
        const data=await loadGameData({fixedEquipmentPublicRelease:true});
        const game=createNewGame(data,defaultPartySpecs(data));
        Object.assign(game.items,{potion:40,hi_potion:40,ether:40,antidote:20,revive_salts:20,return_feather:10,smoke_ball:10});
        game.cleared.map1_well=1;
        new GameSession().startNew(game);
        const {lexicon}=await loadWordCatalog();
        localStorage.setItem(LEARNING_KEY,JSON.stringify({read:[lexicon.words[0].id]}));
      });
      await page.goto(base+'/game/dungeon.html',{waitUntil:'domcontentloaded',timeout:60000});
      await page.getByRole('button',{name:/川沿いの草原/}).click({timeout:60000});
      await page.getByRole('heading',{name:'持ち込み道具',exact:true}).waitFor();
      const change=()=>page.getByRole('button',{name:'変更する ›',exact:true}).click();
      await change();
      await page.getByRole('button',{name:'全解除',exact:true}).click();
      const add=page.getByRole('button',{name:'回復薬を1個増やす',exact:true});
      for(let i=0;i<7;i++)await add.click();
      assert.ok(await add.isEnabled());
      for(let i=7;i<20;i++)await add.click();
      assert.ok(await add.isDisabled());
      assert.ok(await page.getByRole('button',{name:'上回復薬を1個増やす',exact:true}).isDisabled());
      assert.ok(await page.getByRole('button',{name:'HP回復 20個',exact:true}).isVisible());
      await page.getByRole('button',{name:/^MP回復 /}).click();
      assert.ok(await page.getByRole('button',{name:'魔力の水を1個増やす',exact:true}).isDisabled());
      const favorite=i=>page.getByRole('button',{name:'お気に入り'+i,exact:true});
      const register=()=>page.getByRole('button',{name:'現在の設定を登録',exact:true}).click();
      const recall=()=>page.getByRole('button',{name:'呼び出す',exact:true}).click();
      const assertTotal=async n=>page.waitForFunction(expected=>document.querySelector('.ex-sheet .carry-total strong')?.textContent===expected,n+' / 20個');
      assert.equal(await page.getByRole('group',{name:'お気に入り',exact:true}).getByRole('button').count(),3);
      assert.equal(await favorite(1).getAttribute('title'),'未登録');
      assert.ok(await page.evaluate(()=>document.querySelector('.carry-edit-actions').nextElementSibling.classList.contains('carry-favorites')));
      await favorite(1).click();await register();
      assert.equal(await favorite(1).getAttribute('title'),'登録済み');
      await page.getByRole('button',{name:'全解除',exact:true}).click();
      await assertTotal(0);
      await favorite(1).click();await recall();
      await assertTotal(20);
      await page.getByRole('button',{name:'設定する',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('.item-carry-panel .carry-total strong')?.textContent==='20 / 20個');
      await change();
      assert.ok(await add.isDisabled());
      assert.ok(await page.evaluate(()=>{const d=document.querySelector('.ex-sheet');return d.scrollWidth<=d.clientWidth+1;}));
      await page.getByRole('button',{name:'回復薬を1個減らす',exact:true}).click();
      await page.getByRole('button',{name:/その他の道具/}).click();
      await page.getByRole('button',{name:'帰還の羽を1個増やす',exact:true}).click();
      await favorite(2).click();await register();
      assert.equal(await favorite(2).getAttribute('title'),'登録済み');
      await page.getByRole('button',{name:'キャンセル',exact:true}).click();
      // お気に入りは即保存するが、キャンセルで前回の持ち込み設定は変わらない。
      await page.evaluate(async()=>{
        const {loadSettings}=await import('/game/js/storage.js');
        const {GameSession}=await import('/game/js/save.js');
        if(JSON.stringify(loadSettings().itemCarryPresets.dungeon)!==JSON.stringify({potion:20}))throw Error('前回設定が変わった');
        new GameSession().transactTown(g=>{g.items.potion=17;});
      });
      // 闘技場用の前回設定は別。お気に入りは同じ3枠を使用する。
      await page.goto(base+'/game/challenge.html',{waitUntil:'domcontentloaded',timeout:60000});
      await page.getByRole('heading',{name:'持ち込み道具',exact:true}).waitFor({timeout:60000});
      await change();
      assert.equal(await favorite(1).getAttribute('title'),'登録済み');
      assert.equal(await favorite(2).getAttribute('title'),'登録済み');
      assert.equal(await favorite(3).getAttribute('title'),'未登録');
      await favorite(2).click();await recall();
      await assertTotal(17);
      const notice=await page.locator('.carry-favorite-status').textContent();
      assert.ok(notice.includes('在庫不足：回復薬 ×2'));
      assert.ok(notice.includes('除外：帰還の羽 ×1'));
      await page.getByRole('button',{name:/その他の道具/}).click();
      assert.equal(await page.getByRole('button',{name:'帰還の羽を1個増やす',exact:true}).count(),0);
      await page.getByRole('button',{name:'全解除',exact:true}).click();
      for(let i=0;i<5;i++)await page.getByRole('button',{name:'煙玉を1個増やす',exact:true}).click();
      await page.getByRole('button',{name:/^HP回復 /}).click();
      for(let i=0;i<15;i++)await add.click();
      assert.ok(await add.isDisabled());
      await favorite(3).click();await register();
      await favorite(1).click();
      await page.getByRole('button',{name:'現在の設定で上書き',exact:true}).click();
      const slots=await page.evaluate(async()=>{const {loadSettings}=await import('/game/js/storage.js');return loadSettings().itemCarryFavorites;});
      assert.deepEqual(slots,[{smoke_ball:5,potion:15},{potion:19,return_feather:1},{smoke_ball:5,potion:15}]);
      await page.getByRole('button',{name:'設定する',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('.item-carry-panel .carry-total strong')?.textContent==='20 / 20個');
      await page.getByRole('tab',{name:'覇者への挑戦'}).click();
      await page.waitForFunction(()=>document.querySelector('.item-carry-panel .carry-total strong')?.textContent==='20 / 20個');
      await page.getByRole('tab',{name:'継承の試練'}).click();
      await page.getByRole('button',{name:'挑戦する',exact:true}).first().click();
      await page.waitForFunction(async()=>{
        const {GameSession}=await import('/game/js/save.js');
        return new GameSession().run?.challenge==='arena';
      },{},{timeout:60000});
      const state=await page.evaluate(async()=>{const {GameSession}=await import('/game/js/save.js');const {game,run}=new GameSession();return {items:game.items,initial:run.itemCarry.initial,snapshot:run.snapshot.items};});
      assert.deepEqual(state.items,{smoke_ball:5,potion:15});assert.deepEqual(state.initial,state.items);assert.equal(state.snapshot.potion,17);
      assert.deepEqual(errors,[]);
      console.log(width+'px: ダンジョン設定、合計20個・用途別上限なし、再表示、お気に入り3枠・上書き・共通呼び出し・在庫不足と除外通知、実際の出撃 OK');
      await context.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
