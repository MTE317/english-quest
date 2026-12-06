const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8782';
(async () => {
  const [{loadData},{createNewGame,defaultPartySpecs},{makeGear},{GameSession},{MemoryStorage}] = await Promise.all([
    import('../../../sim/balance.mjs'), import('../../js/game-state.js'), import('../../js/character.js'),
    import('../../js/save.js'), import('../../tests/helpers.js'),
  ]);
  const data = loadData({worldLayout:'map5'}), g = createNewGame(data,defaultPartySpecs(data));
  const sell = makeGear(g,'sword_t1');
  const salvage = makeGear(g,'sword_t1',{rarity:'artifact',affixes:{STR:3},affixOrigins:{STR:'common'}});
  g.storage.gear=[sell,salvage];
  g.storage.materials={ enhancement_stone_1:1, enchant_powder:5 };
  const key='englishQuest.save.v2', ms=new MemoryStorage(), session=new GameSession({storage:ms});
  session.startNew(g);
  const bundle = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH??await bundle.executablePath(), args:bundle?.args??['--no-sandbox'] });
  try {
    for(const width of [320,390]) {
      const page=await browser.newPage({viewport:{width,height:844},hasTouch:true,isMobile:true});
      page.setDefaultTimeout(12000);
      const errors=[], failed=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.status()>=400)failed.push([r.url(),r.status()]);});
      page.on('dialog',d=>d.accept());
      await page.addInitScript(({key,fixture})=>{
        if(!sessionStorage.getItem('r1-fixture')){
          localStorage.setItem(key,fixture);
          sessionStorage.setItem('r1-fixture','1');
        }
      },{key,fixture:ms.getItem(key)});
      const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game,key);
      const btn=name=>page.getByRole('button',{name,exact:typeof name==='string'});
      await page.goto(base+'/game/index.html?facility=items');
      await btn('売る').click();
      const bulk=page.locator('details').filter({has:page.getByText('まとめて売却',{exact:true})});
      await bulk.locator('summary').click();
      await bulk.getByRole('checkbox',{name:'★1',exact:true}).check();
      await bulk.getByRole('checkbox',{name:'コモン',exact:true}).check();
      await bulk.getByText(/合計 5 G/).waitFor();
      await btn('1個をまとめて売却').click();
      assert.equal((await saved()).gold,g.gold+5);
      assert.deepEqual((await saved()).storage.gear.map(x=>x.uid),[salvage.uid]);
      await page.goto(base+'/game/index.html?facility=workshop');
      await btn('装備強化・分解').click();
      await page.locator(`[data-workshop-item="${salvage.uid}"]`).click();
      await page.getByText(/\+1：40 G・成功率100%/).waitFor();
      await btn('強化する').click();
      assert.equal((await saved()).gold,g.gold+5-40);
      assert.equal((await saved()).storage.gear[0].enh,1);
      await page.reload();
      await btn('装備強化・分解').click();
      await page.locator(`[data-workshop-item="${salvage.uid}"]`).click();
      await page.getByText('② 数値だけ再抽選',{exact:true}).click();
      await btn(/の数値を引き直す$/).click();
      assert.equal((await saved()).gold,g.gold+5-40-40);
      assert.equal((await saved()).storage.materials.enchant_powder,undefined);
      await btn(/^分解する（.*強化石Iの欠片1個.*強化石IIの欠片2個/).click();
      await page.reload();
      const after=await saved();
      assert.deepEqual(after.storage.gear,[]);
      assert.deepEqual(after.storage.materials,{enhancement_stone_fragment_1:1,enhancement_stone_fragment_2:2,enchant_powder:1});
      assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
      console.log(JSON.stringify({width,bulkSaleG:5,upgradeG:40,rerollG:40,fragments:[1,2,0,0,0],reloaded:true,errors:0}));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
