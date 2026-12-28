const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL||'http://127.0.0.1:8812';
(async()=>{
 const {loadLiveData}=await import('../difficulty-design/live-data.mjs');
 const data=await loadLiveData();
 const {GameSession}=await import('../../js/save.js');
 const {MemoryStorage,seededRng}=await import('../../tests/helpers.js');
 const {createNewGame,defaultPartySpecs}=await import('../../js/game-state.js');
 const {rollOrdinaryBattleGear,dropRefreshPool}=await import('../../js/drop-refresh.js');
 const {enchantDefinition}=await import('../legacy-adventure-v3/workshop.js');
 const {SAVE_KEY,SAVE_V4_KEY}=await import('../../js/storage.js');
 const rng=seededRng(0x8676f701), storage=new MemoryStorage(), session=new GameSession({storage});
 const game=createNewGame(data,defaultPartySpecs(data));
 game.gold=10000;
 game.storage.materials.enchant_powder=8;
 game.storage.materials.essence_v2_life_1=3;
 assert(data.affixV2.randomOnHit.enabled);
 const v={onHitGeneration:data.affixV2.randomOnHit.generation,lineupGeneration:data.dropRefreshRoleIdentityVersion};
 const weight=(r)=>r.kind==='ring'?1:0;
 let ring;
 for(let n=0;n<5000&&!ring;n++)
  ring=rollOrdinaryBattleGear(data,game,1,rng,weight,v).find(x=>Object.hasOwn(x.affixes,'STATUS_ON_HIT:poison'));
 assert(ring,'fixture must draw a supported poison accessory from the live table');
 assert(enchantDefinition(data,ring).onHitAffixGeneration);
 game.storage.gear.push(ring);
 session.startNew(game);
 const entries=[SAVE_KEY,SAVE_V4_KEY].filter(k=>storage.getItem(k)).map(k=>[k,storage.getItem(k)]);
 const sp=require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await sp.executablePath(),headless:true,args:sp.args});
 try{
  for(const width of [320,390]){
   const context=await browser.newContext({viewport:{width,height:820},hasTouch:true,isMobile:true});
   await context.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
   const page=await context.newPage(), errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'/fixture');
   await page.evaluate(entries=>entries.forEach(([k,v])=>localStorage.setItem(k,v)),entries);
   await page.goto(base+'/game/index.html?facility=workshop&gear='+ring.uid);
   const reroll=page.getByRole('button',{name:/通常攻撃で毒.*数値を引き直す/});
   const selection=page.locator(`[data-workshop-item="${ring.uid}"]`);
   await selection.waitFor({timeout:10000});
   await selection.tap();
   await page.locator('summary').filter({hasText:'① 全再付与'}).tap();
   await page.locator('summary').filter({hasText:'② 数値だけ再抽選'}).tap();
   await reroll.waitFor({timeout:10000});
   const before=await reroll.innerText();
   assert.match(before,/[3-5](\.\d+)?%/);
   const essence=page.getByLabel(/追加エッセンス/);
   await essence.selectOption('essence_v2_life_1');
   assert.match(await page.getByText(/で出やすい効果/).innerText(),/通常攻撃で毒/);
   await reroll.tap();
   await page.getByText('9,975 G',{exact:true}).waitFor();
   const collapsed=page.locator('details:not([open]) > summary').filter({hasText:'② 数値だけ再抽選'});
   if(await collapsed.count())await collapsed.tap();
   const after=await reroll.innerText();
   assert.match(after,/[3-5](\.\d+)?%/);
   await page.reload();
   await selection.waitFor({timeout:10000});
   await selection.tap();
   await page.locator('summary').filter({hasText:'② 数値だけ再抽選'}).tap();
   assert.equal(await reroll.innerText(),after);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(errors,[]);
   console.log(width+'px：実ドロップ品の毒、エッセンス候補、数値再抽選、再読込');
   await context.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
