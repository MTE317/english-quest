const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '../../..');
const samples = [];
const server = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname;
  if (name === '/game/fixture.html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(fs.readFileSync(path.join(root,'game/dungeon.html'),'utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,''));
  }
  const file = path.resolve(root, '.' + decodeURIComponent(name));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  try {
    let body = fs.readFileSync(file);
    if (name.endsWith('/battle-view.js') && process.env.BASELINE_VIEW) body=fs.readFileSync(process.env.BASELINE_VIEW);
    if (name.endsWith('/speech.js') && process.env.BASELINE_SPEECH) body=fs.readFileSync(process.env.BASELINE_SPEECH);
    if (name.endsWith('/battle-view.js')) {
      body = body.toString().replace(/function (ask|answer|drawField|showQuestion|showPanel)\(([^\n]*)\) \{/g,
        (_, name, args) => `function ${name}(...args) { const t=performance.now(); try {return measured_${name}(...args);} finally {(window.timings??=[]).push({name:'${name}',ms:performance.now()-t});} } function measured_${name}(${args}) {`);
    }
    res.setHeader('Content-Type', ({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html','.csv':'text/plain'})[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, headless:true});
  try {
    const cases = process.env.MOCK_SPEECH ? ['en2ja','ja2en'] : ['en2ja','en2ja','en2ja'];
    for (const direction of cases) {
      const logSize=40, mock=Boolean(process.env.MOCK_SPEECH);
      const context = await browser.newContext({viewport:{width:390,height:844}});
      const page = await context.newPage();
      // Route fixtures in process; no live server or player's browser storage is used.
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        const headers = {}; let status = 200;
        const response = { setHeader(k,v) { headers[k]=v; }, writeHead(n) { status=n; },
          end(body='') { return route.fulfill({status,headers,body:Buffer.isBuffer(body)?body:Buffer.from(body)}); } };
        server.emit('request', {url:url.pathname+url.search}, response);
      });
      const errors=[]; page.on('pageerror', error => errors.push(error.message));
      await page.goto(`http://127.0.0.1:${server.address().port}/game/fixture.html`);
      await page.evaluate(async ({logSize,direction,mock}) => {
        window.audioPlayers=[];
        const OriginalAudio=window.Audio;
        window.Audio=function(...args) { const player=new OriginalAudio(...args); audioPlayers.push(player); return player; };
        if(mock) {
          class Utterance extends EventTarget { constructor(text) { super(); this.text=text; } }
          const synthesis=new EventTarget();
          synthesis.paused=true;
          synthesis.getVoices=()=>[{lang:'en-US',voiceURI:'test-local',localService:true}];
          synthesis.resume=()=>{synthesis.paused=false;};
          synthesis.cancel=()=>{};
          synthesis.speak=u=>queueMicrotask(()=>u.dispatchEvent(new Event('start')));
          Object.defineProperty(window,'speechSynthesis',{value:synthesis,configurable:true});
          Object.defineProperty(window,'SpeechSynthesisUtterance',{value:Utterance,configurable:true});
        }
        const [{loadGameData},{createNewGame,defaultPartySpecs},{createBattle,makeEnemy},{GameSession},{LearningStore},{Scheduler},{loadLearningCatalog},{createBattleView}] = await Promise.all([
          import('/game/js/gamedata.js'), import('/game/js/game-state.js'), import('/game/js/battle.js'), import('/game/js/save.js'),
          import('/game/js/storage.js'), import('/game/js/srs.js'), import('/game/js/learning-catalog.js'), import('/game/js/ui/battle-view.js')]);
        const data=await loadGameData(), lex=(await loadLearningCatalog()).lexicon;
        const scheduler=new Scheduler(await (await fetch('/data/srs.json')).json());
        const session=new GameSession(); session.startNew(createNewGame(data,defaultPartySpecs(data)));
        session.enterDungeon({dungeonId:'windward_plain',stoneId:lex.stones[0].id,direction,label:'Performance fixture'});
        const enemies=Array.from({length:8},()=>({...makeEnemy(data,'slime',{lv:1}),hp:999999,maxHp:999999,spd:0}));
        session.setBattle(createBattle(data,session.game,{enemies,seed:317}));
        session.run.battle.turn={side:'ally',i:0};
        session.run.battle.log=Array.from({length:logSize},(_,i)=>`検証用の戦闘ログ ${i}`);
        window.session=session; window.timings=[]; window.speechEvents=[];
        window.frames=[];
        document.addEventListener('click',e=>{
          const target=e.target.closest('.battle-targets button,.battle-answers button');
          if(!target)return;
          const name=target.closest('.battle-answers')?'answer':'ask',start=performance.now();
          requestAnimationFrame(()=>requestAnimationFrame(()=>frames.push({name,ms:performance.now()-start})));
        },true);
        const nativeSpeak=speechSynthesis.speak.bind(speechSynthesis);
        speechSynthesis.speak = u => { window.speechEvents.push({type:'request',text:u.text}); for(const name of ['start','end','error'])u.addEventListener(name,e=>window.speechEvents.push({type:name,error:e.error})); nativeSpeak(u); };
        createBattleView({view:document.getElementById('view'),data,lex,scheduler,session,store:new LearningStore(),onEnd(){},settings:{format:'meaning'}}).start();
      }, {logSize,direction,mock});
      const cdp=await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
      await page.getByRole('button',{name:'通常攻撃',exact:true}).click();
      await page.locator('.battle-targets button').first().click();
      await page.locator('.battle-answers button').first().waitFor();
      await page.waitForTimeout(300);
      if(mock) {
        assert.equal(await page.evaluate(()=>speechEvents.filter(e=>e.type==='request').length), direction==='en2ja'?1:0);
        const beforeCancel=await page.evaluate(()=>JSON.stringify(session.run.battle.pending.question));
        await page.getByRole('button',{name:'← 取り消し',exact:true}).click();
        await page.getByRole('button',{name:'通常攻撃',exact:true}).click();
        await page.locator('.battle-targets button').first().click();
        assert.equal(await page.evaluate(()=>JSON.stringify(session.run.battle.pending.question)),beforeCancel);
      }
      const answer=await page.evaluate(()=>session.run.battle.pending.question.answerIndex);
      await page.locator('.battle-answers button').nth(answer).click();
      await page.locator('.battle-result').waitFor();
      await page.waitForTimeout(300);
      const result=await page.evaluate(()=>({timings,frames,speechEvents,voices:speechSynthesis.getVoices().map(v=>({lang:v.lang,local:v.localService})),history:document.querySelector('.battle-history').children.length,overflow:document.documentElement.scrollWidth>innerWidth}));
      result.logSize=logSize; result.errors=errors; assert.deepEqual(errors,[]);
      if(mock) {
        assert.ok(result.speechEvents.some(e=>e.type==='start'));
        assert.ok(!result.speechEvents.some(e=>e.type==='error'));
        assert.equal(result.history,0,'閉じた履歴は描画しない');
        assert.deepEqual(await page.evaluate(()=>audioPlayers.filter(p=>p.src.includes('english-quest-battle')).map(p=>({muted:p.muted,volume:p.volume}))),[{muted:false,volume:0.3}]);
        assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v2')).run.battle.pending),null);
        assert.equal(await page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('englishQuest.learning.v2')).daily).reduce((n,d)=>n+d[0],0)),1);
        await page.evaluate(()=>{
          window.workingSpeak=speechSynthesis.speak;
          speechSynthesis.speak=u=>queueMicrotask(()=>{const e=new Event('error');e.error='not-allowed';u.dispatchEvent(e);});
        });
        await page.getByRole('button',{name:'英語の発音を聞く'}).click();
        await page.getByText('🔊を押すと英語音声を再生します。',{exact:true}).waitFor();
        await page.evaluate(()=>{speechSynthesis.speak=workingSpeak;});
        await page.getByRole('button',{name:'英語の発音を聞く'}).click();
        assert.equal(await page.locator('.battle-speech-status').innerText(),'');
      }
      result.direction=direction;
      await page.getByRole('button',{name:'戦闘ログの履歴を開く'}).click();
      result.openedHistory=await page.locator('.battle-history li').count();
      assert.equal(result.openedHistory, await page.evaluate(()=>session.run.battle.log.length));
      samples.push(result); await context.close();
    }
    const output=JSON.stringify(samples,null,2); console.log(output);
    if(process.env.RESULT_FILE)fs.writeFileSync(process.env.RESULT_FILE,output+'\n');
  } finally { await browser.close(); server.close(); }
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
