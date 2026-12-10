const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL||'http://127.0.0.1:8837';
(async()=>{
  const {loadLiveData}=await import('../difficulty-design/live-data.mjs');
  const {mint}=await import('./audit.mjs');
  const {GameSession}=await import('../../js/save.js');
  const {MemoryStorage}=await import('../../tests/helpers.js');
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {SAVE_KEY,SAVE_V4_KEY}=await import('../../js/storage.js');
  const data=await loadLiveData(),storage=new MemoryStorage(),s=new GameSession({storage});
  const game=createNewGame(data,defaultPartySpecs(data));
  game.gold=1e6;
  game.storage.materials.enchant_powder=200;
  const mintOwned=(id,star,v)=>{const item=mint(data,id,star,v,'origin');item.uid=game.nextUid++;game.storage.gear.push(item);return item;};
  const before=mintOwned('craft_resist_status_res_silence',1,1);
  const after=mintOwned('craft_resist_status_res_silence',1,2);
  const fresh=mintOwned('eqplan_s7_bastion',7,2);
  s.startNew(game);
  const entries=[SAVE_KEY,SAVE_V4_KEY].filter(k=>storage.getItem(k)).map(k=>[k,storage.getItem(k)]);
  const sp=require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await sp.executablePath(),headless:true,args:sp.args});
  try {
    for(const width of [320,390]) {
      const context=await browser.newContext({viewport:{width,height:800},hasTouch:true,isMobile:true});
      await context.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(base+'/fixture');
      await page.evaluate(pairs=>pairs.forEach(([k,v])=>localStorage.setItem(k,v)),entries);
      await page.goto(base+'/game/index.html?facility=workshop&gear='+after.uid);
      const choose=page.locator('[data-workshop-item="'+after.uid+'"]');
      await choose.waitFor({timeout:20000});
      assert.match(await choose.innerText(),/薬師の匂い袋・沈黙/);
      assert.doesNotMatch(await page.locator('[data-workshop-item="'+before.uid+'"]').innerText(),/・沈黙/);
      await choose.tap();
      const main=page.locator('main');
      assert.match(await main.innerText(),/沈黙/);
      await page.reload();
      assert.match(await choose.innerText(),/薬師の匂い袋・沈黙/);
      assert.match(await page.locator('[data-workshop-item="'+fresh.uid+'"]').innerText(),/星鉄の堅陣盾/);
      assert.deepEqual(errors,[]);
      console.log(width+'px: 旧名・新名・新盾・再読込');
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
