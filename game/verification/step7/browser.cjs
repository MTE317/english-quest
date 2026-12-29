const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const saveKey='englishQuest.save.v5',learningKey='englishQuest.learning.v2';
(async()=>{
  const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
  try {
    const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const page=await context.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/game/index.html');
    await page.evaluate(async()=>{
      const {loadGameData}=await import('./js/gamedata.js?v=step7-load-1');
      const {GameSession}=await import('./js/save.js');
      const {createNewGame,defaultPartySpecs}=await import('./js/game-state.js');
      const {startRun,startNextBattle}=await import('./js/dungeon.js');
      const data=await loadGameData({fixedEquipmentPublicRelease:true}),s=new GameSession();
      assertSession(s.startNew(createNewGame(data,defaultPartySpecs(data))));
      startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:48312,quizState:{}});
      startNextBattle(data,s);
      for(const e of s.run.battle.enemies)e.hp=e.maxHp=10000;
      assertSession(s.save());
      function assertSession(ok){if(!ok)throw Error('fixture save failed');}
    });
    await page.goto(base+'/game/dungeon.html');
    const state=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),saveKey);
    const answers=page.locator('.battle-answers button');
    const result=page.locator('.battle-result');
    const blocked=page.getByRole('heading',{name:'保存を確認してください'});
    const retry=page.getByRole('button',{name:'保存を再試行'});
    const attack=page.getByRole('button',{name:'攻撃',exact:true});
    const daily=()=>page.evaluate(k=>Object.values(JSON.parse(localStorage.getItem(k)||'{}').daily??{}).reduce((sum,v)=>sum+v[0],0),learningKey);
    const inject=async key=>page.evaluate(key=>{
      if(!window.step7SetItem) {
        window.step7SetItem=Storage.prototype.setItem;
        Storage.prototype.setItem=function(k,v){if(window.step7Block===k)throw Error('step7 injected write failure');return window.step7SetItem.call(this,k,v);};
      }
      window.step7Block=key;
    },key);
    const ask=async()=>{
      await attack.waitFor();await attack.click();
      const target=page.locator('.battle-targets button').first();
      // One enemy may be auto-selected.
      await Promise.race([target.waitFor(),answers.first().waitFor(),blocked.waitFor()]);
      if(await target.isVisible())await target.click();
    };
    await attack.waitFor();
    // 新規語の初回表示は学習記録に保存できた時だけ許可する。
    await inject(learningKey);
    await ask();await blocked.waitFor();assert.equal(await answers.count(),0);
    assert.equal(await daily(),0);
    assert.equal((await state()).run.battle.pending,null);
    assert.equal(await page.evaluate(k=>Object.values(JSON.parse(localStorage.getItem(k)||'{}').introduced??{}).flat().length,learningKey),0);
    await page.getByRole('button',{name:'再読み込み',exact:true}).click();await attack.waitFor();
    await inject(saveKey);
    await ask();await blocked.waitFor();assert.equal(await answers.count(),0);
    const beforeQuestion=await state();assert.equal(beforeQuestion.run.battle.pending,null);
    await inject(null);await retry.click();await answers.first().waitFor();
    const q=(await state()).run.battle.pending.question;assert.ok(q.answerId);
    // Learning store fail must stop before mutating combat.
    await inject(learningKey);await answers.nth(q.answerIndex).click();await blocked.waitFor();
    assert.equal(await daily(),0);
    assert.equal((await state()).run.battle.pending.question.answerId,q.answerId);
    // Retry learning, then fail the game checkpoint (learning receipt is durable).
    await inject(saveKey);await retry.click();await blocked.waitFor();
    await page.waitForFunction(k=>Object.values(JSON.parse(localStorage.getItem(k)||'{}').daily??{}).some(v=>v[0]===1),learningKey);
    assert.equal(await result.count(),0);assert.equal(await daily(),1);
    assert.equal((await state()).run.battle.pending.question.answerId,q.answerId);
    // Reload while the game checkpoint is still blocked. Auto-resume the
    // already answered question; do not count it twice or reroll damage.
    await page.reload();await result.waitFor();
    assert.equal(await daily(),1);
    const committed=await state();assert.equal(committed.run.battle.pending,null);
    assert.equal(committed.run.battle.learningRewards.answers,1);
    await page.locator('.battle-next').click();
    await ask();await answers.first().waitFor();
    const q2=(await state()).run.battle.pending.question;assert.notEqual(q2.answerId,q.answerId);
    await inject(saveKey);await answers.nth(q2.answerIndex).click();await blocked.waitFor();
    assert.equal(await daily(),2);
    await inject(null);await retry.click();await result.waitFor();
    assert.equal(await daily(),2);assert.equal((await state()).run.battle.learningRewards.answers,2);
    console.log('PASS battle question, learning and combat save failure/retry/reload');
    // The town-only debug actions must be unavailable during a live expedition.
    // Loading the guarded module is allowed; it must not load masters or touch storage.
    const other=await context.newPage();other.on('pageerror',e=>errors.push(e.message));
    await page.evaluate(()=>{
      localStorage.setItem('englishQuest.dev.englishQuest.save.v5','retired-dev-save');
      localStorage.setItem('englishQuest.debug.dayOffset','7');
    });
    const storageSnapshot=p=>p.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));
    const beforeMenu=await storageSnapshot(page);
    const menuRequests=[];
    const capture=r=>menuRequests.push(new URL(r.url()).pathname);
    other.on('request',capture);
    await other.goto(base+'/game/debug.html');
    await other.getByRole('heading',{name:'開発用メニュー'}).waitFor();
    assert.equal(await other.getByRole('link',{name:'セーブの確認・初期化'}).getAttribute('href'),'save.html');
    await other.getByText('冒険中は操作できません。町に戻ってから使用してください。',{exact:true}).waitFor();
    assert.equal(await other.locator('button').count(),0);
    assert.ok(menuRequests.every(path=>!path.startsWith('/data/')));
    assert.deepEqual(await storageSnapshot(other),beforeMenu);
    other.off('request',capture);
    await other.goto(base+'/game/records.html');
    await other.getByRole('heading',{name:'英語学習の統計'}).waitFor();
    // Live record refresh on a second tab.
    await page.goto(base+'/game/records.html');
    await page.getByRole('heading',{name:'英語学習の統計'}).waitFor();
    const submit=(p,id,correct)=>p.evaluate(async({id,correct})=>{
      const {LearningStore,withLearningLock}=await import('./js/storage.js?v=step7-safe-learning-1');
      const {Scheduler}=await import('./js/srs.js?v=adventure-learning-1');
      const s=new LearningStore(), json=await(await fetch('../data/srs.json')).json(),sch=new Scheduler(json);
      return withLearningLock(()=>s.reviewAnswer('step7-concurrent-test',sch,{id,correct,time:Date.now(),index:correct?0:1}));
    },{id,correct});
    const writer=await context.newPage();
    writer.on('pageerror',e=>errors.push(e.message));
    await writer.goto(base+'/game/records.html');
    await writer.getByRole('heading',{name:'英語学習の統計'}).waitFor();
    await Promise.all([submit(page,'tab-a',true),submit(writer,'tab-b',false)]);
    await other.bringToFront();
    const dailyAfter=await other.evaluate(k=>Object.values(JSON.parse(localStorage.getItem(k)).daily).reduce((sum,v)=>sum+v[0],0),learningKey);
    assert.equal(dailyAfter,4);
    await other.waitForFunction(()=>[...document.querySelectorAll('.route-facts strong')].some(e=>e.textContent==='4問'));
    const record=await other.evaluate(k=>JSON.parse(localStorage.getItem(k)).words['step7-concurrent-test'],learningKey);
    assert.equal(record[4],1);assert.equal(record[5],1);
    assert.deepEqual(errors,[]);
    console.log('PASS static maintenance menu, concurrent learning and live records refresh');
    await context.close();
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
