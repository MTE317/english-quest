const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8789';
const v3Commit = 'a4833cc715bcc129e614bac3d8d48a06734e4fdc';
const key = 'englishQuest.save.v2';
const liveKey = 'englishQuest.save.v4';
const learnKey = 'englishQuest.learning.v2';
const checkpoint = key + '.beforeV4';

(async () => {
  const [{ loadData }, { createNewGame, defaultPartySpecs }, { makeGear }, { readJson }] =
    await Promise.all([import('../../../sim/balance.mjs'), import('../../js/game-state.js'),
      import('../../js/character.js'), import('../../tests/helpers.js')]);
  const oldSource = execFileSync('git', ['show', v3Commit + ':game/js/save.js'], { encoding: 'utf8' });
  const data = loadData({ worldLayout: 'map5', rules:'legacy' });
  const g = createNewGame(data, defaultPartySpecs(data));
  g.storage.gear = Array.from({ length: 10000 }, (_, i) => makeGear(g, ['sword_t1', 'shield_t1', 'spear_t1'][i % 3], {
    rarity: i % 5 ? 'common' : 'artifact', enh: i % 11,
    affixes: i % 5 ? { STR: (i % 7) + 2 } : { STR: 7, HP: 15, MP: 6, SPD: 3 },
    affixOrigins: i % 5 ? { STR: 'common' } : { STR: 'common', HP: 'common', MP: 'unique', SPD: 'common' },
  }));
  g.party[0].equipmentLocks = { weapon: true };
  const study = JSON.stringify({ v: 2, words: Object.fromEntries(Array.from({ length: 1500 },
    (_, i) => ['word_' + i, [2.45, 5, 19500000, 19900000, 11, 4, 6, 20, 2]])) });
  const fixture = JSON.stringify({ version: 3, savedAt: 3, game: g, run: null });
  const priorBackup = JSON.stringify({ ...JSON.parse(fixture), savedAt: 2 });
  const bundle = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? await bundle.executablePath(),
    args: bundle?.args ?? ['--no-sandbox'] });
  try {
    for (const width of [320,390]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/game/js/save-v3-audit.js', route => route.fulfill({ contentType: 'text/javascript', body: oldSource }));
      await page.route('**/data/equipment_rules.json', route => route.fulfill({ contentType: 'application/json',
        json: { ...readJson('equipment_rules.json'), activeHandsGeneration: 1, activeAffixGeneration: 2 } }));
      await page.route('**/data/combat_rules.json', route => route.fulfill({ contentType: 'application/json',
        json: { ...readJson('combat_rules.json'), activeGeneration: 1 } }));
      await page.addInitScript(({ key, learnKey, fixture, study, checkpoint, priorBackup }) => {
        if (!sessionStorage.cutover) {
          localStorage.setItem(key, fixture);
          localStorage.setItem(learnKey, study);
          localStorage.setItem(key + '.beforeEquipmentGeneration', priorBackup);
          sessionStorage.cutover = '1';
        }
        const write = Storage.prototype.setItem;
        window.backupWrites = 0;
        Storage.prototype.setItem = function (k,v) {
          if (k === sessionStorage.failCutover) throw new DOMException('simulated storage write failure', 'QuotaExceededError');
          if (k === checkpoint) window.backupWrites++;
          return write.call(this,k,v);
        };
      }, { key, learnKey, fixture, study, checkpoint, priorBackup });
      await page.goto(base + '/game/index.html?facility=workshop');
      await page.getByRole('button', {name:'装備強化・分解', exact:true}).waitFor({timeout:6000}).catch(async e => { throw Error((await page.locator('body').innerText()).slice(-2000),{cause:e}); });
      const result = await page.evaluate(async ({ key, liveKey, learnKey, checkpoint, study }) => {
        const { GameSession } = await import('/game/js/save.js?v=save-snapshot-r8-1');
        const { GameSession: OldSession, SAVE_VERSION: oldVersion } = await import('/game/js/save-v3-audit.js');
        const { loadGameData } = await import('/game/js/gamedata.js?v=comprehensive-audit-1');
        const { normalizeGame } = await import('/game/js/game-state.js?v=individual-weapon-rules-1');
        const data = await loadGameData();
        const original = localStorage.getItem(checkpoint), migrated = localStorage.getItem(liveKey);
        const initial = new GameSession();
        if (initial.state.version !== 4 || JSON.parse(original).version !== 3) throw Error('expected town cutover');
        const stale = new OldSession();
        if (stale.loadStatus !== 'newer' || oldVersion !== 3 || stale.save() !== false) throw Error('v3 overwrote');
        // Native browser quota is in force throughout. Only individual failure
        // points are simulated; real writes go through the browser Storage API.
        localStorage.removeItem(liveKey);
        localStorage.setItem(key, original);
        localStorage.removeItem(checkpoint);
        window.backupWrites = 0;
        const town = new GameSession();
        town.beginTest = () => town.transactTown(game => { normalizeGame(data, game); game.gold -= 7; });
        for (const k of [checkpoint,liveKey]) {
          sessionStorage.failCutover = k;
          let refused = false;
          try { town.beginTest(); } catch { refused = true; }
          if (!refused || localStorage.getItem(key) !== original || localStorage.getItem(liveKey) !== null || town.state.version !== 3) throw Error('failed write changed live');
          if ((k === liveKey) !== (localStorage.getItem(checkpoint) === original)) throw Error('checkpoint invariant');
        }
        sessionStorage.removeItem('failCutover');
        town.beginTest();
        if (window.backupWrites !== 1 || town.game.gold !== initial.game.gold - 7) throw Error('retry duplicated changes');
        if (localStorage.getItem(learnKey) !== study || JSON.parse(localStorage.getItem(key + '.beforeEquipmentGeneration')).savedAt !== 2)
          throw Error('history or earlier backup replaced');
        const persisted = new GameSession();
        const townRaw = localStorage.getItem(liveKey);
        // Fill to just below the real browser quota, including when v4's
        // warehouse snapshot is packed and its marginal increase is small.
        let low=0,high=5*1024*1024;
        while(high-low>512){
          const mid=(low+high)>>>1;
          try {localStorage.setItem('cutover-padding','a'.repeat(mid));low=mid;}
          catch(e){if(e.name!=='QuotaExceededError')throw e;high=mid;}
        }
        let nativeQuotaRefused = false;
        try { persisted.enterDungeon({ dungeonId: 'quota-test', worldVersion: 2 }, (_, g) => { g.gold -= 100; }); }
        catch (error) { nativeQuotaRefused = error.message.includes('出発を取り消しました'); }
        if (!nativeQuotaRefused || persisted.run || persisted.game.gold !== town.game.gold || localStorage.getItem(liveKey) !== townRaw)
          throw Error('real quota did not safely refuse an oversized expedition');
        localStorage.removeItem('cutover-padding');
        const oldGear = JSON.parse(original).game.storage.gear;
        if (JSON.stringify(persisted.game.storage.gear) !== JSON.stringify(oldGear)) throw Error('gear changed');
        // Check real quota during the largest normal shape (game+snapshot),
        // then reload one flight and roll back the combat losses.
        persisted.enterDungeon({ dungeonId: 'cutover-test', worldVersion: 2 });
        persisted.setBattle({ turn: 3, enemies: [{ hp: 21 }] });
        const running = new GameSession();
        if (running.run?.battle?.turn !== 3 || running.state.version !== 4) throw Error('run checkpoint did not fit');
        const liveRunChars = localStorage.getItem(liveKey).length;
        running.game.gold += 999;
        running.wipe();
        const wiped = new GameSession();
        if (wiped.run || !wiped.state.lastWipe || wiped.game.gold !== town.game.gold ||
          JSON.stringify(wiped.game.storage.gear) !== JSON.stringify(oldGear) || localStorage.getItem(learnKey) !== study)
          throw Error('wipe did not restore');
        return { oldVersion, version: wiped.state.version, inventory: oldGear.length, studyChars: study.length,
          backupChars: original.length, migratedChars: migrated.length, liveRunChars, backupWrites: window.backupWrites,
          injectedFailures: ['backup','live'], originalPreserved: true, nativeQuotaRefused, exactGearAndLearning: true, checkpointAndWipe: true };
      }, { key, liveKey, learnKey, checkpoint, study });
      await page.reload();
      await page.getByRole('button', {name:'装備強化・分解', exact:true}).waitFor({timeout:6000}).catch(async e => { throw Error((await page.locator('body').innerText()).slice(-2000),{cause:e}); });
      assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).version, liveKey), 4);
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ width, ...result, errors }));
      await page.close();
    }
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
