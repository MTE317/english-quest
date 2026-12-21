const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const key='englishQuest.save.v5', old='englishQuest.save.v4', legacy='englishQuest.save.v2';
const studyJournal={version:1,entries:[{id:1,date:'2026-12-01',category:'other',minutes:30}],ticketRanks:['star1'],draws:[{id:'enchant_powder',name:'粉',count:1,tier:'通常',rank:'star1',kind:'powder',at:'2026-12-01T00:00:00.000Z'}],nextId:2};
const chants={records:{x:{s:2}},daily:{}};
const learning=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
const settings=JSON.stringify({sound:false});
(async()=>{
  const packaged=process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH ?? await packaged.executablePath(),args:packaged?.args ?? ['--no-sandbox']});
  try {
    for(const width of [390,1280]){
      const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      let acceptDialogs=true;
      page.on('dialog',d=>acceptDialogs?d.accept():d.dismiss());
      await page.goto(base+'/game/index.html');
      await page.evaluate(({old,legacy,studyJournal,chants,learning,settings})=>{
        localStorage.setItem(old,JSON.stringify({version:4,game:{gold:999999,studyJournal,chants},run:null}));
        localStorage.setItem(legacy+'.beforeV4',JSON.stringify({version:3,game:{gold:888},run:null}));
        localStorage.setItem('englishQuest.learning.v2',learning);
        localStorage.setItem('englishQuest.settings.v1',settings);
      },{old,legacy,studyJournal,chants,learning,settings});
      await page.reload();
      await page.getByText('保存形式更新のため、ゲームは新規開始してください。',{exact:false}).waitFor();
      await page.getByRole('link',{name:/パーティーを作る/}).click();
      await page.getByRole('button',{name:'この6人で冒険をはじめる'}).click();
      await page.waitForURL('**/game/index.html');
      const state=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      let saved=await state();
      assert.equal(saved.version,5);assert.equal(saved.game.party.length,6);
      assert.ok(saved.game.party.every(x=>x.lv===1));
      assert.notEqual(saved.game.gold,999999);
      assert.deepEqual(saved.game.studyJournal,studyJournal);assert.deepEqual(saved.game.chants,chants);
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),old),null);
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),legacy+'.beforeV4'),null);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),learning);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.settings.v1')),settings);
      await page.goto(base+'/game/study.html');
      await page.getByRole('heading',{name:'学習日誌',exact:true}).waitFor();
      saved=await state();assert.deepEqual(saved.game.studyJournal,studyJournal);
      // The old save viewer must no longer create a real-save mock expedition.
      await page.goto(base+'/game/save.html');
      await page.getByRole('link',{name:'町へ',exact:true}).waitFor();
      assert.equal(await page.getByRole('button',{name:/ダンジョンに入る（仮）|戦闘を始める（仮）/}).count(),0);
      const town=await state();
      await page.evaluate(async()=>{
        const {GameSession}=await import(new URL('js/save.js?v=save-v5-2',location.href).href);
        const s=new GameSession();
        s.enterDungeon({dungeonId:'trial_dungeon',stoneId:null});
        s.game.gold+=1000;s.game.party[0].xp+=30;s.game.storage.materials.trial_mat=1;
        s.setBattle({turn:1,enemyHp:30});s.save();
      });
      const mock=await state();
      await page.goto(base+'/game/dungeon.html');
      await page.waitForURL('**/game/save.html');
      const cancel=page.getByRole('button',{name:'仮戦闘を取り消す'});
      await cancel.waitFor();
      assert.deepEqual(await state(),mock);
      acceptDialogs=false;
      await cancel.click();
      assert.deepEqual(await state(),mock);
      acceptDialogs=true;
      await cancel.click();
      await page.getByRole('link',{name:'町へ',exact:true}).waitFor();
      const restored=await state();
      assert.equal(restored.run,null);assert.equal(restored.game.gold,town.game.gold);
      assert.deepEqual(restored.game.party,town.game.party);
      assert.deepEqual(restored.game.storage,town.game.storage);
      assert.deepEqual(restored.game.studyJournal,studyJournal);assert.deepEqual(restored.game.chants,chants);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),learning);
      await page.goto(base+'/game/index.html');
      await page.reload();assert.equal((await state()).game.party.length,6);
      // Exercise the first AP purchase on the migrated save, including a reload at Lv2.
      await page.goto(base+'/game/party.html');
      const warrior=page.locator('.party-roster .roster-card').first();
      await warrior.click();
      const detail=page.locator('.skill-learning-detail');
      assert.match(await detail.locator('h2').innerText(),/剛断ち/);
      const open=detail.getByRole('button',{name:'詳細',exact:true});
      const modal=page.getByRole('dialog',{name:'剛断ち'});
      const beforePreview=(await state()).game.party[0];
      await open.click();
      assert.match(await modal.innerText(),/未習得/);
      assert.match(await modal.locator('.skill-details-values').innerText(),/1\.2倍/);
      assert.match(await modal.locator('.skill-comparison').innerText(),/110%/);
      assert.ok(await modal.evaluate(el=>[el,...el.querySelectorAll('div')].every(x=>x.scrollWidth<=x.clientWidth+1)
        && el.getBoundingClientRect().right<=window.innerWidth && el.getBoundingClientRect().left>=0));
      await modal.getByRole('button',{name:'Lv5'}).click();
      assert.match(await modal.innerText(),/最大Lvです/);
      assert.equal(await modal.locator('.skill-comparison').count(),0);
      await modal.getByRole('button',{name:'閉じる'}).click();
      await modal.waitFor({state:'detached'});
      assert.deepEqual((await state()).game.party[0],beforePreview);
      await detail.getByRole('button',{name:/覚える/}).click();
      const comparison=detail.locator('.skill-comparison');
      await comparison.waitFor();
      const values=label=>comparison.locator('.skill-compare-line').filter({hasText:label})
        .locator('span, strong').allTextContents();
      assert.deepEqual(await values('基本威力'),['基本威力※','100%','→','110%']);
      const mp=(await detail.locator('.skill-learning-meta').innerText()).match(/MP (\d+)/)[1];
      assert.deepEqual(await values('消費MP'),['消費MP',mp,'→',mp]);
      assert.ok(await comparison.evaluate(el=>el.scrollWidth<=el.clientWidth &&
        el.getBoundingClientRect().right<=window.innerWidth && el.getBoundingClientRect().left>=0));
      const ap=(await state()).game.party[0].ap;
      await detail.getByRole('button',{name:/Lv2へ強化/}).click();
      await detail.getByRole('heading',{name:/剛断ち Lv2/}).waitFor();
      await page.reload();
      await warrior.click();
      await comparison.waitFor();
      assert.deepEqual(await values('基本威力'),['基本威力※','110%','→','120%']);
      await open.click();
      assert.equal(await modal.getByRole('button',{name:'Lv2'}).getAttribute('aria-pressed'),'true');
      await page.keyboard.press('Escape');
      await modal.waitFor({state:'detached'});
      assert.ok(await open.evaluate(el=>el===document.activeElement));
      const upgraded=(await state()).game.party[0];
      assert.equal(upgraded.ap,ap-10);
      assert.equal(upgraded.skillLevels['V2-warrior-A01'],2);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),learning);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,cutover:'pass',skillUpgrade:'pass',learning:'preserved',journal:'preserved',retiredMockCombat:'pass',errors}));
      await context.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
