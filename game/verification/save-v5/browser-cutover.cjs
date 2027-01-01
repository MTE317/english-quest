const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const key='englishQuest.save.v5', old='englishQuest.save.v4', legacy='englishQuest.save.v2';
const studyJournal={version:1,entries:[{id:1,date:'2026-12-01',category:'other',minutes:30}],ticketRanks:['star1'],draws:[{id:'enchant_powder',name:'粉',count:1,tier:'通常',rank:'star1',kind:'powder',at:'2026-12-01T00:00:00.000Z'}],nextId:2};
const chants={records:{x:{s:2}},daily:{}};
const learning=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
const settings=JSON.stringify({sound:false});
// CI専用の履歴で全職を切り替え、実際の習得画面のボタンを通して表示を確認する。
async function checkAllJobDetails(page, warrior, state) {
  const jobs = await page.evaluate(async () => {
    const { loadGameData } = await import('./js/gamedata.js?v=champion-combat-2');
    const { GameSession } = await import('./js/save.js?v=current-cleanup-1');
    const data = await loadGameData(), session = new GameSession();
    const ids = data.jobs.map(job => job.id);
    session.game.party[0].visitedJobs = ids;
    session.save();
    return ids;
  });
  assert.equal(jobs.length, 50);
  await page.reload();
  await warrior.waitFor();
  await page.locator('#view select option[value="gambler"]').waitFor({state:'attached'});
  const before = (await state()).game.party[0];
  const checked = await page.evaluate(async ids => {
    let count = 0;
    for (const id of ids) {
      const select = document.querySelector('#view select option[value="gambler"]').parentElement;
      select.value = id;
      select.dispatchEvent(new Event('change', { bubbles:true }));
      if (document.querySelector('.common-passives')) throw Error('Retired common skills still visible');
      const seen = new Set();
      for (const kind of ['actions', 'passives', 'ultimate']) {
        document.querySelector('[data-kind="' + kind + '"]').click();
        for (const button of document.querySelectorAll('.sl-row')) {
          button.click();
          const sheet = document.querySelector('dialog[open] .sl-sheet');
          const card = sheet ?? document.querySelector('.learning .ls-detail');
          card.querySelector('.skill-details-open').click();
          const dialog = document.querySelector('dialog.skill-details[open]');
          const name = button.querySelector('.ls-name b').textContent;
          const summary = card.querySelector('.skill-shop-effect')?.textContent;
          const explanation = dialog?.querySelector('.skill-details-body > p')?.textContent;
          if (!summary || /[0-9０-９%％]/.test(summary) || summary !== explanation || /99行動|眠った敵を巻き込まない/.test(dialog.textContent))
            throw Error(id + ' ' + name + ' ' + summary + ' / ' + explanation);
          if (dialog?.querySelector('h2').textContent !== name || dialog.querySelectorAll('button').length !== 1 ||
              /NaN|undefined|Infinity|強化内容/.test(dialog.textContent) ||
              [card, dialog, ...dialog.querySelectorAll('div, dl')].some(node => node.scrollWidth > node.clientWidth + 1))
            throw Error(id + ' ' + name + ' ' + dialog?.textContent);
          dialog.querySelector('button').click();
          sheet?.closest('dialog').close();
          if (seen.has(button.dataset.skill)) throw Error('Duplicate skill ' + button.dataset.skill);
          seen.add(button.dataset.skill);
        }
      }
      if (!seen.size) throw Error('No skills for ' + id);
      count += seen.size;
      // close イベントでの削除・フォーカス復帰を待つ。
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    return count;
  }, jobs);
  assert.equal(checked, 895); // STEP0–4 adds ten normal skills (PR #1045).
  assert.deepEqual((await state()).game.party[0], before);
  return checked;
}

// テスト用の仲間だけを容量いっぱいにして、習得から交換・強化・保存復帰までを操作する。
async function checkLearningFlow(page, warrior, state, width) {
  // Skill-balance revisions change AP costs; verify the live master, the label,
  // the exact debit, and save persistence rather than hard-coded retired prices.
  const costs = await page.evaluate(async () => {
    const { loadGameData } = await import('./js/gamedata.js?v=champion-combat-2');
    const data = await loadGameData();
    const slash = data.skills.get('V2-warrior-A02');
    return {slash:slash.apToLearn, upgrades:slash.effect.levels.map(row=>row.ap),
      crush:data.skills.get('V2-warrior-A03').apToLearn, ultimate:data.skills.get('V2-warrior-U01').apToLearn};
  });
  await page.evaluate(async () => {
    const { GameSession } = await import('./js/save.js?v=current-cleanup-1');
    const session = new GameSession(), m = session.game.party[0];
    m.ap = 2000;
    m.learned = ['warrior-A01','warrior-A04','warrior-A08','knight-A01','black_mage-A01',
      'white_mage-A01','thief-A03','warrior-P02','warrior-P05'].map(id => 'V2-' + id);
    m.loadout = { actions: m.learned.slice(0,7), passives: m.learned.slice(7), ultimate: [] };
    session.save();
  });
  await page.reload();
  await warrior.waitFor();
  const mobile = width < 760;
  const detail = page.locator(mobile ? 'dialog[open] .sl-sheet' : '.learning .ls-detail');
  const close = async () => { if (mobile) await page.locator('.loadout-dialog[open] > .ls-head button').click(); };
  const learn = async id => {
    await page.locator('[data-skill="V2-warrior-' + id + '"]').click();
    await detail.getByRole('button', { name: /覚える/ }).click();
  };
  const slash = page.locator('[data-skill="V2-warrior-A02"]');
  const order = () => page.locator('.sl-row').evaluateAll(rows => rows.map(row => row.dataset.skill));
  const before = await order();
  assert.equal(await page.locator('.learning [data-mode], .learning input[type="search"]').count(), 0);
  assert.equal(before.length, 9); // 戦士に通常技能を1件追加（PR #1045）。
  assert.equal(await slash.locator('.sl-price b').textContent(), costs.slash + ' AP');
  assert.match(await slash.innerText(), /未習得/);
  await learn('A02');
  assert.deepEqual(await order(), before);
  assert.equal(await slash.locator('.sl-price b').textContent(), costs.upgrades[0] + ' AP');
  assert.equal(await slash.locator('.sl-level').textContent(), 'Lv1');
  assert.equal(await slash.locator('.sl-equipped').textContent(), '装備中');
  assert.match(await detail.innerText(), /自動セットしました/);
  assert.ok(await detail.getByRole('button', {name:/Lv2へ強化/}).isEnabled());
  await close();
  await learn('A03');
  assert.match(await detail.innerText(), /入れ替えが必要/);
  const learned = (await state()).game.party[0];
  assert.equal(learned.ap, 2000 - costs.slash - costs.crush);
  assert.ok(learned.learned.includes('V2-warrior-A03'));
  assert.equal(learned.loadout.actions.at(-1), 'V2-warrior-A02');
  await detail.getByRole('button', { name: '入れ替える' }).click();
  await page.locator('.ls-choices button').first().click();
  await page.locator('.ls-confirm .primary').click();
  assert.equal((await state()).game.party[0].loadout.actions[0], 'V2-warrior-A03');
  await close();
  await page.locator('.sl-job select').selectOption('*');
  await page.getByLabel('装備中のみ').check();
  assert.equal(await page.locator('.sl-row').count(), learned.loadout.actions.length);
  await page.getByLabel('並び順').selectOption('low');
  await slash.click();
  await detail.getByRole('button', { name: /Lv2へ強化/ }).click();
  await detail.getByRole('button', { name: /Lv3へ強化/ }).click();
  await detail.getByRole('button', { name: 'セット画面へ' }).click();
  const info = page.locator(mobile ? '.loadout-dialog[open]' : '.ls-detail');
  assert.match(await info.innerText(), /旋風斬 Lv3/);
  await info.getByRole('button', { name: '強化する' }).click();
  assert.match(await detail.innerText(), /旋風斬 Lv3/);
  await close();
  await page.locator('.sl-back').click();
  await page.locator('.sl-back').click();
  assert.equal(await page.getByLabel('並び順').inputValue(), 'low');
  assert.equal(await page.locator('.sl-row.selected').getAttribute('data-skill'), 'V2-warrior-A02');
  assert.ok(await page.getByLabel('装備中のみ').isChecked());
  await page.getByLabel('装備中のみ').uncheck();
  await page.getByLabel('並び順').selectOption('std');
  const allJobs = await order();
  const list = page.locator('.sl-list');
  await list.evaluate(node => { node.scrollTop = 42; });
  await slash.click();
  const top = () => list.evaluate(node => node.scrollTop);
  const scroll = await top();
  assert.ok(scroll > 0);
  await detail.getByRole('button', {name:/Lv4へ強化/}).click();
  await detail.getByRole('button', {name:/Lv5へ強化/}).click();
  assert.equal(await top(), scroll);
  assert.deepEqual(await order(), allJobs);
  assert.equal(await slash.locator('.sl-price').textContent(), 'MAX');
  assert.equal(await slash.locator('.sl-level').textContent(), 'Lv5');
  assert.equal(await detail.locator('.skill-learning-action').count(), 0);
  assert.equal(await detail.locator('.sl-completed').textContent(), 'MAX');
  await close();
  await page.getByLabel('習得・強化可能のみ').check();
  assert.equal(await slash.count(), 0);
  await page.locator('.sl-job select').selectOption('warrior');
  await page.locator('.sl-progress').click();
  await page.locator('.sl-pending button').filter({hasText:'天裂き'}).click();
  assert.equal(await detail.locator('.sl-rules .ls-head').count(), 6);
  assert.equal(await page.locator('.learning .ls-modes').count(), 0);
  await detail.getByRole('button', {name:/覚える/}).click();
  await close();
  const final = (await state()).game.party[0];
  assert.equal(await page.locator('.sl-row.selected .sl-price').textContent(), '習得済み');
  assert.equal(final.skillLevels['V2-warrior-A02'], 5);
  assert.equal(final.ap, 2000 - costs.slash - costs.crush - costs.ultimate - costs.upgrades.reduce((sum, ap) => sum + ap, 0));
  assert.deepEqual(final.loadout.ultimate, ['V2-warrior-U01']);
  assert.deepEqual(final.loadout.actions, ['V2-warrior-A03', ...learned.loadout.actions.slice(1)]);
  await page.reload();
  await warrior.waitFor();
  assert.deepEqual((await state()).game.party[0], final);
}

// タブを切り替えても、仲間選択・情報欄・メインタブが同じ位置に残ることを実測する。
async function checkMemberNavigation(page) {
  const tabs = page.locator('.member-main-tabs button');
  const members = page.locator('.party-member-switch button');
  const layout = () => page.evaluate(() => {
    const rect = node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [x, y, width, height];
    };
    const boxes = selector => Array.from(document.querySelectorAll(selector), rect);
    return {
      members: boxes('.party-member-switch button'),
      banner: boxes('#view > .equipment-banner'),
      ap: document.querySelector('.member-ap').textContent,
      tabs: boxes('.member-main-tabs button'),
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  const start = await layout();
  assert.equal(start.members.length, 6);
  assert.equal(new Set(start.members.map(r => r[1])).size, 1);
  assert.equal(start.overflow, false);
  assert.match(start.ap, /所持AP\s*20/);
  const subTab = await page.locator('.member-skill-tabs button').first().boundingBox();
  await page.locator('.member-skill-tabs button').last().click();
  assert.deepEqual(await layout(), start);
  await tabs.nth(1).click();
  assert.deepEqual(await layout(), start);
  await members.nth(1).click();
  assert.equal(await members.nth(1).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.equipment-banner strong').innerText(), await members.nth(1).innerText());
  await members.first().click();
  assert.deepEqual(await layout(), start);
  await tabs.nth(2).click();
  assert.deepEqual(await layout(), start);
  const ability = page.locator('.member-ability-tabs button');
  const sub = await ability.first().boundingBox();
  assert.equal(sub.y, subTab.y);
  assert.equal(sub.height, subTab.height);
  await ability.last().click();
  await members.nth(1).click();
  assert.equal(await ability.last().getAttribute('aria-pressed'), 'true');
  await members.first().click();
  await tabs.first().click();
  assert.deepEqual(await layout(), start);
}

async function checkTemple(browser, width) {
  const context = await browser.newContext({viewport:{width,height:844}, isMobile:width<500, hasTouch:width<500});
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(50000);
    const prompts = [], errors = [];
    let accept = false;
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', dialog => {
      prompts.push(dialog.message());
      return accept ? dialog.accept() : dialog.dismiss();
    });
    const game = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)).game, key);
    const gearIds = g => [...g.storage.gear, ...g.party.flatMap(m => Object.values(m.equip).filter(Boolean))]
      .map(item => item.uid).sort((a,b) => a-b);
    await page.goto(base+'/game/index.html');
    await page.getByRole('link',{name:/パーティーを作る/}).click();
    await page.getByRole('button',{name:'この6人で冒険をはじめる'}).click();
    await page.waitForURL('**/game/index.html');
    await page.goto(base+'/game/index.html?facility=temple&member=0&job=knight');
    const job = page.getByRole('button',{name:/^このジョブに転職する/});
    await job.waitFor();
    const before = await game();
    assert.equal(before.party[0].job, 'warrior');
    await Promise.all([page.waitForEvent('dialog'), job.click()]);
    assert.equal(prompts.length, 1);
    assert.match(prompts[0], /騎士に転職.*無料[\s\S]*固定.*おまかせ装備/);
    assert.deepEqual(await game(), before);

    accept = true;
    await job.evaluate(button => { button.click(); button.click(); });
    await page.waitForFunction(k => JSON.parse(localStorage.getItem(k)).game.party[0].job === 'knight', key);
    await page.reload();
    await page.getByRole('button',{name:'現在のジョブ', exact:true}).waitFor();
    const after = await game();
    assert.deepEqual(prompts, [prompts[0],prompts[0]]);
    assert.equal(after.party[0].job, 'knight');
    assert.equal(after.gold, before.gold);
    assert.equal(after.party[0].ap, before.party[0].ap);
    assert.equal(after.magicStoneV1.revision, before.magicStoneV1.revision+1);
    assert.deepEqual(gearIds(after), gearIds(before));
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({width, temple:'pass'}));
  } finally {
    await context.close();
  }
}

