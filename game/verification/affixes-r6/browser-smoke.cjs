const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8787';
(async()=>{
  const [{loadData},{createNewGame,defaultPartySpecs},{makeGear},{GameSession},{MemoryStorage,readJson}]=await Promise.all([
    import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../js/character.js'),
    import('../../js/save.js'),import('../../tests/helpers.js'),
  ]);
  const data=loadData({worldLayout:'map5'}), game=createNewGame(data,defaultPartySpecs(data));
  game.gold=999999;game.storage.materials={essence_fire_1:2,enchant_powder:50};
  const stock=makeGear(game,'sword_t1',{rarity:'rare',affixes:{STR:8}});
  game.storage.gear=[stock];
  const mem=new MemoryStorage(), key='englishQuest.save.v2';
  new GameSession({storage:mem}).startNew(game);
  const original=mem.getItem(key);
  const bundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await bundle.executablePath(),args:bundle?.args??['--no-sandbox']});
  try{
    for(const width of [320,390])for(const generation of [0,2]){
      const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
      page.setDefaultTimeout(9000);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
      if(generation)await page.route('**/data/equipment_rules.json',route=>route.fulfill({
        contentType:'application/json',json:{...readJson('equipment_rules.json'),activeAffixGeneration:generation},
      }));
      await page.addInitScript(({key,original})=>{
        if(!sessionStorage.getItem('r6-fixture')){
          localStorage.setItem(key,original);localStorage.setItem('englishQuest.learning.v2','{"r6":"same"}');
          sessionStorage.setItem('r6-fixture','yes');
        }
      },{key,original});
      const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game,key);
      await page.goto(base+'/game/index.html?facility=workshop');
      const open=async()=>{
        await page.getByRole('button',{name:'装備強化・分解',exact:true}).click();
        await page.locator(`[data-workshop-item="${stock.uid}"]`).click();
      };
      await open();
      await page.getByText('① 全再付与',{exact:true}).click();
      await page.getByLabel('追加エッセンス／季節限定レア・ボス素材（任意・1個）').selectOption('essence_fire_1');
      if(generation)await page.getByText(/共通効果が1枠以上ある場合の初回/).waitFor();
      else assert.equal(await page.getByText(/共通効果が1枠以上ある場合の初回/).count(),0);
      await page.getByRole('button',{name:'すべて再抽選する'}).click();
      await page.getByText(/効果を[0-9]+個に再抽選した/).waitFor();
      const result=await saved(), item=result.storage.gear.find(g=>g.uid===stock.uid);
      assert.equal(item.effectSchema??0,generation);
      assert.equal(result.storage.materials.essence_fire_1,1);
      assert.ok(result.storage.materials.enchant_powder<50);
      if(generation)assert.equal(item.affixContext.source,'workshop');
      await page.reload();await open();
      assert.deepEqual(await saved(),result);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),'{"r6":"same"}');
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,generation,reforgedOnce:true,reloaded:true,errors}));
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
