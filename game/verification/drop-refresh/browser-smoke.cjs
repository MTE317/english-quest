const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const override=process.env.RARITY_FIRST;
const base = process.env.BASE_URL || 'http://127.0.0.1:8788';
(async()=>{
  const {buildGameData}=await import('../../js/gamedata.js');
  const {loadRaw}=await import('../monster-materials-v2/supply.mjs');
  const {readJson,MemoryStorage}=await import('../../tests/helpers.js');
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {GameSession}=await import('../../js/save.js');
  const {startRun,startNextBattle,afterBattle,chooseWorldBounty}=await import('../../js/dungeon.js');
  const {SAVE_V4_KEY,SAVE_KEY}=await import('../../js/storage.js');
  const raw=loadRaw();
  raw.balance.loot_refresh.active=true;
  if(override!=null)raw.balance.loot_refresh.rarityFirst.enabled=override==='1';
  const ranked=raw.balance.loot_refresh.rarityFirst.enabled;
  raw.materialCraftRecipes=readJson('material_craft_recipes_v2.json');
  raw.recipeUnlocks=readJson('legacy/recipe_unlocks.json');
  const data=buildGameData(raw);
  assert.ok(data.items.has('drop_incense_sword_1'),'実装済みの調合アイテムを試験する');
  function fixture(seed) {
    const storage=new MemoryStorage(), session=new GameSession({storage});
    const game=createNewGame(data,defaultPartySpecs(data));
    game.habitatPurchases=['map1_grassland'];
    game.catalog={gear:[],monsters:['slime'],defeats:{slime:30}};
    game.pendingRecipeUnlocks=['sword_t2']; // Replacement UI must not show this obsolete dialog.
    game.storage.materials.mana_star_1=50;
    session.startNew(game);
    startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed,quizState:{asked:0}});
    for(let i=0;i<3;i++){
      startNextBattle(data,session);
      if(session.run.state==='bounty_choice') chooseWorldBounty(data,session,'skip',session.run.bountyEncounter.instanceId);
      session.updateRun(run=>{
        run.battle.enemies.forEach(enemy=>{enemy.hp=0;});
        run.battle.result='win';
      });
      if(i<2)afterBattle(data,session);
    }
    return {storage,session};
  }
  const keys=[SAVE_V4_KEY,SAVE_KEY];
  const snapshot=(storage)=>keys.flatMap(key=>storage.getItem(key)?[[key,storage.getItem(key)]]:[]);
  let pending, count, reward;
  for(let seed=1;seed<=200;seed++){
    const {storage,session}=fixture((seed*0x45d9f3b)>>>0);
    const candidate=snapshot(storage);
    const result=afterBattle(data,session);
    if(result.loot.gear.length){
      pending=candidate;reward=result.loot.gear.length;count=session.run.backpack.gear.length;
      break;
    }
  }
  assert.ok(pending,'最終戦で装備をドロップする再現シード');
  const mod=process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await mod.executablePath(),args:mod?.args??['--no-sandbox']});
  try{
    for(const width of [320,390]){
      const context=await browser.newContext({viewport:{width,height:820},hasTouch:true,isMobile:true});
      if(override!=null) await context.route('**/data/balance.json*',r=>r.fulfill({json:raw.balance}));
      await context.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
      const page=await context.newPage(), errors=[];
      page.setDefaultTimeout(15000);
      page.on('pageerror',error=>errors.push(error.message));
      const open=path=>page.goto(base+'/game/'+path);
      await page.goto(base+'/fixture');
      await page.evaluate(entries=>entries.forEach(([key,value])=>localStorage.setItem(key,value)),pending);
      await open('dungeon.html');
      const rewardItems=page.getByRole('list',{name:'獲得装備一覧'});
      await rewardItems.waitFor();
      assert.equal(await rewardItems.getByRole('button').count(),reward);
      await rewardItems.getByRole('button').first().tap();
      await page.getByText('装備可能なジョブ',{exact:true}).waitFor();
      assert.equal(await page.getByText('探索で発見',{exact:true}).count(),0);
      await page.getByRole('button',{name:'町に帰る（拾った物は持ち帰る）',exact:true}).tap();
      await page.getByRole('heading',{name:'持ち帰った装備'}).waitFor();
      assert.equal(await rewardItems.getByRole('button').count(),count);
      await rewardItems.getByRole('button').first().tap();
      await page.getByText('装備条件・性能比較',{exact:true}).waitFor();
      await open('index.html?facility=workshop');
      await page.getByText('冒険で手に入れた装備を強化・エンチャント・分解できます。').waitFor();
      assert.equal(await page.getByRole('button',{name:'制作する',exact:true}).count(),0);
      assert.equal(await page.locator('#recipe-unlock-title').count(),0);
      await page.getByText('強化する',{exact:true}).first().waitFor();
      await open('index.html?facility=items');
      await page.getByRole('button',{name:'調合台',exact:true}).tap();
      await page.locator('.brew-kind select').selectOption('incense');
      await page.getByText(/剣の探索香 ★1/).first().waitFor();
      await page.locator('.brew-star select').selectOption('2');
      await page.getByText(/剣の探索香 ★2/).first().waitFor();
      await page.locator('.brew-star select').selectOption('1');
      await page.locator('[data-workshop-item="rc_drop_incense_sword_1"]').tap();
      await page.getByRole('button',{name:'調合する',exact:true}).tap();
      await page.getByText(/剣の探索香 ★1を 1 個作った/).waitFor();
      await open('index.html?facility=guild&tab=habitat');
      await page.getByText(/共通装備の内訳（探索香なし）/).waitFor();
      assert.equal(await page.getByText(/討伐レシピ|レシピあり/).count(),0);
      await page.getByRole('button',{name:/スライム/}).first().tap();
      await page.getByText(ranked ? /通常戦：共通装備2〜4点.*魔素 ★1/ : /装備ドロップ：15%.*魔素 ★1/).waitFor();
      await open('index.html?facility=guild&tab=catalog');
      await page.getByRole('button',{name:'装備図鑑',exact:true}).tap();
      await page.getByText(/共通 [1-9]\d* \/ \d+/).waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await open('index.html?facility=temple');
      await page.getByRole('button',{name:'ジョブ解放',exact:true}).tap();
      const unlock=page.getByRole('group',{name:'解放するジョブ'});
      const paidJob=unlock.getByRole('button',{name:/、3,000 G$/}).first();
      const job=(await paidJob.getAttribute('aria-label')).split('、')[0];
      await paidJob.tap();
      await page.getByRole('button',{name:'解放する（3,000 G）',exact:true}).tap();
      await unlock.getByRole('button',{name:job+'、解放済み',exact:true}).waitFor();
      await page.getByRole('button',{name:'ジョブチェンジ',exact:true}).tap();
      await page.getByRole('group',{name:'転職できるジョブ'}).getByRole('button',{name:job,exact:true}).tap();
      page.once('dialog',dialog=>dialog.accept());
      await page.getByRole('button',{name:'このジョブに転職する（500 G）',exact:true}).tap();
      await page.getByRole('group',{name:'転職できるジョブ'}).getByRole('button',{name:job+'・現在のジョブ',exact:true}).waitFor();
      await open('dungeon.html');
      await page.getByLabel(/探索香（1遠征に1個/).selectOption('drop_incense_sword_1');
      await page.getByRole('button',{name:'出発する',exact:true}).tap();
      await page.getByText(/使用中：剣の探索香 ★1/).first().waitFor();
      await page.reload();
      await page.getByText(/使用中：剣の探索香 ★1/).first().waitFor();
      assert.deepEqual(errors,[]);
      console.log(width+'px：戦闘・帰還の装備比較、制作非表示、探索香の調合・出発・再読込、ギルド・図鑑、神殿3,000G解放と500G転職');
      await context.close();
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
