const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8769';
const KEY='englishQuest.save.v5';
(async()=>{
  const lib=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium');
  const packaged=lib?.default??lib;
    for(const width of [390,1100]){
      for(const mode of ['town','expedition snapshot']){
        const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
        try {
        // Disposable context; do not touch any player browser/save.
        const context=await browser.newContext({viewport:{width,height:844}});
        const page=await context.newPage();
        await page.goto(base+'/game/index.html');
        const before=await page.evaluate(async({key,mode})=>{
          const {loadGameData}=await import('./js/gamedata.js?v=perf-step8-1');
          const {createNewGame,defaultPartySpecs}=await import('./js/game-state.js?v=perf-step8-1');
          const {GameSession}=await import('./js/save.js?v=step9-debug-cleanup-1');
          const {startRun,startNextBattle}=await import('./js/dungeon.js?v=perf-step8-1');
          const data=await loadGameData(),session=new GameSession();
          const game=createNewGame(data,defaultPartySpecs(data));
          game.studyJournal={version:1,entries:[]};
          if(!session.startNew(game))throw Error('fixture creation failed');
          if(mode==='expedition snapshot'){
            startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:123});
            startNextBattle(data,session);
          }
          const raw=JSON.parse(localStorage.getItem(key));
          (mode==='town'?raw.game:raw.run.snapshot).unlockedJobs={notAnArray:true};
          raw.game.trainingRewardDay=123;
          const text=JSON.stringify(raw);
          localStorage.setItem(key,text);
          return text;
        },{key:KEY,mode});
        await page.goto(base+'/game/'+(mode==='town'?'index':'dungeon')+'.html');
        await page.locator('#view .error').first().waitFor({timeout:20000});
        const result=await page.evaluate(key=>{
          // Precisely exercise the page-installed autosave hook even though
          // the normalization error has prevented regular gameplay.
          window.dispatchEvent(new Event('pagehide'));
          return localStorage.getItem(key);
        },KEY);
        assert(result===before,'original overwritten at '+width+' '+mode);
        const errorText=await page.locator('#view .error').first().textContent();
        assert(errorText.length>0);
        console.log(JSON.stringify({width,mode,originalUnchanged:true,blockedMessage:true}));
        await context.close();
        }finally{await browser.close();}
      }
    }
})().catch(e=>{console.error(e);process.exitCode=1;});
