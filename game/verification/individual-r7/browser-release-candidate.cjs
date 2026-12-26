const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8796';
const saveKey='englishQuest.save.v4', oldKey='englishQuest.save.v2', learnKey='englishQuest.learning.v2';
(async()=>{
 const [{loadData},{createNewGame,defaultPartySpecs},{parseAmounts},{makeGear}]=await Promise.all([
  import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../js/csv.js'),import('../../js/character.js')]);
 const release=loadData({worldLayout:'map5'}),legacy=loadData({worldLayout:'map5',rules:'legacy'});
 assert.deepEqual([release.equipmentRules.activeHandsGeneration,release.equipmentRules.activeAffixGeneration,
   release.combatRulebook.activeGeneration],[1,2,1]);
 const old=createNewGame(legacy,defaultPartySpecs(legacy)), kept=makeGear(old,'sword_t1',{enh:4,affixes:{STR:6}});
 const recipe=release.individualEquipment.recipes.get('cr1_sword');
 old.gold=50000;old.storage.gear.push(kept);
 old.storage.materials=Object.fromEntries(parseAmounts(recipe.materials).map(({id,count})=>[id,count]));
 const fixture=JSON.stringify({version:3,savedAt:111,game:old,run:null});
 const learning='{"v":2,"words":{"test":[2,4,0,0,3,1,1,2,2]}}';
 const chromiumBundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await chromiumBundle.executablePath(),args:chromiumBundle?.args??['--no-sandbox']});
 try{
  for(const width of [320,390]){
   const viewport={width,height:844};
   const ctx=await browser.newContext({viewport,isMobile:true,hasTouch:true});
   const page=await ctx.newPage(),errors=[];
   const watch=p=>{p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});};
   watch(page);
   page.setDefaultTimeout(18000);
   const btn=(p,name)=>p.getByRole('button',{name,exact:true});
   const state=p=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),saveKey);
   await page.goto(base+'/game/index.html');
   await page.getByRole('link',{name:'パーティーを作る',exact:true}).click();
   await btn(page,'この6人で冒険をはじめる').click();
   await page.locator('#facility-list').getByRole('link',{name:'ワールドマップ',exact:true}).waitFor();
   const created=await state(page);
   assert.deepEqual([created.version,created.game.equipmentRulesGeneration,created.game.affixRulesGeneration,created.game.combatRulesGeneration],[4,1,2,1]);
   assert.equal(created.game.party.length,6);
   await page.goto(base+'/game/party.html');
   await page.locator('.roster-card').first().click();
   await btn(page,'能力').click();
   await page.getByText(/DEXは器用さ/).waitFor();
   await page.goto(base+'/game/dungeon.html');
   await btn(page,'出発する').click();
   await page.locator('.dungeon-entrance').waitFor({state:'detached'});
   await btn(page,'通常攻撃').click();
   const target=page.locator('.battle-targets button:not([disabled])').first();
   if(await target.isVisible())await target.click();
   await page.locator('.battle-answers button').first().waitFor();
   const question=await page.locator('.battle-answers').innerText();
   assert.equal((await state(page)).run.individualWeaponRules,true);
   await page.reload();
   await page.locator('.battle-answers button').first().waitFor();
   assert.equal(await page.locator('.battle-answers').innerText(),question);
   assert.deepEqual(errors,[]);
   await ctx.close();

   const legacyCtx=await browser.newContext({viewport,isMobile:true,hasTouch:true});
   const town=await legacyCtx.newPage();town.setDefaultTimeout(18000);watch(town);
   await town.addInitScript(({fixture,learning,oldKey,learnKey})=>{
    if(!sessionStorage.releaseCandidate){
     localStorage.setItem(oldKey,fixture);localStorage.setItem(learnKey,learning);sessionStorage.releaseCandidate='1';
    }
   },{fixture,learning,oldKey,learnKey});
   await town.goto(base+'/game/index.html?facility=workshop');
   await town.getByRole('button',{name:/^小鬼狩りの剣/}).click();
   await town.getByText(/武器特性：系統共通の追加効果なし/).first().waitFor();
   assert.deepEqual((await state(town)).game.storage.gear.find(g=>g.uid===kept.uid),kept);
   await btn(town,'制作する').click();
   const crafted=await state(town);
   assert.ok(crafted.game.storage.gear.some(g=>g.id==='cr1_sword'&&g.effectSchema===2));
   assert.equal(crafted.game.gold,old.gold-Number(recipe.gold));
   await town.reload();
   await town.getByRole('button',{name:/^小鬼狩りの剣/}).waitFor();
   assert.deepEqual((await state(town)).game,crafted.game);
   const preserved=await town.evaluate(({oldKey,learnKey})=>[localStorage.getItem(oldKey+'.beforeV4'),localStorage.getItem(learnKey)],{oldKey,learnKey});
   assert.deepEqual(preserved,[fixture,learning]);
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({width,newStart:true,dexVisible:true,canonicalV4:true,battleQuestionReloaded:true,
    legacyInventoryPreserved:true,newRecipeCrafted:true,learningAndBackupPreserved:true,errors}));
   await legacyCtx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
