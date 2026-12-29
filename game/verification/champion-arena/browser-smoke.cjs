// Browser integration smoke. Reports only layout/settlement booleans, never enemy details.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8769';
const key='englishQuest.save.v5';
(async()=>{
  const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try{
    for(const width of [320,390,1280]){
      const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.goto(base+'/game/challenge.html');
      await page.getByText('先にパーティーを作ってください。',{exact:true}).waitFor({timeout:30000});
      const {gold}=await page.evaluate(async()=>{
        const [{loadGameData},{createNewGame,defaultPartySpecs},{GameSession},{loadLearningCatalog},{LearningStore}]=await Promise.all([
          import('/game/js/gamedata.js?v=champion-combat-2'),import('/game/js/game-state.js?v=current-battle-2'),import('/game/js/save.js?v=current-cleanup-1'),import('/game/js/learning-catalog.js?v=battle-vocabulary-examples-2'),import('/game/js/storage.js?v=adventure-learning-1')]);
        const data=await loadGameData({fixedEquipmentPublicRelease:true}),g=createNewGame(data,defaultPartySpecs(data));
        // First render an untouched new player. The gate is added after verifying locked state.
        const s=new GameSession();if(!s.startNew(g))throw Error('fixture write failed');
        const lex=(await loadLearningCatalog()).lexicon,store=new LearningStore();
        for(const word of lex.words.slice(0,20))store.set(word.id,{s:2,d:5,last:1,due:2,correct:4,wrong:0,streak:4,stage:'learned'});
        return {gold:g.gold};
      });
      await page.reload();await page.getByRole('tab',{name:'継承の試練',exact:true}).waitFor({timeout:30000});
      assert.equal(await page.locator('.arena-tier').count(),5);
      assert.equal(await page.locator('.arena-tier button:not([disabled])').count(),0);
      assert.match(await page.locator('.arena-tier').first().innerText(),/街道の井戸/);
      await page.evaluate(key=>{
        const saved=JSON.parse(localStorage.getItem(key));
        saved.game.cleared.map1_well=1;
        saved.game.pendingArenaUnlocks=['job_arena_1'];
        localStorage.setItem(key,JSON.stringify(saved));
      },key);
      await page.goto(base+'/game/index.html');
      await page.getByRole('dialog',{name:'継承の試練 解放！'}).waitFor({timeout:30000});
      await page.getByRole('dialog',{name:'継承の試練 解放！'}).getByRole('button',{name:'閉じる',exact:true}).click();
      await page.goto(base+'/game/challenge.html');
      await page.getByRole('tab',{name:'継承の試練',exact:true}).waitFor({timeout:30000});
      assert.equal(await page.locator('.arena-tier button:not([disabled])').count(),1);
      const jobLayout=await page.evaluate(()=>({
        fits:document.documentElement.scrollWidth<=innerWidth+1,
        rows:[...document.querySelectorAll('.arena-tier')].every(n=>n.scrollWidth<=n.clientWidth+1),
      }));
      assert.ok(jobLayout.fits&&jobLayout.rows);
      await page.locator('.arena-tier').first().getByRole('button',{name:'挑戦する'}).click();
      await page.locator('.battle-screen').waitFor({timeout:20000});
      await page.evaluate(key=>{
        const saved=JSON.parse(localStorage.getItem(key));
        saved.run.battle.enemies.forEach(e=>{e.hp=0;});saved.run.battle.result='win';
        localStorage.setItem(key,JSON.stringify(saved));
      },key);
      await page.reload();
      await page.getByText(/勝利！.*を解放しました。/).waitFor({timeout:30000});
      assert.equal(await page.locator('.arena-tier.is-cleared').count(),1);
      assert.equal(await page.locator('.arena-tier').nth(1).getByRole('button').isDisabled(),true);

      await page.getByRole('tab',{name:'覇者への挑戦',exact:true}).click();
      assert.equal(await page.locator('.arena-tier').count(),12);
      assert.equal(await page.locator('.arena-tier img').count(),0);
      assert.equal(await page.locator('.arena-tier button:not([disabled])').count(),1);
      const layout=await page.evaluate(()=>({
        fits:document.documentElement.scrollWidth<=innerWidth+1,
        tap:[...document.querySelectorAll('.arena-tier button')].every(n=>n.getBoundingClientRect().height>=43),
        rows:[...document.querySelectorAll('.arena-tier')].every(n=>n.scrollWidth<=n.clientWidth+1),
      }));
      assert.ok(layout.fits&&layout.tap&&layout.rows);
      await page.locator('.arena-tier').first().getByRole('button',{name:'挑戦する'}).click();
      await page.locator('.battle-screen').waitFor({timeout:20000});
      await page.waitForFunction(()=>{const e=document.querySelector('.battle-enemy-sprite');return e?.complete&&e.naturalWidth===72;});
      const artSizes=await page.evaluate(async()=>{
        const {monsterSpriteUrl}=await import('/game/js/ui/enemy-sprite.js?v=champion-style-d-1');
        const sprites=await Promise.all(Array.from({length:12},(_,i)=>new Promise(resolve=>{
          const img=new Image();img.onload=()=>resolve(img.naturalWidth===72&&img.naturalHeight===72);
          img.onerror=()=>resolve(false);img.src=monsterSpriteUrl('champion_trial_v1_'+(i+1));
        })));
        await document.fonts.ready;
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const screen=document.querySelector('.battle-screen'),sprite=document.querySelector('.battle-enemy-sprite');
        // offsetWidth measures CSS layout, not transient strike/hit animation transforms.
        const normal=sprite.offsetWidth;
        // Exercise the exact same compact class the real responsive question layout uses.
        screen.classList.add('answering','answering-compact');
        const compact=sprite.offsetWidth;
        screen.classList.remove('answering','answering-compact');
        return {normal,compact,loaded:sprites.filter(Boolean).length};
      });
      assert.equal(artSizes.loaded,12,'all champion sprites must load');
      assert.deepEqual(artSizes,{normal:72,compact:45,loaded:12},'champion sprite layout dimensions at '+width+'px');
      await page.reload();await page.locator('.battle-screen').waitFor({timeout:20000});
      await page.evaluate(key=>{
        const saved=JSON.parse(localStorage.getItem(key));
        saved.run.battle.enemies.forEach(e=>{e.hp=0;});saved.run.battle.result='win';
        localStorage.setItem(key,JSON.stringify(saved));
      },key);
      await page.reload();await page.getByText(/制覇！ 初回報酬：/).waitFor({timeout:30000});
      assert.equal(await page.getByRole('tab',{name:'覇者への挑戦',exact:true}).getAttribute('aria-selected'),'true');
      const saved=await page.evaluate(key=>{const s=JSON.parse(localStorage.getItem(key));return {gold:s.game.gold,run:s.run,cleared:s.game.championArenaClears?.champion_arena_1};},key);
      assert.ok(saved.gold>gold&&saved.cleared===1&&saved.run===null);
      assert.equal(await page.locator('.arena-tier.is-cleared').count(),1);
      await page.reload();await page.getByRole('tab',{name:'覇者への挑戦',exact:true}).click();
      assert.equal(await page.locator('.arena-tier.is-cleared').count(),1);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,layout,jobRows:5,championRows:12,secretBeforeBattle:true,artSizes,artLoaded:true,resumed:true,settled:true,errors:errors.length}));
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error('Browser smoke failed:',e.message);process.exitCode=1;});
