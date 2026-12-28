// Trusted Chromium UI control via raw CDP; Runtime.enable intentionally not called, no Playwright console handles.
// Run only on disposable local origin/profile. Read-only game state; answer key used as automated all-correct policy.
const assert=require('node:assert/strict'),fs=require('node:fs'),{spawn}=require('node:child_process'),os=require('node:os'),path=require('node:path');
const base=process.env.BASE_URL||'http://127.0.0.1:8769',port=18770;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const key='englishQuest.save.v5',learn='englishQuest.learning.v2';
(async()=> {
 const packaged=require('@sparticuz/chromium').default;
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'lifecycle-raw-profile-'));
 const flags=packaged.args.filter(x=>!x.startsWith('--remote-debugging')&&!x.startsWith('--user-data-dir')&&!x.startsWith('--window-size'));
 const proc=spawn(await packaged.executablePath(),[...flags,'--remote-debugging-port='+port,'--user-data-dir='+profile,'--window-size=390,844','--autoplay-policy=no-user-gesture-required','about:blank'],{stdio:['ignore','ignore','ignore']});
 let ws;
 try {
  const targets=await retry(async()=>{try{return await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()}catch{return null}},'CDP targets');
  const t=targets.find(x=>x.type==='page'); assert.ok(t);
  ws=new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok,bad)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',bad,{once:true});});
  let id=0;const pending=new Map();
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const{resolve,reject}=pending.get(m.id);pending.delete(m.id);m.error?reject(Error(m.error.message)):resolve(m.result);}});
  const send=(method,params={})=>new Promise((resolve,reject)=>{pending.set(++id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  await send('Page.enable');await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{window.removedAudit=[];window.errorsAudit=[];window.addEventListener('error',e=>errorsAudit.push(String(e.message||e.target?.src||'unknown')));window.addEventListener('unhandledrejection',e=>errorsAudit.push(String(e.reason)));new MutationObserver(rs=>{for(const r of rs)for(const n of r.removedNodes)if(n.nodeType===1&&n.matches('.battle-screen,.victory-screen,.ex-prep,.ex-field,.ex-sheet'))removedAudit.push({cls:n.className,ref:new WeakRef(n)});}).observe(document,{childList:true,subtree:true});performance.setResourceTimingBufferSize(3000);})()`});
  const evalVal=async expr=>{
   const r=await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:false});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;
  };
  const ready=expr=>retry(async()=>{try{return await evalVal(expr)}catch{return null}},expr);
  const findBtn=text=>`[...(document.querySelector('dialog[open]')||document).querySelectorAll('button')].find(n=>(n.getAttribute('aria-label')||n.innerText.trim())===${JSON.stringify(text)}&&n.getClientRects().length&&!n.closest('[inert]')&&!n.disabled)`;
  const q=sel=>`document.querySelector(${JSON.stringify(sel)})`;
  async function click(expr){
   const p=await ready(`(()=>{const n=${expr};if(!n||!n.getClientRects().length||n.disabled||n.closest('[inert]'))return null;n.scrollIntoView({block:'center'});const r=n.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
   await send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1});
   await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',buttons:0,clickCount:1});
  }
  let answers=0,wins=0;
  const readState=()=>evalVal(`JSON.parse(localStorage.getItem('${key}'))`);
  const daily=()=>evalVal(`Object.values(JSON.parse(localStorage.getItem('${learn}')||'{}').daily||{}).reduce((s,r)=>s+r[0],0)`);
  async function snapshot(phase){
   await wait(phase.startsWith('win-')?1800:120);
   await send('HeapProfiler.collectGarbage');
   let heap=await send('Runtime.getHeapUsage'),dom=await send('Memory.getDOMCounters'),doc=await evalVal(`({path:location.pathname,navStart:performance.timeOrigin,elements:document.querySelectorAll('*').length,removed:removedAudit.map(x=>({cls:x.cls,alive:!!x.ref.deref()})),errors:errorsAudit,saveBytes:(localStorage.getItem('${key}')||'').length,learningBytes:(localStorage.getItem('${learn}')||'').length,overflow:document.documentElement.scrollWidth>innerWidth+1})`);
   console.log(JSON.stringify({phase,answers,wins,heap,dom,doc}));assert.deepEqual(doc.errors,[]);assert.equal(doc.overflow,false);
  }
  await send('Page.navigate',{url:base+'/game/index.html'});
  await click(`[...document.querySelectorAll('a')].find(n=>n.innerText.includes('パーティーを作る'))`);
  await click(findBtn('この6人で冒険をはじめる'));await ready(`Boolean(${q('#facility-list')})`);await snapshot('town');
  await send('Page.navigate',{url:base+'/game/dungeon.html'});await click(`[...document.querySelectorAll('.atlas-destination')].find(n=>n.innerText.includes('川沿いの草原'))`);await click(findBtn('出発する'));await ready(`Boolean(document.querySelector('.battle-controls:not([inert]) .battle-commands')&&document.querySelector('.battle-ally.active'))`);await snapshot('battle-start');
  for(let i=0;i<240;i++){
   let mode=await ready(`(()=>{if(document.querySelector('.victory-screen:not([inert])')&&!document.querySelector('.dungeon-entrance'))return 'win';const panel=document.querySelector('.battle-controls');if(!panel||panel.inert||document.querySelector('.dungeon-entrance'))return null;if(panel.querySelector('.battle-answers button'))return 'question';if(panel.querySelector('.battle-next'))return 'next';if(panel.querySelector('.battle-targets button'))return 'target';if(panel.querySelector('.battle-commands'))return 'attack';return null;})()`);
   if(mode==='win'){
    wins++;await snapshot('win-'+wins);const s=await readState();
    if(s.run.cleared){const gold=s.game.gold,uids=(s.run.backpack?.gear||[]).map(g=>g.uid);await click(findBtn('町に帰る'));await click(findBtn('町へ戻る'));await ready(`Boolean(${q('#facility-list')})`);const end=await readState();assert.equal(end.run,null);assert.equal(end.game.gold,gold);for(const uid of uids)assert.equal(end.game.storage.gear.filter(g=>g.uid===uid).length,1);assert.equal(await daily(),answers);await snapshot('town-return');console.log(JSON.stringify({type:'complete',answers,wins}));return;}
    if(await evalVal(`Boolean(${findBtn('おまかせ回復')})`)){await click(findBtn('おまかせ回復'));await ready("Boolean(document.querySelector('dialog[open]'))");await click(`document.querySelector('dialog[open] button[aria-label="閉じる"]')`);}
    await click(findBtn('先へ進む'));await ready("Boolean(document.querySelector('dialog[open],.dungeon-entrance,.battle-screen'))");
    if(await evalVal("Boolean(document.querySelector('dialog[open]'))"))await click(findBtn('先へ進む'));
    await ready(`Boolean(document.querySelector('.battle-controls:not([inert]) .battle-commands')&& !document.querySelector('.dungeon-entrance'))`);
    await snapshot('battle-next-'+wins);continue;
   }
   if(mode==='next'){await click(q('.battle-next'));continue;}
   if(mode==='attack'){await click(findBtn('攻撃'));continue;}
   if(mode==='target'){await click(q('.battle-targets button'));continue;}
   if(mode==='question'){const s=await readState(),index=s.run.battle.pending.question.answerIndex;await click(`document.querySelectorAll('.battle-answers button')[${index}]`);answers++;await ready(`!document.querySelector('.battle-answers')`);assert.equal(await daily(),answers);}
  }
  throw Error('bounded action count reached');
 }finally{ws?.close();proc.kill('SIGTERM');await wait(200);try{fs.rmSync(profile,{recursive:true,force:true})}catch{}}
 async function retry(fn,label){let until=Date.now()+35000;while(Date.now()<until){const v=await fn();if(v)return v;await wait(100);}throw Error('Timed out: '+label)}
})().catch(e=>{console.error(e);process.exitCode=1});
