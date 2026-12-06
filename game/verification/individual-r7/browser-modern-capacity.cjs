const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8793';
(async()=>{
 const [{loadData,rngFor},{installCombatRulebook},{createNewGame,defaultPartySpecs},
   {rollGearDrop},{gearDropPool},{makeGear},{readJson}]=await Promise.all([
   import('../../../sim/balance.mjs'),import('../../js/combat-rulebook.js'),import('../../js/game-state.js'),
   import('../../js/loot.js'),import('../../js/gear-drop-rules.js'),import('../../js/character.js'),import('../../tests/helpers.js')]);
 const data=loadData({worldLayout:'map5',rules:'legacy'}), rng=rngFor(5231);
 const town=()=>createNewGame(data,defaultPartySpecs(data));
 const legacy=town();
 legacy.storage.gear=Array.from({length:10000},(_,i)=>makeGear(legacy,['sword_t1','shield_t1','spear_t1'][i%3],
   {rarity:i%5?'common':'artifact',enh:i%11,affixes:i%5?{STR:i%7+2}:{STR:7,HP:15,MP:6,SPD:3},
    affixOrigins:i%5?{STR:'common'}:{STR:'common',HP:'common',MP:'unique',SPD:'common'}}));
 const original=JSON.stringify({version:3,savedAt:1,game:legacy,run:null});
 installCombatRulebook(data,{...readJson('combat_rules.json'),activeGeneration:1});
 data.equipmentRules.activeAffixGeneration=2;data.equipmentRules.activeHandsGeneration=1;
 const game=town(), sites=['map5_sector_zero','map5_ancient_city_heart','map5_corrosion_lab'];
 const pools=sites.map(id=>gearDropPool(data,data.dungeons.get(id).rank,2));
 game.storage.gear=Array.from({length:10000},(_,i)=>rollGearDrop(data,game,sites[i%3],1,rng,{strong:i%5===0,pool:pools[i%3]}));
 assert.ok(game.storage.gear.every(e=>e?.effectSchema===2));
 const study=JSON.stringify({v:2,words:Object.fromEntries(Array.from({length:1500},(_,i)=>['test_'+i,[2.45,5,19500000,19900000,11,4,6,20,2]]))});
 const binary=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await binary.executablePath(),
   args:binary?.args??['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.goto(base+'/game/manifest.webmanifest',{waitUntil:'domcontentloaded'});
  const output=await page.evaluate(async ({game,original,study})=>{
   const {GameSession}=await import('/game/js/save.js');
   const checkpoint='englishQuest.save.v2.beforeV4',key='englishQuest.save.v4',learn='englishQuest.learning.v2';
   localStorage.setItem(checkpoint,original);
   localStorage.setItem(learn,study);
   const save=new GameSession();
   if(!save.startNew(game))throw Error('modern town save failed on native storage');
   const town=localStorage.getItem(key), originalGear=JSON.stringify(game.storage.gear);
   save.enterDungeon({dungeonId:'map5_sector_zero',worldVersion:2});
   save.setBattle({turn:2,enemies:[{hp:500}]});
   const active=localStorage.getItem(key), read=new GameSession();
   if(read.run?.battle?.turn!==2)throw Error('expedition too large');
   const wire=JSON.parse(active);
   if(wire.run.snapshotGearEncoding!=='uid-v1'||
       wire.run.snapshot.storage.gear.filter(i=>typeof i==='number').length!==10000)
    throw Error('warehouse copy still in the checkpoint');
   if(JSON.stringify(read.run.snapshot.storage.gear)!==originalGear)throw Error('inventory loss on restore');
   read.updateRun((_,g)=>{g.storage.gear[0].affixes.STR=9999;g.gold+=731;});
   const resumed=new GameSession();
   if(JSON.stringify(resumed.run.snapshot.storage.gear)!==originalGear)throw Error('mutated old inventory');
   resumed.wipe();
   if(JSON.stringify(new GameSession().game.storage.gear)!==originalGear||
       localStorage.getItem(checkpoint)!==original||localStorage.getItem(learn)!==study)
    throw Error('wipe or migration backup affected');
   return {gear:game.storage.gear.length,rolledAffixes:game.storage.gear.reduce((n,e)=>n+Object.keys(e.affixes).length,0),
           legacyBackupChars:original.length,townChars:town.length,expeditionChars:active.length,roundTrip:true};
  },{game,original,study});
  console.log(JSON.stringify(output));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
