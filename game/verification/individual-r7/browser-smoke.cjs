const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8789';
(async()=>{
  const [{loadData},{createNewGame,defaultPartySpecs},{makeGear},{GameSession},{MemoryStorage,readJson},{parseAmounts}]=await Promise.all([
    import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../js/character.js'),
    import('../../js/save.js'),import('../../tests/helpers.js'),import('../../js/csv.js')
  ]);
  const data=loadData({worldLayout:'map5',rules:'legacy'}), key='englishQuest.save.v2',id='cr1_sword';
  const bundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await bundle.executablePath(),args:bundle?.args??['--no-sandbox']});
  try{
    for(const width of [320,390])for(const generation of [0,2]){
      const game=createNewGame(data,defaultPartySpecs(data));
      const recipe=generation?data.individualEquipment.recipes.get(id):data.recipes.find(r=>r.id===id);
      const prior=makeGear(game,'sword_t1',{affixes:{STR:6},enh:4});game.storage.gear=[prior];
      game.gold=100000;game.storage.materials=Object.fromEntries(parseAmounts(recipe.materials).map(({id,count})=>[id,count]));
      const mem=new MemoryStorage();new GameSession({storage:mem}).startNew(game);
      const original=mem.getItem(key),page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
      page.setDefaultTimeout(10000);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
      await page.route('**/data/equipment_rules.json',route=>route.fulfill({
        contentType:'application/json',json:{...readJson('equipment_rules.json'),activeAffixGeneration:generation,activeHandsGeneration:generation?1:0},
      }));
      await page.route('**/data/combat_rules.json',route=>route.fulfill({
        contentType:'application/json',json:{...readJson('combat_rules.json'),activeGeneration:generation?1:0},
      }));
      await page.addInitScript(({key,original})=>{
        if(!sessionStorage.getItem('r7-fixture')){
          localStorage.setItem(key,original);sessionStorage.setItem('r7-fixture','1');
          localStorage.setItem('englishQuest.learning.v2','{"r7":"same"}');
        }
      },{key,original});
      const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem('englishQuest.save.v4')??localStorage.getItem(k)).game,key);
      await page.goto(base+'/game/index.html?facility=workshop');
      await page.getByRole('button',{name:/^小鬼狩りの剣/}).click();
      assert.equal(await page.getByLabel('制作方法').count(),generation?0:1);
      const expectedFeature=generation?/武器特性：系統共通の追加効果なし/:/武器特性：.*MP消費を10%抑える/;
      await page.getByText(expectedFeature).first().waitFor();
      assert.equal((await saved()).individualWeaponRules??false,generation===2);
      await page.getByRole('button',{name:'制作する',exact:true}).click();
      const next=await saved(),item=next.storage.gear.find(g=>g.id===id);
      assert.ok(item);assert.notEqual(item.uid,prior.uid);
      assert.equal(item.effectSchema??0,generation);
      assert.equal(next.gold,game.gold-Number(recipe.gold));
      assert.deepEqual(next.storage.gear.find(g=>g.uid===prior.uid),prior);
      await page.reload();
      await page.getByRole("button",{name:/^小鬼狩りの剣/}).click();
      await page.getByRole('button',{name:'制作する',exact:true}).waitFor();
      assert.deepEqual(await saved(),next);
      await page.getByText(expectedFeature).first().waitFor();
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),'{"r7":"same"}');
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,generation,producedOnce:true,priorItemKept:true,learnedHistoryKept:true,weaponCategoryMatchesGeneration:true,errors}));
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
