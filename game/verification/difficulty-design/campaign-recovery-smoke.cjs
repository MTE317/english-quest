const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

(async () => {
  const { loadLiveData } = await import('./live-data.mjs');
  const { createNewGame, defaultPartySpecs } = await import('../../js/game-state.js');
  const { GameSession } = await import('../../js/save.js');
  const { SAVE_V4_KEY } = await import('../../js/storage.js');
  const { MemoryStorage } = await import('../../tests/helpers.js');
  const { townRecoveryQuote } = await import('../../js/town-recovery.js');
  const data = await loadLiveData(), storage = new MemoryStorage();
  const fixture = createNewGame(data, defaultPartySpecs(data));
  fixture.party[0].hp = 0;
  fixture.party[1].hp = 0;
  fixture.party[1].persist = ['petrify'];
  fixture.party[2].mp = 0;
  fixture.gold = 100;
  const s = new GameSession({storage});
  assert.ok(s.startNew(fixture));
  const snap = storage.getItem(SAVE_V4_KEY);
  assert.ok(snap);
  const q = townRecoveryQuote(data, s.game);
  assert.ok(q.shortfall > 0);
  const mod = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || await mod.executablePath(),
    args: mod?.args ?? ['--no-sandbox'] });
  const base = process.env.BASE_URL || 'http://localhost:8860';
  try {
    for (const width of [320,390]) {
      const context = await browser.newContext({ viewport:{width,height:820},hasTouch:true,isMobile:true });
      await context.route(base+'/fixture', r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
      const p = await context.newPage(), errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(base+'/fixture');
      await p.evaluate(([key,raw])=>localStorage.setItem(key,raw),[SAVE_V4_KEY,snap]);
      await p.goto(base+'/game/');
      const panel = p.getByRole('region',{name:'次の遠征に向けた回復費用'});
      await panel.getByText(q.total.toLocaleString('ja-JP')+' G',{exact:true}).waitFor();
      await panel.getByText('全員分にはあと'+q.shortfall.toLocaleString('ja-JP')+' G。',{exact:false}).waitFor();
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      await panel.getByRole('link',{name:'神殿で復活・治療'}).tap();
      await p.getByRole('heading',{name:'復活・状態異常の治療'}).waitFor();
      await p.reload();
      await panel.getByText(q.total.toLocaleString('ja-JP')+' G',{exact:true}).waitFor();
      await panel.getByRole('link',{name:'道具屋で所持品を売る'}).tap();
      await p.getByRole('button',{name:'売る',exact:true}).waitFor();
      assert.equal(await p.getByRole('button',{name:'売る',exact:true}).getAttribute('aria-pressed'),'true');
      assert.deepEqual(errors,[]);
      await context.close();
      console.log(width+'px: 回復費と不足額、神殿→再読込→道具屋の売却タブ');
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
