const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const grassland = 'map1_grassland';

(async () => {
  const { buildGameData } = await import('../../js/gamedata.js');
  const { loadRaw } = await import('../monster-materials-v2/supply.mjs');
  const { createNewGame, defaultPartySpecs } = await import('../../js/game-state.js');
  const { MemoryStorage, readJson } = await import('../../tests/helpers.js');
  const { GameSession } = await import('../../js/save.js');
  const { SAVE_KEY, SAVE_V4_KEY } = await import('../../js/storage.js');
  const { buyGuildHabitat, guildHabitatInfo } = await import('../../js/guild-habitat.js');
  const { encounterMonsters } = await import('../../js/monster-knowledge.js');
  const { recordRecipeVictory } = await import('../../js/recipe-unlocks.js');
  const { startRun, startNextBattle } = await import('../../js/dungeon.js');
  const chrome = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const data = buildGameData({ ...loadRaw(), materialCraftRecipes: readJson('material_craft_recipes_v2.json'),
    recipeUnlocks: readJson('legacy/recipe_unlocks.json') });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? await chrome.executablePath(),
    args: chrome?.args ?? ['--no-sandbox'] });
  try {
    for (const width of [320, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 820 }, hasTouch: true, isMobile: true });
      await context.route(base + '/fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      const game = createNewGame(data, defaultPartySpecs(data));
      game.gold = 450;
      const keys = [SAVE_V4_KEY, SAVE_KEY];
      const snap = () => page.evaluate(keys => JSON.parse(keys.map(key => localStorage.getItem(key)).find(Boolean)), keys);
      async function restore(game, prepare = () => {}) {
        const storage = new MemoryStorage();
        const session = new GameSession({ storage });
        session.startNew(game);
        prepare(session);
        await page.goto(base + '/fixture');
        await page.evaluate(entries => {
          for (const [key, value] of entries) {
            if (value == null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          }
        }, keys.map(key => [key, storage.getItem(key)]));
      }

      const guild = base + '/game/index.html?facility=guild&tab=habitat';
      await restore(game);
      await page.goto(guild);
      const area = page.getByRole('region', { name: 'ダンジョン情報' });
      const dungeon = area.getByRole('group', { name: 'ダンジョン情報のダンジョン' });
      const list = area.getByRole('list', { name: '生息モンスター一覧' });
      const buy = area.getByRole('button', { name: 'ダンジョン情報を購入する（150 G）', exact: true });
      await buy.waitFor();
      assert.deepEqual(await dungeon.getByRole('button').allTextContents(), ['川沿いの草原未購入']);
      assert.equal(await area.locator('.habitat-summary').count(), 0);
      await buy.tap();
      await area.getByText('全3階', { exact: true }).waitFor();
      await area.getByText('討伐レシピ 0/16', { exact: true }).waitFor();
      const purchased = (await snap()).game;
      assert.equal(purchased.gold, 300);
      assert.deepEqual(purchased.habitatPurchases, [grassland]);
      const { slots } = guildHabitatInfo(data, purchased, grassland, 'spring');
      assert.equal(await list.getByText('？？？', { exact: true }).count(), slots.length);
      assert.equal(await list.getByText('レシピあり', { exact: true }).count(), 3);
      assert.equal(await list.getByRole('button').count(), 0);
      assert.equal(await list.locator('img').count(), 0);
      await page.reload();
      await area.getByText('討伐レシピ 0/16', { exact: true }).waitFor();
      assert.equal((await snap()).game.gold, 300);
      assert.equal(await buy.count(), 0);

      await restore(purchased, session => session.update(g => {
        g.worldJourney.seen.push('02');
        buyGuildHabitat(data, g, 'map1_well');
        encounterMonsters(g, [{ monsterId: 'slime' }]);
        recordRecipeVictory(data, g, [{ monsterId: 'slime', hp: 0 }]);
        g.day = 91;
      }));
      await page.goto(guild);
      await area.getByText('討伐レシピ 4/16', { exact: true }).waitFor();
      const slime = list.getByRole('button', { name: /スライム/ });
      assert.equal(await slime.getByText('レシピあり').count(), 0);
      await slime.tap();
      const detail = area.getByRole('region', { name: 'モンスター図鑑の詳細' });
      assert.match(await detail.innerText(), /未解放/);
      assert.match(await list.innerText(), /冬・対象季節(?!外)/);
      await dungeon.locator('[data-dungeon-id=map1_well]').tap();
      await area.getByText('討伐レシピ 4/9', { exact: true }).waitFor();
      await slime.waitFor();
      assert.doesNotMatch(await list.innerText(), /ボス|賞金首|階層/);
      assert.equal((await snap()).game.gold, 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

      const expedition = base + '/game/dungeon.html';
      const start = session => {
        startRun(data, session, { dungeonId: grassland, stoneId: '00', seed: 2 });
        startNextBattle(data, session);
      };
      await restore(game, start);
      await page.goto(expedition);
      const battle = page.locator('.battle-location');
      await battle.getByRole('heading', { name: '川沿いの草原' }).waitFor();
      assert.equal(await battle.locator('.battle-floor').count(), 0);

      await restore(purchased, start);
      await page.goto(expedition);
      await battle.getByText('1 / 3階', { exact: true }).waitFor();
      await page.reload();
      await battle.getByText('1 / 3階', { exact: true }).waitFor();

      await restore(purchased, session => {
        start(session);
        session.updateRun(run => {
          for (const enemy of run.battle.enemies) enemy.hp = 0;
          run.battle.result = 'win';
        });
      });
      await page.goto(expedition);
      await page.locator('.victory-header').getByText(/2 \/ 3階/).waitFor();
      await page.getByRole('button', { name: '道具を使う', exact: true }).tap();
      await page.getByRole('heading', { name: /道具を使う.*2 \/ 3階/ }).waitFor();
      await page.getByRole('button', { name: 'もどる', exact: true }).tap();
      await page.getByRole('button', { name: '先へ進む', exact: true }).tap();
      await battle.getByText('2 / 3階', { exact: true }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(pageErrors, []);
      console.log(`${width}px: 購入・再読込・討伐レシピ・遠征中の階数表示を確認`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

