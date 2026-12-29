// 実際のダンジョン画面で、初回の音声再生だけユーザー操作を要求する環境を再現する。
// CHROMIUM_PATH=... node game/verification/battle-audio/cold-start.cjs
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const path = require('node:path');
const fs = require('node:fs');
const base = 'http://127.0.0.1';
const root = path.resolve(__dirname, '../../..');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.csv': 'text/plain', '.png': 'image/png', '.webp': 'image/webp' };
const saveKey = 'englishQuest.save.v5';
const learningKey = 'englishQuest.learning.v2';

(async () => {
  const packaged = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? await packaged.executablePath(),
    args: packaged?.args ?? ['--no-sandbox'],
  });
  try {
    for (const direction of ['en2ja', 'ja2en']) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        class Utterance extends EventTarget {
          constructor(text) { super(); this.text = text; }
        }
        const synthesis = new EventTarget();
        let gesture = false, unlocked = false;
        window.speechEvents = [];
        window.addEventListener('click', event => {
          if (!event.isTrusted) return;
          gesture = true;
          setTimeout(() => { gesture = false; }, 0);
        }, { capture: true });
        synthesis.getVoices = () => [{ name: 'English local', lang: 'en-US', voiceURI: 'local', localService: true }];
        synthesis.cancel = () => {};
        synthesis.paused = false;
        synthesis.speak = u => {
          if (gesture) unlocked = true;
          speechEvents.push({ text: u.text, volume: u.volume, gesture, permitted: unlocked });
          if (!unlocked) {
            const event = new Event('error'); event.error = 'not-allowed';
            u.dispatchEvent(event);
            return;
          }
          u.dispatchEvent(new Event('start'));
          u.dispatchEvent(new Event('end'));
        };
        Object.defineProperty(window, 'speechSynthesis', { value: synthesis });
        Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance });
        // ロックを取得してから処理する実際の非同期境界を再現。
        const request = navigator.locks.request.bind(navigator.locks);
        navigator.locks.request = (name, fn) => request(name, lock =>
          new Promise(resolve => setTimeout(resolve, 35)).then(() => fn(lock)));
      });
      // ローカルファイルだけを配信し、実際のプレイヤーのセーブや公開サイトに触れない。
      await page.route('**/*', route => {
        const name = new URL(route.request().url()).pathname;
        if (name === '/game/speech-fixture.html') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Fixture</title>' });
        if (name.endsWith('/speech.js') && process.env.BASELINE_SPEECH)
          return route.fulfill({ path: process.env.BASELINE_SPEECH, contentType: 'text/javascript' });
        const file = path.resolve(root, '.' + decodeURIComponent(name));
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.fulfill({ status: 404 });
        return route.fulfill({ path: file, contentType: mime[path.extname(file)] || 'application/octet-stream' });
      });
      await page.goto(base + '/game/speech-fixture.html');
      await page.evaluate(async direction => {
        const { loadGameData } = await import('/game/js/gamedata.js');
        const { createNewGame, defaultPartySpecs } = await import('/game/js/game-state.js');
        const { GameSession } = await import('/game/js/save.js');
        const { startRun, startNextBattle } = await import('/game/js/dungeon.js');
        const data = await loadGameData({fixedEquipmentPublicRelease:true});
        const session = new GameSession();
        assertStart(session.startNew(createNewGame(data, defaultPartySpecs(data))));
        const node = data.worldRoutes.nodes.find(n => n.id === 'map1_grassland');
        const worldStoneId = data.worldRoutes.stones.find(s => s.region === (node.region ?? 1)).id;
        startRun(data, session, { dungeonId: node.id, worldStoneId, stoneId: '00', seed: 317 });
        session.run.direction = direction;
        startNextBattle(data, session);
        session.run.battle.turn = { side: 'ally', i: 0 };
        assertStart(session.save());
        // BGM/効果音OFFでも英語音声を独立して準備する。
        localStorage.setItem('englishQuest.settings.v1', JSON.stringify({ music: 'off', effects: 'off', direction, format: 'meaning' }));
        function assertStart(ok) { if (!ok) throw new Error('検証用セーブの作成に失敗'); }
      }, direction);
      await page.goto(base + '/game/dungeon.html');
      page.setDefaultTimeout(8000);
      await page.getByRole('button', { name: '攻撃', exact: true }).waitFor().catch(async error => {
        throw new Error(error.message + '\n' + (await page.locator('body').innerText()).slice(-1500) + '\n' + errors.join('；'));
      });
      assert.deepEqual(await page.evaluate(() => speechEvents), []);
      const attack = page.getByRole('button', { name: '攻撃', exact: true });
      const target = page.locator('.battle-targets button').first();
      const choices = page.locator('.battle-answers button');
      async function ask() {
        await attack.tap();
        await target.or(choices.first()).waitFor();
        if (await target.isVisible()) await target.tap();
        await choices.first().waitFor();
      }
      const state = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), saveKey);
      await ask();
      const question = (await state()).run.battle.pending.question;
      assert.equal(question.direction, direction);
      let events = await page.evaluate(() => speechEvents);
      assert.equal(events.filter(e => e.volume === 0).length, 1);
      assert.equal(events[0].gesture, true);
      assert.equal(events.filter(e => e.volume === 1).length, direction === 'en2ja' ? 1 : 0);
      if (direction === 'en2ja') {
        assert.equal(events[1].text, question.prompt);
        assert.equal(events[1].gesture, false);
        assert.equal(events[1].permitted, true);
      }
      await page.getByRole('button', { name: '← 取り消し', exact: true }).tap();
      await ask();
      assert.deepEqual((await state()).run.battle.pending.question, question);
      await choices.nth(question.answerIndex).tap();
      await page.locator('.battle-result').waitFor();
      events = await page.evaluate(() => speechEvents);
      assert.equal(events.filter(e => e.volume === 0).length, 1);
      assert.ok(events.every(e => e.permitted));
      const spoken = events.filter(e => e.volume === 1);
      if (direction === 'ja2en') {
        assert.equal(spoken.length, 1);
        assert.equal(spoken[0].text, question.choices[question.answerIndex].text);
        assert.equal(spoken[0].gesture, false);
      } else assert.equal(spoken.length, 2);
      assert.equal((await state()).run.battle.pending, null);
      assert.equal(await page.evaluate(key => Object.values(JSON.parse(localStorage.getItem(key)).daily).reduce((n, d) => n + d[0], 0), learningKey), 1);
      assert.deepEqual(errors, []);
      console.log(direction + ': 初回準備・自動発話・取り消し・回答保存 OK（音声APIスタブ）');
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
