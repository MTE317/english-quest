const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const names = { A: '川沿いの草原', B: '街道の井戸', C: '木漏れ日の小道', D: '森境の旧道', E: '古い地下墓地', F: '花咲く丘', G: '石守りの峠' };
const modes = [
 [320, 'A', { seed: 1001, day: 1, art: 'slime' }],
 [390, 'A', { seed: 1000, day: 91, art: 'snow_hare' }],
 [320, 'A', { seed: 5, day: 1, art: 'pollen_bug' }],
 [390, 'A', { seed: 1005, day: 1, art: 'nut_squirrel' }],
 [320, 'B', { seed: 1003, day: 1, art: 'cave_rat' }],
 [390, 'B', { seed: 1008, day: 1, art: 'cave_bat' }],
 [320, 'B', { seed: 7, day: 1, art: 'm01_001' }],
 [320, 'C', { seed: 37, day: 1, art: 'poison_cap' }],
 [390, 'C', { seed: 40, day: 1, art: 'prank_pixie' }],
 [320, 'C', { seed: 6, day: 31, art: 'glowmoss_sprite' }],
 [390, 'C', { seed: 5, day: 61, art: 'mushroom_soldier' }],
 [320, 'D', { seed: 8, day: 1, art: 'wolf_pup' }],
 [390, 'D', { seed: 1, day: 1, art: 'goblin' }],
 [320, 'D', { seed: 5, day: 1, art: 'm01_002' }],
 [390, 'D', { seed: 7, day: 1, art: 'cave_rat' }],
 [320, 'E', { seed: 1, day: 1, art: 'skeleton' }],
 [390, 'E', { seed: 3, day: 1, art: 'fort_bandit' }],
 [320, 'E', { seed: 6, day: 1, art: 'poison_spider' }],
 [390, 'E', { seed: 387276917, day: 1, floor: 4, art: 'wandering_armor' }],
 [320, 'E', { seed: 387276917, day: 31, floor: 4, art: 'fire_lizard' }],
 [390, 'E', { seed: 387276917, day: 61, floor: 4, art: 'dark_crow' }],
 [320, 'E', { seed: 387276917, day: 91, floor: 4, art: 'ice_ghost' }],
 [390, 'E', { seed: 3668339987, day: 1, floor: 4, art: 'bog_zombie' }],
 [320, 'F', { seed: 5, day: 1, art: 'm01_006' }],
 [390, 'F', { seed: 6, day: 1, art: 'marsh_frog' }],
 [320, 'F', { seed: 7, day: 1, art: 'mud_slime' }],
 [390, 'F', { seed: 30, day: 1, art: 'wisp_dragonfly' }],
 [320, 'G', { seed: 4, day: 1, art: 'stone_statue' }],
 [390, 'G', { seed: 8, day: 1, art: 'skeleton' }],
 [320, 'G', { seed: 1, day: 1, art: 'fort_bandit' }],
 [390, 'G', { seed: 387276917, day: 1, floor: 4, art: 'paper_golem' }],
 [320, 'G', { seed: 3668339987, day: 1, floor: 4, art: 'rock_troll' }],
 [390, 'G', { seed: 2654435761, day: 1, floor: 6, art: 'stone_giant', boss: true }],
].filter(([, node, fixture]) => (!process.env.EQ_SPRITE_NODE || node === process.env.EQ_SPRITE_NODE)
  && (!process.env.EQ_SPRITE_IDS || process.env.EQ_SPRITE_IDS.split(",").includes(fixture?.art)));
(async () => {
 const bundled = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
 const executablePath = process.env.CHROMIUM_PATH ?? await bundled.executablePath();
 for (const [width, node, fixture] of modes) {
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
   await page.locator('#facility-list').getByRole('link',{name:'ワールドマップ',exact:true}).tap();
   if (fixture) {
     // 対象地点に到達済みのテストデータを合成し、通常の到達ワープ操作を確認する。
     await page.getByRole('button',{name:/川沿いの草原/}).waitFor();
     await page.addInitScript(({ k, node, day }) => {
       Math.random = () => 0;
       if (sessionStorage.getItem('route-fixture')) return;
       sessionStorage.setItem('route-fixture', '1');
       const state = JSON.parse(localStorage.getItem(k));
       state.game.worldJourney.seen.push(node);
       state.game.worldJourney.visited.push(node);
       state.game.day = day;
       localStorage.setItem(k, JSON.stringify(state));
     }, { k: key, node, day: fixture?.day ?? 1 });
     await page.reload();
     if (node !== 'A') await page.getByRole('button',{name:new RegExp(names[node])}).tap();
   }
   if (fixture) {
     // 出発時のシードを固定し、対象画像が実際に描画されるようにする。
     await page.clock.setFixedTime(new Date(fixture.seed));
     assert.equal(await page.evaluate(() => Math.random()),0);
   }
   await page.getByRole('button',{name:'出発する',exact:true}).tap();
   await page.getByRole('heading',{name:names[node],exact:true}).waitFor();
   if (fixture?.floor > 1) {
     // 深層の出現を再現するテスト専用セーブ。次の戦闘の開始・操作には実UIを使う。
     await page.locator('.dungeon-entrance').waitFor({state:'detached'});
     await page.addInitScript(({ key, floor, seed }) => {
       if (sessionStorage.getItem('floor-fixture')) return;
       sessionStorage.setItem('floor-fixture', '1');
       const state = JSON.parse(localStorage.getItem(key));
       Object.assign(state.run, { floor, battlesDone:floor-1, battleIndex:0, rng:seed, state:'ready', battle:null });
       delete state.run.bounty;
       localStorage.setItem(key, JSON.stringify(state));
     }, { key, floor:fixture.floor, seed:fixture.seed });
     await page.reload();
     await page.getByRole('button',{name:fixture.boss ? /ボスに挑む/ : '次の戦闘へ',exact:!fixture.boss}).tap();
   }
   const image=page.locator('.battle-enemy .battle-enemy-sprite').first();
   await image.waitFor();
   await page.locator('.dungeon-entrance').waitFor({state:'detached'});
   await image.evaluate(i=>i.decode());
   const asset = new URL(await image.getAttribute('src')).pathname.split('/').at(-1);
   if (fixture) assert.equal(asset, fixture.art + '.png');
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
   const snap=()=>page.evaluate(k=>{const state=JSON.parse(localStorage.getItem(k));const p=state.run.battle.pending;return {dungeonId:state.run.dungeonId,floor:state.run.floor,answerIndex:p.question.answerIndex,sentence:p.question.prompt??p.question.word};},key);
   const before=await snap();
   assert.equal(before.dungeonId, 'region1_' + node.toLowerCase());
   assert.equal(before.floor, fixture?.floor ?? 1);
   await page.reload();
   await page.locator('.battle-answers button').first().waitFor();
   assert.deepEqual(await snap(),before);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.equal(await page.evaluate(()=>innerWidth),width);
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({width,node,floor:before.floor,asset,initialWidth,answerWidth,tap:true,selectedTarget,reload:true,errors}));
   } finally { await browser.close(); }
 }
})().catch(e=>{console.error(e);process.exit(1)});
