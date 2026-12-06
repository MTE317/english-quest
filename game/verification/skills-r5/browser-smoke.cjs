const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8786';
(async () => {
  const [{ loadData }, { createNewGame, defaultPartySpecs }, { GameSession }, { MemoryStorage, readJson }] = await Promise.all([
    import('../../../sim/balance.mjs'), import('../../js/game-state.js'), import('../../js/save.js'), import('../../tests/helpers.js'),
  ]);
  const data = loadData({ worldLayout:'map5' });
  const config = readJson('combat_rules.json');
  const specs = defaultPartySpecs(data); specs[0].job='sage';
  const game = createNewGame(data,specs), member=game.party[0];
  member.learned.push('sage_A06'); member.skillLevels = {sage_A06:2}; member.ap=100;
  member.loadout.actions.push('sage_A06');
  const mem = new MemoryStorage(), key='englishQuest.save.v2';
  new GameSession({storage:mem}).startNew(game);
  const original=mem.getItem(key);
  const bundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await bundle.executablePath(),args:bundle?.args??['--no-sandbox']});
  try {
    for (const width of [320,390]) for(const generation of [0,1]) {
      const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
      page.setDefaultTimeout(10000);
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      page.on('response',response=>{if(response.status()>=400)errors.push(response.url());});
      if(generation)await page.route('**/data/combat_rules.json',route=>route.fulfill({
        contentType:'application/json',json:{...config,activeGeneration:1},
      }));
      await page.addInitScript(({key,original})=>{
        if(!sessionStorage.getItem('r5-fixture')) {
          localStorage.setItem(key,original);
          localStorage.setItem('englishQuest.learning.v2','{"r5":"unchanged"}');
          sessionStorage.setItem('r5-fixture','yes');
        }
      },{key,original});
      async function showRest(){
        await page.locator('.roster-card').first().click();
        const category=page.locator('details.skill-category').filter({has:page.locator('button[aria-label^="魔力整流"]')});
        if (!(await category.getAttribute('open') === '')) await category.locator('summary').click();
        await page.getByRole('button',{name:/^魔力整流/}).click();
      }
      const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game.party[0],key);
      const detail=page.getByRole('region',{name:'選んだスキル'});
      await page.goto(base+'/game/party.html');await showRest();
      await detail.getByRole('heading',{name:'魔力整流 Lv2'}).waitFor();
      if(generation){
        await detail.getByText(/正解時に最大MPの8%を回復/).waitFor();
        await detail.getByText(/次のLv: MP 0・MP消費なし。正解時に最大MPの10%/).waitFor();
      }else{
        assert.equal(await detail.getByText(/正解時に最大MPの8%を回復/).count(),0);
        await detail.getByText(/次のLv: MP 3/).waitFor();
      }
      const before=await saved();
      await detail.getByRole('button',{name:/Lv3へ強化/}).click();
      await detail.getByRole('heading',{name:'魔力整流 Lv3'}).waitFor();
      const after=await saved();
      assert.equal(after.skillLevels.sage_A06,3);
      assert.equal(after.ap,before.ap-20);
      if(generation)await detail.getByText(/正解時に最大MPの10%を回復/).waitFor();
      await page.reload(); await showRest();
      await detail.getByRole('heading',{name:'魔力整流 Lv3'}).waitFor();
      assert.deepEqual(await saved(),after);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),'{"r5":"unchanged"}');
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,generation,nextLevelPreview:true,upgradedOnce:true,learnedHistoryKept:true,errors}));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
