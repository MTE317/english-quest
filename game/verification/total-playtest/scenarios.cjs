// 総合テストで直した不具合を、実際のページ（dungeon.html）で確かめる。
//   node game/verification/total-playtest/scenarios.cjs
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '../../..');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html; charset=utf-8',
  '.csv': 'text/plain; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
const base = 'http://game.test';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

const speechStub = ({ voices, audioSession }) => `(() => {
  window.__speech = [];
  class Utterance extends EventTarget { constructor(text) { super(); this.text = text; } }
  const synthesis = new EventTarget();
  synthesis.paused = false; synthesis.speaking = false; synthesis.pending = false;
  synthesis.getVoices = () => ${JSON.stringify(voices)};
  synthesis.resume = () => {};
  synthesis.cancel = () => window.__speech.push({ type: 'cancel' });
  synthesis.speak = u => {
    window.__speech.push({ type: 'speak', text: u.text, voice: u.voice?.name ?? null, session: navigator.audioSession?.type ?? null });
    setTimeout(() => u.dispatchEvent(new Event('start')), 5);
    setTimeout(() => u.dispatchEvent(new Event('end')), 30);
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synthesis, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
  ${audioSession ? "Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });" : ''}
  HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
})();`;

async function newContext(browser, { iphone = false, voices = [{ name: 'Samantha', lang: 'en-US', voiceURI: 's', localService: true }], audioSession = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ...(iphone ? { userAgent: IPHONE } : {}) });
  await context.route('**/*', async route => {
    const file = path.resolve(root, '.' + decodeURIComponent(new URL(route.request().url()).pathname));
    try { await route.fulfill({ status: 200, headers: { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' }, body: fs.readFileSync(file) }); }
    catch { await route.fulfill({ status: 404, body: '' }); }
  });
  await context.addInitScript(speechStub({ voices, audioSession }));
  return context;
}

async function openPage(context, errors) {
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  return page;
}

/** 実際の初期データで新規セーブを作り、最初の戦闘の「英→日」の4択まで進める。 */
async function startBattle(page, { direction = 'en2ja' } = {}) {
  await page.goto(`${base}/game/index.html`);
  await page.evaluate(async direction => {
    localStorage.clear();
    const [{ loadGameData }, { createNewGame, defaultPartySpecs }, { GameSession }, { saveSettings }] = await Promise.all([
      import('/game/js/gamedata.js?v=total-test-1'), import('/game/js/game-state.js?v=total-test-1'), import('/game/js/save.js?v=total-test-1'),
      import('/game/js/storage.js?v=total-test-1')]);
    saveSettings({ direction });
    const data = await loadGameData();
    new GameSession().startNew(createNewGame(data, defaultPartySpecs(data)));
  }, direction);
  await page.goto(`${base}/game/dungeon.html`);
  await page.getByRole('button', { name: '出発する' }).click();
  await page.locator('.battle-command').first().waitFor({ timeout: 15000 });
}

async function askQuestion(page) {
  await page.getByRole('button', { name: /通常攻撃/ }).click();
  const targets = page.locator('.battle-targets button');
  if (await targets.count()) await targets.first().click();
  await page.locator('.battle-answers button').first().waitFor();
}

async function answerQuestion(page, correct = true) {
  const index = await page.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.save.v2')).run.battle.pending.question.answerIndex);
  await page.locator('.battle-answers button').nth(correct ? index : (index + 1) % 4).click();
  await page.locator('.battle-result').waitFor({ timeout: 5000 });
}

const results = [];
async function scenario(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log(`ok - ${name}`); }
  catch (error) { results.push({ name, ok: false, error: error.message }); console.log(`not ok - ${name}\n  ${error.message.split('\n').join('\n  ')}`); }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
  try {
    await scenario('iPhoneでは最初の読み上げで消音の案内を1回だけ出し、audioSessionを再生用にする', async () => {
      const errors = [];
      const context = await newContext(browser, { iphone: true, audioSession: true });
      const page = await openPage(context, errors);
      await startBattle(page);
      await askQuestion(page);
      await page.locator('.speech-hint').waitFor({ timeout: 3000 });
      assert.match(await page.locator('.speech-hint').innerText(), /マナーモード/);
      const speech = await page.evaluate(() => window.__speech.filter(e => e.type === 'speak'));
      assert.ok(speech.length >= 1, '出題の自動読み上げ');
      assert.equal(speech[0].session, 'playback');
      await page.getByRole('button', { name: '案内を閉じる' }).click();
      await answerQuestion(page);
      await page.locator('.battle-next').click();
      await askQuestion(page);
      await page.waitForTimeout(300);
      assert.equal(await page.locator('.speech-hint').count(), 0, '同じタブでは繰り返さない');
      assert.deepEqual(errors, []);
      await context.close();
    });

    await scenario('iPhone以外では消音の案内を出さない', async () => {
      const errors = [];
      const context = await newContext(browser);
      const page = await openPage(context, errors);
      await startBattle(page);
      await askQuestion(page);
      await page.waitForTimeout(400);
      assert.equal(await page.locator('.speech-hint').count(), 0);
      assert.deepEqual(errors, []);
      await context.close();
    });

    await scenario('Appleの効果音のような声（Albert など）を避けて自然な英語音声で読む', async () => {
      const errors = [];
      const voices = [
        { name: 'Albert', lang: 'en-US', voiceURI: 'a', localService: true },
        { name: 'Bad News', lang: 'en-US', voiceURI: 'b', localService: true },
        { name: 'Samantha', lang: 'en-US', voiceURI: 's', localService: true },
      ];
      const context = await newContext(browser, { voices });
      const page = await openPage(context, errors);
      await startBattle(page);
      await askQuestion(page);
      await page.waitForTimeout(200);
      const speech = await page.evaluate(() => window.__speech.filter(e => e.type === 'speak'));
      assert.equal(speech[0]?.voice, 'Samantha');
      assert.deepEqual(errors, []);
      await context.close();
    });

    await scenario('保存容量が足りなくても回答で戦闘が止まらず、保存失敗の案内を出す', async () => {
      const errors = [];
      const context = await newContext(browser);
      const page = await openPage(context, errors);
      await startBattle(page);
      await askQuestion(page);
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (/englishQuest\.(learning|save)/.test(key)) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; }
          return original.call(this, key, value);
        };
      });
      await answerQuestion(page);
      await page.locator('.error-banner').waitFor({ timeout: 3000 });
      assert.match(await page.locator('.error-banner').innerText(), /保存に失敗/);
      await page.locator('.battle-next').click();
      await page.locator('.battle-command, .battle-answers button').first().waitFor({ timeout: 5000 });
      assert.deepEqual(errors, []);
      await context.close();
    });

    await scenario('保存した問題の項目が教材から消えていても、再開時に問題を選び直して続ける', async () => {
      const errors = [];
      const context = await newContext(browser);
      const page = await openPage(context, errors);
      await startBattle(page);
      await askQuestion(page);
      // 画面を離れて自動保存させてから、同じ場所の空ページで保存を書き換える（教材の更新で項目が消えた状態）
      await page.goto(`${base}/game/blank-for-test.html`);
      await page.evaluate(() => {
        const save = JSON.parse(localStorage.getItem('englishQuest.save.v2'));
        save.run.battle.pending.question.wordId = 'removed-item';
        save.run.quiz.dueQueue = ['removed-a', 'removed-b'];
        localStorage.setItem('englishQuest.save.v2', JSON.stringify(save));
      });
      await page.goto(`${base}/game/dungeon.html`);
      await page.locator('.battle-answers button').first().waitFor({ timeout: 15000 });
      const wordId = await page.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.save.v2')).run.battle.pending.question.wordId);
      assert.notEqual(wordId, 'removed-item');
      await answerQuestion(page);
      assert.deepEqual(errors, []);
      await context.close();
    });

    await scenario('別のタブの古い画面で答えても、もう一方のタブで増えた学習記録を消さない', async () => {
      const errors = [];
      const context = await newContext(browser);
      const stale = await openPage(context, errors);
      await startBattle(stale);
      await askQuestion(stale);
      const active = await openPage(context, errors);
      await active.goto(`${base}/game/dungeon.html`);
      await active.locator('.battle-answers button').first().waitFor({ timeout: 15000 });
      await answerQuestion(active);
      for (let i = 0; i < 3; i++) {
        await active.locator('.battle-next').click();
        const command = active.getByRole('button', { name: /通常攻撃/ });
        await command.or(active.locator('.battle-answers button').first()).first().waitFor();
        if (await command.count()) await askQuestion(active);
        await answerQuestion(active);
      }
      const counted = await active.evaluate(() => Object.values(JSON.parse(localStorage.getItem('englishQuest.learning.v2')).daily).reduce((n, d) => n + d[0], 0));
      assert.equal(counted, 4);
      // 先に開いたままのタブ（読み込み時点の学習記録しか持たない）で1問答える
      await stale.locator('.battle-answers button').first().click();
      await stale.locator('.battle-result').waitFor({ timeout: 5000 });
      const learning = await active.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.learning.v2')));
      assert.equal(Object.values(learning.daily).reduce((n, d) => n + d[0], 0), 5);
      assert.ok(Object.keys(learning.words).length >= 4);
      assert.deepEqual(errors, []);
      await context.close();
    });
  } finally {
    await browser.close();
  }
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} scenarios passed`);
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'out', 'scenarios.json'), JSON.stringify(results, null, 1));
  if (failed.length) process.exitCode = 1;
})();
