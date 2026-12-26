const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8778';
const key = 'englishQuest.save.v5';

(async () => {
  const packaged = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? await packaged.executablePath(),
    args: [...(packaged?.args ?? ['--no-sandbox']), '--autoplay-policy=no-user-gesture-required'],
  });
  try {
    for (const [region, width] of [[1, 390], [6, 390], [20, 1280]]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      try {
        // Keep the real HTMLAudioElement/decoder and instrument its constructor.
        await context.addInitScript(() => {
          const NativeAudio = window.Audio;
          window.testAudioPlayers = [];
          window.bgmStarts = [];
          window.Audio = function (...args) {
            const audio = new NativeAudio(...args);
            window.testAudioPlayers.push(audio);
            audio.addEventListener('playing', () => {
              if (audio.src.includes('/regions/')) bgmStarts.push({src:audio.src,time:audio.currentTime,entrance:!!document.querySelector('.dungeon-entrance')});
            });
            return audio;
          };
          window.Audio.prototype = NativeAudio.prototype;
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('response', response => {
          if (response.status() >= 400 && response.url().includes('/audio/')) {
            errors.push(response.status() + ': ' + response.url());
          }
        });
        await page.goto(base + '/game/index.html');
        await page.getByRole('link', {name: /パーティーを作る/}).waitFor();
        // Test-only save with the chosen region opened. Departure is through the actual UI.
        const destination = await page.evaluate(async region => {
          const { loadGameData } = await import('/game/js/gamedata.js?v=expedition-save-1');
          const { createNewGame, defaultPartySpecs } = await import('/game/js/game-state.js?v=expedition-save-1');
          const { GameSession } = await import('/game/js/save.js?v=expedition-save-1');
          const data = await loadGameData();
          const game = createNewGame(data, defaultPartySpecs(data));
          const stone = data.worldRoutes.stones.find(stone => stone.region === region);
          const node = data.worldRoutes.nodes.find(node => node.key === stone.entries[0]);
          if (!game.worldJourney.stones.includes(stone.id)) game.worldJourney.stones.push(stone.id);
          sessionStorage.setItem('englishQuest.musicPositions.music-suite-1', JSON.stringify({['battle-map'+String(region).padStart(2,'0')]:18}));
          const session = new GameSession();
          if (!session.startNew(game)) throw Error('test save setup failed');
          return { stone: stone.id, dungeon: node.name, id: node.id };
        }, region);
        await page.goto(base + '/game/dungeon.html');
        const selection = page.getByRole('combobox', {name: '冒険する地域'});
        await selection.waitFor();
        await selection.selectOption(destination.stone);
        await page.getByRole('button', {name: new RegExp(destination.dungeon)}).click();
        await page.getByRole('button', {name: '出発する', exact: true}).click();
        await page.locator('.battle-screen').waitFor({timeout: 15000});
        const expected = '/regions/battle-map' + String(region).padStart(2, '0') + '.mp3';
        const match = expected => window.testAudioPlayers.some(p => p.src.includes(expected) && p.loop && p.readyState >= 2 && !p.paused);
        await page.waitForFunction(match, expected, {timeout: 15000});
        await page.waitForFunction(() => bgmStarts.length>0);
        const first = await page.evaluate(() => bgmStarts[0]);
        assert.equal(first.entrance,false,'入場演出中に戦闘曲を流さない');
        assert.ok(first.time<1,'記憶された18秒ではなく曲の冒頭から再生: '+first.time);
        assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).run.dungeonId, key), destination.id);
        // Force the real audio element to the join and verify native repeat.
        await page.evaluate(expected => {
          const player = window.testAudioPlayers.find(p => p.src.includes(expected));
          player.currentTime = player.duration - .2;
        }, expected);
        await page.waitForFunction(expected => {
          const p = window.testAudioPlayers.find(p => p.src.includes(expected));
          return !p.seeking && p.currentTime < 2 && !p.paused;
        }, expected);
        await page.evaluate(expected => {
          window.testAudioPlayers.find(p => p.src.includes(expected)).currentTime = 12.5;
        }, expected);
        await page.waitForFunction(expected => {
          const p = window.testAudioPlayers.find(p => p.src.includes(expected));
          return !p.seeking && p.currentTime >= 12.5;
        }, expected);
        await page.reload();
        await page.locator('.battle-screen').waitFor();
        await page.waitForFunction(match, expected);
        assert.ok(await page.evaluate(expected => window.testAudioPlayers.find(p => p.src.includes(expected)).currentTime >= 12, expected));
        assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).run.dungeonId, key), destination.id);
        assert.deepEqual(errors, []);
        console.log('MAP' + region + ': intro after entrance, native playback, repeat, reload position, same saved dungeon OK');
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
