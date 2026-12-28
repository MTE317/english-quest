// Start a static server at repository root, then run:
// BASE_URL=http://127.0.0.1:8895/game/ node game/verification/affix-transfer/browser.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const { loadLiveData } = await import('../difficulty-design/live-data.mjs');
  const { createNewGame, defaultPartySpecs } = await import('../../js/game-state.js');
  const { dropRefreshPool, rollDropRefreshGearSet } = await import('../../js/drop-refresh.js');
  const { gearDef } = await import('../../js/character.js');
  const { commonAffixV2Candidates, affixV2CommonBasis, affixV2Sample } = await import('../../js/affix-rulebook-v2.js');
  const { GameSession } = await import('../../js/save.js');
  const { MemoryStorage } = await import('../../tests/helpers.js');
  const { TRANSFER_CRYSTAL_ID } = await import('../../js/rarity-items.js');
  const { affixTransferQuote } = await import('../legacy-adventure-v3/workshop.js');
  const data = await loadLiveData(), game = createNewGame(data,defaultPartySpecs(data));
  game.gold = 20000;
  game.storage.gear = [];
  game.storage.materials[TRANSFER_CRYSTAL_ID] = 2;
  function blade(star, pos) {
    const leaf = dropRefreshPool(data, star, 0).find(x=>x.category==='weapon' && x.kind==='sword');
    const seq = [0,0,0,.5];
    const item = rollDropRefreshGearSet(data,game,{monsterId:'slime'},star,()=>seq.shift()??.5,x=>Number(x===leaf),true)[0];
    const def = gearDef(data,item), row = commonAffixV2Candidates(data,def).find(x=>x.id==='HP');
    item.affixes = {HP:affixV2Sample(affixV2CommonBasis(data,def,row,'common'),()=>pos,1)};
    item.affixOrigins = {HP:'common'};
    item.affixPositions = {HP:pos};
    game.storage.gear.push(item);
    return item;
  }
  const source = blade(1,.997), target = blade(5,.1);
  const quote = affixTransferQuote(data,game,source.uid,'HP',target.uid,'HP');
  assert.ok(!quote.reason);
  const sess = new GameSession({storage:new MemoryStorage()});
  sess.startNew(game);
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM??'/usr/bin/chromium',args:['--no-sandbox']});
  const errors = [];
  try {
    const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    await context.addInitScript(state=>{
      if(!localStorage.getItem('englishQuest.save.v2'))localStorage.setItem('englishQuest.save.v2',JSON.stringify(state));
    },sess.state);
    const page = await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    let confirm = false, message = '';
    page.on('dialog',dialog=>{ message=dialog.message(); return confirm?dialog.accept():dialog.dismiss(); });
    const base = process.env.BASE_URL??'http://127.0.0.1:8895/game/';
    const read = () => page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v2')).game);
    await page.goto(base+'index.html?facility=workshop');
    await page.locator('[data-workshop-tab="enchant"]').click();
    await page.locator(`[data-workshop-item="${source.uid}"]`).click();
    await page.getByText('⑤ エンチャント移植',{exact:true}).click();
    const button = page.getByRole('button',{name:'移植する',exact:true});
    assert.ok(await button.isDisabled());
    await page.getByLabel('移植するエンチャント',{exact:true}).selectOption('HP');
    await page.getByLabel('移植先の装備',{exact:true}).selectOption(String(target.uid));
    await page.getByLabel('上書きするエンチャント',{exact:true}).selectOption('HP');
    assert.ok(await button.isEnabled());
    assert.ok(await page.getByText(/品質維持/).isVisible());
    const panel=page.locator('details').filter({has:page.getByText('⑤ エンチャント移植',{exact:true})});
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+2),'mobile panel overflow');
    if(process.env.SCREENSHOT)await panel.screenshot({path:process.env.SCREENSHOT});
    const before = await read();
    await button.click();assert.match(message,/消滅/);assert.deepEqual(await read(),before);
    confirm = true;
    await button.click();
    await page.waitForFunction(uid=>!JSON.parse(localStorage.getItem('englishQuest.save.v2')).game.storage.gear.some(g=>g.uid===uid),source.uid);
    const after=await read(), moved=after.storage.gear.find(g=>g.uid===target.uid);
    assert.equal(after.gold,before.gold-10000);
    assert.equal(after.storage.materials[TRANSFER_CRYSTAL_ID],1);
    assert.equal(moved.affixPositions.HP,.997);assert.equal(moved.affixes.HP,quote.value);
    await page.reload();await page.locator('[data-workshop-tab="enchant"]').click();
    assert.deepEqual((await read()).storage,after.storage);
    assert.deepEqual(errors,[]);
    console.log('390px実ブラウザ：移植選択・プレビュー・横幅・取消・実行・保存再読込成功');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
