const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8773';
(async()=>{
  const [{loadData},{createNewGame,defaultPartySpecs},{GameSession},{MemoryStorage}] = await Promise.all([
    import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../js/save.js'),import('../../tests/helpers.js'),
  ]);
  const data=loadData({worldLayout:'map5'}), storage=new MemoryStorage(), session=new GameSession({storage});
  const game=createNewGame(data,defaultPartySpecs(data));
  game.worldJourney.seen.push('10','45');
  session.startNew(game);
  const key='englishQuest.save.v2', fixture=storage.getItem(key);
  const bundled = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH??await bundled.executablePath(), args:bundled?.args??['--no-sandbox'] });
  try{
    for(const width of [320,390]){
      const page=await browser.newPage({viewport:{width,height:844},hasTouch:true,isMobile:true});
      page.setDefaultTimeout(15000);
      const errors=[], failed=[], loaded=new Set();
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{
        const path=new URL(r.url()).pathname;
        if(r.status()>=400) failed.push([path,r.status()]);
        if(r.ok())loaded.add(path);
      });
      await page.goto(base+'/game/index.html');
      await page.getByRole('link',{name:'パーティーを作る',exact:true}).waitFor();
      await page.goto(base+'/game/debug.html');
      await page.locator('a[href="quiz.html"]').tap();
      await page.getByRole('heading',{name:'教材を選ぶ',exact:true}).waitFor();
      assert.ok(loaded.has('/data/learning/v1/words.csv'));
      assert.equal(await page.locator('.choice-list button').count(),7);
      await page.getByRole('button',{name:'10問に挑戦',exact:true}).tap();
      for(let n=1;n<=10;n++){
        await page.getByText(n+' / 10問',{exact:true}).waitFor();
        const answers=page.locator('.options button');
        assert.ok(await answers.count()>=2);
        await answers.first().tap();
        await page.getByRole('button',{name:n===10?'結果を見る':'次へ',exact:true}).tap();
      }
      await page.getByRole('heading',{name:'結果',exact:true}).waitFor();
      assert.equal(await page.locator('.result-list li').count(),10);
      await page.addInitScript(({key,fixture})=>{
        if(location.search!=='?facility=guild'||sessionStorage.getItem('audit-fixture'))return;
        localStorage.setItem(key,fixture);
        sessionStorage.setItem('audit-fixture','1');
      },{key,fixture});
      await page.goto(base+'/game/index.html?facility=guild');
      const tab=(name)=>page.getByRole('button',{name,exact:true});
      const g=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game,key);
      await tab('水門の遺跡').tap();
      assert.ok(await tab('ダンジョン情報を購入する（500 G）').isVisible());
      await tab('零号封印区').tap();
      assert.equal(await tab('白波の浜').count(),0,'未発見は表示しない');
      await tab('ダンジョン情報を購入する（2,500 G）').tap();
      const list=page.getByRole('list',{name:'生息モンスター一覧'});
      await list.waitFor();
      assert.ok((await list.getByText('？？？',{exact:true}).count())>1);
      assert.equal(await list.getByRole('button').count(),0,'未遭遇は詳細を開けない');
      assert.equal((await g()).gold,7500);
      await page.reload();
      await tab('零号封印区').tap();
      await list.waitFor();
      assert.equal(await tab('ダンジョン情報を購入する（2,500 G）').count(),0);
      assert.equal((await g()).gold,7500);
      assert.deepEqual(failed,[]);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,town:true,quizAnswered:10,learningV1:true,guildPurchaseAndReload:true,failedRequests:0}));
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
