// Fresh disposable Chromium context; use only public UI, read saved state for assertions/answer key.
// No save or battle injection. Answer correctly, stop each run at 80 questions.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const {performance}=require('node:perf_hooks');
const base=process.env.BASE_URL||'http://127.0.0.1:8769';
const key='englishQuest.save.v5', learn='englishQuest.learning.v2';
// Final integration changes enemy tactics. In audit mode the historical seed
// outcome is not a requirement; still verify exact settlement/learning invariants.
const flexible=process.env.FLEX_OUTCOME==='1';
// The same starter party can either clear or meet a bounty and wipe. Exercise
// both outcomes without changing the party, rewards, combat or saved state.
const scenarios = flexible&&process.env.SCENARIO_SEEDS ? process.env.SCENARIO_SEEDS.split(',').map(x=>({departureSeed:Number(x),outcome:'observed'})) : [
  { departureSeed: 117, outcome: 'clear-return' },
  { departureSeed: 1967580961, outcome: 'wipe-return' },
];

async function seedDeparture(button, seed) {
  // dungeon-page derives its seed from Date.now() XOR a random uint32.
  // Scope both inputs to the synchronous departure handler of this one click.
  await button.evaluate((element, seed) => {
    const now = Date.now, random = Math.random;
    element.addEventListener('click', () => {
      const time = now();
      Date.now = () => time;
      Math.random = () => ((time ^ seed) >>> 0) / 2 ** 32;
    }, { capture: true, once: true });
    element.addEventListener('click', () => {
      Date.now = now;
      Math.random = random;
    }, { once: true });
  }, seed);
}
(async()=>{
 const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:[...(packaged?.args??['--no-sandbox']),'--autoplay-policy=no-user-gesture-required']});
 try{
 for(const width of (process.env.WIDTHS||'320,390,1280').split(',').map(Number))
 for(const {departureSeed, outcome} of scenarios){
   const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
   await context.addInitScript(()=>performance.setResourceTimingBufferSize(3000));
   const page=await context.newPage();page.setDefaultTimeout(35000);
   let errors=[],loads=[],timings={},resourceSnapshots={},answers=0,winScreens=0,returned=false,seed=null,firstAnswerId=null;
   let wiped=false, sawBounty=false;
   page.on('pageerror',e=>errors.push(e.message));
   page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400&&!r.url().endsWith('/favicon.ico')) loads.push([new URL(r.url()).pathname,r.status()]);});
   const state=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
   const daily=()=>page.evaluate(k=>Object.values(JSON.parse(localStorage.getItem(k)||'{}').daily??{}).reduce((s,r)=>s+r[0],0),learn);
   const named=(name)=>page.getByRole('button',{name,exact:true});
   const elapsed=fn=>performance.now()-fn;
   async function resources(){
     return page.evaluate(()=>{
      const entries=performance.getEntriesByType('resource'), groups={};
      for(const r of entries){const p=new URL(r.name).pathname; const category=p.startsWith('/data/')?'master':p.endsWith('.js')?'script':p.includes('/assets/')?'asset':p.includes('/audio/')?'audio':'other';
       const g=groups[category]??= {count:0,transfer:0,decoded:0};g.count++;g.transfer+=r.transferSize||0;g.decoded+=r.decodedBodySize||0;}
      const uniquePaths=new Set(entries.map(r=>new URL(r.name).pathname)).size;
      return {groups,count:entries.length,uniquePaths,duplicateRequests:entries.length-uniquePaths,heap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null};
     });
   }
   async function checkOverflow(){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'document overflow');}
   try {
    let start=performance.now();
    await page.goto(base+'/game/index.html'); await page.getByRole('link',{name:/パーティーを作る/}).waitFor();timings.noSaveTown=elapsed(start);
    await page.getByRole('link',{name:/パーティーを作る/}).click(); await named('この6人で冒険をはじめる').waitFor();
    start=performance.now();await named('この6人で冒険をはじめる').click();await page.locator('#facility-list').waitFor(); timings.createPartyTown=elapsed(start);resourceSnapshots.town=await resources();
    const town=await state();assert.equal(town.game.party.length,6);assert.equal(town.run,null);await checkOverflow();
    start=performance.now(); await page.goto(base+'/game/dungeon.html');
    await page.getByRole('combobox',{name:'冒険する地域'}).waitFor();timings.openJourney=elapsed(start);resourceSnapshots.journey=await resources();
    // first naturally available dungeon
    await page.getByRole('button',{name:/川沿いの草原/}).click(); await named('出発する').waitFor();await checkOverflow();
    await seedDeparture(named('出発する'), departureSeed);
    start=performance.now(); await named('出発する').click();await page.locator('.battle-screen').waitFor();timings.departToBattle=elapsed(start);
    await page.waitForFunction(()=>document.querySelector('.battle-controls')&&!document.querySelector('.battle-controls').inert&&document.querySelector('.battle-party .battle-ally.active'));
    timings.departToEnabled=elapsed(start);resourceSnapshots.battle=await resources();
    assert.equal(await page.locator('.battle-party .battle-ally').count(),6);await checkOverflow();
    seed=(await state()).run.rng; // saved RNG state after opening encounter
    const choices=page.locator('.battle-answers button'), attack=named('攻撃'), target=page.locator('.battle-targets button').first(), next=page.locator('.battle-next');
    const win=page.locator('.victory-screen');
    const alive=async loc=>await loc.isVisible();
    while(answers<80){
      await page.waitForFunction(()=>document.querySelector('.victory-screen,.battle-controls:not([inert]) .battle-answers,.battle-controls:not([inert]) .battle-next')||
        document.querySelector('.battle-commands .battle-command')&&!document.querySelector('.battle-controls').inert||
        document.querySelector('#view h2')?.textContent.includes('全滅'));
      if(await alive(page.getByRole('heading',{name:'パーティーは全滅した…',exact:true}))){
        if(!flexible){assert.equal(outcome,'wipe-return','unexpected defeat on the clear route');assert.ok(sawBounty);assert.equal(winScreens,2);}
        const defeated=await state();
        assert.equal(defeated.run,null);
        assert.equal(defeated.lastWipe.dungeonId,'map1_grassland');
        assert.equal(defeated.lastWipe.battlesDone,winScreens);
        assert.equal(defeated.game.gold,town.game.gold);
        assert.deepEqual(defeated.game.storage.gear,town.game.storage.gear);
        assert.deepEqual(defeated.game.party.map(m=>[m.hp,m.mp]),town.game.party.map(m=>[m.hp,m.mp]));
        assert.equal(await daily(),answers);
        await page.getByRole('link',{name:'町へ',exact:true}).click();
        await page.locator('#facility-list').waitFor();
        const first=await state();
        assert.equal(first.run,null);
        assert.deepEqual(first.lastWipe,defeated.lastWipe);
        assert.equal(first.game.gold,defeated.game.gold);
        assert.deepEqual(first.game.storage,defeated.game.storage);
        await page.reload();await page.locator('#facility-list').waitFor();
        const second=await state();
        assert.deepEqual(second.game,first.game);
        assert.deepEqual(second.lastWipe,first.lastWipe);
        assert.equal(await daily(),answers);
        wiped=true;
        break;
      }
      if(await alive(win)){
        winScreens++;
        const s=await state();
        if(s.run.cleared){
          if(!flexible)assert.equal(outcome,'clear-return','expected to exercise the bounty wipe');
          const beforeGold=s.game.gold;
          const expected=s.run.earned?.gold??null;
          const keptUids=(s.run.backpack?.gear??[]).map(x=>x.uid);
          const count=await daily();assert.equal(count,answers);
          await page.reload();await named('町に帰る').waitFor();assert.equal(await daily(),count);
          await named('町に帰る').click();await named('町へ戻る').click();await page.waitForURL('**/game/index.html');
          await page.locator('#facility-list').waitFor();const first=await state();assert.equal(first.run,null);assert.equal(first.game.gold,beforeGold,'already earned gold must not be duplicated at settlement');
          for(const uid of keptUids)assert.equal(first.game.storage.gear.filter(g=>g.uid===uid).length,1,'each returned gear UID occurs once');
          assert.equal(await daily(),count);
          await page.reload();await page.locator('#facility-list').waitFor();const second=await state();assert.deepEqual(first.game,second.game);assert.equal(await daily(),count);
          returned=true;timings.gold={beforeGold,runGold:expected,afterGold:first.game.gold,gearUids:keptUids.length};break;
        }
        if(await alive(named('おまかせ回復'))){
          await named('おまかせ回復').click();await page.getByText('おまかせ回復の結果',{exact:true}).waitFor();
          await page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}).click();
        }
        await named('先へ進む').click();
        if(await alive(page.getByRole('dialog')))await page.getByRole('dialog').getByRole('button',{name:'先へ進む'}).click();
        // The previous victory DOM remains inert during the next-battle transition;
        // wait for removal to avoid miscounting the same victory or tapping stale controls.
        await win.waitFor({state:'hidden'});
        await attack.waitFor();
        continue;
      }
      if(await alive(next)){
        await next.click();
        // A terminal enemy action leaves the old result inert during its animation.
        await next.waitFor({state:'hidden'});
        continue;
      }
      if(!await alive(choices.first())){
        if(!await alive(attack)){break;}
        start=performance.now();await attack.click();await target.or(choices.first()).first().waitFor();if(await alive(target))await target.click();await choices.first().waitFor();if(answers===0)timings.commandToFirstPrompt=elapsed(start);
      }
      const battle=(await state()).run.battle;
      if(battle.encounterKind==='bounty')sawBounty=true;
      let q=battle.pending.question;assert.equal(await choices.count(),4);
      if(answers===0){
        firstAnswerId=q.answerId;const saved=q;
        start=performance.now();await page.reload();await choices.first().waitFor();timings.pendingReloadToPrompt=elapsed(start);
        q=(await state()).run.battle.pending.question;assert.deepEqual(q,saved);assert.equal(await daily(),0);
      }
      start=performance.now();await choices.nth(q.answerIndex).click();await page.locator('.battle-result').waitFor();if(answers===0)timings.answerToResult=elapsed(start);
      answers++;assert.equal(await daily(),answers);
      if(answers===1){await page.reload();await next.or(attack).or(win).first().waitFor();assert.equal(await daily(),1);}
    }
    assert.deepEqual(errors,[]);assert.deepEqual(loads,[]);
    const end=await state();const bytes=await page.evaluate(({key,learn})=>({save:(localStorage.getItem(key)||'').length,learn:(localStorage.getItem(learn)||'').length}),{key,learn});
    console.log(JSON.stringify({width,departureSeed,status:returned?'clear-return':wiped?'wipe-return':(end.run?.state??'not-in-expedition'),answers,winScreens,seed,timings,resourceSnapshots,bytes,firstAnswerId}));
    if(!flexible){if(outcome==='clear-return')assert.ok(returned,'starter expedition did not complete within80 answers');else assert.ok(wiped,'bounty defeat was not restored within 80 answers');}
    else assert.ok(returned||wiped||answers===80,'unexpected non-terminal control state before question cap');
  }catch(error){console.error(JSON.stringify({width,departureSeed,outcome,answers,winScreens,seed,timings,resourceSnapshots,errors,loads,body:(await page.locator('body').innerText({timeout:1000}).catch(()=>'(unavailable)')).slice(0,800)}));throw error}
  finally{await context.close();}
 }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
