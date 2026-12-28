// Browser lifecycle rather than microbench: fresh origin/new context, actual UI only.
// CDP counters after V8 collection; not whole renderer/RSS/physical phone.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL||'http://127.0.0.1:8769';
const rounds=Number(process.env.ROUNDS||6), width=390;
const key='englishQuest.save.v5',learn='englishQuest.learning.v2';
(async()=>{
 const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:[...(packaged?.args??['--no-sandbox']),'--autoplay-policy=no-user-gesture-required']});
 try{
 const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true});
 await context.addInitScript(({track,noSpeech})=>{
  performance.setResourceTimingBufferSize(3000);
  if(noSpeech)window.SpeechSynthesisUtterance=undefined;
  if(track){
   window.lifecycleRemoved=[];
   new MutationObserver(records=>{
    for(const record of records)for(const node of record.removedNodes)if(node.nodeType===1&&node.matches('.battle-screen,.victory-screen,.ex-prep,.ex-field,.ex-sheet'))window.lifecycleRemoved.push({cls:node.className,ref:new WeakRef(node)});
   }).observe(document,{childList:true,subtree:true});
  }
 },{track:process.env.TRACK==='1',noSpeech:process.env.NO_SPEECH==='1'});
 const page=await context.newPage();page.setDefaultTimeout(35000);
 const session=await context.newCDPSession(page);await session.send('Performance.enable');
 let audioCreated=0,audioDestroyed=0,mediaCreated=0;
 try{await session.send('WebAudio.enable');session.on('WebAudio.contextCreated',()=>audioCreated++);session.on('WebAudio.contextWillBeDestroyed',()=>audioDestroyed++);}catch{}
 try{await session.send('Media.enable');session.on('Media.playersCreated',({players})=>mediaCreated+=players.length);}catch{}
 let errors=[],loads=[],answers=0,wins=0,warnings=[];
 page.on('console',m=>{if(m.type()==='warning'||m.type()==='error')warnings.push(m.text().slice(0,500));});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))loads.push([new URL(r.url()).pathname,r.status()]);});
 const state=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 const daily=()=>page.evaluate(k=>Object.values(JSON.parse(localStorage.getItem(k)||'{}').daily??{}).reduce((s,r)=>s+r[0],0),learn);
 const named=name=>page.getByRole('button',{name,exact:true});
 const alive=async loc=>await loc.isVisible();
 async function snapshot(round,phase){
  await page.waitForTimeout(120); // UI task and teardown settle, not real dwell time
  if(phase.startsWith('win-')||phase==='town'){await session.send('HeapProfiler.collectGarbage');await page.waitForTimeout(1800);} // allow native teardown/timers before same-phase counters
  if(process.env.CLEAR_CONSOLE==='1'){
    await session.send('Runtime.discardConsoleEntries');
    try{await session.send('Log.clear');}catch{}
  }
  await session.send('HeapProfiler.collectGarbage');
  const [heap,dom,perf,doc]=await Promise.all([
   session.send('Runtime.getHeapUsage'),session.send('Memory.getDOMCounters'),session.send('Performance.getMetrics'),
   page.evaluate(({key,learn})=>({path:location.pathname,navStart:performance.timeOrigin,elements:document.querySelectorAll('*').length,audioElements:document.querySelectorAll('audio').length,
    res:performance.getEntriesByType('resource').length,unique:new Set(performance.getEntriesByType('resource').map(r=>r.name)).size,saveBytes:(localStorage.getItem(key)||'').length,learningBytes:(localStorage.getItem(learn)||'').length,
    overflow:document.documentElement.scrollWidth>innerWidth+1,removed:window.lifecycleRemoved?.map(x=>({cls:x.cls,alive:!!x.ref.deref()}))||null}),{key,learn})
  ]);
  const metrics=Object.fromEntries(perf.metrics.filter(x=>['JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents','JSEventListeners','LayoutCount','RecalcStyleCount'].includes(x.name)).map(x=>[x.name,x.value]));
  console.log(JSON.stringify({round,phase,answers,wins,heap,dom,metrics,doc,audioCreated,audioDestroyed,mediaCreated}));
  assert.equal(doc.overflow,false);
  if(process.env.HEAP_SNAPSHOT&&phase==='win-2'){
   await page.evaluate(()=>window.lifecycleRemoved.forEach((x,i)=>{const n=x.ref.deref();if(n)n.__auditTag='audit-detached-'+i+'-'+x.cls.split(' ')[0];}));
   await session.send('HeapProfiler.collectGarbage');
   const fd=fs.openSync(process.env.HEAP_SNAPSHOT,'w');const write=({chunk})=>fs.writeSync(fd,chunk);
   session.on('HeapProfiler.addHeapSnapshotChunk',write);
   try{await session.send('HeapProfiler.takeHeapSnapshot',{reportProgress:false,captureNumericValue:false});}
   finally{session.off('HeapProfiler.addHeapSnapshotChunk',write);fs.closeSync(fd);}
  }
 }
 await page.goto(base+'/game/index.html');await page.getByRole('link',{name:/パーティーを作る/}).click();await named('この6人で冒険をはじめる').click();await page.locator('#facility-list').waitFor();assert.equal((await state()).game.party.length,6);
 console.log(JSON.stringify({type:'metadata',browser:browser.version(),playwright:require('playwright-core/package.json').version,width,rounds,clearConsole:process.env.CLEAR_CONSOLE==='1',track:process.env.TRACK==='1',noSpeech:process.env.NO_SPEECH==='1',policy:'actual public UI, all correct, same starter dungeon, no spend or free distribution, GC before checkpoint'}));
 await snapshot(0,'town');
 for(let round=1;round<=rounds;round++){
  const startAnswers=answers,startWins=wins;
  await page.goto(base+'/game/dungeon.html');await page.getByRole('combobox',{name:'冒険する地域'}).waitFor();await snapshot(round,'journey');
  await page.locator('.atlas-destination').filter({hasText:'川沿いの草原'}).click();await named('出発する').waitFor();await named('出発する').click();await page.locator('.battle-screen').waitFor();
  await page.waitForFunction(()=>document.querySelector('.battle-controls')&&!document.querySelector('.battle-controls').inert&&document.querySelector('.battle-party .battle-ally.active'));await snapshot(round,'battle-start');
  const choices=page.locator('.battle-answers button'), attack=named('攻撃'),target=page.locator('.battle-targets button').first(),next=page.locator('.battle-next'),win=page.locator('.victory-screen');
  let returned=false;
  while(answers-startAnswers<90){
   await page.waitForFunction(()=>document.querySelector('.victory-screen,.battle-answers,.battle-next')||document.querySelector('.battle-commands .battle-command')&&!document.querySelector('.battle-controls').inert||document.querySelector('#view h2')?.textContent.includes('全滅'));
   if(await alive(win)){
    wins++;await snapshot(round,'win-'+(wins-startWins));if(process.env.HEAP_SNAPSHOT&&wins-startWins===2){console.log(JSON.stringify({type:'snapshot-complete',answers,wins}));return;}
    const s=await state();
    if(s.run.cleared){
     const beforeGold=s.game.gold,keptUids=(s.run.backpack?.gear??[]).map(x=>x.uid);
     assert.equal(await daily(),answers);
     await named('町に帰る').click();await named('町へ戻る').click();await page.waitForURL('**/game/index.html');await page.locator('#facility-list').waitFor();
     const town=await state();assert.equal(town.run,null);assert.equal(town.game.gold,beforeGold);
     for(const uid of keptUids)assert.equal(town.game.storage.gear.filter(g=>g.uid===uid).length,1);
     assert.equal(await daily(),answers);returned=true;break;
    }
    if(await alive(named('おまかせ回復'))){await named('おまかせ回復').click();await page.getByText('おまかせ回復の結果',{exact:true}).waitFor();await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();}
    await named('先へ進む').click();if(await alive(page.getByRole('dialog')))await page.getByRole('dialog').getByRole('button',{name:'先へ進む'}).click();
    await win.waitFor({state:'hidden'});await attack.waitFor();await page.waitForFunction(()=>document.querySelector('.battle-controls')&&!document.querySelector('.battle-controls').inert);await snapshot(round,'battle-next-'+(wins-startWins));continue;
   }
   if(await alive(next)){if(await next.evaluate(n=>Boolean(n.closest('[inert]')))){await page.waitForTimeout(120);continue;}await next.click();continue;}
   if(!await alive(choices.first())){if(!await alive(attack))break;await attack.click();await target.or(choices.first()).first().waitFor();if(await alive(target))await target.click();await choices.first().waitFor();}
   const q=(await state()).run.battle.pending.question;assert.equal(await choices.count(),4);
   await choices.nth(q.answerIndex).click();await page.locator('.battle-result').waitFor();answers++;assert.equal(await daily(),answers);
   if((answers-startAnswers)%10===0)await snapshot(round,'answer-'+(answers-startAnswers));
  }
  assert.ok(returned,'expedition did not return in90 questions');
  await snapshot(round,'town');assert.deepEqual(errors,[]);assert.deepEqual(loads,[]);
 }
 console.log(JSON.stringify({type:'complete',rounds,answers,wins,errors,loads,warnings,audioCreated,audioDestroyed,mediaCreated}));
 await context.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
