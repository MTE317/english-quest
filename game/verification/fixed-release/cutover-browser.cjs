const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8769';
const key='englishQuest.save.v5', learningKey='englishQuest.learning.v2';
(async()=>{
 const pkg=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await pkg.executablePath(),args:pkg?.args??['--no-sandbox']});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page=await ctx.newPage();page.setDefaultTimeout(30000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/game/save.html');
  const old=await page.evaluate(async({key,learningKey})=>{
   const {loadGameData}=await import('/game/js/gamedata.js?v=fixed-release-1');
   const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js?v=fixed-release-1');
   const {GameSession}=await import('/game/js/save.js?v=step9-debug-cleanup-1');
   // Isolated legacy fixture: no user storage/profile is used.
   const d=await loadGameData(),g=createNewGame(d,defaultPartySpecs(d));
   g.studyJournal={version:1,entries:[{id:1,date:'2026-12-29',category:'other',minutes:30}],ticketRanks:['star1'],draws:[],nextId:2};
   g.chants={records:{sample:{s:2}},daily:{}};
   const history=JSON.stringify({v:2,words:{sample:[1,2,3,4,1,0,1,1,1]}});
   localStorage.setItem(learningKey,history);
   if(!new GameSession().startNew(g))throw Error('fixture write failed');
   return {raw:localStorage.getItem(key),history,journal:g.studyJournal,chants:g.chants};
  },{key,learningKey});
  const raw=()=>page.evaluate(k=>localStorage.getItem(k),key);
  await page.goto(base+'/game/index.html');await page.getByText(/新しい装備・魔石の仕様に対応していません/).waitFor();
  assert.equal(await raw(),old.raw);
  await page.getByRole('link',{name:'セーブ管理へ',exact:true}).click();
  await page.getByText('ゲーム進行の初期化',{exact:true}).click();
  const reset=page.getByRole('button',{name:'セーブを消す',exact:true});
  page.once('dialog',d=>d.dismiss());await reset.click();assert.equal(await raw(),old.raw);
  page.once('dialog',d=>d.accept());await reset.click();await page.getByRole('link',{name:'パーティーを作ってはじめる'}).click();
  await page.getByRole('button',{name:'この6人で冒険をはじめる'}).click();await page.locator('#facility-list').waitFor();
  const restored=JSON.parse(await raw());assert.equal(restored.run,null);assert.equal(restored.game.party.length,6);
  assert.ok(restored.game.fixedEquipmentSchema);
  const gear=restored.game.party.flatMap(m=>Object.values(m.equip).filter(Boolean));
  assert.ok(gear.every(g=>g.equipmentSchema===restored.game.fixedEquipmentSchema&&g.quality===0&&!Object.hasOwn(g,'affixes')));
  assert.deepEqual(restored.game.studyJournal,old.journal);assert.deepEqual(restored.game.chants,old.chants);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),learningKey),old.history);
  await page.reload();await page.locator('#facility-list').waitFor();assert.deepEqual(JSON.parse(await raw()).game,restored.game);
  assert.deepEqual(errors,[]);console.log('Fixed-release old v5 guard, cancel, explicit reset, new gear and learning preserved: PASS');
  await ctx.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
