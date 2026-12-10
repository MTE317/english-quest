const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve,extname}=require('node:path');
const {chromium}=require('playwright-core');
const root=resolve(__dirname,'../../..'),origin='http://english-quest.test';
const types={'.html':'text/html','.json':'application/json','.js':'text/javascript','.css':'text/css',
  '.png':'image/png','.webp':'image/webp','.csv':'text/csv','.mp3':'audio/mpeg','.svg':'image/svg+xml'};
(async()=>{
 const pack=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await pack.executablePath(),
   headless:true,args:pack?.args??['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const width of [320,390]){
   const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true});
   try{
    await ctx.route('**/*',route=>{
     const url=new URL(route.request().url());
     if(url.origin!==origin)return route.abort();
     if(url.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
     const path=resolve(root,'.'+decodeURIComponent(url.pathname));
     if(!path.startsWith(root+'/'))return route.abort();
     try{return route.fulfill({contentType:types[extname(path)]??'application/octet-stream',body:readFileSync(path)});}
     catch{return route.fulfill({status:404,body:'not found'});}
    });
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(15000);
    await page.goto(origin+'/fixture');
    const {uid,rarity} = await page.evaluate(async()=>{
     const {loadGameData}=await import('/game/js/gamedata.js');
     const {GameSession}=await import('/game/js/save.js');
     const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
     const {rollOrdinaryBattleGear}=await import('/game/js/drop-refresh.js');
     const data=await loadGameData(),s=new GameSession(),g=createNewGame(data,defaultPartySpecs(data));
     g.gold=100000;g.storage.materials={enchant_powder:50,essence_life_1:4};
     let stock=null;let seed=312;
     const rng=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/0x100000000);
     for(let i=0;i<500&&!stock;i++)stock=rollOrdinaryBattleGear(data,g,1,rng,undefined,{mndGeneration:1})
       .find(x=>Object.hasOwn(x.affixes,'MND'));
     if(!stock)throw Error('Missing deterministic MND fixture');
     g.storage.gear=[stock];s.startNew(g);
     return {uid:stock.uid,rarity:stock.rarity};
    });
    const open=async()=>{
      await page.locator(`[data-workshop-item="${uid}"]`).click();
    };
    const state=()=>page.evaluate(id=>{
     const game=JSON.parse(localStorage.getItem('englishQuest.save.v4')).game;
     return {gear:game.storage.gear.find(item=>item.uid===id),stock:game.storage.materials,gold:game.gold};
    },uid);
    await page.goto(origin+'/game/index.html?facility=workshop');
    await open();
    const before=await state();
    await page.getByText("② 数値だけ再抽選",{exact:true}).click();
    const numeric=page.getByRole('button',{name:/MND.*数値を引き直す/});
    await numeric.click();
    await page.getByText(/MND \+\d+ に変わった/).waitFor();
    const rolled=await state();
    assert.equal(rolled.stock.enchant_powder,before.stock.enchant_powder-1);
    assert.equal(rolled.gear.rarity,rarity);
    assert.equal(rolled.gear.affixContext.mndAffixGeneration,1);
    await page.getByText('① 全再付与',{exact:true}).click();
    await page.getByLabel('追加エッセンス（任意・1個）').selectOption('essence_life_1');
    await page.getByText(/生命のエッセンス.*で出やすい効果：.*MND/).waitFor();
    await page.getByRole('button',{name:'すべて再抽選する'}).click();
    await page.getByText(/効果を[0-9]+個に再抽選した/).waitFor();
    const reforged=await state();
    assert.equal(reforged.stock.enchant_powder,rolled.stock.enchant_powder-3);
    assert.equal(reforged.stock.essence_life_1,3);
    assert.equal(reforged.gear.rarity,rarity);
    assert.equal(reforged.gear.affixContext.mndAffixGeneration,1);
    assert.equal(Object.keys(reforged.gear.affixes).length,Object.keys(before.gear.affixes).length);
    await page.reload();await open();
    assert.deepEqual(await state(),reforged);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,mndNumeric:true,guidance:true,fullReforge:true,reload:true,pageErrors:0}));
   }finally{await ctx.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
