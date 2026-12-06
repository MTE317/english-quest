// Isolated Chromium contexts; no external site or user saves.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{for(const width of [320,390]){
 const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',route=>{
  const file=path.resolve(root,'.'+new URL(route.request().url()).pathname);
  if(!file.startsWith(root+path.sep))return route.fulfill({status:403,body:''});
  try{return route.fulfill({status:200,contentType:types[path.extname(file)]??'text/plain',body:fs.readFileSync(file)});}catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('http://eq.test/game/party.html');
 await page.evaluate(async()=>{
  const {loadGameData}=await import('/game/js/gamedata.js');const data=await loadGameData();
  const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
  const {makeGear,maxHp,maxMp}=await import('/game/js/character.js');
  const {GameSession}=await import('/game/js/save.js');
  const g=createNewGame(data,defaultPartySpecs(data)),m=g.party[0];m.job='knight';m.visitedJobs=['warrior','knight','thief','paladin','gladiator'];m.ap=999;
  m.learned=['warrior_A10','gladiator_A10','knight_A10','knight_A03','thief_P07','knight_P06','paladin_P06'];
  m.loadout={actions:m.learned.slice(0,4),passives:m.learned.slice(4),ultimate:null};
  m.equip.weapon=makeGear(g,'sword_t1');m.equip.offhand=makeGear(g,'shield_t1');
  for(const t of ['small_shield','shield','great_shield'])g.storage.gear.push(makeGear(g,t+'_t1'));
  m.hp=maxHp(data,m);m.mp=maxMp(data,m);new GameSession().startNew(g);
 });
 await page.reload();await page.locator('.roster-card').first().click();
 await page.getByRole('button',{name:'装備',exact:true}).click();
 const status=page.locator('.shield-skill-status');await status.waitFor();
 assert.match(await status.innerText(),/攻守一体：有効/);assert.match(await status.innerText(),/城塞の構え：セット済み・効果無効/);
 await page.screenshot({path:path.join(__dirname,`equipment-${width}.png`),fullPage:true});
 await page.getByRole('button',{name:'能力',exact:true}).click();
 assert.match(await page.locator('.shield-skill-status').innerText(),/聖盾の心得：有効/);assert.match(await page.locator('.shield-skill-status').innerText(),/大盾の心得：セット済み・効果無効/);
 await page.screenshot({path:path.join(__dirname,`abilities-${width}.png`),fullPage:true});
 await page.getByRole('button',{name:'スキル',exact:true}).click();await page.getByRole('button',{name:'セット',exact:true}).click();
 await page.locator('[data-item="knight_A10"]').click();
 assert.match(await page.locator('main').innerText(),/現在の装備では使用・発動できません：大盾が必要/);
 await page.screenshot({path:path.join(__dirname,`skills-${width}.png`),fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.reload();await page.locator('.roster-card').first().click();await page.getByRole('button',{name:'装備',exact:true}).click();
 assert.match(await page.locator('.shield-skill-status').innerText(),/攻守一体：有効/);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({width,pass:true,checks:['equipment-conditions','passive-inactive','skill-details','reload','no-overflow','no-page-errors']}));
 await context.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
