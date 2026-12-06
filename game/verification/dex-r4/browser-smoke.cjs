const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8785';
(async () => {
  const [{ loadData }, { createNewGame, defaultPartySpecs }, { makeGear }, { GameSession }, { MemoryStorage, readJson }] = await Promise.all([
    import('../../../sim/balance.mjs'), import('../../js/game-state.js'), import('../../js/character.js'),
    import('../../js/save.js'), import('../../tests/helpers.js'),
  ]);
  const data = loadData({ worldLayout: 'map5' });
  const config = readJson('combat_rules.json');
  const g = createNewGame(data, defaultPartySpecs(data));
  g.party[0].equip.weapon = makeGear(g, 'bow_t1');
  g.storage.gear = [makeGear(g, 'bow_t1', { enchants: [] })];
  g.storage.gear[0].affixes = { DEX: 12 };
  const mem = new MemoryStorage(), key = 'englishQuest.save.v2';
  new GameSession({ storage: mem }).startNew(g);
  const original = mem.getItem(key);
  const bundle = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? await bundle.executablePath(), args: bundle?.args ?? ['--no-sandbox'],
  });
  try {
    for (const width of [320, 390]) for (const generation of [0, 1]) {
      const page = await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
      if (generation) await page.route('**/data/combat_rules.json', route => route.fulfill({
        contentType:'application/json', json:{...config, activeGeneration:1},
      }));
      await page.addInitScript(({key, original}) => {
        if (!sessionStorage.getItem('r4-fixture')) {
          localStorage.setItem(key, original);
          localStorage.setItem('englishQuest.learning.v2', '{"check":"unchanged"}');
          sessionStorage.setItem('r4-fixture','1');
        }
      }, {key, original});
      const current = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)).game, key);
      const enter = async () => {
        await page.locator('.roster-card').first().click();
        await page.getByRole('button', {name:'能力',exact:true}).click();
      };
      await page.goto(base+'/game/party.html');
      await enter();
      assert.equal(await page.getByRole('rowheader',{name:'DEX',exact:true}).count(), generation);
      assert.equal(await page.getByRole('rowheader',{name:'通常攻撃基礎',exact:true}).count(), generation);
      if (generation) {
        await page.getByText('能力適性',{exact:true}).click();
        await page.getByRole('img',{name:/能力適性.*DEX/}).waitFor();
      }
      const before = await current();
      assert.equal(before.party[0].combatRulesGeneration ?? 0, generation);
      assert.equal(before.party[0].equip.weapon.uid, g.party[0].equip.weapon.uid);
      await page.getByRole('button',{name:'装備',exact:true}).click();
      await page.locator('.equipment-slots li button').first().click();
      await page.locator('.equipment-items .shop-slot').first().click();
      const comparison = page.getByRole('region',{name:'装備の比較'});
      if (generation) await comparison.getByText(/通常攻撃基礎.*→/).waitFor();
      assert.equal((await current()).party[0].equip.weapon.uid,g.party[0].equip.weapon.uid);
      if (generation) {
        await comparison.getByRole('button',{name:'この装備に替える'}).click();
        assert.equal((await current()).party[0].equip.weapon.uid,g.storage.gear[0].uid);
        assert.equal(await page.evaluate(k=>localStorage.getItem(k+'.beforeCombatGeneration'),key),original);
      }
      const committed = await current();
      await page.reload();
      await enter();
      assert.equal(await page.getByRole('rowheader',{name:'DEX',exact:true}).count(), generation);
      assert.deepEqual(await current(), committed);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),'{"check":"unchanged"}');
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,generation,preview:true,persisted:generation===1,learnedHistoryKept:true,errors}));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
