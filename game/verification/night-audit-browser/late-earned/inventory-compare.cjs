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
 await measure('inventory',async()=>{
 await page.goto(base+'/game/party.html?tab=storage');await page.locator('.storage-grid').waitFor();
 const before=await state();assert.equal(before.game.gold,cp.game.gold);assert.equal(before.game.storage.gear.length,40);
 const expected=await page.evaluate(async()=>{const {loadGameData}=await import('/game/js/gamedata.js');const {storageEntries,sortStorage}=await import('/game/js/storage-list.js');const data=await loadGameData();const g=JSON.parse(localStorage.getItem('englishQuest.save.v5')).game;const rows=storageEntries(data,g,'materials');const label=e=>e.name+'、'+e.description+'、所持'+e.owned+'個';return {sorted:sortStorage(rows,'rank_desc').map(label),count:sortStorage(rows,'count').map(label)}});
 const all=[...await labels()],counts=[all.length];while(await page.locator('[data-storage-page=next]').isEnabled()){await page.locator('[data-storage-page=next]').click();const xs=await labels();counts.push(xs.length);all.push(...xs)}assert.deepEqual(all,expected.sorted);
 await page.getByLabel('所持品の並べ替え').selectOption('count');await page.locator('[data-storage-page=first]').click().catch(()=>{});assert.deepEqual(await labels(),expected.count.slice(0,48));
 await page.locator('[data-storage-tab=gear]').click();const gear=await labels();assert.equal(gear.length,40);
 await page.getByLabel('★',{exact:true}).selectOption('12');assert.equal((await labels()).length,32);
 await page.getByLabel('装備部位').selectOption('weapon');assert.equal((await labels()).length,11);
 assert.deepEqual((await state()).game,before.game);
 return {counts,gear:gear.length,star12:32,star12weapons:11,overflow:await overflow(),unchanged:true};
 });
 await measure('compareEquip',async()=>{
 await page.goto(base+'/game/party.html?tab=members');
 await page.getByRole('button',{name:/^1人目/}).click();await page.getByRole('button',{name:'装備',exact:true}).click();
 await page.getByRole('button',{name:/^武器、/}).click();
 const candidate=page.locator('[data-gear-uid]:not(:has(.equipment-unavailable))').first();await candidate.waitFor();
 const uid=Number(await candidate.getAttribute('data-gear-uid'));const original=await state();
 await candidate.click();const dialog=page.locator('.equipment-compare-dialog');await dialog.waitFor();
 const detail=await dialog.innerText();assert(!/NaN|undefined|Infinity/.test(detail));assert(detail.includes('変更後の装備重量'));
 const rows=await dialog.locator('tr').count();assert(await dialog.getByRole('button',{name:'この装備に替える'}).isEnabled());
 await dialog.getByLabel('比較を閉じる').click();assert.deepEqual((await state()).game,original.game);
 await candidate.click();await dialog.getByRole('button',{name:'この装備に替える'}).click();await dialog.waitFor({state:'hidden'});
 const changed=await state();assert.equal(changed.game.party[0].equip.weapon.uid,uid);assert(changed.game.storage.gear.some(x=>x.uid===original.game.party[0].equip.weapon.uid));
 const all=[...changed.game.storage.gear,...changed.game.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].map(x=>x.uid);assert.equal(new Set(all).size,all.length);
 await page.reload();await page.getByRole('button',{name:/^1人目/}).waitFor();assert.deepEqual((await state()).game,changed.game);
 return {uid,rows,previous:original.game.party[0].equip.weapon.uid,unchangedOnCancel:true,reload:true,overflow:await overflow()};
 });
 result.errors=errors;result.failed=failed;result.dialogs=dialogs;assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 console.log(JSON.stringify({width,done:true,result}));
 }catch(e){process.exitCode=1;console.log(JSON.stringify({width,stage,error:e.stack,body:(await page.locator('body').innerText().catch(()=>'' )).slice(-1800),errors,failed,result}));}
 finally{await context.close()}
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
