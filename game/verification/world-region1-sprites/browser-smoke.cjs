const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const modes = [[320, 'A'], [390, 'A'], [320, 'B'], [390, 'B']];
(async () => {
 const bundled = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
 const executablePath = process.env.CHROMIUM_PATH ?? await bundled.executablePath();
 for (const [width, node] of modes) {
   const browser = await chromium.launch({executablePath,args:bundled?.args ?? ['--no-sandbox']});
   try {
   const context = await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true});
   const page = await context.newPage(), errors=[];
   page.setDefaultTimeout(10000);
   page.on('pageerror',e=>errors.push(e.message));
   const key='englishQuest.save.v2';
   await page.goto(base + '/game/index.html');
   await page.getByRole('link',{name:'パーティーを作る',exact:true}).tap();
   await page.getByRole('button',{name:'この6人で冒険をはじめる',exact:true}).tap();
   await page.getByRole('link',{name:'冒険先を選ぶ',exact:true}).tap();
   if (node === 'B') {
     // B到達済みのテストデータを合成し、通常の到達ワープ操作を確認する。
     await page.getByRole('button',{name:/川沿いの草原/}).waitFor();
     await page.addInitScript(k => {
       if (sessionStorage.getItem('well-fixture')) return;
       sessionStorage.setItem('well-fixture', '1');
       const state = JSON.parse(localStorage.getItem(k));
       state.game.worldJourney.seen.push('B');
       state.game.worldJourney.visited.push('B');
       localStorage.setItem(k, JSON.stringify(state));
     }, key);
     await page.reload();
     await page.getByRole('button',{name:/街道の井戸/}).tap();
   }
   await page.getByRole('button',{name:'出発する',exact:true}).tap();
   await page.getByRole('heading',{name:node === 'A' ? '川沿いの草原' : '街道の井戸',exact:true}).waitFor();
   const image=page.locator('.battle-enemy .battle-enemy-sprite').first();
   await image.waitFor();
   await page.locator('.dungeon-entrance').waitFor({state:'detached'});
   await image.evaluate(i=>i.decode());
   const enemy=page.getByRole('button',{name:/図鑑を開く$/}).first();
   assert.equal(await image.evaluate(i=>i.naturalWidth),48);
   const initialWidth=await image.evaluate(i=>Number.parseFloat(getComputedStyle(i).width));
   assert.equal(initialWidth,48);
   await enemy.tap();
   await page.getByRole('dialog').waitFor();
   assert.ok(await page.getByRole('dialog').locator('.battle-enemy-sprite').isVisible());
   await page.getByRole('button',{name:'閉じる',exact:true}).tap();
   await page.getByRole('button',{name:'通常攻撃',exact:true}).tap();
   const target = page.getByRole('button',{name:/対象に選ぶ$/}).first();
   const answer = page.locator('.battle-answers button').first();
   await target.or(answer).first().waitFor();
   const selectedTarget = await target.isVisible();
   if (selectedTarget) await target.tap();
   await answer.waitFor();
   const answerWidth=await image.evaluate(i=>Number.parseFloat(getComputedStyle(i).width));
   assert.ok(answerWidth>0&&answerWidth<=30);
   const snap=()=>page.evaluate(k=>{const state=JSON.parse(localStorage.getItem(k));const p=state.run.battle.pending;return {dungeonId:state.run.dungeonId,answerIndex:p.question.answerIndex,sentence:p.question.prompt??p.question.word};},key);
   const before=await snap();
   assert.equal(before.dungeonId, node === 'A' ? 'region1_a' : 'region1_b');
   await page.reload();
   await page.locator('.battle-answers button').first().waitFor();
   assert.deepEqual(await snap(),before);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.equal(await page.evaluate(()=>innerWidth),width);
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({width,node,initialWidth,answerWidth,tap:true,selectedTarget,reload:true,errors}));
   } finally { await browser.close(); }
 }
})().catch(e=>{console.error(e);process.exit(1)});
