// Isolated test saves. Serves the checkout from a synthetic origin, no real account.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '../../..');
const base = 'http://weight-eq.test';
const types = { html:'text/html', js:'application/javascript', css:'text/css', json:'application/json',
  csv:'text/csv', webp:'image/webp', png:'image/png', mp3:'audio/mpeg' };

(async () => {
  const c = process.env.CHROME_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? await c.executablePath(),
    args: c?.args ?? ['--no-sandbox'] });
  try {
    for (const width of [320, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile:true, hasTouch:true });
      const page = await context.newPage();
      const errors = [], missing = [];
      page.on('pageerror', e => errors.push(e.message));
      await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {
          missing.push(url.pathname);
          return route.fulfill({ status:404, body:'missing' });
        }
        return route.fulfill({ contentType:types[path.extname(file).slice(1)] ?? 'application/octet-stream',
          body:url.pathname==='/data/balance.json' ? (()=>{
            const balance=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
            balance.equipment_weight.enabled=true;
            return JSON.stringify(balance);
          })() : fs.readFileSync(file) });
      });
      await page.goto(base+'/game/index.html');
      await page.getByRole('link',{name:'パーティーを作る',exact:true}).click();
      await page.getByRole('button',{name:'この6人で冒険をはじめる',exact:true}).click();
      await page.locator('#facility-list').waitFor();
      const oldUid=await page.evaluate(async()=>{
        const {GameSession}=await import('/game/js/save.js?v=battle-settlement-1');
        const {makeGear}=await import('/game/js/character.js?v=status-after-mnd-1');
        let uid;
        new GameSession().transactTown(g=>{
          const m=g.party[0];
          uid=m.equip.weapon.uid;
          const gift=makeGear(g,'greatsword_t2');
          g.storage.gear.push(gift);
        });
        return uid;
      });
      const gearTab = async () => {
        await page.getByRole('button',{name:/アルス/}).first().click();
        await page.getByRole('button',{name:'装備',exact:true}).click();
        await page.getByText('装備重量：',{exact:false}).first().waitFor();
      };
      await page.goto(base+'/game/party.html');
      await gearTab();
      assert.match(await page.locator('#view').innerText(), /装備重量：10 \/ 21/);
      await page.locator('.equipment-slots button').first().click();
      await page.locator('.equipment-items button').first().click();
      const dialog=page.getByRole('dialog',{name:'装備の比較'});
      assert.match(await dialog.innerText(), /変更後の装備重量：13 \/ 21/);
      await dialog.getByRole('button',{name:'この装備に替える'}).click();
      await page.reload();
      await gearTab();
      assert.match(await page.locator('#view').innerText(), /装備重量：13 \/ 21/);
      const saved=await page.evaluate(async uid=>{
        const {GameSession}=await import('/game/js/save.js?v=battle-settlement-1');
        const g=new GameSession().game;
        return {generation:g.equipmentWeightGeneration,weapon:g.party[0].equip.weapon.id,
          returned:g.storage.gear.filter(x=>x.uid===uid).length};
      },oldUid);
      assert.deepEqual(saved,{generation:1,weapon:'greatsword_t2',returned:1});
      await page.goto(base+'/game/index.html?facility=temple&tab=jobs');
      const transfer=page.locator('.temple-job-detail');
      await page.getByRole('button',{name:'黒魔道士',exact:true}).click();
      assert.match(await transfer.innerText(), /13 \/ 12（1超過）/);
      assert.match(await transfer.innerText(), /外して所持品に戻す/);
      page.once('dialog',modal=>modal.accept());
      await transfer.getByRole('button',{name:/このジョブに転職する/}).click();
      await page.getByRole('status').filter({hasText:'黒魔道士になった'}).waitFor();
      assert.match(await transfer.innerText(), /6 \/ 12/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
      assert.deepEqual(errors, []);
      assert.deepEqual(missing, []);
      console.log(width+'px: new game, 10/21 → 13/21, exact UID after reload, confirmed weight-related job change');
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
