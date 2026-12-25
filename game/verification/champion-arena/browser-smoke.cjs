// Browser integration smoke. Reports only layout/settlement booleans, never enemy details.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8769';
const key='englishQuest.save.v5';
(async()=>{
  const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try{
    for(const width of [320,390]){
      const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
      const errors=[];page.on('pageerror',()=>errors.push('JS error'));
      await page.goto(base+'/game/challenge.html');
      await page.getByText('先にパーティーを作ってください。',{exact:true}).waitFor({timeout:30000});
      const {gold}=await page.evaluate(async()=>{
        const [{loadGameData},{createNewGame,defaultPartySpecs},{GameSession},{loadLearningCatalog},{LearningStore}]=await Promise.all([
          import('/game/js/gamedata.js?v=champion-arena-1'),import('/game/js/game-state.js?v=current-battle-2'),import('/game/js/save.js?v=current-cleanup-1'),import('/game/js/learning-catalog.js?v=battle-vocabulary-examples-2'),import('/game/js/storage.js?v=adventure-learning-1')]);
        const data=await loadGameData(),g=createNewGame(data,defaultPartySpecs(data));
        const node=data.worldRoutes.nodes.find(n=>n.rank===1&&!n.pending&&n.fixedBattles?.[n.battles]?.boss);
        g.cleared[node.id]=1;
        const s=new GameSession();if(!s.startNew(g))throw Error('fixture write failed');
        const lex=(await loadLearningCatalog()).lexicon,store=new LearningStore();
        for(const word of lex.words.slice(0,20))store.set(word.id,{s:2,d:5,last:1,due:2,correct:4,wrong:0,streak:4,stage:'learned'});
        return {gold:g.gold};
      });
      await page.reload();await page.getByRole('tab',{name:'ジョブ解放',exact:true}).waitFor({timeout:30000});
      assert.equal(await page.locator('.arena-tier').count(),5);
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
      console.log(JSON.stringify({width,layout,jobRows:5,championRows:12,secretBeforeBattle:true,artLoaded:true,resumed:true,settled:true,errors:errors.length}));
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error('Browser smoke failed:',e.message.split('\n')[0]);process.exitCode=1;});
