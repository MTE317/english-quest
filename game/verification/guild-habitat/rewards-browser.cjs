const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
(async () => {
  const {loadLiveData} = await import('../difficulty-design/live-data.mjs');
  const {createNewGame,defaultPartySpecs} = await import('../../js/game-state.js');
  const {catalogMonsters} = await import('../../js/monster-catalog.js');
  const {GameSession} = await import('../../js/save.js');
  const {MemoryStorage} = await import('../../tests/helpers.js');
  const {SAVE_KEY} = await import('../../js/storage.js');
  const data=await loadLiveData(), id='map1_grassland', prefix='site:'+id+':', completeKey=prefix+'complete', refundKey=prefix+'refund';
  const makeGame=()=>createNewGame(data,defaultPartySpecs(data));
  const keys=[SAVE_KEY];
  const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try {
    for(const width of [320,390]){
      const context=await browser.newContext({viewport:{width,height:820},hasTouch:true,isMobile:true});
      const page=await context.newPage();page.setDefaultTimeout(20000);
      const errs=[];page.on('pageerror',e=>errs.push(e.message));
      const guild=base+'/game/index.html?facility=guild&tab=habitat';
      await context.route(base+'/fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
      const seed=async(g)=>{
        const storage=new MemoryStorage(),session=new GameSession({storage});
        assert.equal(session.startNew(g),true);
        await page.goto(base+'/fixture');
        await page.evaluate(entries=>{for(const [k,v]of entries)v==null?localStorage.removeItem(k):localStorage.setItem(k,v)},keys.map(k=>[k,storage.getItem(k)]));
        await page.goto(guild);
      };
      const snap=()=>page.evaluate(keys=>JSON.parse(keys.map(k=>localStorage.getItem(k)).find(Boolean)).game,keys);
      const g=makeGame();
      const initial=g.gold;
      await seed(g);
      const area=page.getByRole('region',{name:'ダンジョンの生息情報'});
      const buy=area.getByRole('button',{name:'生息情報を購入する（300 G）',exact:true});
      await buy.waitFor();
      await area.getByText(/全モンスター観測：300 G／全図鑑完成：購入額の3〜5倍/).waitFor();
      await buy.click();
      await area.getByRole('list',{name:'生息モンスター一覧'}).waitFor();
      let purchased=await snap();
      assert.equal(purchased.gold,initial-300);
      assert.equal(purchased.habitatPurchasePrices[id],300);
      // With all shared catalog records, the site is complete even with prior encounters.
      const ids=catalogMonsters(data).map(m=>m.id);
      purchased.catalog={...purchased.catalog,monsters:ids,defeats:Object.fromEntries(ids.map(i=>[i,5]))};
      await seed(purchased);
      const site=area.getByRole('region',{name:'ダンジョンの調査報酬'});
      await site.getByText('300 G',{exact:true}).waitFor();
      await site.getByText('900 G',{exact:true}).waitFor();
      assert.doesNotMatch(await site.innerText(),/調査費還元|調査還元/);
      await site.getByRole('button',{name:'全モンスター観測の報酬を受け取る'}).click();
      assert.equal((await snap()).gold,initial);
      await site.getByRole('button',{name:'全図鑑完成の報酬を受け取る'}).click();
      const received=await snap();
      assert.equal(received.gold,initial+900);
      assert.equal(received.storage.materials.rarity_crystal_epic,(purchased.storage.materials.rarity_crystal_epic??0)+6);
      assert.ok(received.habitatRewardClaims.includes(prefix+'observe-gold'));
      assert.ok(received.habitatRewardClaims.includes(prefix+'complete-gold'));
      await page.reload();
      await site.getByText('受取済',{exact:true}).first().waitFor();
      assert.equal(await site.getByRole('button',{name:/全モンスター観測|全図鑑完成/}).count(),0);
      assert.equal((await snap()).gold,initial+900);
      // Existing v5 purchase with previous material and half-price payouts.
      const legacy=structuredClone(purchased);delete legacy.habitatPurchasePrices;
      legacy.habitatRewardClaims=[prefix+'observe',completeKey,refundKey];
      legacy.gold+=150;
      await seed(legacy);
      await site.getByText('150 G',{exact:true}).waitFor();
      await site.getByRole('button',{name:'全モンスター観測（追加報酬）の報酬を受け取る'}).click();
      await site.getByRole('button',{name:'全図鑑完成（追加報酬）の報酬を受け取る'}).click();
      const restored=await snap();
      assert.equal(restored.gold,legacy.gold+150+900);
      assert.deepEqual(restored.storage.materials,legacy.storage.materials);
      await page.reload();
      await site.getByText('受取済',{exact:true}).first().waitFor();
      assert.equal(await site.getByRole('button',{name:/追加報酬/}).count(),0);
      assert.equal((await snap()).gold,legacy.gold+1050);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errs,[]);
      console.log(width+'px: 購入・観測と完成報酬・過去受取済みの差額のみ・再読込・横幅を確認');
      await context.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
