const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8778';
const profiles = [[1280, 900, false], [390, 844, true], [320, 800, true]]
  .filter(([width]) => !process.env.TEST_WIDTH || Number(process.env.TEST_WIDTH) === width);
const key = 'englishQuest.save.v5';

(async () => {
  const packaged = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const launch = { executablePath: process.env.CHROMIUM_PATH ?? await packaged.executablePath(),
    args: packaged?.args ?? ['--no-sandbox'] };
  const results = [];
  for (const [width, height, mobile] of profiles) {
    const browser = await chromium.launch(launch);
    try {
      const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
      const page = await context.newPage();
      page.setDefaultTimeout(9000);
      const result = { width, height, mobile, checks: [], errors: [], failedResponses: [] };
      results.push(result);
      page.on('pageerror', e => result.errors.push(e.message));
      page.on('response', r => {
        if (r.status() >= 400 && r.url().startsWith(base + '/')) result.failedResponses.push([new URL(r.url()).pathname, r.status()]);
      });
      const url = path => base + '/game/' + path;
      const go = path => page.goto(url(path));
      const state = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
      const button = (name, exact = true) => page.getByRole('button', { name, exact });
      const overflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'horizontal overflow');
      const check = async (name, f) => {
        try { await f(); result.checks.push({ name, ok: true }); }
        catch (e) { result.checks.push({ name, ok: false, error: String(e.message).slice(0, 500), screen: (await page.locator('body').innerText()).slice(-460) }); }
      };
      await check('new-game', async () => {
        await go('index.html');
        assert.equal(await state(), null);
        await page.getByRole('link', { name: /パーティーを作る/ }).click();
        await button('この6人で冒険をはじめる').click();
        await page.waitForURL('**/game/index.html');
        const { game } = await state();
        assert.equal(game.gold, 10000);
        assert.equal(game.party.length, 6);
        const hands=await page.evaluate(async ids=>{const {loadGameData}=await import('/game/js/gamedata.js?v=fixed-release-1');const d=await loadGameData({fixedEquipmentPublicRelease:true});return ids.map(id=>d.fixedEquipmentCatalog.get(id).fixed.hands);},game.party.map(m=>m.equip.weapon.id));
        assert.ok(game.fixedEquipmentSchema);
        for (const [i,member] of game.party.entries()) {
          const { weapon, body, offhand } = member.equip;
          assert.equal(member.ap, 20);
          assert.ok(weapon && body);
          const twoHanded = hands[i]===2;
          assert.equal(offhand?.id, twoHanded ? undefined : 'shield_s1');
          assert.equal(Object.values(member.equip).filter(Boolean).length, twoHanded ? 2 : 3);
          assert.ok(Object.values(member.equip).filter(Boolean).every(g=>g.quality===0&&g.equipmentSchema===game.fixedEquipmentSchema));
        }
        await overflow();
      });
      await check('unpaid-dungeon-information', async () => {
        await go('dungeon.html');
        const grassland = button(/川沿いの草原/, false);
        assert.doesNotMatch(await grassland.innerText(), /★|[0-9]+(?:戦|階)/);
        await grassland.click();
        assert.doesNotMatch(await page.locator('.ex-prep > .ex-title').innerText(), /★|[0-9]+(?:戦|階)/);
        await overflow();
      });
      await check('guild-once-reload', async () => {
        await go('index.html?facility=guild');
        const region = page.getByRole('combobox', { name: '調査する地域' });
        await region.waitFor();
        assert.deepEqual(await region.locator('option').allTextContents(), ['リュミナ平原']);
        const info = page.getByRole('tab', { name: '情報を見る', exact: true });
        const rewards = page.getByRole('tab', { name: /^報酬受取/ });
        await rewards.click();
        await page.getByText('この地域に購入済みのダンジョン情報がありません。', { exact: true }).waitFor();
        await overflow();
        await info.click();
        const buy = button('ダンジョン情報を購入する（300 G）');
        const before = (await state()).game.gold;
        await page.getByText('観測・図鑑完成で素材報酬を受け取れます。', { exact: true }).waitFor();
        await buy.click();
        await page.waitForFunction(([k, amount]) => JSON.parse(localStorage.getItem(k)).game.gold === amount, [key, before - 300]);
        assert.equal(await buy.count(), 0);
        await rewards.click();
        await page.getByRole('region', { name: '川沿いの草原の調査報酬', exact: true }).waitFor();
        await overflow();
        await page.reload();
        await page.getByRole('tab', { name: '図鑑', exact: true }).waitFor();
        const { game } = await state();
        assert.equal(game.gold, before - 300);
        assert.equal(game.habitatPurchases.filter(x => x === 'map1_grassland').length, 1);
        assert.equal(game.habitatPurchasePrices.map1_grassland, 300);
        await page.getByRole('tab', { name: '図鑑', exact: true }).click();
        await overflow();
      });
      await check('uncollected-material-hints', async () => {
        // Independent save, so this fixture cannot affect the ordinary progression tests.
        const hintContext=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile});
        try {
          const hp=await hintContext.newPage();
          hp.setDefaultTimeout(15000);
          await hp.goto(url('package.json'));
          const source=await hp.evaluate(async()=>{
            const {loadGameData}=await import('/game/js/gamedata.js');
            const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
            const {GameSession}=await import('/game/js/save.js');
            const {MAGIC_STONE_UNIQUE_MATERIALS}=await import('/game/js/magic-stone-unique-data.js');
            const data=await loadGameData({fixedEquipmentPublicRelease:true}),game=createNewGame(data,defaultPartySpecs(data));
            game.catalog.monsters=['slime'];
            game.catalog.defeats={slime:4};
            game.catalog.encounterSites={slime:{map1_grassland:[1]}};
            new GameSession().startNew(game);
            return MAGIC_STONE_UNIQUE_MATERIALS.find(r=>r.enemyId==='slime');
          });
          const hintState=()=>hp.evaluate(k=>JSON.parse(localStorage.getItem(k)).game,key);
          const noTotals=async()=>assert.doesNotMatch(await hp.locator('body').innerText(),/固有素材\s+\d+\/\d+種判明|未確認\s+\d+種|固有素材 なし|全素材入手済み/);
          const fits=async()=>assert.ok(await hp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'material hint overflow');
          const panel=async(expected)=>{
            const root=hp.locator('.unique-source-panel');
            assert.equal(await root.count(),expected?1:0);
            if(expected){
              await root.locator('summary').click();
              assert.equal(await root.locator('summary').innerText(),'未入手素材');
              assert.equal(await root.locator('.unique-source-list li').count(),1);
              assert.ok((await root.innerText()).includes(source.name));
            }
            await noTotals();await fits();
          };
          const views=async(expected)=>{
            const before=await hintState();
            await hp.goto(url('dungeon.html'));
            const grass=hp.locator('.atlas-destination').filter({hasText:'川沿いの草原'});
            await grass.waitFor();
            const badge=grass.locator('.unique-source-summary');
            assert.equal(await badge.count(),expected?1:0);
            if(expected){
              assert.equal(await badge.innerText(),'未入手素材');
              const sameStyle=await grass.evaluate(card=>{
                const a=card.querySelector('.journey-discovery-status:not(.unique-source-summary)'),b=card.querySelector('.unique-source-summary');
                return a.parentElement===b.parentElement&&['fontSize','borderTopWidth','borderRadius','padding'].every(k=>getComputedStyle(a)[k]===getComputedStyle(b)[k]);
              });
              assert.ok(sameStyle,'exploration and material hint must share badge style');
            }
            assert.ok(!(await grass.innerText()).includes(source.name));
            await noTotals();await fits();
            await grass.click();await hp.locator('.ex-prep').waitFor();await panel(expected);
            await hp.goto(url('index.html?facility=guild'));
            await hp.locator('.guild-habitat-selectors').waitFor();
            await panel(expected);
            assert.deepEqual(await hintState(),before,'viewing the hint must not mutate the game');
          };
          await views(false);
          await hp.evaluate(async()=>{
            const {GameSession}=await import('/game/js/save.js');
            new GameSession().transactTown(g=>{g.catalog.defeats.slime=5;});
          });
          await views(true); // observed location, even before buying guild information
          await hp.getByRole('button',{name:'ダンジョン情報を購入する（300 G）',exact:true}).click();
          await hp.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).game.habitatPurchases.includes('map1_grassland'),key);
          await panel(true);
          await hp.evaluate(async(id)=>{
            const {GameSession}=await import('/game/js/save.js');
            const {recordStoredMaterials,consumeMaterials}=await import('/game/js/temple.js');
            const session=new GameSession();
            session.transactTown(g=>{g.storage.materials[id]=1;recordStoredMaterials(g);});
            session.transactTown(g=>consumeMaterials(g,{[id]:1}));
          },source.id);
          assert.equal((await hintState()).discoveredMaterials[source.id],true);
          assert.equal((await hintState()).storage.materials[source.id],undefined);
          await views(false); // after acquisition, consumption and a real page reload
        } finally { await hintContext.close(); }
      });
      await check('shop-direct-adventure-cutover', async () => {
        await go('index.html?facility=items');
        const region = page.getByRole('region', { name: '道具屋の施設' });
        const tab = name => region.getByRole('tab', { name, exact: true });
        await region.waitFor();
        const before = (await state()).game;
        assert.equal(await tab('調合台').count(),0);
        assert.equal(await tab('エッセンス交換').count(),0);
        assert.equal(await page.getByText(/同等級の混合交換/).count(),0);
        await button(/^回復薬[、×]/, false).waitFor();
        assert.equal((await state()).game.gold,before.gold);
        assert.deepEqual((await state()).game.items,before.items);
        await overflow();
      });
      await check('shop-purchase-modal', async () => {
        await go('index.html?facility=items');
        const potion = button(/^回復薬[、×]/, false);
        await potion.click();
        const before = (await state()).game;
        const purchase = button('1個買う');
        const modal = page.getByRole('dialog', { name: '購入を確認' });
        await purchase.click();
        await modal.getByRole('button', { name: 'キャンセル' }).click();
        assert.equal((await state()).game.gold, before.gold);
        await purchase.click();
        const priceText = await modal.locator('#shop-confirm-summary').innerText();
        const price = Number(priceText.match(/合計 ([0-9,]+) G/)[1].replaceAll(',', ''));
        await modal.getByRole('button', { name: '確定する' }).click();
        const after = (await state()).game;
        assert.equal(after.gold, before.gold - price);
        assert.equal(after.items.potion, (before.items.potion ?? 0) + 1);
        assert.equal(await modal.count(), 0);
      });
      await check('workshop-no-gear-crafting-or-dismantling', async () => {
        await go('index.html?facility=workshop');
        await page.getByRole('heading',{name:'魔石制作',exact:true}).waitFor();
        // #995 retired dismantling. Do not resurrect a paid/material-yield
        // gear operation just to satisfy this older browser check.
        assert.equal(await page.getByRole('heading',{name:'武器分解',exact:true}).count(),0);
        assert.equal(await button(/分解/,false).count(),0);
        assert.equal(await button('装備強化').count(),0);
        assert.equal(await button('エンチャント').count(),0);
        assert.equal(await button('制作').count(),0);
        await overflow();
      });
      await check('fixed-gear-sale-cancel-confirm-and-ownership', async () => {
        // Isolated earned-item transaction fixture; not natural acquisition.
        const fixture=await page.evaluate(async()=>{
          const {loadGameData}=await import('/game/js/gamedata.js?v=fixed-release-1');
          const {GameSession}=await import('/game/js/save.js?v=step9-debug-cleanup-1');
          const {makeFixedEquipmentGear}=await import('/game/js/fixed-equipment.js');
          const {sellPrice}=await import('/game/js/town.js');
          const data=await loadGameData({fixedEquipmentPublicRelease:true});
          const session=new GameSession();
          return session.transactTown(game=>{
            const model=game.party[0].equip.weapon.id;
            const sale=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,model,3);
            const protectedGear=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,model,0);
            protectedGear.locked=true;
            game.storage.gear.push(sale,protectedGear);
            return {saleUid:sale.uid,protectedUid:protectedGear.uid,price:sellPrice(data,sale)};
          });
        });
        await go('index.html?facility=items&tab=sell');
        await page.getByRole('heading',{name:'装備売却',exact:true}).waitFor();
        const before=(await state()).game;
        const target=page.locator('.fg-tile').filter({hasText:' +3'}).first();
        await target.click();
        const detail=page.locator('dialog.fg-dialog[open]');
        await detail.waitFor();
        assert.match(await detail.innerText(),new RegExp('売却額：\\s*'+fixture.price+' G'));
        page.once('dialog',d=>d.dismiss());
        await detail.getByRole('button',{name:'売却',exact:true}).click();
        // Cancellation leaves the item and every resource untouched.
        assert.deepEqual((await state()).game,before);
        await detail.getByRole('button',{name:'閉じる',exact:true}).click();
        await target.click();
        page.once('dialog',d=>d.accept());
        await detail.getByRole('button',{name:'売却',exact:true}).click();
        await page.waitForFunction(([k,uid])=>!JSON.parse(localStorage.getItem(k)).game.storage.gear.some(g=>g.uid===uid),[key,fixture.saleUid]);
        const after=(await state()).game;
        assert.equal(after.gold,before.gold+fixture.price);
        assert.deepEqual(after.storage.materials,before.storage.materials);
        assert.deepEqual(after.party.map(m=>m.equip),before.party.map(m=>m.equip));
        assert.deepEqual(after.storage.gear,before.storage.gear.filter(g=>g.uid!==fixture.saleUid));
        assert.equal(after.storage.gear.find(g=>g.uid===fixture.protectedUid).locked,true);
        await page.reload();
        await page.getByRole('heading',{name:'装備売却',exact:true}).waitFor();
        assert.deepEqual((await state()).game.storage.gear,after.storage.gear);
        assert.equal((await state()).game.gold,after.gold);
        await overflow();
      });
      await check('temple-and-party', async () => {
        await go('index.html?facility=temple');
        await page.getByRole('group', { name: '転職する仲間' }).getByRole('button', { name: 'アルス・戦士' }).click();
        await button('白魔道士・無料').click();
        await page.getByRole('heading', { name: '白魔道士', exact: true }).waitFor();
        await button('このジョブに転職する（無料）').waitFor();
        await page.getByText('得意武器', { exact: true }).waitFor();
        await overflow();
        await go('party.html');
        await button('1人目・アルス・戦士').click();
        await button('装備').click();
        await page.getByText(/^装備重量：/).waitFor();
        await button('おまかせ装備').click();
        await page.getByText(/^装備重量：/).waitFor();
        await button('スキル').click();
        await button('セット').click();
        await page.getByRole('heading', { name: 'スキルセット' }).waitFor();
        await overflow();
      });
      await check('records-and-journal', async () => {
        await go('records.html');
        await page.getByText('英語学習の統計', { exact: true }).waitFor();
        await overflow();
        await go('study.html');
        await button('記録する').waitFor();
        await overflow();
      });
      await check('region-name-and-map', async () => {
        await go('dungeon.html');
        const region = page.getByRole('combobox', { name: '冒険する地域' });
        await region.waitFor();
        assert.deepEqual(await region.locator('option').allTextContents(), ['リュミナ平原']);
        await page.getByText('探索の地図を見る', { exact: true }).click();
        await page.getByRole('heading', { name: 'リュミナ平原の地図', exact: true }).waitFor();
        const text = await page.locator('.journey-departure').textContent();
        assert.match(text, /リュミナの転移石/);
        assert.doesNotMatch(text, /MAP|ワールドストーン|ヴェルデン/);
        await overflow();
      });
      await check('quiz-and-save-reload', async () => {
        await go('dungeon.html');
        const grassland = button(/川沿いの草原/, false);
        assert.match(await grassland.innerText(), /★1\s+3戦/);
        await grassland.click();
        assert.match(await page.locator('.ex-prep > .ex-title').innerText(), /★1/);
        await page.getByRole('heading', { name: '川沿いの草原', exact: true }).waitFor();
        await overflow();
        await button('出発する').click();
        const attack = button('攻撃');
        await attack.waitFor();
        assert.equal(await page.locator('.battle-floor').innerText(), '1 / 3階');
        const enemy = page.locator('.battle-enemy[aria-haspopup="dialog"]').first();
        await enemy.click();
        const detail = page.getByRole('dialog').filter({ has: page.locator('.enemy-detail-body') });
        for (const name of ['属性相性', '状態異常相性', '使用技']) {
          await detail.getByRole('heading', { name, exact:true }).waitFor();
        }
        assert.equal(await detail.locator('.affinity-row').count(), 0);
        assert.match(await detail.innerText(), /未解放/);
        assert.equal(await detail.locator('.enemy-detail-action-name').count(), 0);
        await detail.getByRole('button', { name: '閉じる' }).click();
        await attack.click();
        const target = page.locator('.battle-enemy.targetable').first();
        if (await target.isVisible()) await target.click();
        const answers = page.locator('.battle-answers button');
        await answers.first().waitFor();
        const before = (await state()).run;
        assert.ok(before.battle.pending.question);
        await page.reload();
        await answers.first().waitFor();
        assert.deepEqual((await state()).run.battle.pending.question, before.battle.pending.question);
        await answers.nth(before.battle.pending.question.answerIndex).click();
        // Answer persistence uses an asynchronous cross-tab lock. Wait for the durable result.
        await page.locator('.battle-result').waitFor();
        await overflow();
      });
      if (process.env.TEST_EXPEDITION === '1') await check('battle-reward-and-feather-return', async () => {
        const first = await state();
        const closeout = page.getByRole('button', { name: /^帰還の羽で帰る/ });
        const out = page.locator('.battle-answers button');
        let answered = 1;
        for (let clicks = 0; clicks < 150 && !(await closeout.isVisible()); clicks++) {
          // The question/answer panel is inert while the shared learning lock is held.
          await page.waitForFunction(() => !document.querySelector('.battle-controls')?.inert);
          if (await closeout.isVisible()) break;
          const target = page.locator('.battle-enemy.targetable').first();
          if (await button('次へ').isVisible()) await button('次へ').click();
          else if (await out.first().isVisible()) {
            const pending = (await state()).run.battle.pending;
            await out.nth(pending.question.answerIndex).click();
            await page.locator('.battle-result').waitFor();
            answered++;
          } else if (await target.isVisible()) await target.click();
          else if (await button('攻撃').isVisible()) await button('攻撃').click();
          else if (await button('あきらめる').isVisible()) await button('あきらめる').click();
          else await page.waitForTimeout(150);
        }
        await closeout.waitFor();
        const win = await state();
        assert.ok(win.run.battlesDone >= 1);
        const ids = win.run.backpack.gear.map(g => g.uid);
        if (process.env.TEST_CARRY_PANEL === '1') {
          // 勝利直後は報酬→回復→仲間の状態。固定の次戦操作は末尾に残す。
          const victory = page.locator('.victory-screen');
          await victory.waitFor();
          const layout = await victory.evaluate(screen => {
            const rewards = screen.querySelector(':scope > .victory-rewards');
            const recovery = screen.querySelector('.ex-recover');
            const party = screen.querySelector(':scope > section.ex-box');
            return {
              ordered: rewards === screen.children[1]
                && rewards.nextElementSibling.contains(recovery)
                && recovery.getBoundingClientRect().bottom <= party.getBoundingClientRect().top
                && party.nextElementSibling === screen.querySelector(':scope > .ex-dock'),
              members: party.querySelectorAll('.ex-member').length,
            };
          });
          assert.deepEqual(layout, { ordered: true, members: 6 });
          const withItems = page.locator('.ex-recover button[data-items="true"]');
          const withoutItems = page.locator('.ex-recover button[data-items="false"]');
          assert.equal(await withItems.getAttribute('aria-label'), '道具を使用');
          assert.equal(await withoutItems.getAttribute('aria-label'), '道具を未使用');
          assert.equal(await withItems.getAttribute('aria-pressed'), 'true');
          await withoutItems.click();
          assert.equal(await withoutItems.getAttribute('aria-pressed'), 'true');
          const featherStatus = button('帰還の羽で帰る（所持1個）');
          await featherStatus.waitFor();
          assert.ok(await featherStatus.isEnabled());
          assert.equal(await closeout.count(), 1);
          assert.doesNotMatch(await page.locator('.ex-tools').innerText(), /未持ち帰り|遠征中に拾った装備|全滅時に失うもの/);
          await overflow();
          await page.reload();
          await featherStatus.waitFor();
          assert.ok(await featherStatus.isEnabled());
          assert.equal(await withoutItems.getAttribute('aria-pressed'), 'true');
          await withItems.click();
          assert.deepEqual((await state()).run.backpack, win.run.backpack);
          result.carry = { checkedAfterReload:true, victoryOrder: true };
        }
        await closeout.click();
        const modal = page.getByRole('dialog', { name: '町に帰りますか？' });
        await modal.getByRole('button', { name: '探索に戻る' }).click();
        assert.equal((await state()).game.items.return_feather, first.game.items.return_feather);
        await closeout.click();
        await modal.getByRole('button', { name: '使って帰還' }).click();
        await page.waitForFunction(k => !JSON.parse(localStorage.getItem(k)).run, key);
        const returned = await state();
        assert.equal(returned.game.items.return_feather ?? 0, (first.game.items.return_feather ?? 0) - 1);
        assert.ok(ids.every(id => returned.game.storage.gear.some(g => g.uid === id)));
        await go('index.html');
        await page.locator('#facility-list').waitFor();
        const town = await state();
        assert.equal(town.run, returned.run);
        assert.equal(town.game.gold, returned.game.gold);
        assert.deepEqual(town.game.storage.gear, returned.game.storage.gear);
        result.expedition = { answered, gearBanked: ids.length, gold: returned.game.gold - first.game.gold };
      });
      if (process.env.TEST_CARRY_PANEL === '1') await check('cleared-victory-priority', async () => {
        // 通常戦のセーブから分離し、最終戦勝利直前の現行セーブを実処理で準備する。
        const clearedContext = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
        try {
          const clearedPage = await clearedContext.newPage();
          clearedPage.setDefaultTimeout(15000);
          await clearedPage.goto(base + '/game/package.json');
          await clearedPage.evaluate(async () => {
            const { loadGameData } = await import('/game/js/gamedata.js');
            const { createNewGame, defaultPartySpecs } = await import('/game/js/game-state.js');
            const { GameSession } = await import('/game/js/save.js');
            const flow = await import('/game/js/dungeon.js');
            const data = await loadGameData({fixedEquipmentPublicRelease:true}), session = new GameSession();
            const game = createNewGame(data, defaultPartySpecs(data));
            delete game.items.return_feather;
            session.startNew(game);
            flow.startRun(data, session, { dungeonId: 'map1_grassland', stoneId: '00', seed: 48312, quizState: null });
            const win = final => {
              if (!session.run.battle) flow.startNextBattle(data, session);
              session.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
              session.run.battle.result = 'win';
              if (final) session.save();
              else { flow.afterBattle(data, session); flow.flushPendingLoot(data, session); }
            };
            while (session.run.floor < flow.runFloorCount(data, session.run)) win(false);
            win(true);
          });
          await clearedPage.goto(url('dungeon.html'));
          const town = clearedPage.getByRole('button', { name: '町に帰る', exact: true });
          const discoveries = clearedPage.locator('.ex-discoveries');
          await town.waitFor();
          const victory = clearedPage.locator('.victory-screen');
          await victory.waitFor();
          assert.equal(await victory.locator(':scope > :nth-child(2)').evaluate(el => el.matches('.victory-primary-actions')), true);
          assert.equal(await town.textContent(), '町に帰る');
          assert.equal(await clearedPage.getByRole('group', {name:'クリア後の行き先'}).count(), 0);
          assert.equal(await discoveries.locator('.ex-discovery').count(), 3);
          await clearedPage.waitForFunction(() => [...document.querySelectorAll('.ex-discovery img')].every(img => img.complete && img.naturalWidth > 0));
          const found = await discoveries.boundingBox(), home = await town.boundingBox();
          const rewards = await victory.locator('.victory-rewards').boundingBox();
          assert.ok(home.y + home.height <= found.y + 1 && found.y + found.height <= rewards.y + 1);
          assert.ok(home.height >= 44, 'return action is tappable');
          assert.equal(await victory.locator('.ex-recover').count(), 0);
          assert.ok(await clearedPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          await clearedPage.reload();
          await town.waitFor();
          assert.equal(await clearedPage.locator('.ex-field.ex-cleared > .victory-primary-actions').count(), 1);
          assert.equal(await discoveries.locator('.ex-discovery').count(), 3);
          const resumed = await town.boundingBox(), resumedDiscoveries = await discoveries.boundingBox();
          assert.ok(resumed.y + resumed.height <= resumedDiscoveries.y + 1);
          assert.equal(await clearedPage.locator('.ex-recover').count(), 0);
          await town.click();
          const dialog = clearedPage.getByRole('dialog', { name: '町に帰りますか？' });
          await dialog.getByRole('heading', { name: '持ち帰る戦利品' }).waitFor();
          assert.equal(await dialog.getByText(/羽を使わず/).count(), 0);
          assert.equal(await dialog.getByRole('button', { name: '無料で帰還', exact: true }).count(), 0);
          const before = await clearedPage.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
          await dialog.getByRole('button', { name: '町へ戻る', exact: true }).click();
          await clearedPage.waitForURL(url('index.html'));
          await clearedPage.locator('#facility-list').waitFor();
          const returned = await clearedPage.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
          assert.ok(!returned.run);
          assert.equal(returned.game.items.return_feather ?? 0, before.game.items.return_feather ?? 0);
          assert.equal(returned.game.gold, before.game.gold);
          for (const gear of before.run.backpack.gear)
            assert.equal(returned.game.storage.gear.filter(item => item.uid === gear.uid).length, 1);
          for (const [id, count] of Object.entries(before.run.backpack.materials))
            assert.equal(returned.game.storage.materials[id], (before.game.storage.materials[id] ?? 0) + count);
          assert.equal(returned.game.worldJourney.discoveryVersion, 1);
          assert.deepEqual(new Set(returned.game.worldJourney.seen), new Set(['01','02','08','13']));
          await clearedPage.goto(url('dungeon.html'));
          const destinations = clearedPage.locator('.atlas-destination');
          await destinations.first().waitFor();
          assert.equal(await destinations.count(), 4);
          assert.equal(await destinations.getByText('未踏破',{exact:true}).count(), 3);
          assert.equal(await destinations.getByText('探索完了',{exact:true}).count(), 1);
          await destinations.filter({hasText:'街道の井戸'}).click();
          await clearedPage.getByRole('button',{name:'出発する',exact:true}).click();
          await clearedPage.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).run?.dungeonId==='map1_well',key);
        } finally { await clearedContext.close(); }
      });
      if (process.env.TEST_EXPEDITION === '1') for(const region of [6,7]) await check('map-and-art-'+region, async () => {
        await go('dungeon.html');
        await page.locator('.journey-departure').waitFor();
        // このページだけで全地点を既知にする。ブラウザーのセーブは変更しない。
        const sizes = await page.evaluate(async ({game,region}) => {
          const {loadGameData} = await import('/game/js/gamedata.js');
          const {journeyMapDetails} = await import('/game/js/ui/world-journey-view.js');
          const {battleEnemyArt} = await import('/game/js/ui/enemy-sprite.js');
          const {expeditionBattleScene} = await import('/game/js/ui/scenery.js');
          const data = await loadGameData({fixedEquipmentPublicRelease:true});
          const nodes = data.worldRoutes.nodes.filter(n=>n.region===region);
          const map = game.worldJourney;
          map.stones.push(...data.worldRoutes.stones.map(s=>s.id));
          map.seen.push(...nodes.map(n=>n.key));
          map.visited.push(...nodes.map(n=>n.key));
          map.exits.push(...nodes.flatMap(n=>n.exits.map(e=>n.key+':'+e.to)));
          const view = journeyMapDetails({data,game,region});
          document.querySelector('.journey-departure').replaceChildren(view);
          const opened = new Promise(resolve=>view.addEventListener('toggle',resolve,{once:true}));
          view.open = true;
          await opened;
          const viewport=view.querySelector('.journey-map-scroll').getBoundingClientRect();
          const stone=view.querySelector('[data-map-focus]').getBoundingClientRect();
          if (stone.left < viewport.left || stone.right > viewport.right) throw Error('転移石が画面外です');
          const ids = new Set();
          const newStrongIds = new Set();
          const scenes = [];
          for (const node of nodes) {
            const scene = expeditionBattleScene(node.id);
            const layer = document.createElement('div');
            layer.className='scene-'+scene;
            view.append(layer);
            const bg = new Image();
            bg.src = new URL('/game/art/'+scene+'.webp',location.href).href;
            await bg.decode();
            if (!getComputedStyle(layer).getPropertyValue('--scene').includes(scene+'.webp')) throw Error(scene);
            scenes.push([bg.naturalWidth,bg.naturalHeight]);
            for (const {id} of node.habitat) {
              if (!id.startsWith('map'+region+'_') || ids.has(id) || newStrongIds.has(id)) continue;
              const monster=data.monsters.get(id);
              const newStrong=monster?.skillProfile?.strongExpansion===true;
              if(newStrong)newStrongIds.add(id);
              const art=battleEnemyArt(node.id,{monsterId:id,icon:monster?.icon});
              const sprite=art.querySelector('img');
              if (!sprite) {
                // STEP5 の新強敵は専用絵が未制作。既存絵の欠落は引き続き失敗とする。
                if (!newStrong || !monster.icon || art.textContent!==monster.icon) throw Error('画像または新強敵の絵文字がありません: '+id);
                continue;
              }
              await sprite.decode();
              if (sprite.naturalWidth!==sprite.width || sprite.naturalHeight!==sprite.height) throw Error(id);
              if(!newStrong)ids.add(id);
            }
          }
          return {sprites:ids.size, newStrongIds:[...newStrongIds].sort(), scenes, nodes:view.querySelectorAll('.journey-node').length};
        }, {game:(await state()).game,region});
        assert.equal(sizes.nodes,region===6?8:9);
        assert.equal(sizes.sprites,region===6?25:34);
        assert.deepEqual(sizes.newStrongIds,region===6?['map6_strong_046','map6_strong_048','map6_strong_049','map6_strong_050','map6_strong_051']:['map7_strong_052','map7_strong_053','map7_strong_055','map7_strong_056','map7_strong_057']);
        assert.deepEqual(sizes.scenes,Array(6).fill([320,180]));
        await overflow();
      });
    } finally { await browser.close(); }
  }
  console.log(JSON.stringify(results, null, 2));
  if (results.some(r => r.checks.some(c => !c.ok) || r.errors.length || r.failedResponses.length)) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });

