const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8789';
(async()=>{
  const [{loadData},{createNewGame,defaultPartySpecs},{readJson}]=await Promise.all([
    import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../tests/helpers.js'),
  ]);
  const data=loadData({worldLayout:'map5',rules:'legacy'}), key='englishQuest.save.v2';
  const game=createNewGame(data,defaultPartySpecs(data));
  game.facilities.workshop=7;game.facilities.alchemy=7;game.gold=100000;
  game.storage.materials={map5_tower_arkon_core:1,essence_soul_3:1,essence_humanoid_demon_3:1,map5_null_eyris_mat:2};
  const fixture=JSON.stringify({version:3,savedAt:0,game,run:null});
  const bundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await bundle.executablePath(),args:bundle?.args??['--no-sandbox']});
  try{
    for(const width of [320,390])for(const generation of [0,2]){
      const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
      const errors=[];
      page.setDefaultTimeout(8000);
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
      await page.route('**/data/equipment_rules.json',route=>route.fulfill({
        contentType:'application/json',json:{...readJson('equipment_rules.json'),activeAffixGeneration:generation,activeHandsGeneration:generation?1:0},
      }));
      await page.route('**/data/combat_rules.json',route=>route.fulfill({
        contentType:'application/json',json:{...readJson('combat_rules.json'),activeGeneration:generation?1:0},
      }));
      await page.addInitScript(({key,fixture})=>{
        if(!sessionStorage.recipeSupply){
          localStorage.setItem(key,fixture);sessionStorage.recipeSupply='1';
        }
      },{key,fixture});
      const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem('englishQuest.save.v4')??localStorage.getItem(k)).game,key);
      await page.goto(base+'/game/index.html?facility=workshop');
      await page.getByLabel('装備種別').selectOption('armor');
      await page.locator('.workshop-filters select').filter({has:page.locator('option[value="7"]')}).selectOption('7');
      await page.getByRole('button',{name:/^衛兵王の兜/}).click();
      const details=page.getByRole('region',{name:'選択した内容の詳細'});
      assert.match(await details.innerText(),generation?/駆動核/:/聖なる鹿の神気の結晶/);
      const make=page.getByRole('button',{name:'制作する',exact:true});
      assert.equal(await make.isEnabled(),Boolean(generation), (await details.innerText()) + ' ' + JSON.stringify((await saved()).facilities));
      if(generation)await make.click();
      await page.getByRole('button',{name:'調合台',exact:true}).click();
      await page.getByRole('button',{name:/^大いなる力の薬/}).click();
      assert.match(await details.innerText(),generation?/★7以上の通常素材 ×2/:/★7以上のまれな素材 ×2/);
      const brew=page.getByRole('button',{name:'調合する',exact:true});
      assert.equal(await brew.isEnabled(),Boolean(generation));
      if(generation)await brew.click();
      const post=await saved();
      const cost=Number(data.recipes.find(x=>x.id==="craft_heavy_head_s7").gold)+Number(data.alchemyRecipes.find(x=>x.id==="rc_buff_str_3").gold);
      assert.equal(post.gold,game.gold-(generation?cost:0));
      assert.equal(post.items.buff_str_3??0,generation?2:0);
      assert.equal(post.storage.gear.filter(g=>g.id==='craft_heavy_head_s7').length,generation?1:0);
      assert.deepEqual(post.storage.materials,generation?{}:game.storage.materials);
      await page.reload();
      await page.getByRole('button',{name:'調合台',exact:true}).waitFor();
      assert.deepEqual(await saved(),post);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,generation,priceAndMaterialsMatch:true,productionAndAlchemy:generation===2,retainedAfterReload:true,errors}));
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
