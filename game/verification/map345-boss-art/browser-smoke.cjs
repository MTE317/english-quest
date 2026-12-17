// Real fixed encounters, saved at their authored floor to isolate the combat UI.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const allRegions = (process.env.EQ_BOSS_REGIONS ?? '3,4,5').split(',').map(Number);

async function fixtures() {
  const { createNewGame, defaultPartySpecs } = await import('../../js/game-state.js');
  const { maxHp, maxMp } = await import('../../js/character.js');
  const { GameSession } = await import('../../js/save.js');
  const { startRun, startNextBattle } = await import('../../js/dungeon.js');
  const { MemoryStorage } = await import('../../tests/helpers.js');
  const { loadData } = await import('../../../sim/balance.mjs');
  const data = loadData({ worldLayout: 'map5' });
  const cases = [];
  for (const node of data.worldRoutes.nodes.filter(n => allRegions.includes(n.region))) {
    for (const [floorKey, encounter] of Object.entries(node.fixedBattles ?? {})) {
      const floor = Number(floorKey);
      const storage = new MemoryStorage(), session = new GameSession({ storage });
      const game = createNewGame(data, defaultPartySpecs(data));
      game.worldJourney.stones.push('map_stone_' + node.region);
      const worldStoneId=data.worldRoutes.stones.find(s=>s.region===(node.region??1)).id;
      if(!game.worldJourney.stones.includes(worldStoneId))game.worldJourney.stones.push(worldStoneId);
      game.worldJourney.visited.push(node.key);
      game.party.forEach(m => { m.lv = 45; m.hp = maxHp(data, m); m.mp = maxMp(data, m); });
      session.startNew(game);
      const id = encounter.boss;
      startRun(data, session, { dungeonId: node.id, worldStoneId, stoneId: '00', seed: 716, quizState: null });
      Object.assign(session.run, { floor, battleIndex: 0, worldSeason: 'spring', battlesDone: floor - 1 });
      delete session.run.bounty;
      startNextBattle(data, session);
      assert.ok(session.run.battle.enemies.some(e => e.monsterId === id), id);
      const key = session.store.lastKey;
      const fixture = storage.getItem(key);
      assert.ok(JSON.parse(fixture)?.run?.battle, id);
      cases.push({ id, key, region: node.region, size: encounter.label === '中ボス' ? 64 : 72, fixture });
    }
  }
  assert.equal(cases.length, allRegions.reduce((n, r) => n + (r === 5 ? 7 : 6), 0));
  return cases;
}

(async () => {
  const cases = await fixtures();
  const onlyIds = new Set((process.env.EQ_BOSS_IDS ?? '').split(',').filter(Boolean));
  const selected = onlyIds.size ? cases.filter(c => onlyIds.has(c.id)) : cases;
  if (onlyIds.size) assert.equal(selected.length, onlyIds.size, 'Unknown or excluded boss ID');
  const widths = (process.env.EQ_BOSS_WIDTHS ?? '320,390').split(',').map(Number);
  for (const width of widths) {
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH,
      args: ['--no-sandbox', '--no-zygote', '--disable-dev-shm-usage', '--disable-gpu', '--single-process', '--mute-audio'],
    });
    try {
      const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true });
      await context.route(base + '/boss-art-fixture', route => route.fulfill({ body: '<!doctype html><title>Fixture</title>', contentType: 'text/html' }));
      try {
        const page = await context.newPage(), errors = [];
        page.setDefaultTimeout(8000);
        page.on('pageerror', error => errors.push(error.message));
        for (const { id, key, region, size, fixture } of selected) {
          await page.goto(base + '/boss-art-fixture');
          await page.evaluate(({ key, fixture }) => localStorage.setItem(key, fixture), { key, fixture });
          await page.goto(base + '/game/dungeon.html');
          const selector = `img.battle-enemy-sprite[src*="/${id}.png"]`;
          const image = page.locator('.battle-enemy').locator(selector).first();
          await image.waitFor();
          const metrics = i => i.decode().then(() => [i.naturalWidth, i.naturalHeight, Number(i.getAttribute('width')), i.getBoundingClientRect().width]);
          const [w, h, attr, displayed] = await image.evaluate(metrics);
          assert.deepEqual([w, h, attr], [size, size, size], id);
          assert.ok(displayed > 0 && displayed <= size, id);
          await image.tap();
          const dialog = page.getByRole('dialog');
          assert.ok(await dialog.locator(selector).isVisible(), id);
          await dialog.getByRole('button', { name: '閉じる', exact: true }).tap();
          await page.getByRole('button', { name: '通常攻撃', exact: true }).tap();
          const target = page.getByRole('button', { name: /対象に選ぶ$/ }).filter({ has: page.locator(selector) }).first();
          const answer = page.locator('.battle-answers button').first();
          await target.or(answer).first().waitFor();
          if (await target.isVisible()) await target.tap();
          await answer.waitFor();
          assert.ok((await image.evaluate(metrics))[3] <= (size === 64 ? 40 : 45), id);
          const pending = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)).run.battle.pending.question, key);
          const before = await pending();
          await page.reload();
          await answer.waitFor();
          assert.deepEqual(await pending(), before);
          assert.ok(await image.isVisible());
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          assert.deepEqual(errors, []);
          console.log(JSON.stringify({ id, region, width, size, decoded: true, catalog: true, answer: true, reload: true }));
        }
      } finally { await context.close(); }
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
