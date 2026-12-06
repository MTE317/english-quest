const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8784';
(async () => {
 const [{loadData},{createNewGame,defaultPartySpecs},{makeGear},{GameSession},{MemoryStorage}] = await Promise.all([
  import('../../../sim/balance.mjs'),import('../../js/game-state.js'),import('../../js/character.js'),
  import('../../js/save.js'),import('../../tests/helpers.js'),
 ]);
 const data=loadData({worldLayout:'map5'}), g=createNewGame(data,defaultPartySpecs(data)),member=g.party[0];
 member.equip.weapon=makeGear(g,'cr3_axe',{rarity:'unique',enh:5,affixes:{STR:7}});
 member.equip.offhand=makeGear(g,'shield_t1',{rarity:'rare',enh:4,affixes:{DEF:3}});
 const oldShield=member.equip.offhand, main=member.equip.weapon;
 const mem=new MemoryStorage(), session=new GameSession({storage:mem}), key='englishQuest.save.v2';session.startNew(g);
 const original=mem.getItem(key);
 const bundle=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await bundle.executablePath(),
  args:bundle?.args??['--no-sandbox']});
 try {for(const width of [320,390]){
  for(const generation of [0,1]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
   page.setDefaultTimeout(12000);
   const issues=[];
   page.on('pageerror',e=>issues.push(e.message));
   page.on('response',r=>{if(r.status()>=400)issues.push(r.url());});
   if (generation===1) await page.route('**/data/equipment_rules.json',route=>route.fulfill({
    contentType:'application/json',json:{...data.equipmentRules,activeHandsGeneration:1},
   }));
   await page.addInitScript(({key,original})=>{
    if(!sessionStorage.getItem('r3-fixture')){
     localStorage.setItem(key,original);sessionStorage.setItem('r3-fixture','1');
     localStorage.setItem('englishQuest.learning.v2','{"x":"test fixture untouched"}');
    }
   },{key,original});
   const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game,key);
   await page.goto(base+'/game/index.html?facility=items');
   await page.getByRole('button',{name:'売る',exact:true}).waitFor();
   const result=await saved();
   assert.equal(result.party[0].equip.weapon.uid,main.uid);
   if (generation===0) {
    assert.deepEqual(result.party[0].equip.offhand,oldShield);
    assert.equal(result.equipmentRulesGeneration,undefined);
   } else {
    assert.equal(result.equipmentRulesGeneration,1);
    assert.equal(result.party[0].equip.offhand,null);
    assert.deepEqual(result.storage.gear.filter(x=>x.uid===oldShield.uid),[oldShield]);
    assert.equal(await page.evaluate(k=>localStorage.getItem(k+'.beforeEquipmentGeneration'),key),original);
   }
   await page.reload();await page.getByRole('button',{name:'売る',exact:true}).waitFor();
   assert.deepEqual(await saved(),result);
   assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),'{"x":"test fixture untouched"}');
   assert.deepEqual(issues,[]);
   console.log(JSON.stringify({width,generation,keptMain:true,movedShield:generation===1,
    backup:generation===1,reloadedWithoutDuplication:true,issues}));
   await page.close();
  }
 }} finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
