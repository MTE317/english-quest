const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL||'http://127.0.0.1:18769';
const cp=JSON.parse(fs.readFileSync(process.argv[2]));
const ms=()=>Date.now();
(async()=>{
 const pkg=require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:await pkg.executablePath(),args:pkg.args});
 try{
 for(const width of [390,1280]){
 const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
 const page=await context.newPage();page.setDefaultTimeout(15000);
 const errors=[],failed=[],dialogs=[],result={width};let stage;
 page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))failed.push([new URL(r.url()).pathname,r.status()])});
 page.on('dialog',async d=>{dialogs.push(d.message());if(d.message().includes('消費しますか？'))await d.accept();else await d.dismiss()});
 const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')));
 const measure=async(name,fn)=>{stage=name;const started=ms();const out=await fn();result[name]={ms:ms()-started,...out};console.log(JSON.stringify({width,stage,...result[name]}));};
 const overflow=()=>page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
 const labels=()=>page.locator('.storage-grid button').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label')));
 try{
 await page.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
 await page.goto(base+'/fixture');
 await page.evaluate(async ({game,learning})=>{
  const {GameSession}=await import('/game/js/save.js');
  for(const [key,value] of learning)localStorage.setItem(key,value);
  const s=new GameSession();if(!s.startNew(game))throw Error(s.loadError);
 },{game:cp.game,learning:cp.learning});
 await measure('upgrade',async()=>{
 let choice=await page.evaluate(async()=>{const {loadGameData}=await import('/game/js/gamedata.js');const {enhanceQuote}=await import('/game/js/workshop.js');const {starStonePlan}=await import('/game/js/workshop-materials.js');const data=await loadGameData();const game=JSON.parse(localStorage.getItem('englishQuest.save.v5')).game;return game.storage.gear.map(gear=>{const q=enhanceQuote(data,game,gear);return {gear,q,plan:q?.stone?.star?starStonePlan(game,q.stone):null}}).find(x=>x.q?.unlocked&&x.plan&&!x.plan.missing&&game.gold>=x.q.price)});
 if(!choice){
  await page.goto(base+'/game/index.html?facility=workshop');await page.getByRole('button',{name:'装備強化',exact:true}).waitFor();
  const notice=page.locator('.return-notice-dialog[open]');if(await notice.isVisible())await notice.getByRole('button',{name:'閉じる',exact:true}).click();
  await page.getByRole('button',{name:'分解',exact:true}).click();
  const beforeD=await state();
  // select actual unlocked spare item; no artificial resources.
  const spare=beforeD.game.storage.gear.find(g=>!g.locked&&g.enh===0&&g.id.includes('_t24'));
  await page.locator('[data-workshop-item="'+spare.uid+'"]').click();
  await page.getByRole('button',{name:'分解する',exact:true}).click();
  const dialog=page.getByRole('dialog');await dialog.waitFor();
  await dialog.getByRole('button',{name:/分解する|分解を実行/}).click();
  const afterD=await state();assert(!afterD.game.storage.gear.some(g=>g.uid===spare.uid));
  const newM=afterD.game.storage.materials,oldM=beforeD.game.storage.materials;
  result.dismantle={uid:spare.uid,delta:Object.fromEntries(Object.entries(newM).filter(([id,n])=>n!==(oldM[id]??0)).map(([id,n])=>[id,n-(oldM[id]??0)]))};
  if(await page.getByRole('dialog').isVisible())await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
  choice=await page.evaluate(async()=>{const {loadGameData}=await import('/game/js/gamedata.js');const {enhanceQuote}=await import('/game/js/workshop.js');const {starStonePlan}=await import('/game/js/workshop-materials.js');const data=await loadGameData();const game=JSON.parse(localStorage.getItem('englishQuest.save.v5')).game;return game.storage.gear.map(gear=>{const q=enhanceQuote(data,game,gear);return {gear,q,plan:q?.stone?.star?starStonePlan(game,q.stone):null}}).find(x=>x.q?.unlocked&&x.plan&&!x.plan.missing&&game.gold>=x.q.price)});
 }
 if(!choice)return {blocked:'No eligible stored gear even after one earned dismantle',dismantle:result.dismantle};
 const before=await state();
 await page.goto(base+'/game/index.html?facility=workshop');await page.getByRole('button',{name:'装備強化',exact:true}).click();
 await page.getByRole('group',{name:'装備の場所'}).getByRole('button',{name:'所持品',exact:true}).click();
 await page.locator('[data-workshop-item="'+choice.gear.uid+'"]').click();
 const detail=await page.locator('body').innerText();assert(detail.includes('消費内訳'));assert(detail.includes(choice.q.price.toLocaleString('ja-JP')));
 await page.getByRole('button',{name:'強化する',exact:true}).click();await page.waitForTimeout(200);
 const after=await state();assert.equal(before.game.gold-after.game.gold,choice.q.price);const gear=after.game.storage.gear.find(x=>x.uid===choice.gear.uid);assert.equal(gear.enh,choice.gear.enh+1);
 for (const [id,count] of Object.entries(choice.plan.payment))assert.equal((before.game.storage.materials[id]??0)-(after.game.storage.materials[id]??0),count);
 await page.reload();await page.getByRole('button',{name:'装備強化',exact:true}).waitFor();assert.deepEqual((await state()).game,after.game);
 return {uid:gear.uid,from:choice.gear.enh,to:gear.enh,price:choice.q.price,payment:choice.plan.payment,overflow:await overflow(),reload:true};
 });
 await measure('journal',async()=>{
 await page.goto(base+'/game/records.html?tab=log');await page.getByText('英語学習の統計',{exact:true}).waitFor();
 const text=await page.locator('body').innerText();assert(!/NaN|undefined|Infinity/.test(text));
 return {stats:text.split('\n').filter((x,i,a)=>/累積回答|学習した日数/.test(x)||/累積回答|学習した日数/.test(a[i-1]||'')),overflow:await overflow()};
 });
 await measure('catalogs',async()=>{
 await page.goto(base+'/game/index.html?facility=guild&tab=catalog');await page.getByRole('button',{name:'モンスター図鑑',exact:true}).waitFor();
 const notice=page.locator('.return-notice-dialog[open]');if(await notice.isVisible())await notice.getByRole('button',{name:'閉じる',exact:true}).click();
 const before=await state();await page.getByRole('button',{name:'モンスター図鑑',exact:true}).click();
 const grid=page.locator('.monster-catalog-grid');await grid.waitFor();const group=await grid.locator('button').count();
 const seen=grid.locator('button[aria-label*="討伐"]').first();await seen.click();
 const detail=await page.getByRole('region',{name:'モンスターの詳細'}).innerText();assert(!/NaN|undefined|Infinity/.test(detail));
 const pagination=page.getByRole('navigation',{name:'モンスター一覧のページ'});
 await pagination.getByRole('button',{name:'最後',exact:true}).click();
 const last=await grid.locator('button').count();assert.equal(last,26);
 assert.equal(await grid.locator('button[disabled][aria-label="未発見のモンスター"]').count(),last);
 await page.getByLabel('発見済みのみ').check();
 assert.equal(await grid.locator('button[disabled]').count(),0);
 const scroll=await grid.evaluate(x=>({h:x.clientHeight,scroll:x.scrollHeight}));
 await page.getByRole('button',{name:'エンチャント図鑑',exact:true}).click();await page.locator('.enchant-catalog').waitFor();
 const check=await page.evaluate(()=>{const root=document.querySelector('.enchant-catalog');let n=0;for(const t of root.querySelectorAll('[data-theme]')){t.click();const row=root.querySelector('[data-enchant]');if(!row)continue;row.click();const s=root.querySelector('select[aria-label="装備の★"]');s.value='12';s.dispatchEvent(new Event('change',{bubbles:true}));const detail=root.querySelector('.enchant-catalog-detail');if(/NaN|undefined|Infinity/.test(detail.textContent))throw Error('bad detail');n++}return n});
 assert.deepEqual((await state()).game,before.game);
 return {firstPage:group,lastPage:last,unknownHidden:true,scroll,affixThemes:check,overflow:await overflow(),unchanged:true};
 });
 result.errors=errors;result.failed=failed;result.dialogs=dialogs;assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 console.log(JSON.stringify({width,done:true,result}));
 }catch(e){process.exitCode=1;console.log(JSON.stringify({width,stage,error:e.stack,body:(await page.locator('body').innerText().catch(()=>'' )).slice(-1800),errors,failed,result}));}
 finally{await context.close()}
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
