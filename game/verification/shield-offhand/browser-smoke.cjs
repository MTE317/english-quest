const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8774';
(async()=>{
  const [{loadData},{createNewGame,defaultPartySpecs},{GameSession},{MemoryStorage}]=await Promise.all([
    import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../js/save.js'),import('../../tests/helpers.js'),
  ]);
  const data=loadData({worldLayout:'map5'}), storage=new MemoryStorage(), s=new GameSession({storage});
  const game=createNewGame(data,defaultPartySpecs(data));
  game.storage.materials={essence_life_1:4,map3_coral_shelka_core:3};
  game.facilities.workshop=3;
  s.startNew(game);
  const key='englishQuest.save.v2', fixture=storage.getItem(key);
  const bundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await bundle.executablePath(),args:bundle?.args??['--no-sandbox']});
  try{
    for(const width of [320,390]){
      const page=await browser.newPage({viewport:{width,height:844},hasTouch:true,isMobile:true});
      page.setDefaultTimeout(12000);
      const errors=[], failed=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.status()>=400)failed.push([new URL(r.url()).pathname,r.status()]);});
      await page.addInitScript(({key,fixture})=>{
        if(sessionStorage.getItem('shield-fixture'))return;
        localStorage.setItem(key,fixture);
        sessionStorage.setItem('shield-fixture','1');
      },{key,fixture});
      const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game,key);
      const button=name=>page.getByRole('button',{name,exact:true});
      await page.goto(base+'/game/index.html?facility=workshop');
      await page.getByLabel('装備種別').selectOption('shield');
      await page.locator('[data-workshop-item="cr_shield_coral"]').tap();
      await page.getByText('固定相性：水ダメージ−20% ／ 雷ダメージ＋15%',{exact:true}).waitFor();
      await button('制作する').tap();
      const gear=(await saved()).storage.gear.find(g=>g.id==='cr_shield_coral');
      assert.ok(gear);
      assert.equal((await saved()).storage.materials.map3_coral_shelka_core,undefined);
      await button('装備強化・分解').tap();
      await page.locator(`[data-workshop-item="${gear.uid}"]`).tap();
      await page.getByText('固定相性：水ダメージ−20% ／ 雷ダメージ＋15%',{exact:true}).waitFor();
      await page.goto(base+'/game/party.html');
      await page.locator('.roster-card').first().tap();
      await button('装備').tap();
      await page.getByRole('button',{name:/サブ装備/}).first().tap();
      await page.getByRole('button',{name:/潮紋の小盾.*比較する/}).tap();
      await page.getByText('固定相性：水ダメージ−20% ／ 雷ダメージ＋15%',{exact:true}).waitFor();
      await button('この装備に替える').tap();
      assert.equal((await saved()).party[0].equip.offhand.uid,gear.uid);
      await page.reload();
      await page.locator('.roster-card').first().tap();
      await button('装備').tap();
      await page.getByRole('button',{name:/サブ装備/}).first().tap();
      await page.getByText('固定相性：水ダメージ−20% ／ 雷ダメージ＋15%',{exact:true}).waitFor();
      await button('外して所持品へ').tap();
      const after=await saved();
      assert.equal(after.party[0].equip.offhand,null);
      assert.equal(after.storage.gear.filter(x=>x.uid===gear.uid).length,1);
      assert.deepEqual(failed,[]);assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,craft:true,compare:true,equip:true,reload:true,unequip:true,failedRequests:failed.length}));
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
