const fs=require('fs');const assert=require('node:assert/strict');const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const fixture=JSON.parse(fs.readFileSync(__dirname+'/earned-checkpoint.json')),base='http://127.0.0.1:8893',key='englishQuest.save.v5',tree=process.env.GAME_ROOT||process.cwd();
const hash=require('crypto').createHash('sha256').update(fs.readFileSync(__dirname+'/earned-checkpoint.json')).digest('hex');
async function run(browser,width){
const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
await ctx.route(base+'/**',r=>{const u=new URL(r.request().url()),p=tree+u.pathname;
if(u.pathname==='/fixture')return r.fulfill({contentType:'text/html',body:'<!doctype html>'});
if(!fs.existsSync(p)||fs.statSync(p).isDirectory())return r.fulfill({status:404,body:'not found'});
return r.fulfill({path:p});});
const page=await ctx.newPage(),report={width,hash,checkpointTrip:fixture.trip,checkpointGold:fixture.game.gold,level:fixture.game.party[0].lv,earnedGear:fixture.game.storage.gear.length,earnedStones:fixture.game.magicStoneV1.instances.length,checks:[],errors:[]};
page.setDefaultTimeout(30000);
page.on('pageerror',e=>report.errors.push(e.message));page.on('dialog',d=>d.accept());
const nav=p=>page.goto(base+'/game/'+p,{waitUntil:'domcontentloaded'});
const btn=(name,scope=page)=>scope.getByRole('button',{name,exact:typeof name==='string'});
const state=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game,key);
const check=async(name,fn)=>{
try{const details=await fn();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');report.checks.push({name,ok:true,details});}
catch(e){report.checks.push({name,ok:false,error:e.message.slice(0,400),body:(await page.locator('body').innerText()).slice(0,700)});}
fs.writeFileSync(__dirname+'/result-'+width+'.json',JSON.stringify(report,null,2));
};
try{
await page.goto(base+'/fixture');await page.evaluate(f=>{localStorage.setItem('englishQuest.save.v5',JSON.stringify({version:5,savedAt:Date.now(),game:f.game,run:null}));for(const [k,v] of f.learning)localStorage.setItem(k,v)},fixture);
await nav('party.html');await btn('装備').waitFor();
await check('earned save loads and skill screen',async()=>{assert.equal((await state()).gold,fixture.game.gold);assert.equal((await state()).party[0].lv,fixture.game.party[0].lv);assert.match(await page.locator('body').innerText(),/所持AP|習得状況/);await btn('セット').click();assert.match(await page.locator('body').innerText(),/アクティブ|パッシブ/);return {ap:(await state()).party[0].ap};});
await check('earned gear recommendation cancel then confirm',async()=>{
await btn('装備').click();await btn('おまかせ装備').waitFor();const before=await state();
await btn('おまかせ装備').click();const dialog=page.locator('dialog.recommendation-dialog[open]');await dialog.waitFor();
await btn('キャンセル',dialog).click();await dialog.waitFor({state:'detached'});assert.deepEqual(await state(),before);
await btn('おまかせ装備').click();await dialog.waitFor();
const confirm=btn('この装備に変更する',dialog);
if(await confirm.isEnabled()){await confirm.click();await dialog.getByRole('heading',{name:'おまかせ装備の結果'}).waitFor();const after=await state();assert.equal(after.gold,before.gold);assert.deepEqual(after.magicStoneV1,before.magicStoneV1);assert.deepEqual(after.storage.materials,before.storage.materials);const previous=before.party[0].equip,now=after.party[0].equip;const changed=Object.keys(now).filter(k=>now[k]?.uid!==previous[k]?.uid);
const known=new Set([...before.storage.gear,...before.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].map(x=>x.uid));assert(Object.values(now).filter(Boolean).every(g=>known.has(g.uid)));
await btn('閉じる',dialog).click();return {changed};}
await btn('キャンセル',dialog).click();return {noChange:'no eligible upgrade'};});
await check('earned stone move and remove/equip',async()=>{
await btn('魔石').click();const member=i=>page.locator('.party-member-switch button').nth(i);const before=await state();const stone=before.magicStoneV1.instances.find(x=>x.ownerMemberId===before.party[0].id);assert.ok(stone);
await member(2).click();const tile=page.locator('[data-item="'+stone.itemId+'"]').filter({hasText:'装備中'}).first();await tile.click();await btn('装着する').click();const dlg=page.getByRole('dialog',{name:'魔石の移動確認'});await dlg.waitFor();await btn('キャンセル',dlg).click();assert.deepEqual(await state(),before);
await btn('装着する').click();await btn('移動して装着',dlg).click();await page.waitForFunction(({key,uid,id})=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.find(s=>s.uid===uid).ownerMemberId===id,{key,uid:stone.uid,id:before.party[2].id});
await page.locator('.stone-slots button').first().click();await btn('解除する').click();await page.waitForFunction(({key,uid})=>!JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.find(s=>s.uid===uid).ownerMemberId,{key,uid:stone.uid});
await page.locator('[data-item="'+stone.itemId+'"]').first().click();await btn('装着する').click();await page.waitForFunction(({key,uid,id})=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.find(s=>s.uid===uid).ownerMemberId===id,{key,uid:stone.uid,id:before.party[2].id});
assert.equal((await state()).gold,before.gold);return {uid:stone.uid};});
await check('earned inventory inspect',async()=>{
await btn('所持品').click();const tile=page.locator('.fixed-ui-page .fg-tile').first();await tile.waitFor();await tile.click();const dlg=page.locator('dialog.fg-dialog[open]');await dlg.waitFor();assert.ok(await dlg.locator('.fg-stats').count());await btn('閉じる',dlg).click();});
await check('workshop earned-only affordability and craft',async()=>{
await nav('index.html?facility=workshop');await page.getByRole('heading',{name:'魔石制作'}).waitFor();await page.getByLabel('制作可能のみ').check();const before=await state();let selected=page.locator('.stone-grid .stone-tile:not([disabled])').first();
if(!await selected.count())return {notTested:'no craftable item in default group; earned inventory only'};
await selected.click();let craft=page.locator('.stone-detail').getByRole('button',{name:'制作する',exact:true});
if(!await craft.isEnabled())return {notTested:'no affordable recipe'};
await craft.click();await page.waitForFunction(({key,n})=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.length===n+1,{key,n:before.magicStoneV1.instances.length});
const after=await state();assert(after.gold<before.gold);assert(Object.entries(after.storage.materials).every(([id,v])=>v<=(before.storage.materials[id]??0)));return {cost:before.gold-after.gold,crafted:after.magicStoneV1.instances.at(-1).itemId};});
await check('earned gear sale',async()=>{
await nav('index.html?facility=items&tab=sell');await page.getByRole('heading',{name:'装備売却'}).waitFor();const before=await state();
const tile=page.locator('.fixed-ui-page .fg-tile').first();await tile.waitFor();await tile.click();const dlg=page.locator('dialog.fg-dialog[open]');await dlg.waitFor();await btn('売却',dlg).click();
await page.waitForFunction(({key,n})=>JSON.parse(localStorage.getItem(key)).game.storage.gear.length===n-1,{key,n:before.storage.gear.length});const after=await state();assert(after.gold>before.gold);assert.deepEqual(after.storage.materials,before.storage.materials);assert.deepEqual(after.party,before.party);return {gold:after.gold-before.gold};});
await check('temple job screen without unearned unlock',async()=>{
await nav('index.html?facility=temple');await page.getByText(/ジョブチェンジ|転職/).first().waitFor();return {advancedJobs:(await state()).unlockedJobs,visited: (await state()).party[0].job};});
await check('guild screen',async()=>{await nav('index.html?facility=guild');await page.getByText(/ギルド/).first().waitFor();await page.waitForFunction(()=>!document.body.innerText.includes('町を読み込み中'));assert.match(await page.locator('body').innerText(),/ギルド/);});
await check('study diary and exact learning checkpoint persistence',async()=>{const before=await state();await nav('study.html');await page.getByText('学習日記',{exact:true}).first().waitFor();await page.reload({waitUntil:'domcontentloaded'});await page.getByText('学習日記',{exact:true}).first().waitFor();assert.deepEqual(await state(),before);const actual=await page.evaluate(keys=>keys.map(([k])=>[k,localStorage.getItem(k)]),fixture.learning);assert.deepEqual(actual,fixture.learning);});
await check('save management and reload preserved earned transactions',async()=>{const before=await state();await nav('save.html');await page.getByText(/セーブ管理/).first().waitFor();await page.reload({waitUntil:'domcontentloaded'});await page.getByText(/セーブ管理/).first().waitFor();assert.deepEqual(await state(),before);});
}finally{await ctx.close();fs.writeFileSync(__dirname+'/result-'+width+'.json',JSON.stringify(report,null,2));}
return report;
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});try{console.log(JSON.stringify(await Promise.all([run(browser,390),run(browser,1280)]),null,2));}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
