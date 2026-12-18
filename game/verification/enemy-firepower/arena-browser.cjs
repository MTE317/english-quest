// Run against an isolated checkout and fresh Chromium context; no public or personal save.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {chromium}=require('playwright-core');
const pack=require('@sparticuz/chromium').default;
const key='englishQuest.save.v4';
const base=process.env.BASE_URL??'http://127.0.0.1:8799';
const candidate=process.env.CANDIDATE_ARENA;
const expected=candidate?JSON.parse(readFileSync(candidate,'utf8')).bosses[0].stats.str:240;
async function main(){
 const browser=await chromium.launch({executablePath:await pack.executablePath(),args:pack.args});
 try{
 for(const width of [1280,390]){
  const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
  const page=await ctx.newPage();page.setDefaultTimeout(22000);
  let useCandidate=false;const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/data/arena_job_bosses_v2.json*',async route=>{
   if(!useCandidate||!candidate)return route.continue();
   return route.fulfill({status:200,contentType:'application/json',body:readFileSync(candidate,'utf8')});
  });
  await page.goto(base+'/game/party.html');
  await page.getByRole('button',{name:'この6人で冒険をはじめる',exact:true}).click();
  await page.waitForURL('**/game/index.html');
  await page.evaluate(async()=>{
   const [{loadLearningCatalog},{LearningStore}]=await Promise.all([import('/game/js/learning-catalog.js'),import('/game/js/storage.js')]);
   const {lexicon}=await loadLearningCatalog(), s=new LearningStore();
   for(const w of lexicon.words.slice(0,12))s.set(w.id,{s:1,d:1,last:1,due:1,correct:1,wrong:0,streak:1,stage:'learning'});
  });
  const nav=()=>page.getByRole('link',{name:/闘技場/}).click();
  await nav();
  const challenge=page.getByRole('button',{name:'挑戦する',exact:true}).first();
  await challenge.click();
  await page.getByRole('button',{name:'攻撃',exact:true}).waitFor();
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const old=await read(), enemy=old.run.battle.enemies[0];
  assert.equal(enemy.str,240);
  const beforeGold=old.run.snapshot.gold;
  useCandidate=true;
  await page.reload();
  await page.getByRole('button',{name:'攻撃',exact:true}).waitFor();
  const resumed=await read();
  assert.equal(resumed.run.battle.enemies[0].str,240);
  assert.equal(resumed.run.battle.enemies[0].mag,enemy.mag);
  // Exercise the native UI settlement branch in a deterministic, isolated loss fixture.
  await page.evaluate(async()=>{
   const {GameSession}=await import('/game/js/save.js');
   const s=new GameSession();
   for(const m of s.game.party)m.hp=0;
   s.run.battle.result='lose';
   if(!s.save())throw Error('could not store isolated terminal fixture');
  });
  await page.reload();
  await page.getByRole('button',{name:'挑戦する',exact:true}).first().waitFor();
  assert.equal((await read()).run,null);
  assert.equal((await read()).game.gold,beforeGold);
  await challenge.click();
  await page.getByRole('button',{name:'攻撃',exact:true}).waitFor();
  const fresh=(await read()).run.battle.enemies[0];
  assert.equal(fresh.str,expected);
  for(const k of ['maxHp','mag','def','res','spd','mp'])assert.equal(fresh[k],enemy[k],k);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({width,old:enemy.str,resumed:resumed.run.battle.enemies[0].str,fresh:fresh.str,lossSettled:true,errors}));
  await ctx.close();
 }
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
