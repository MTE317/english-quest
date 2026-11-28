// 実際のページ（dungeon.html など）をスマホ幅のChromeで自動プレイし、
// 例外・進行不能・読み上げ要求・保存容量を記録する。利用者の保存領域には触れない。
//   node game/verification/total-playtest/browser-playtest.cjs --battles=40 --seed=1
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const args = new Map(process.argv.slice(2).map(arg => {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
  return [key, value];
}));
const targetBattles = Number(args.get('battles') ?? 30);
const seed = Number(args.get('seed') ?? 1);
const throttle = Number(args.get('cpu') ?? 1);
const root = path.resolve(__dirname, '../../..');
const outDir = path.join(__dirname, 'out');
fs.mkdirSync(outDir, { recursive: true });

const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.html': 'text/html; charset=utf-8', '.csv': 'text/plain; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
function serve(pathname) {
  const file = path.resolve(root, '.' + decodeURIComponent(pathname));
  if (!file.startsWith(root + path.sep)) return { status: 403, body: Buffer.alloc(0), type: 'text/plain' };
  try { return { status: 200, body: fs.readFileSync(file), type: types[path.extname(file)] ?? 'application/octet-stream' }; }
  catch { return { status: 404, body: Buffer.alloc(0), type: 'text/plain' }; }
}

// 読み上げとWeb Audioをスタブにし、呼び出し時のユーザー操作の有無を残す。
const initScript = `(() => {
  let n = 0;
  window.__speech = { push(entry) { try { const all = JSON.parse(sessionStorage.getItem('__speech') || '[]'); all.push(entry); sessionStorage.setItem('__speech', JSON.stringify(all)); } catch {} } };
  class Utterance extends EventTarget { constructor(text) { super(); this.text = text; } }
  const synthesis = new EventTarget();
  synthesis.paused = false; synthesis.speaking = false; synthesis.pending = false;
  synthesis.getVoices = () => [{ name: 'Samantha', lang: 'en-US', voiceURI: 'samantha', localService: true, default: true }];
  synthesis.resume = () => {};
  synthesis.cancel = () => { window.__speech.push({ type: 'cancel', t: performance.now() }); };
  synthesis.speak = u => {
    window.__speech.push({ type: 'speak', text: u.text, gesture: navigator.userActivation?.isActive ?? null, t: performance.now(), page: location.pathname });
    setTimeout(() => u.dispatchEvent(new Event('start')), 5);
    setTimeout(() => u.dispatchEvent(new Event('end')), 30);
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synthesis, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
  // ヘッドレスでも音楽要素の再生でエラーにならないようにする。
  HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
  // 乱数を固定して再現可能にする。
  let s = ${seed} >>> 0;
  Math.random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
})();`;

