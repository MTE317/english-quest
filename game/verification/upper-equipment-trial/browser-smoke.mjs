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
 // Only fixture injection: one existing item from the target ★ real loot path.
 const star=Number(process.env.TRIAL_STAR??2);
 const slot=process.env.TRIAL_SLOT??'offhand';
 const label={offhand:'サブ装備',cloak:'マント',accessory1:'アクセサリー1'}[slot];
 const isDecor=slot!=='offhand';
 const id={offhand:'shield_t'+star,cloak:'cloak_t'+star*2,accessory1:'ring_t'+star*2}[slot];
 if(!id)throw Error('Unsupported test slot');
 const fixture=await page.evaluate(async ({star,isDecor,id})=>{
   const {loadGameData}=await import('/game/js/gamedata.js?v=status-after-mnd-1');
   const {GameSession}=await import('/game/js/save.js');
   const {rollBattleLoot}=await import('/game/js/loot.js');
   const {gearDef}=await import('/game/js/character.js');
   const data=await loadGameData(), session=new GameSession({storage:localStorage});
   if(isDecor&&session.game.cloakAccessoryTrial!==1||session.game.introEquipmentTrial!==1||session.game.equipmentWeightGeneration!==1||session.game.introEquipmentTrialMaxStar!==star)throw Error('wrong profile');
   let a=100, n=0, item;
   const rng=()=>{a=(Math.imul(a,1664525)+1013904223)>>>0;return a/2**32;};
   const node=data.worldRoutes.nodes.find(n=>n.rank===star&&n.pool.length);
   while(!item&&n++<2000)item=rollBattleLoot(data,session.game,node.id,1,[{monsterId:node.pool[0]}],rng).gear.find(g=>g.id===id);
   if(item?.introEquipmentTrial!==1)throw Error('no real trial drop');
   session.game.storage.gear.push(item);session.save();
   const def=gearDef(data,item);return {uid:item.uid,name:def.name,weight:def.introEquipmentDefinition.weight};
 },{star,isDecor,id});
 const candidate=new RegExp(fixture.name);
 const equipped=new RegExp(label+'.*'+fixture.name+'.*重量'+fixture.weight);
 await page.goto(url+'/game/party.html');
 await page.getByRole('button',{name:/アルス/}).first().click({timeout:45000});
 await page.getByRole('button',{name:'装備',exact:true}).click();
 await page.getByText(/装備重量：/).waitFor();
 await page.getByRole('button',{name:new RegExp(label+'.*未装備')}).click();
 await page.getByRole('button',{name:candidate}).first().click();
 const dialog=page.getByRole('dialog');
 await dialog.getByText(/変更後の装備重量：/).waitFor();
 await dialog.getByRole('button',{name:'この装備に替える'}).click();
 await page.getByRole('button',{name:equipped}).waitFor();
 await page.reload();
 await page.getByRole('button',{name:/アルス/}).first().click();
 await page.getByRole('button',{name:'装備',exact:true}).click();
 await page.getByRole('button',{name:equipped}).waitFor();
 assert.equal(await page.evaluate(async slot=>{const {GameSession}=await import('/game/js/save.js');return new GameSession({storage:localStorage}).game.party[0].equip[slot].uid;},slot),fixture.uid);
 assert.deepEqual(errors,[]);
 console.log('390px Chromium: fresh ★'+star+' '+fixture.name+' normal drop selected/compared/equipped/reloaded with same UID.');
}finally{await browser.close();}
