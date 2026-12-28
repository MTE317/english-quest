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
    for (const [region, width, slowArt = false] of [[1, 390], [6, 390], [20, 1280], [1, 390, true]]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      try {
        // Keep the real HTMLAudioElement/decoder and instrument its constructor.
        await context.addInitScript(() => {
          const NativeAudio = window.Audio;
          window.testAudioPlayers = [];
          window.bgmStarts = [];
          window.entranceReveals = [];
          // フェードが始まる瞬間のDOMを記録する。終了後の描画ではこの検証を通過できない。
          new MutationObserver(() => {
            if (entranceReveals.length || !document.querySelector('.dungeon-entrance.reveal')) return;
            const battle = JSON.parse(localStorage.getItem('englishQuest.save.v5'))?.run?.battle;
            const cards = [...document.querySelectorAll('.battle-enemies .battle-enemy')];
            const art = cards.map(card => {
              const icon = card.querySelector('.battle-enemy-icon');
              const img = icon?.querySelector('img');
              return { sprite: !!img, ready: img ? img.complete && img.naturalWidth > 0 : !!icon?.textContent.trim() };
            });
            entranceReveals.push({
              art, expected: battle?.enemies.length, round: battle?.round, turn: battle?.turn,
              allies: document.querySelectorAll('.battle-party .battle-ally').length,
              bgm: bgmStarts.length,
            });
          }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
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
        if (slowArt) await page.route(url => url.pathname.includes('/game/assets/enemies/'), async route => {
          // デコードの制限時間を超える通信でも絵文字で入場できることを確認する。
          await new Promise(resolve => setTimeout(resolve, 1900));
          await route.abort('timedout').catch(() => {});
        });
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
        await page.waitForFunction(() => entranceReveals.length > 0);
        const reveal = await page.evaluate(() => entranceReveals[0]);
        assert.ok(reveal.expected > 0, '生成された戦闘の敵が存在する');
        assert.equal(reveal.art.length, reveal.expected, '暗転解除前にすべての敵を表示する');
        assert.ok(reveal.art.every(art => art.ready), '暗転解除前に画像または代替表示を準備する');
        assert.equal(reveal.allies, 6, '仲間も暗転解除前に表示する');
        assert.equal(reveal.round, 0, '暗転中は戦闘進行を始めない');
        assert.equal(reveal.turn, null);
        assert.equal(reveal.bgm, 0, '暗転中はBGMを開始しない');
        if (slowArt) assert.ok(reveal.art.every(art => !art.sprite), 'タイムアウト時の絵文字表示');
        else assert.ok(reveal.art.some(art => art.sprite), '実スプライトもフェード前に読み込む');
        const expected = '/regions/battle-map' + String(region).padStart(2, '0') + '.mp3';
        const match = expected => window.testAudioPlayers.some(p => p.src.includes(expected) && p.loop && p.readyState >= 2 && !p.paused);
        await page.waitForFunction(match, expected, {timeout: 15000});
        await page.waitForFunction(() => bgmStarts.length>0);
        const first = await page.evaluate(() => bgmStarts[0]);
        assert.equal(first.entrance,false,'入場演出中に戦闘曲を流さない');
        assert.ok(first.time<1,'記憶された18秒ではなく曲の冒頭から再生: '+first.time);
        assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).run.dungeonId, key), destination.id);
        if (slowArt) {
          assert.equal(await page.locator('.battle-enemies .battle-enemy-sprite').count(), 0,
            '初回コマンド描画でも遅延画像が現れない');
          assert.deepEqual(errors, []);
          console.log('Slow enemy art: fallback before reveal and BGM after entrance OK');
          continue;
        }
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