const AVOID = /セーブを消す|学習記録をすべて消|すべて消|リセット|削除|捨てる：|売る|はじめから/;
async function main() {
  const server = http.createServer();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const r = serve(url.pathname);
    await route.fulfill({ status: r.status, headers: { 'Content-Type': r.type }, body: r.body });
  });
  await context.addInitScript(initScript);
  const page = await context.newPage();
  if (throttle > 1) { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle }); }
  const errors = [];
  page.on('pageerror', e => errors.push({ kind: 'pageerror', message: e.message, stack: e.stack?.split('\n').slice(0, 5).join('\n'), url: page.url() }));
  page.on('console', m => { if (m.type() === 'error') errors.push({ kind: 'console', message: m.text(), url: page.url() }); });
  page.on('dialog', d => d.accept());
  const base = 'http://game.test';

  // 新規開始：パーティー作成画面を経由せず、実際の初期データでセーブを作る。
  await page.goto(`${base}/game/index.html`);
  await page.evaluate(async () => {
    localStorage.clear();
    const [{ loadGameData }, { createNewGame, defaultPartySpecs }, { GameSession }] = await Promise.all([
      import('/game/js/gamedata.js'), import('/game/js/game-state.js'), import('/game/js/save.js')]);
    const data = await loadGameData();
    const session = new GameSession();
    session.startNew(createNewGame(data, defaultPartySpecs(data)));
    for (const id of ['potion', 'ether']) session.update(g => { g.items[id] = 5; });
  });

  const log = [];
  let battles = 0; let steps = 0; let stuck = Date.now(); let idle = 0; let lastSignature = '';
  const sizes = [];
  const started = Date.now();
  await page.goto(`${base}/game/dungeon.html`);
  while (battles < targetBattles && steps < targetBattles * 400) {
    steps++;
    await page.waitForTimeout(25);
    let state;
    try {
      state = await Promise.race([
        page.evaluate(({ AVOID }) => {
          const avoid = new RegExp(AVOID);
          const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[inert]') && getComputedStyle(el).visibility !== 'hidden'; };
          const view = document.getElementById('view') ?? document.body;
          const buttons = [...view.querySelectorAll('button, a.btn')].filter(b => !b.disabled && visible(b) && !b.closest('dialog:not([open])') && !avoid.test(b.textContent));
          const label = b => b.textContent.trim().replace(/\s+/g, ' ').slice(0, 40);
          const cls = b => b.className;
          document.querySelectorAll('[data-bot]').forEach(b => b.removeAttribute('data-bot'));
          const pickFrom = list => list[Math.floor(Math.random() * list.length)];
          const by = sel => buttons.filter(b => b.matches(sel));
          let choice = null; let reason = '';
          const answers = by('.battle-answers button');
          const save = JSON.parse(localStorage.getItem('englishQuest.save.v2') || 'null');
          if (document.querySelector('dialog[open]')) { choice = document.querySelector('dialog[open] button'); reason = 'dialog'; }
          else if (answers.length) {
            const q = save?.run?.battle?.pending?.question;
            const right = q && Math.random() < 0.75 ? answers[q.answerIndex] : pickFrom(answers);
            choice = right; reason = 'answer';
          } else if (by('.battle-next').length) { choice = by('.battle-next')[0]; reason = 'next'; }
          else if (by('.battle-targets button, .battle-enemy.targetable, .battle-party .targetable').length) {
            choice = pickFrom(by('.battle-targets button, .battle-enemy.targetable, .targetable')); reason = 'target';
          } else if (by('.battle-list-choice').length) {
            const list = by('.battle-list-choice');
            choice = Math.random() < 0.85 ? pickFrom(list) : by('.battle-back')[0] ?? pickFrom(list); reason = 'list';
          } else if (by('.battle-back').length && !by('.battle-command').length) {
            choice = by('.battle-back')[0]; reason = 'back';
          } else if (by('.battle-command').length) {
            const cmds = by('.battle-command').filter(b => !/逃げる/.test(b.textContent));
            const skill = cmds.find(b => /スキル/.test(b.textContent));
            choice = skill && Math.random() < 0.45 ? skill : cmds.find(b => /通常攻撃|着地/.test(b.textContent)) ?? pickFrom(cmds); reason = 'command';
          } else {
            const prefs = [/出発する/, /ボスに挑む/, /次の戦闘へ/, /先へ進む/, /あきらめる/, /冒険を再開/];
            for (const p of prefs) { choice = buttons.find(b => p.test(b.textContent)); if (choice) { reason = 'flow'; break; } }
            if (!choice) {
              const exits = by('.journey-exits button');
              if (exits.length) { choice = pickFrom(exits); reason = 'exit'; }
            }
            if (!choice) { choice = buttons.find(b => /町に帰る|町へ|冒険先一覧へ/.test(b.textContent)); reason = choice ? 'home' : ''; }
          }
          const lose = /全滅|遠征に失敗/.test(view.textContent);
          if (choice) choice.setAttribute('data-bot', '1');
          return { reason, label: choice ? label(choice) : null, cls: choice ? cls(choice) : null, path: location.pathname,
            lose, inBattle: !!save?.run?.battle, result: save?.run?.battle?.result ?? null,
            text: view.textContent.trim().slice(0, 120), sizes: { save: (localStorage.getItem('englishQuest.save.v2') || '').length, learning: (localStorage.getItem('englishQuest.learning.v2') || '').length } };
        }, { AVOID: AVOID.source }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('page.evaluate が10秒応答しない（メインスレッドの停止）')), 10000)),
      ]);
    } catch (error) {
      errors.push({ kind: 'hang', message: error.message, url: page.url() });
      break;
    }
    if (process.env.TRACE) console.error(steps, state.path, state.reason, state.label, state.inBattle, state.text.slice(0, 50));
    const signature = `${state.path}|${state.reason}|${state.label}|${state.text}`;
    if (signature !== lastSignature || /answer|target|list|command|next|back/.test(state.reason)) { lastSignature = signature; stuck = Date.now(); }
    if (Date.now() - stuck > 20000) { errors.push({ kind: 'stuck', message: `20秒以上同じ画面から進めない: ${state.text}`, url: page.url() }); break; }
    if (/読み込み中/.test(state.text)) { await page.waitForTimeout(250); continue; }
    if (!state.label && !state.lose && /dungeon\.html/.test(state.path)) {
      idle = state.inBattle ? 0 : idle + 1;
      if (idle < 200) continue;
    }
    idle = 0;
    if (!/dungeon\.html/.test(state.path) || state.lose || (!state.label && !state.inBattle)) {
      // 町に戻ったら全員を回復して次の遠征へ。
      if (state.lose) log.push({ step: steps, event: 'lose' });
      await page.evaluate(async () => {
        const [{ loadGameData }, { maxHp, maxMp }] = await Promise.all([import('/game/js/gamedata.js'), import('/game/js/character.js')]);
        const data = await loadGameData();
        const s = JSON.parse(localStorage.getItem('englishQuest.save.v2'));
        if (s?.run && !s.run.battle && s.run.state !== 'ready') s.run = null;
        if (!s.run) for (const m of s.game.party) { m.hp = maxHp(data, m); m.mp = maxMp(data, m); m.persist = []; delete m.persistState; }
        localStorage.setItem('englishQuest.save.v2', JSON.stringify(s));
      });
      await page.goto(`${base}/game/dungeon.html`);
      continue;
    }
    if (!state.label) continue;
    try {
      await page.locator('[data-bot="1"]').click({ timeout: 5000, force: true, noWaitAfter: true });
    } catch (error) {
      errors.push({ kind: 'click', message: `${state.label}: ${error.message.split('\n')[0]}`, url: page.url() });
    }
    if (state.reason === 'next' || state.reason === 'answer') {
      const after = await page.evaluate(() => JSON.parse(localStorage.getItem('englishQuest.save.v2') || 'null')?.run?.battle ?? null).catch(() => null);
      if (!after && state.inBattle) { battles++; sizes.push(state.sizes); log.push({ step: steps, event: 'battle-end', battles }); }
    }
    if (steps % 200 === 0) sizes.push(state.sizes);
  }
  const speech = await page.evaluate(() => JSON.parse(sessionStorage.getItem('__speech') || '[]')).catch(() => []);
  const result = {
    seed, battles, steps, seconds: Math.round((Date.now() - started) / 1000), errors,
    speech: { speaks: speech.filter(s => s.type === 'speak').length, withoutGesture: speech.filter(s => s.type === 'speak' && s.gesture === false).map(s => s.text).slice(0, 10) },
    maxSizes: sizes.reduce((m, s) => ({ save: Math.max(m.save, s.save), learning: Math.max(m.learning, s.learning) }), { save: 0, learning: 0 }),
    log: log.slice(-20),
  };
  fs.writeFileSync(path.join(outDir, `browser-playtest-${seed}.json`), JSON.stringify(result, null, 1));
  console.log(JSON.stringify({ ...result, log: undefined }, null, 1));
  await browser.close();
  server.close();
  if (args.get('strict') === 'true' && errors.length) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
