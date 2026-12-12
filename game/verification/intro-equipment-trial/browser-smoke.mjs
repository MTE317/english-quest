import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright-core');
const bundleModule=process.env.CHROME_BIN?null:require('@sparticuz/chromium');
const bundled=bundleModule?.default??bundleModule;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN??await bundled.executablePath(),
 args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--disable-software-rasterizer','--disable-features=Vulkan'],
 ignoreDefaultArgs:['--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const url=process.env.TRIAL_URL??'http://127.0.0.1:8892';
 await page.goto(url+'/game/party.html');
 await page.getByRole('button',{name:'この6人で冒険をはじめる'}).click({timeout:45000});
 await page.waitForFunction(()=>document.body.innerText.includes('神殿'),{},{timeout:45000});
 // Only fixture injection: a representative item acquired by the real Grassland loot path.
 const fixture=await page.evaluate(async()=>{
   const {loadGameData}=await import('/game/js/gamedata.js?v=status-after-mnd-1');
   const {GameSession}=await import('/game/js/save.js');
   const {rollBattleLoot}=await import('/game/js/loot.js');
   const data=await loadGameData(), session=new GameSession({storage:localStorage});
   if(session.game.introEquipmentTrial!==1||session.game.equipmentWeightGeneration!==1)throw Error('wrong profile');
   let a=100, n=0, item;
   const rng=()=>{a=(Math.imul(a,1664525)+1013904223)>>>0;return a/2**32;};
   while(!item&&n++<200)item=rollBattleLoot(data,session.game,'map1_grassland',1,[{monsterId:'slime'}],rng).gear.find(g=>g.id==='great_shield_t1');
   if(item?.introEquipmentTrial!==1)throw Error('no real trial drop');
   session.game.storage.gear.push(item);session.save();
   return item.uid;
 });
 await page.goto(url+'/game/party.html');
 await page.getByRole('button',{name:/アルス/}).first().click({timeout:45000});
 await page.getByRole('button',{name:'装備',exact:true}).click();
 await page.getByText(/装備重量：/).waitFor();
 await page.getByRole('button',{name:/サブ装備.*未装備/}).click();
 await page.getByRole('button',{name:/銅の大盾/}).first().click();
 const dialog=page.getByRole('dialog');
 await dialog.getByText(/変更後の装備重量：/).waitFor();
 await dialog.getByRole('button',{name:'この装備に替える'}).click();
 await page.getByRole('button',{name:/サブ装備.*銅の大盾.*重量5/}).waitFor();
 await page.reload();
 await page.getByRole('button',{name:/アルス/}).first().click();
 await page.getByRole('button',{name:'装備',exact:true}).click();
 await page.getByRole('button',{name:/サブ装備.*銅の大盾.*重量5/}).waitFor();
 assert.equal(await page.evaluate(async()=>{const {GameSession}=await import('/game/js/save.js');return new GameSession({storage:localStorage}).game.party[0].equip.offhand.uid;}),fixture);
 assert.deepEqual(errors,[]);
 console.log('390px Chromium: fresh #506 weight, native meadow loot fixture, real shield compare/equip and UID after reload.');
}finally{await browser.close();}
