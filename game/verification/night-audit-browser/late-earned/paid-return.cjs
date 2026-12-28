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
 await measure('paidAdventure',async()=>{
 await page.goto(base+'/game/dungeon.html');await page.getByRole('combobox',{name:'冒険する地域'}).waitFor();
 const notice=page.locator('.return-notice-dialog[open]');if(await notice.isVisible())await notice.getByRole('button',{name:'閉じる',exact:true}).click();

 await page.getByRole('button',{name:/川沿いの草原/}).click();
 const before=await state();
 await page.getByRole('button',{name:'追加効果 枠1 空き枠に追加',exact:true}).click();
 await page.getByLabel('追加効果の種類').selectOption('enchant');
 const options=await page.getByLabel('対象',{exact:true}).locator('option').evaluateAll(a=>a.map(o=>({value:o.value,label:o.textContent})));
 const candidate=await page.evaluate(async options=>{const {loadGameData}=await import('/game/js/gamedata.js');const {adventureContextV4,quoteAdventureEffectsV4}=await import('/game/js/adventure-effects-v4.js');const d=await loadGameData();const g=JSON.parse(localStorage.getItem('englishQuest.save.v5')).game;const c=adventureContextV4(d,g,'map1_grassland');const {ADVENTURE_DESIGN_V4:design}=await import('/game/js/adventure-design-v4-data.js');const {effectLabel}=await import('/game/js/equipment-effects.js');for(const target of Object.keys(design.targets)){const option=options.find(o=>o.label===effectLabel(d,target,{v4:true}));if(!option)continue;try{const q=quoteAdventureEffectsV4(g,c,[{key:'enchant',target}]);return {option,target,q}}catch{}}},options);
 if(!candidate)return {blocked:'No earned affordable imprint',optionCount:options.length};
 await page.getByLabel('対象',{exact:true}).selectOption(candidate.option.value);await page.getByRole('button',{name:'設定する',exact:true}).click();
 assert.deepEqual((await state()).game,before.game);
 const depart=page.getByRole('button',{name:'出発する',exact:true});assert(await depart.isEnabled());await depart.click();await page.locator('.battle-screen').waitFor();
 const paid=await state();assert.equal(paid.run.adventureEffectsV4[0].target,candidate.target);
 for(const [id,n] of Object.entries(candidate.q.materials))assert.equal((before.game.storage.materials[id]??0)-(paid.game.storage.materials[id]??0),n);
 const attack=page.getByRole('button',{name:'攻撃',exact:true}),target=page.locator('.battle-targets button').first(),choices=page.locator('.battle-answers button'),win=page.locator('.victory-screen'),next=page.locator('.battle-next');
 let answers=0,wins=0,returned=false;
 while(answers<60){
  await page.waitForFunction(()=>document.querySelector('.victory-screen,.battle-answers,.battle-next')||document.querySelector('.battle-commands .battle-command')&&!document.querySelector('.battle-controls').inert);
  if(await win.isVisible()){
   wins++;const s=await state();
   if(s.run.cleared){
    const kept=(s.run.backpack?.gear??[]).map(x=>x.uid);await page.reload();await page.getByRole('button',{name:'町に帰る',exact:true}).waitFor();await page.getByRole('button',{name:'町に帰る',exact:true}).click();await page.getByRole('button',{name:'町へ戻る',exact:true}).click();
    await page.locator('#facility-list').waitFor();const done=await state();assert.equal(done.run,null);assert.equal(done.game.gold,s.game.gold);for(const uid of kept)assert.equal(done.game.storage.gear.filter(x=>x.uid===uid).length,1);
    await page.reload();await page.locator('#facility-list').waitFor();assert.deepEqual((await state()).game,done.game);returned=true;break;
   }
   await page.getByRole('button',{name:'先へ進む',exact:true}).click();if(await page.getByRole('dialog').isVisible())await page.getByRole('dialog').getByRole('button',{name:'先へ進む'}).click();
   await win.waitFor({state:'hidden'});await attack.waitFor();continue;
  }
  if(await next.isVisible()){await next.click();continue;}
  if(!await choices.first().isVisible()){await attack.click();await target.or(choices.first()).first().waitFor();if(await target.isVisible())await target.click();await choices.first().waitFor();}
  const q=(await state()).run.battle.pending.question;
  if(!answers){await page.reload();await choices.first().waitFor();assert.deepEqual((await state()).run.battle.pending.question,q)}
  await choices.nth(q.answerIndex).click();await page.locator('.battle-result').waitFor();answers++;
 }
 assert(returned);
 return {target:candidate.target,materialPayment:candidate.q.materials,quoteGold:candidate.q.gold,actualGold:before.game.gold-paid.game.gold,answers,wins,returned,overflow:await overflow()};
 });
 result.errors=errors;result.failed=failed;result.dialogs=dialogs;assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 console.log(JSON.stringify({width,done:true,result}));
 }catch(e){process.exitCode=1;console.log(JSON.stringify({width,stage,error:e.stack,body:(await page.locator('body').innerText().catch(()=>'' )).slice(-1800),errors,failed,result}));}
 finally{await context.close()}
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
