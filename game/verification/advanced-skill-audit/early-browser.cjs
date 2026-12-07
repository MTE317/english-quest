const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve,extname}=require('node:path');
const {chromium}=require('playwright-core');
const root=resolve(__dirname,'../../..'),origin='http://english-quest.test';
const types={'.html':'text/html','.json':'application/json','.js':'text/javascript','.css':'text/css',
  '.png':'image/png','.webp':'image/webp','.csv':'text/csv','.mp3':'audio/mpeg','.svg':'image/svg+xml'};
(async()=>{
 const pack=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await pack.executablePath(),
   headless:true,args:pack?.args??['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const width of [320,390]){
   const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true});
   try{
    await ctx.route('**/*',route=>{
     const url=new URL(route.request().url());
     if (url.origin!==origin) return route.abort();
     if(url.pathname==='/fixture')return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
     const path=resolve(root,'.'+decodeURIComponent(url.pathname));
     if(!path.startsWith(root+'/'))return route.abort();
     try{return route.fulfill({contentType:types[extname(path)]??'application/octet-stream',body:readFileSync(path)});}
     catch{return route.fulfill({status:404,body:'not found'});}
    });
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/fixture');
    await page.evaluate(async()=>{
     const {loadGameData}=await import('/game/js/gamedata.js');
     const {GameSession}=await import('/game/js/save.js');
     const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
     const {startRun,startNextBattle,chooseWorldBounty}=await import('/game/js/dungeon.js');
     const {changeJob,learnSkill,upgradeSkill,skillMaxLevel,equipSkill}=await import('/game/js/growth.js');
     const {maxHp,maxMp}=await import('/game/js/character.js');
     const data=await loadGameData(),s=new GameSession(),g=createNewGame(data,defaultPartySpecs(data));
     g.facilities.temple=2;g.gold=30000;changeJob(data,g,0,'shrine_maiden');
     const m=g.party[0];m.ap=2000;m.lv=25;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
     const train=(id,level)=>{
      const sk=data.skills.get(id);
      for(const p of sk.effect.prerequisites??[])train(p.id,p.level);
      if(!m.learned.includes(id))learnSkill(data,m,id);
      for(let n=m.skillLevels?.[id]??1;n<level;n++)upgradeSkill(data,m,id);
     };
     for(const id of ['shrine_maiden_A02','shrine_maiden_A09']){
      train(id,skillMaxLevel(data.skills.get(id)));
      equipSkill(data,m,id);
     }
     s.startNew(g);
     startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:71});
     startNextBattle(data,s);
     if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
     s.updateRun(run=>{
      run.battle.turn={side:'ally',i:0,bleedProcessed:true};
      run.battle.allies[2].statuses.poison={turns:3};
      run.battle.allies[3].statuses.poison={turns:3};
     });
    });
    await page.goto(origin+'/game/dungeon.html');
    await page.getByRole('button',{name:'スキル',exact:true}).tap();
    const offering=page.getByRole('button',{name:/奉納の祈り/});
    assert.equal(await offering.isDisabled(),true);
    assert.match(await offering.innerText(),/消費MP 9/);
    assert.match(await offering.innerText(),/MPを回復できる味方がいない/);
    await page.getByRole('button',{name:/水祓 Lv3/}).tap();
    const cured=page.getByRole('button',{name:/セシリア.*対象/});
    assert.equal(await cured.isEnabled(),true);
    assert.equal(await page.getByRole('button',{name:/ミーナ.*対象/}).count(),0);
    await cured.tap();
    await page.locator('.battle-answers button').first().waitFor();
    await page.reload();
    await page.locator('.battle-answers button').first().waitFor();
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,offeringBlocked:true,correctTargetOnly:true,quizReload:true}));
   }finally{await ctx.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