(async()=>{
  const packaged=process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH ?? await packaged.executablePath(),args:packaged?.args ?? ['--no-sandbox']});
  try {
    for(const width of [390,1280]){
      await checkTemple(browser, width);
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
      await page.getByRole('link',{name:/パーティーを作る/}).click();
      const guide = await page.getByText(/全員が★1の武器と胴装備/).innerText();
      assert.match(guide,/鉄縁丸盾.*AP 20.*10000 G.*魔石制作/);
      assert.doesNotMatch(guide,/銅の盾|鍛冶/);
      await page.getByRole('button',{name:'この6人で冒険をはじめる'}).click();
      await page.waitForURL('**/game/index.html');
      const state=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      let saved=await state();
      assert.equal(saved.version,5);assert.equal(saved.game.party.length,6);
      assert.ok(saved.game.party.every(x=>x.lv===1));
      assert.notEqual(saved.game.gold,999999);
      assert.notDeepEqual(saved.game.studyJournal,studyJournal);
      assert.notDeepEqual(saved.game.chants,chants);
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),old),JSON.stringify({version:4,game:{gold:999999,studyJournal,chants},run:null}));
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),legacy+'.beforeV4'),JSON.stringify({version:3,game:{gold:888},run:null}));
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),learning);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.settings.v1')),settings);
      // Seed only the current save for the remaining learning-preservation checks.
      await page.evaluate(async ({studyJournal,chants})=>{
        const {GameSession}=await import('./js/save.js?v=current-cleanup-1');
        const session=new GameSession();
        session.transactTown(game=>{game.studyJournal=studyJournal;game.chants=chants;});
      },{studyJournal,chants});
      await page.goto(base+'/game/study.html');
      await page.getByRole('heading',{name:'学習日誌',exact:true}).waitFor();
      await page.getByRole('tablist',{name:'学習日誌のメニュー'}).waitFor();
      saved=await state();assert.deepEqual(saved.game.studyJournal,studyJournal);
      // The old save viewer must no longer create a real-save mock expedition.
      // The town link stays; the menu now opens the ordinary save manager.
      await page.goto(base+'/game/debug.html');
      await page.getByRole('link',{name:'セーブの確認・初期化'}).click();
      await page.waitForURL('**/game/save.html');
      await page.getByRole('link',{name:'町へ',exact:true}).waitFor();
      assert.equal(await page.getByRole('button',{name:/ダンジョンに入る（仮）|戦闘を始める（仮）/}).count(),0);
      const town=await state();
      let mock;
      for (const legacyRun of [
        {dungeonId:'trial_dungeon',stoneId:null},
        {dungeonId:'mossy_cave',stoneId:'00',backpack:{gear:[],materials:{}}},
      ]) {
        await page.evaluate(async ({town,legacyRun,key})=>{
          localStorage.setItem(key,JSON.stringify(town));
          const {GameSession}=await import(new URL('js/save.js?v=current-cleanup-1',location.href).href);
          const s=new GameSession();
          s.enterDungeon(legacyRun);
          s.game.gold+=1000;s.game.party[0].xp+=30;s.game.storage.materials.trial_mat=1;
          s.setBattle({turn:1,enemyHp:30});s.save();
        },{town,legacyRun,key});
        mock=await state();
        await page.goto(base+'/game/dungeon.html');
        await page.waitForURL('**/game/save.html');
        await page.getByText(/この旧遠征は再開できません/).waitFor();
        assert.equal(await page.getByRole('button',{name:'仮戦闘を取り消す'}).count(),0);
        assert.equal(await page.getByRole('link',{name:'冒険を再開'}).count(),0);
        assert.deepEqual(await state(),mock);
      }
      await page.getByText('ゲーム進行の初期化',{exact:true}).click();
      const reset=page.getByRole('button',{name:'セーブを消す',exact:true});
      acceptDialogs=false;
      await reset.click();
      assert.deepEqual(await state(),mock);
      acceptDialogs=true;
      await reset.click();
      await page.getByRole('link',{name:'パーティーを作ってはじめる'}).click();
      await page.getByRole('button',{name:'この6人で冒険をはじめる'}).click();
      await page.waitForURL('**/game/index.html');
      const restored=await state();
      assert.equal(restored.run,null);assert.equal(restored.game.gold,town.game.gold);
      assert.deepEqual(restored.game.party,town.game.party);
      assert.deepEqual(restored.game.storage,town.game.storage);
      assert.deepEqual(restored.game.studyJournal,studyJournal);assert.deepEqual(restored.game.chants,chants);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),learning);
      await page.goto(base+'/game/index.html');
      await page.reload();assert.equal((await state()).game.party.length,6);
      // Exercise the first AP purchase on the current save, including a reload at Lv2.
      await page.goto(base+'/game/party.html');
      const warrior=page.locator('.party-member-switch button').first();
      await warrior.waitFor();
      await checkMemberNavigation(page);
      const detail=page.locator(width<760 ? 'dialog[open] .sl-sheet .skill-learning-detail' : '.ls-detail .skill-learning-detail');
      const closeCard=async()=>{ if(width<760) await page.locator('.loadout-dialog[open] > .ls-head button').click(); };
      const selectLearned=async()=>{
        await page.locator('[data-skill="V2-warrior-A01"]').click();
      };
      await page.locator('[data-skill="V2-warrior-A01"]').click();
      assert.match(await detail.locator('h2').innerText(),/剛断ち/);
      const open=detail.getByRole('button',{name:'詳細',exact:true});
      const modal=page.getByRole('dialog',{name:'剛断ち'});
      const beforePreview=(await state()).game.party[0];
      await open.click();
      assert.match(await modal.innerText(),/未習得/);
      const stats=dialog=>dialog.locator('.skill-details-values dt, .skill-details-values dd').allTextContents();
      const initialMp=(await detail.locator('.skill-learning-meta').innerText()).match(/MP\s*(\d+)/)[1];
      assert.deepEqual((await stats(modal)).slice(0,4),['基礎威力','1.2倍','消費MP',initialMp]);
      assert.doesNotMatch(await modal.innerText(),/Lv|強化内容|AP/);
      assert.equal(await modal.getByRole('button').count(),1);
      assert.ok(await modal.evaluate(el=>[el,...el.querySelectorAll('div')].every(x=>x.scrollWidth<=x.clientWidth+1)
        && el.getBoundingClientRect().right<=window.innerWidth && el.getBoundingClientRect().left>=0));
      await modal.getByRole('button',{name:'閉じる'}).click();
      await modal.waitFor({state:'detached'});
      assert.deepEqual((await state()).game.party[0],beforePreview);
      await detail.getByRole('button',{name:/覚える/}).click();
      const comparison=detail.locator('.skill-comparison');
      await comparison.waitFor();
      const values=label=>comparison.locator('.skill-compare-line').filter({hasText:label})
        .locator('span, strong').allTextContents();
      assert.deepEqual(await values('基本威力'),['基本威力※','100%','→','110%']);
      const mp=(await detail.locator('.skill-learning-meta').innerText()).match(/MP\s*(\d+)/)[1];
      assert.deepEqual(await values('消費MP'),['消費MP',mp,'→',mp]);
      assert.ok(await comparison.evaluate(el=>el.scrollWidth<=el.clientWidth &&
        el.getBoundingClientRect().right<=window.innerWidth && el.getBoundingClientRect().left>=0));
      // 初期20APから習得に10APを支払う。残り10APでは強化できない。
      assert.equal(beforePreview.ap,20);
      assert.equal((await state()).game.party[0].ap,10);
      assert.match(await detail.locator('.sl-pay').innerText(),/あと10 AP/);
      assert.equal(await page.locator('.sl-row.selected .sl-price .error').first().textContent(), '20 AP');
      assert.match(await page.locator('.sl-row.selected .sl-price').textContent(), /あと10 AP/);
      assert.ok(await detail.getByRole('button',{name:/Lv2へ強化/}).isDisabled());
      // テスト用セーブだけに不足分を加え、必要額ちょうどで強化と再読込を確認する。
      await page.evaluate(async () => {
        const { GameSession } = await import('./js/save.js?v=current-cleanup-1');
        const session = new GameSession();
        session.game.party[0].ap += 10;
        session.save();
      });
      await page.reload();
      await warrior.waitFor();
      await selectLearned();
      await comparison.waitFor();
      const ap=(await state()).game.party[0].ap;
      assert.equal(ap,20);
      await detail.getByRole('button',{name:/Lv2へ強化（AP 20）/}).click();
      await detail.getByRole('heading',{name:/剛断ち Lv2/}).waitFor();
      await page.reload();
      await warrior.waitFor();
      await selectLearned();
      await comparison.waitFor();
      assert.deepEqual(await values('基本威力'),['基本威力※','110%','→','120%']);
      await open.click();
      assert.deepEqual((await stats(modal)).slice(0,4),['基礎威力','1.32倍','消費MP',mp]);
      assert.doesNotMatch(await modal.innerText(),/Lv|強化内容|AP/);
      await page.keyboard.press('Escape');
      await modal.waitFor({state:'detached'});
      assert.ok(await open.evaluate(el=>el===document.activeElement));
      await closeCard();
      const beforeLoadout = (await state()).game.party[0];
      await page.locator('.member-skill-tabs').getByRole('button',{name:'セット'}).click();
      const pick = page.locator('.ls-pick').filter({hasText:'剛断ち'});
      await pick.click();
      const sheet = page.getByRole('dialog',{name:'装備中',exact:true});
      const actions = (width < 760 ? sheet : page.locator('.ls-detail')).locator('.ls-buttons');
      const inspect = actions.getByRole('button',{name:'詳細',exact:true});
      await inspect.click();
      assert.deepEqual((await stats(modal)).slice(0,4),['基礎威力','1.32倍','消費MP',mp]);
      await modal.getByRole('button',{name:'閉じる'}).click();
      await modal.waitFor({state:'detached'});
      assert.ok(await inspect.evaluate(el=>el===document.activeElement));
      assert.ok(await actions.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      if (width < 760) {
        await sheet.getByRole('button',{name:'閉じる'}).click();
        await sheet.waitFor({state:'detached'});
      }
      await page.getByRole('button',{name:'戦闘プレビュー'}).click();
      const preview = page.getByRole('dialog',{name:'戦闘プレビュー'});
      assert.match(await preview.locator('.ls-row').first().innerText(), /剛断ち Lv2/);
      await preview.getByRole('button',{name:'閉じる'}).click();
      await preview.waitFor({state:'detached'});
      assert.deepEqual((await state()).game.party[0],beforeLoadout);
      await page.locator('.member-skill-tabs').getByRole('button',{name:'習得'}).click();
      await page.locator('[data-kind="passives"]').click();
      await page.locator('.sl-row').filter({hasText:'武芸の基礎'}).click();
      await open.click();
      const passive=page.getByRole('dialog',{name:'武芸の基礎'});
      assert.deepEqual(await stats(passive),['力','+10%','最大HP','+10%']);
      assert.doesNotMatch(await passive.innerText(),/Lv|強化内容|消費MP|AP/);
      await passive.getByRole('button',{name:'閉じる'}).click();
      const upgraded=(await state()).game.party[0];
      assert.equal(upgraded.ap,0);
      assert.equal(upgraded.skillLevels['V2-warrior-A01'],2);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),learning);
      // 廃止済み共通スキルが残っていてもAPを返還せず、履歴UIを表示しない。
      await page.evaluate(async () => {
        const { GameSession } = await import('./js/save.js?v=current-cleanup-1');
        const session = new GameSession();
        session.game.party[0].common = ['vit1', 'cap2', 'mana2'];
        session.save();
      });
      await page.reload();
      await warrior.waitFor();
      assert.equal(await page.getByText(/旧スキルのAP返還履歴/).count(),0);
      assert.equal((await state()).game.party[0].ap, 0);
      assert.equal(Object.hasOwn((await state()).game.party[0],'common'),false);
      const skillDetails = await checkAllJobDetails(page, warrior, state);
      assert.equal((await state()).game.party[0].ap, 0);
      await checkLearningFlow(page, warrior, state, width);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,skillDetails,learningFlow:'pass',currentOnly:'pass',skillUpgrade:'pass',learning:'preserved',journal:'preserved',retiredMockCombat:'pass',errors}));
      await context.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
