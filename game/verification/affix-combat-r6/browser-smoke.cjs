const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8788';
(async()=>{
  const [{loadData},{createNewGame,defaultPartySpecs},{GameSession},{MemoryStorage,readJson}]=await Promise.all([
    import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../js/save.js'),import('../../tests/helpers.js')
  ]);
  const data=loadData({worldLayout:'map5'}), key='englishQuest.save.v2';
  const bundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await bundle.executablePath(),args:bundle?.args??['--no-sandbox']});
  try{
    for(const width of [320,390])for(const generation of [0,2]){
      const game=createNewGame(data,defaultPartySpecs(data));game.catalog={
        monsters:['wind_spirit','slime'],defeats:{wind_spirit:29,slime:30},
      };
      const mem=new MemoryStorage();new GameSession({storage:mem}).startNew(game);
      const original=mem.getItem(key),page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
      page.setDefaultTimeout(10000);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
      if(generation)await page.route('**/data/equipment_rules.json',route=>route.fulfill({
        contentType:'application/json',json:{...readJson('equipment_rules.json'),activeAffixGeneration:generation},
      }));
      await page.addInitScript(({key,original})=>{
        if(!sessionStorage.getItem('r6combat')){
          localStorage.setItem(key,original);sessionStorage.setItem('r6combat','1');
          localStorage.setItem('englishQuest.learning.v2','{"r6b":"unchanged"}');
        }
        if(sessionStorage.getItem('r6combatAdvance')){
          const raw=JSON.parse(localStorage.getItem(key));raw.game.catalog.defeats.wind_spirit=30;
          localStorage.setItem(key,JSON.stringify(raw));sessionStorage.removeItem('r6combatAdvance');
        }
      },{key,original});
      await page.goto(base+'/game/index.html?facility=catalog');
      const panel=page.getByRole('region',{name:'モンスターの詳細'});
      const filter=page.getByLabel('判明した素材の変換先で絞る');
      const sylph=()=>page.getByRole('button',{name:/^シルフ・討伐/});
      await sylph().click();
      assert.equal(await panel.getByText(/風の結晶 →/).count(),0);
      const target=generation?'essence_spirit_1':'essence_wind_1';
      assert.equal(await filter.locator(`option[value="${target}"]`).count(),0);
      await page.evaluate(()=>sessionStorage.setItem('r6combatAdvance','1'));
      await page.reload();await sylph().click();
      const expected=generation?'精霊':'風';
      await panel.getByText(`風の結晶 → ${expected}のエッセンス（5個で1個）`,{exact:true}).waitFor();
      await filter.selectOption(target);
      await sylph().waitFor();
      assert.equal(await page.getByRole('button',{name:/^スライム・討伐/}).count(),0);
      await filter.selectOption('');
      await page.getByRole('button',{name:/^スライム・討伐/}).waitFor();
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),'{"r6b":"unchanged"}');
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,generation,lockedNotLeaked:true,shownWhenRevealed:true,filterConfirmed:true,errors}));
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
