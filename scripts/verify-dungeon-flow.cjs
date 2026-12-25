const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = process.env.RESULT_DIR || '/tmp/english-quest-dungeon-flow';
const base = 'http://english-quest.test';
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/tmp/chromium', headless: true, args: ['--no-sandbox'] });
  const results = [];
  try {
    for (const width of [390, 320, 1000]) {
      const context = await browser.newContext({ viewport: { width, height: 844 } });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        if (url.pathname === '/fixture') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body></body></html>' });
        const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'Not found' });
        const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.csv': 'text/csv', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };
        return route.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
      });
      async function fixture(mode) {
        await page.goto(base + '/fixture');
        return page.evaluate(async ({ mode, width }) => {
          const { loadGameData } = await import('/game/js/gamedata.js?v=comprehensive-audit-1');
          const { createNewGame, defaultPartySpecs } = await import('/game/js/game-state.js?v=individual-weapon-rules-1');
          const { GameSession } = await import('/game/js/save.js?v=study-journal-1');
          const flow = await import('/game/js/dungeon.js?v=dungeon-flow-1');
          const data = await loadGameData(), session = new GameSession();
          const game = createNewGame(data, defaultPartySpecs(data));
          Object.assign(game.items, { potion: 8, ether: 5, element_guard_g1: 3, reward_gold_g1: 2, search_g1: 2, status_guard_g1: 2 });
          game.worldJourney.stones.push('map_stone_2');
          if (mode === 'departure-visited') game.worldJourney.visited.push('08');
          if (mode === 'clear-win' && width === 320) delete game.items.return_feather;
          session.startNew(game);
          window.fixture = { data, session, flow };
          if (mode.startsWith('departure')) return;
          flow.startRun(data, session, { dungeonId: 'map1_grassland', stoneId: '00', seed: mode === 'bounty' ? 1980 : 48312, quizState: null });
          function win(final = false) {
            if (!session.run.battle) flow.startNextBattle(data, session);
            if (session.run.state === 'bounty_choice') flow.chooseWorldBounty(data, session, 'challenge', session.run.bountyEncounter.instanceId);
            session.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
            session.run.battle.result = 'win';
            if (final) { session.save(); return; }
            flow.afterBattle(data, session); flow.flushPendingLoot(data, session);
          }
          if (mode === 'bounty') {
            if (!session.run.bounty?.optional) throw Error('Bounty seed missing');
            while (session.run.floor < session.run.bounty.floor) win();
            flow.startNextBattle(data, session);
            return session.run.bountyEncounter.instanceId;
          }
          if (mode === 'clear-win') {
            while (session.run.floor < flow.runFloorCount(data, session.run)) win();
            win(true);
            return;
          }
          if (mode === 'victory') { win(true); return; }
          while (session.run.state === 'ready') win();
          if (mode === 'boss') {
            flow.travelWorldExit(data, session, 'left', session.run.worldVisit);
            while (session.run.state === 'ready' && !flow.isBossBattle(data,session.run)) win();
            if (!flow.isBossBattle(data, session.run)) throw Error('Expected upcoming boss fight');
          }
        }, { mode, width });
      }
      await fixture('departure');
      await page.goto(base + '/game/dungeon.html');
      const click = name => page.getByRole('button', { name, exact: true }).click();
      const snapshot = name => page.screenshot({ path: path.join(out, name + '-' + width + '.png') });
      const state = () => page.evaluate(async () => {
        const { GameSession } = await import('/game/js/save.js?v=study-journal-1');
        const { game, run } = new GameSession();
        return { items: game.items, last: game.worldJourney.lastDeparture, incense: run?.incense, reward: run?.alchemySlots?.combat };
      });
      const region = page.getByRole('combobox', { name: '冒険する地域' });
      await region.waitFor();
      await snapshot('map');
      assert.equal(await page.getByRole('button', { name: '出発する' }).count(), 0);
      await region.selectOption('map_stone_2');
      await page.getByRole('heading', { name: 'ヴェルデン地方', exact: true }).waitFor();
      await page.screenshot({ path: path.join(out, `departure-${width}.png`), fullPage: true });

      await fixture('departure-visited');
      await page.goto(base + '/game/dungeon.html');
      const destinations = page.getByRole('group', { name: '地域の入口' });
      const firstEntrance = destinations.getByRole('button', { name: /川沿いの草原/ });
      const discoveredEntrance = destinations.getByRole('button', { name: /古い街道/ });
      await discoveredEntrance.waitFor();
      assert.equal((await firstEntrance.boundingBox()).y, (await discoveredEntrance.boundingBox()).y);
      assert.equal(await page.getByRole('heading', { name: '到達ワープ' }).count(), 0);
      assert.equal(await page.getByText('町から冒険に出発する。', { exact: true }).count(), 0);
      assert.equal(await page.getByText('到達したダンジョンの入口へ、町から直接出発できる。', { exact: true }).count(), 0);
      await discoveredEntrance.click();
      await page.getByRole('heading', { name: '古い街道', exact: true }).waitFor();
      await click('行き先変更 ›');
      await firstEntrance.click();
      await click('設定する ›');
      await page.getByRole('button', { name: /財宝の香/ }).click();
      await click('枠2');
      await page.getByRole('button', { name: /属性結界の香/ }).click();
      await page.locator('label').filter({hasText:'耐性の対象'}).locator('select').selectOption('fire');
      await snapshot('incense');
      await click('設定を反映');
      assert.equal((await state()).items.element_guard_g1, 3);
      await snapshot('prep');
      await click('出発する');
      await page.locator('.battle-screen').waitFor();
      assert.equal(await page.locator('.battle-floor').count(), 0);
      const started = await state();
      assert.equal(started.items.element_guard_g1, 2);
      assert.equal(started.items.reward_gold_g1, 1);
      assert.equal(started.incense.combat2.battles, 3);
      assert.equal(started.reward.id, 'reward_gold_g1');
      assert.equal(started.last.dungeonId, 'map1_grassland');

      await fixture('clear-win');
      await page.goto(base + '/game/dungeon.html');
      const town = page.getByRole('button', { name: '町に帰る', exact: true });
      const exits = page.getByRole('group', { name: 'クリア後の行き先' });
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.save.v5')));
      await town.waitFor();
      await page.locator('.victory-header').waitFor();
      assert.equal(await exits.getByRole('button').count(), 3);
      assert.equal(await page.getByRole('button', { name: '無料帰還', exact: true }).count(), 0);
      const road = await exits.boundingBox(), home = await town.boundingBox();
      assert.ok(home.y >= road.y + road.height - 1 && home.y < road.y + road.height + 25);
      const clearRewards = await page.locator('.victory-rewards').boundingBox();
      const clearRecovery = await page.locator('.ex-recover').boundingBox();
      assert.ok(clearRewards.y + clearRewards.height <= clearRecovery.y + 1);
      assert.ok(home.y + home.height <= clearRewards.y + 1);
      assert.equal(await town.textContent(), '町に帰る');
      assert.ok(home.y + home.height <= (await page.locator('.victory-screen > section.ex-box').boundingBox()).y + 1);
      assert.ok(Math.abs(home.width - road.width) < 2);
      await snapshot('cleared');
      const before = await saved();
      assert.equal(before.game.items.return_feather ?? 0, width === 320 ? 0 : 1);
      await town.click();
      const returnDialog = page.getByRole('dialog', { name: '町に帰りますか？' });
      await returnDialog.getByRole('heading', { name: '持ち帰る戦利品' }).waitFor();
      assert.equal(await returnDialog.getByText(/羽を使わず/).count(), 0);
      assert.equal(await returnDialog.getByRole('button', { name: '無料で帰還', exact: true }).count(), 0);
      await returnDialog.getByRole('button', { name: '町へ戻る', exact: true }).waitFor();
      await click('探索に戻る');
      assert.deepEqual((await saved()).run, before.run);
      await page.reload();
      await town.waitFor();
      const resumedHome = await town.boundingBox();
      const resumedRecovery = await page.locator('.ex-recover').boundingBox();
      assert.ok(resumedHome.y + resumedHome.height <= resumedRecovery.y + 1);
      assert.equal(await town.textContent(), '町に帰る');
      await town.click();
      await returnDialog.getByRole('button', { name: '町へ戻る', exact: true }).click();
      await page.waitForURL(base + '/game/index.html');
      await page.getByRole('heading', { name: '冒険者の町' }).waitFor();
      assert.equal(await page.getByText('持ち帰った素材', { exact: true }).count(), 0);
      assert.equal(await page.getByRole('button', { name: '冒険先一覧へ', exact: true }).count(), 0);
      const returned = await saved();
      assert.ok(!returned.run);
      assert.equal(returned.game.items.return_feather ?? 0, before.game.items.return_feather ?? 0);
      assert.equal(returned.game.gold, before.game.gold);
      assert.deepEqual(returned.game.worldJourney.paths, before.game.worldJourney.paths);
      assert.equal(returned.game.cleared.map1_grassland, 1);
      for (const gear of before.run.backpack.gear)
        assert.equal(returned.game.storage.gear.filter(g => g.uid === gear.uid).length, 1);
      for (const [id, n] of Object.entries(before.run.backpack.materials))
        assert.equal(returned.game.storage.materials[id], (before.game.storage.materials[id] ?? 0) + n);

      await fixture('cleared');
      await page.goto(base + '/game/dungeon.html');
      await town.click();
      await click('探索に戻る');
      await page.locator('.journey-exits button').filter({ hasText: '直進' }).click();
      await page.getByText('「古い街道」を発見した。', { exact: true }).waitFor();
      assert.equal(await page.locator('.journey-exits').count(), 0);
      assert.equal(await town.count(), 0);
      assert.equal(await page.getByRole('button', { name: '見送る', exact: true }).count(), 0);
      await page.getByRole('button', { name: '道具を使う', exact: true }).click();
      await page.getByRole('button', { name: 'もどる', exact: true }).click();
      await click('道具を未使用');
      const stock = (await state()).items;
      await click('おまかせ回復');
      await page.getByText('おまかせ回復の結果', { exact: true }).waitFor();
      assert.deepEqual((await state()).items, stock);
      await page.reload();
      await page.getByRole('button', { name: '先へ進む', exact: true }).waitFor();
      assert.equal(await page.locator('.journey-exits').count(), 0);
      await page.screenshot({ path: path.join(out, `arrival-${width}.png`), fullPage: true });

      // Move the same run to the stone, preserving all travel state.
      await page.goto(base + '/fixture');
      await page.evaluate(async () => {
        const { loadGameData } = await import('/game/js/gamedata.js?v=comprehensive-audit-1');
        const { GameSession } = await import('/game/js/save.js?v=study-journal-1');
        const flow = await import('/game/js/dungeon.js?v=dungeon-flow-1');
        const data = await loadGameData(), session = new GameSession();
        while (session.run.state === 'ready') {
          flow.startNextBattle(data, session);
          if (session.run.state === 'bounty_choice') flow.chooseWorldBounty(data, session, 'challenge', session.run.bountyEncounter.instanceId);
          session.run.battle.enemies.forEach(e => { e.hp = 0; }); session.run.battle.result = 'win';
          flow.afterBattle(data, session); flow.flushPendingLoot(data, session);
        }
      });
      await page.goto(base + '/game/dungeon.html');
      await page.locator('.journey-exits button').filter({ hasText: '直進' }).click();
      await page.getByRole('button', { name: '先に進む', exact: true }).waitFor();
      assert.equal(await page.locator('.journey-exits').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'おまかせ回復', exact: true }).count(), 1);
      await page.reload();
      await page.getByRole('button', { name: '先に進む', exact: true }).waitFor();
      await page.screenshot({ path: path.join(out, `stone-${width}.png`), fullPage: true });

      await fixture('victory');
      await page.goto(base + '/game/dungeon.html');
      await page.locator('.victory-rewards').waitFor({ timeout: 30000 });
      assert.equal(await page.locator('.victory-header p').innerText(), '川沿いの草原');
      await snapshot('field');
      assert.match(await page.locator('.victory-screen > section.ex-box').textContent(), /EXP/);
      assert.equal(await page.getByRole('button', { name: '道具を未使用' }).getAttribute('aria-pressed'), 'true');
      const rewards = await page.locator('.victory-rewards').boundingBox();
      for (const name of ['道具を使う', 'おまかせ回復']) {
        const rect = await page.getByRole('button', { name, exact: true }).boundingBox();
        assert.ok(rewards.y + rewards.height <= rect.y + 1, name);
      }
      const partyStatus = page.locator('.victory-screen > section.ex-box');
      assert.ok((await page.locator('.victory-actions').first().boundingBox()).y < (await partyStatus.boundingBox()).y);
      assert.equal(await page.locator('.victory-screen > :nth-last-child(2)').evaluate(el => el.matches('section.ex-box')), true);
      await click('道具を使用');
      assert.equal(await page.getByRole('button', { name: '道具を使用', exact: true }).getAttribute('aria-pressed'), 'true');
      await click('道具を未使用');
      assert.ok((await page.getByRole('button', { name: '先へ進む' }).boundingBox()).y < 844);
      await page.locator('[aria-label="獲得装備一覧"] button').first().click();
      await page.getByRole('heading', { name: '装備条件・性能比較', exact: true }).waitFor();
      assert.equal(await page.locator('.victory-loot-group').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: path.join(out, `victory-${width}.png`), fullPage: true });

      await fixture('departure');
      const individualLoot = await page.evaluate(async () => {
        const { data, session } = window.fixture;
        const { createLootIcons } = await import('/game/js/ui/victory-view.js?v=dungeon-flow-1');
        const { makeGear } = await import('/game/js/character.js?v=individual-weapon-rules-1');
        const gear = [makeGear(session.game, 'sword_t1', { rarity: 'common', affixes: { STR: 2 } }),
          makeGear(session.game, 'sword_t1', { rarity: 'epic', affixes: { STR: 9 } })];
        const before = JSON.stringify(gear);
        const view = createLootIcons(data, { gear }, item => data.equipment.get(item.id).name, session.game);
        document.body.append(view);
        const buttons = [...view.querySelectorAll('button')];
        buttons[0].click();
        const epic = view.querySelector('.victory-loot-detail').textContent;
        buttons[1].click();
        const common = view.querySelector('.victory-loot-detail').textContent;
        return { rarities: buttons.map(b => b.dataset.rarity), epic, common, unchanged: JSON.stringify(gear) === before,
          selected: buttons.map(b => b.getAttribute('aria-pressed')) };
      });
      assert.deepEqual(individualLoot.rarities, ['epic', 'common']);
      assert.match(individualLoot.epic, /STR.*9/);
      assert.match(individualLoot.common, /STR.*2/);
      assert.ok(individualLoot.unchanged);
      assert.deepEqual(individualLoot.selected, ['false', 'true']);

      await fixture('boss');
      await page.goto(base + '/game/dungeon.html');
      const advance = page.getByRole('button', { name: '先へ進む', exact: true });
      await advance.waitFor();
      assert.equal(await page.getByRole('button', { name: /ボスに挑む/ }).count(), 0);
      assert.equal(await page.locator('.battle-screen').count(), 0);
      await advance.click();
      await page.locator('.battle-screen').waitFor();
      assert.equal(await page.evaluate(async () => {
        const { GameSession } = await import('/game/js/save.js?v=study-journal-1');
        return new GameSession().run.battle.enemies.some(enemy => enemy.monsterId === 'map1_well_keeper' && enemy.boss);
      }), true);

      await fixture('bounty');
      await page.goto(base + '/game/dungeon.html');
      await page.locator('.battle-screen').waitFor();
      assert.equal(await page.getByRole('button', { name: '挑戦する', exact: true }).count(), 0);
      assert.equal(await page.getByRole('button', { name: '見送って通常戦へ', exact: true }).count(), 0);
      // Simulate a completed escape and verify recovery remains available before retrying.
      await page.goto(base + '/fixture');
      await page.evaluate(async () => {
        const { loadGameData } = await import('/game/js/gamedata.js?v=comprehensive-audit-1');
        const { GameSession } = await import('/game/js/save.js?v=study-journal-1');
        const { afterBattle } = await import('/game/js/dungeon.js?v=dungeon-flow-1');
        const data = await loadGameData(), session = new GameSession();
        if (session.run.battle.encounterKind !== 'bounty') throw Error('Expected bounty fight');
        session.run.battle.result = 'fled'; afterBattle(data, session);
      });
      await page.goto(base + '/game/dungeon.html');
      await page.getByRole('button', { name: '道具を使う', exact: true }).waitFor();
      assert.equal(await page.locator('.battle-screen').count(), 0);
      await page.reload();
      await page.getByRole('button', { name: 'おまかせ回復', exact: true }).waitFor();
      assert.deepEqual(errors, []);
      results.push({ width, departure: 'pass', townReturn: 'pass', committedTravel: 'pass', stone: 'pass', victory: 'pass', bounty: 'pass', errors });
      await context.close();
    }
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
