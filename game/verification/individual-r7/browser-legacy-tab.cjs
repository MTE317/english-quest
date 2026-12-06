const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright-core');

const origin=process.env.BASE_URL??'http://127.0.0.1:8792';
const legacyKey='englishQuest.save.v2', canonicalKey='englishQuest.save.v4';
const learningKey='englishQuest.learning.v2', backupKey=legacyKey+'.beforeV4';
const releaseSource='a4833cc715bcc129e614bac3d8d48a06734e4fdc';
const repro=process.argv.includes('--repro');

(async()=>{
 const [{loadData},{createNewGame,defaultPartySpecs},{readJson},{makeGear}]=await Promise.all([
   import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../tests/helpers.js'),import('../../js/character.js')]);
 const data=loadData({worldLayout:'map5',rules:'legacy'}),g=createNewGame(data,defaultPartySpecs(data));
 const gear=makeGear(g,'sword_t1',{enh:7,affixes:{STR:3}});g.storage.gear=[gear];g.gold=20000;
 const fixture=JSON.stringify({version:3,savedAt:42,game:g,run:null});
 const study='{"v":2,"words":{"sample":[2.45,5,19500000,19900000,11,4,6,20,2]}}';
 const source=execFileSync('git',['show',releaseSource+':game/js/save.js'],{encoding:'utf8'});
 const bundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await bundle.executablePath(),args:bundle?.args??['--no-sandbox']});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await ctx.route('**/game/legacy-tab-check*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><button id="advance">Advance old save</button>'}));
  await ctx.route('**/game/js/legacy-audit.js',r=>r.fulfill({contentType:'text/javascript',body:source}));
  await ctx.route('**/data/equipment_rules.json',r=>r.fulfill({contentType:'application/json',json:{...readJson('equipment_rules.json'),activeAffixGeneration:2,activeHandsGeneration:1}}));
  await ctx.route('**/data/combat_rules.json',r=>r.fulfill({contentType:'application/json',json:{...readJson('combat_rules.json'),activeGeneration:1}}));
  const stale=await ctx.newPage();
  await stale.goto(origin+'/game/legacy-tab-check');
  const old=await stale.evaluate(async ({legacyKey,fixture,learningKey,study})=>{
   localStorage.setItem(legacyKey,fixture);localStorage.setItem(learningKey,study);
   const {GameSession}=await import('/game/js/legacy-audit.js');
   const legacy=new GameSession();
   document.getElementById('advance').onclick=()=>legacy.update(g=>{g.gold+=1000;});
   return {status:legacy.loadStatus,version:legacy.state.version};
  },{legacyKey,fixture,learningKey,study});
  assert.deepEqual(old,{status:'ok',version:3});
  const updated=await ctx.newPage();
  await updated.goto(origin+'/game/index.html?facility=workshop');
  await updated.getByRole('button',{name:'制作',exact:true}).waitFor();
  const read=page=>page.evaluate(({legacyKey,canonicalKey,backupKey,learningKey})=>{
   const raw=localStorage.getItem(canonicalKey)??localStorage.getItem(legacyKey);
   return {raw,legacyRaw:localStorage.getItem(legacyKey),canonicalRaw:localStorage.getItem(canonicalKey),
     backup:localStorage.getItem(backupKey),study:localStorage.getItem(learningKey)};
  },{legacyKey,canonicalKey,backupKey,learningKey});
  const before=await read(updated);
  assert.equal(JSON.parse(before.raw).version,4);
  assert.equal(before.backup,fixture);
  await stale.getByRole('button',{name:'Advance old save'}).click();
  const after=await read(updated);
  assert.equal(JSON.parse(after.legacyRaw).version,3);
  assert.equal(JSON.parse(after.legacyRaw).game.gold,g.gold+1000);
  assert.equal(after.backup,fixture);assert.equal(after.study,study);
  if(repro)assert.equal(JSON.parse(after.raw).version,3);
  else{
   assert.equal(after.raw,before.raw);
   assert.equal(after.canonicalRaw,before.canonicalRaw);
   await updated.reload();await updated.getByRole('button',{name:'制作',exact:true}).waitFor();
   const reloaded=await read(updated);
   assert.equal(JSON.parse(reloaded.raw).version,4);
   assert.equal(JSON.parse(reloaded.raw).game.gold,g.gold);
   assert.deepEqual(JSON.parse(reloaded.raw).game.storage.gear,[gear]);
   assert.equal(reloaded.backup,fixture);assert.equal(reloaded.study,study);
   const marker=await stale.evaluate(async()=>{const {GameSession}=await import('/game/js/legacy-audit.js');const s=new GameSession();return {status:s.loadStatus,blocked:s.save()===false};});
   assert.deepEqual(marker,{status:'newer',blocked:true});
  }
  console.log(JSON.stringify({repro,legacyWriteSucceeded:true,migratedBefore:JSON.parse(before.raw).version,
    canonicalVersionAfterStaleWrite:JSON.parse(after.raw).version,canonicalProtected:before.raw===after.raw,backupAndLearningUnchanged:true}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
