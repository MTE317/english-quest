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
     const data=await loadGameData(),s=new GameSession(),g=createNewGame(data,defaultPartySpecs(data).map((p,i)=>i?p:{...p,job:'white_mage'}));
     g.facilities.temple=6;g.gold=100000;changeJob(data,g,0,'astrologer');
     const m=g.party[0];m.ap=2000;m.lv=25;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
     g.items.potion=3;
     const train=(id,level)=>{
      const sk=data.skills.get(id);
      for(const p of sk.effect.prerequisites??[])train(p.id,p.level);
      if(!m.learned.includes(id))learnSkill(data,m,id);
      for(let n=m.skillLevels?.[id]??1;n<level;n++)upgradeSkill(data,m,id);
     };
     for(const id of ['astrologer_A01','astrologer_A05','astrologer_A06','astrologer_A07']){
      train(id,skillMaxLevel(data.skills.get(id)));
      equipSkill(data,m,id);
     }
     s.startNew(g);
     startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',quizState:{asked:0},seed:71});
     startNextBattle(data,s);
     if(s.run.state==='bounty_choice')chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
     s.updateRun((run,game)=>{
      run.battle.turn={side:'ally',i:0,bleedProcessed:true};
      const b=run.battle;
      while(b.enemies.length<2) b.enemies.push(structuredClone(b.enemies[0]));
      b.enemies[0].name='予兆標的甲'; b.enemies[1].name='予兆標的乙';
      b.allies[0].forecasts=[{name:'流星の予兆',type:'attack',remaining:1,target:0,id:'astrologer_A01',power:1,element:'light',grantedClock:-1,snapshot:{mag:10,wpow:0}},{name:'遠星の予兆',type:'attack_all',remaining:1,targets:[0,1],id:'astrologer_A05',power:1,element:'light',grantedClock:-1,snapshot:{mag:10,wpow:0}}];
     });
    });
    await page.goto(origin+'/game/dungeon.html');
    await page.getByRole('button',{name:'スキル',exact:true}).tap();
    const acceleration=page.getByRole('button',{name:/星読みの加速/});
    assert.equal(await acceleration.isDisabled(),true);
    assert.match(await acceleration.innerText(),/予兆/);
    const retarget=page.getByRole('button',{name:/星路変更/});
    await retarget.tap();
    await page.getByRole('button',{name:/流星の予兆.*残り1行動/}).tap();
    assert.equal(await page.getByRole('button',{name:/予兆標的甲/}).last().isDisabled(),true);
    await page.getByRole('button',{name:/予兆標的乙/}).last().tap();
    const answer=page.locator('.battle-answers button').first();
    await answer.waitFor();
    await page.reload();
    await answer.waitFor();
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,noOpAccelerationBlocked:true,retargetNeedsDifferentEnemy:true,quizReload:true}));
   }finally{await ctx.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
