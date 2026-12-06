const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8771';
const key = 'englishQuest.save.v2';
(async () => {
  const bundled = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? await bundled.executablePath(),
    args: bundled?.args ?? ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const open = path => page.goto(base + '/game/' + path);
    const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)).game, key);
    await open('index.html');
    await page.locator('a[href="party.html"]:visible').first().tap();
    const start = page.getByRole('button', { name: 'この6人で冒険をはじめる', exact: true });
    await start.tap();
    await page.locator('.town-card').first().waitFor();
    const g = await saved();
    const gear = g.party.flatMap(m => ['weapon','head','body','arm'].map(slot => m.equip[slot]));
    assert.equal(gear.length,24);
    assert.equal(new Set(gear.map(i => i.uid)).size,24);
    assert.ok(gear.every(i => i.rarity === 'common' && i.enh === 0 && !Object.keys(i.affixes).length));
    assert.equal(await page.getByText('武器・防具屋', { exact: true }).count(),0);
    assert.ok(await page.locator('a[href="challenge.html"]:visible').first().isVisible());

    await open('index.html?facility=items');
    await page.locator('[data-shop-option="buy"]').waitFor();
    assert.equal(await page.locator('[data-item="sword_t1"]').count(),0);
    await page.locator('[data-item="potion"]').tap();
    await page.getByRole('button', { name: '1個買う', exact: true }).tap();
    await page.getByRole('button', { name: '確定する', exact: true }).tap();
    const bought = await saved();
    assert.equal(bought.items.potion,(g.items.potion ?? 0)+1);
    assert.ok(bought.gold < g.gold);
    await page.locator('[data-shop-option="sell"]').tap();
    assert.equal(await page.locator(`[data-item="${gear[0].uid}"]`).count(),0);
    await page.locator('[data-item="item:potion"]').tap();
    await page.getByRole('button',{name:'1個売る',exact:true}).tap();
    await page.getByRole('button',{name:'確定する',exact:true}).tap();
    const sold = await saved();
    assert.equal(sold.items.potion ?? 0,g.items.potion ?? 0);
    assert.ok(sold.gold > bought.gold);

    // 工房だけは台帳を準備。ゲームの表示・確認・保存・制作処理を使用。
    await page.addInitScript(k => {
      if (new URL(location.href).searchParams.get('facility') !== 'workshop'
          || sessionStorage.getItem('smith-fixture')) return;
      const s = JSON.parse(localStorage.getItem(k));
      Object.assign(s.game,{gold:1_000_000});
      s.game.facilities.workshop=11;
      s.game.storage.materials.essence_life_4=1;
      localStorage.setItem(k,JSON.stringify(s));
      sessionStorage.setItem('smith-fixture','1');
    },key);
    await open('index.html?facility=workshop');
    await page.getByLabel('制作方法').selectOption('standard');
    await page.locator('.workshop-filters select').filter({has:page.locator('option[value="12"]')}).selectOption('12');
    await page.locator('[data-workshop-item]').first().tap();
    await page.getByText('装備条件・性能比較', {exact:true}).waitFor();
    assert.match(await page.locator('.workshop-detail').innerText(),/解禁：工房Lv11（現在Lv11）/);
    await page.getByRole('button',{name:'制作する',exact:true}).tap();
    const crafted = await saved();
    const item = crafted.storage.gear.at(-1);
    assert.ok(item.crafted);
    assert.equal(crafted.storage.materials.essence_life_4 ?? 0,0);
    await open('index.html?facility=items');
    await page.locator('[data-shop-option="sell"]').tap();
    await page.locator(`[data-item="${item.uid}"]`).tap();
    await page.getByRole('button',{name:'売却する',exact:true}).tap();
    await page.getByRole('button',{name:'確定する',exact:true}).tap();
    assert.ok((await saved()).storage.gear.every(({uid})=>uid!==item.uid));

    await open('dungeon.html');
    await page.getByText('川沿いの草原',{exact:true}).first().waitFor();
    await page.getByRole('button',{name:'出発する',exact:true}).tap();
    await page.getByRole('button',{name:'通常攻撃',exact:true}).waitFor();
    await page.locator('.dungeon-entrance').waitFor({state:'detached'});
    await page.getByRole('button',{name:'通常攻撃',exact:true}).tap();
    const target = page.getByRole('button',{name:/対象に選ぶ$/}).first();
    const answers = page.locator('.battle-answers button');
    await target.or(answers.first()).first().waitFor();
    if (await target.isVisible()) await target.tap();
    await answers.first().waitFor();
    const correct = await page.evaluate(k => JSON.parse(localStorage.getItem(k)).run.battle.pending.question.answerIndex,key);
    await answers.nth(correct).tap();
    await page.getByText('正解！',{exact:true}).waitFor();
    await open('challenge.html');
    await page.getByRole('heading',{name:'闘技場',exact:true}).first().waitFor();
    await page.waitForFunction(() => !document.querySelector('#view')?.textContent.includes('読み込み中'));
    assert.ok(!/読み込み中/.test(await page.locator('#view').innerText()));
    assert.deepEqual(errors,[]);
    console.log('Chromium 390px: 新規開始・道具購入/売却・装備売却・工房Lv11★12制作・MAP1入場・通常攻撃・正解・闘技場起動');
  } finally { await browser.close(); }
})().catch(e => { console.error(e);process.exitCode=1; });
