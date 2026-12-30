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
page.setDefaultTimeout(90000);
page.on('pageerror',e=>report.errors.push(e.message));page.on('dialog',d=>d.accept());
const dismissUnlock=async()=>{const b=page.getByRole('button',{name:'閉じる',exact:true}).last();if(await b.isVisible())await b.click();};
const nav=p=>page.goto(base+'/game/'+p,{waitUntil:'domcontentloaded'});
const btn=(name,scope=page)=>scope.getByRole('button',{name,exact:typeof name==='string'});
const state=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).game,key);
const check=async(name,fn)=>{
try{const details=await fn();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');report.checks.push({name,ok:true,details});}
catch(e){report.checks.push({name,ok:false,error:e.message.slice(0,400),body:(await page.locator('body').innerText()).slice(0,700)});}
fs.writeFileSync(__dirname+'/desktop-final-'+width+'.json',JSON.stringify(report,null,2));
};
try{
await page.goto(base+'/fixture');await page.evaluate(f=>{localStorage.setItem('englishQuest.save.v5',JSON.stringify({version:5,savedAt:Date.now(),game:f.game,run:null}));for(const [k,v] of f.learning)localStorage.setItem(k,v)},fixture);
await check('guild screen',async()=>{await nav('index.html?facility=guild');await page.getByText(/ギルド/).first().waitFor();await page.waitForFunction(()=>!document.body.innerText.includes('町を読み込み中'),null,{polling:250});assert.match(await page.locator('body').innerText(),/ギルド/);});
await check('study diary and exact learning checkpoint persistence',async()=>{const before=await state();await nav('study.html');await page.getByRole('tab',{name:'学習日記',exact:true}).waitFor();await page.reload({waitUntil:'domcontentloaded'});await page.getByRole('tab',{name:'学習日記',exact:true}).waitFor();assert.deepEqual(await state(),before);const actual=await page.evaluate(keys=>keys.map(([k])=>[k,localStorage.getItem(k)]),fixture.learning);assert.deepEqual(actual,fixture.learning);});
await check('save management and reload preserved earned transactions',async()=>{const before=await state();await nav('save.html');await btn('読み込み直す').waitFor();await page.reload({waitUntil:'domcontentloaded'});await btn('読み込み直す').waitFor();assert.deepEqual(await state(),before);});
}finally{await ctx.close();fs.writeFileSync(__dirname+'/desktop-final-'+width+'.json',JSON.stringify(report,null,2));}
return report;
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});try{console.log(JSON.stringify(await run(browser,1280),null,2));}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
