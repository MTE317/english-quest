// 検証サーバーのみで新仕様を有効化し、既存セーブや本番を変更せず確認する。
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL || 'http://127.0.0.1:8769';
const activeBalance = balance => ({ ...balance, loot_refresh:{ ...balance.loot_refresh, active:true } });
(async()=>{
  const { buildGameData } = await import('../../js/gamedata.js');
  const { loadRaw } = await import('../monster-materials-v2/supply.mjs');
  const { readJson, MemoryStorage } = await import('../../tests/helpers.js');
  const { createNewGame, defaultPartySpecs } = await import('../../js/game-state.js');
  const { GameSession } = await import('../../js/save.js');
  const { SAVE_V4_KEY,SAVE_KEY } = await import('../../js/storage.js');
  const data = buildGameData({ ...loadRaw(), balance:activeBalance(readJson('balance.json')),
    materialCraftRecipes:readJson('material_craft_recipes_v2.json'), recipeUnlocks:readJson('legacy/recipe_unlocks.json') });
  const keys = [SAVE_V4_KEY,SAVE_KEY];
  const mod = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await mod.executablePath(),args:mod?.args??['--no-sandbox']});
  try {
    for (const width of [320,390]) {
      const ctx = await browser.newContext({ viewport:{width,height:820},hasTouch:true,isMobile:true });
      await ctx.route('**/data/balance.json*',r=>r.fulfill({json:activeBalance(readJson('balance.json'))}));
      await ctx.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
      const storage = new MemoryStorage();
      const session = new GameSession({storage});
      session.startNew(createNewGame(data,defaultPartySpecs(data)));
      session.update(game=>{ game.storage.materials.mana_star_1=10; });
      const p = await ctx.newPage();
      p.setDefaultTimeout(12000);
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(base+'/fixture');
      await p.evaluate(entries=>entries.forEach(([k,v])=>localStorage.setItem(k,v)),
        keys.flatMap(k=>storage.getItem(k)?[[k,storage.getItem(k)]]:[]));
      await p.goto(base+'/game/index.html?facility=items');
      await p.getByRole('button',{name:'調合台',exact:true}).tap();
      await p.locator('.brew-kind select').selectOption('incense');
      const sword = p.locator('[data-workshop-item="rc_drop_incense_sword_1"]');
      await sword.tap();
      await p.getByRole('button',{name:'調合する',exact:true}).tap();
      await p.getByText('剣の探索香 ★1を 1 個作った。').waitFor();
      await p.goto(base+'/game/dungeon.html');
      const select = p.getByLabel(/^探索香（/);
      await select.selectOption('drop_incense_sword_1');
      await p.getByRole('button',{name:'出発する',exact:true}).first().tap();
      const active = p.getByText('使用中：剣の探索香 ★1',{exact:true});
      await active.waitFor();
      await p.reload();
      await active.waitFor();
      const save = await p.evaluate(keys=>JSON.parse(keys.map(key=>localStorage.getItem(key)).find(Boolean)),keys);
      assert.equal(save.run.dropIncense.id,'drop_incense_sword_1');
      assert.equal(save.game.items.drop_incense_sword_1,undefined);
      assert.equal(save.game.storage.materials.mana_star_1,undefined);
      assert.deepEqual(errors,[]);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await ctx.close();
      console.log(`${width}px: 調合・出発・戦闘表示・再読込`);
    }
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
