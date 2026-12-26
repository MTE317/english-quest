const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8862';
(async()=>{
  const {buildGameData}=await import('../../js/gamedata.js');
  const {loadRaw}=await import('../monster-materials-v2/supply.mjs');
  const {readJson,MemoryStorage}=await import('../../tests/helpers.js');
  const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
  const {makeGear,gearDef,aptitudeGrade}=await import('../../js/character.js');
  const {rollDropRefreshGearSet}=await import('../../js/drop-refresh.js');
  const {GameSession}=await import('../../js/save.js');
  const {SAVE_V4_KEY,SAVE_KEY}=await import('../../js/storage.js');
  const raw={...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
  raw.balance.loot_refresh.active=true;
  raw.balance.loot_refresh.rarityFirst.enabled=true;
  const data=buildGameData(raw), g=createNewGame(data,defaultPartySpecs(data));
  let rolls=[0,0,0,.7];
  const [katana]=rollDropRefreshGearSet(data,g,{monsterId:'slime'},1,()=>rolls.shift()??.42,
    row=>Number(row.category==='weapon'&&row.kind==='katana'),true);
  const def=gearDef(data,katana), job=data.jobsById.get('samurai').name;
  assert.equal(def.kind,'katana');
  assert.equal(aptitudeGrade(data,'samurai',def),'S');
  g.storage.gear.push(katana,...Array.from({length:299},()=>makeGear(g,'sword_t2')));
  g.storage.materials.slime_mat=7;
  const storage=new MemoryStorage(),session=new GameSession({storage});
  session.startNew(g);
  const seed=[SAVE_V4_KEY,SAVE_KEY].flatMap(k=>storage.getItem(k)?[[k,storage.getItem(k)]]:[]);
  const mod=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await mod.executablePath(),args:mod?.args??['--no-sandbox']});
  try{
    for(const width of [320,390]){
      const ctx=await browser.newContext({viewport:{width,height:820},hasTouch:true,isMobile:true});
      await ctx.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
      await ctx.route('**/data/balance.json*',r=>r.fulfill({contentType:'application/json',body:JSON.stringify(raw.balance)}));
      const p=await ctx.newPage(), errors=[];
      p.setDefaultTimeout(12000);
      p.on('pageerror',e=>errors.push(e.message));
      const open=name=>p.goto(base+'/game/'+name);
      const button=name=>p.getByRole('button',{name,exact:true});
      const getState=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),SAVE_V4_KEY);
      await p.goto(base+'/fixture');
      await p.evaluate(entries=>entries.forEach(([k,v])=>localStorage.setItem(k,v)),seed);
      await open('party.html?tab=storage');
      await button('装備').tap();
      const list=p.getByRole('group',{name:'所持品一覧'});
      assert.equal(await list.getByRole('button').count(),48);
      await p.getByRole('searchbox',{name:'名前検索'}).fill(def.name);
      assert.equal(await list.getByRole('button').count(),1);
      await p.getByText('装備可能なジョブ',{exact:true}).tap();
      await p.getByText('適性 S：',{exact:true}).waitFor();
      await button('売却・分解から保護する').tap();
      assert.equal((await getState()).game.storage.gear.find(x=>x.uid===katana.uid).locked,true);
      await p.reload();
      await button('装備').tap();
      await p.getByRole('searchbox',{name:'名前検索'}).fill(def.name);
      await button('保護を解除する').waitFor();

      await open('index.html?facility=items');
      await p.getByText('売る',{exact:true}).tap();
      await p.getByText('まとめて売却',{exact:true}).tap();
      const bulk=p.locator('details.bulk-dismantle[open]');
      await bulk.getByText('★1',{exact:true}).tap();
      await bulk.getByText('レア',{exact:true}).tap();
      assert.equal(await bulk.getByRole('button',{name:'0個をまとめて売却'}).isDisabled(),true);

      await open('party.html?tab=storage');
      await button('装備').tap();
      await p.getByRole('searchbox',{name:'名前検索'}).fill(def.name);
      await p.getByRole('link',{name:'神殿でジョブ解放・転職'}).tap();
      await button(job+'、3,000 G').tap();
      await button('解放する（3,000 G）').tap();
      await button(job+'、解放済み').waitFor();
      await button('ジョブチェンジ').tap();
      await button(job).tap();
      p.once('dialog',d=>d.accept());
      await button('このジョブに転職する（500 G）').tap();
      await button(job+'・現在のジョブ').waitFor();
      await open('party.html');
      await p.locator('.roster-card').first().tap();
      await button('装備').tap();
      await p.locator('.equipment-slots > li').first().getByRole('button').tap();
      await p.getByLabel('武器種類',{exact:true}).selectOption('katana');
      await p.locator('[data-gear-uid="'+katana.uid+'"]').tap();
      await button('この装備に替える').tap();
      await p.locator('.equipment-slots > li').first().getByText(new RegExp(def.name)).waitFor();
      const s=(await getState()).game;
      assert.equal(s.party[0].job,'samurai');
      assert.equal(s.party[0].equip.weapon.uid,katana.uid);
      assert.equal(s.party[0].equip.weapon.locked,true);
      assert.equal(s.storage.materials.slime_mat,7);
      assert.equal(s.gold,g.gold-3500);
      assert.equal(s.storage.gear.length,300); // Displaced starter weapon returns to storage.
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.deepEqual(errors,[]);
      console.log(width+'px: 300個の検索・48件表示、保護と一括売却除外、刀から侍の解放・転職・装備まで完了');
      await ctx.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
