const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8769';
const key='englishQuest.save.v5', old='englishQuest.save.v4', legacy='englishQuest.save.v2';
const studyJournal={version:1,entries:[{id:1,date:'2026-12-01',category:'other',minutes:30}],ticketRanks:['star1'],draws:[{id:'enchant_powder',name:'粉',count:1,tier:'通常',rank:'star1',kind:'powder',at:'2026-12-01T00:00:00.000Z'}],nextId:2};
const chants={records:{x:{s:2}},daily:{}};
const learning=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
const settings=JSON.stringify({sound:false});
(async()=>{
  const packaged=process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH ?? await packaged.executablePath(),args:packaged?.args ?? ['--no-sandbox']});
  try {
    for(const width of [390,1280]){
      const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.on('dialog',d=>d.accept());
      await page.goto(base+'/game/index.html');
      await page.evaluate(({old,legacy,studyJournal,chants,learning,settings})=>{
        localStorage.setItem(old,JSON.stringify({version:4,game:{gold:999999,studyJournal,chants},run:null}));
        localStorage.setItem(legacy+'.beforeV4',JSON.stringify({version:3,game:{gold:888},run:null}));
        localStorage.setItem('englishQuest.learning.v2',learning);
        localStorage.setItem('englishQuest.settings.v1',settings);
      },{old,legacy,studyJournal,chants,learning,settings});
      await page.reload();
      await page.getByText('保存形式更新のため、ゲームは新規開始してください。',{exact:false}).waitFor();
      await page.getByRole('link',{name:/パーティーを作る/}).click();
      await page.getByRole('button',{name:'この6人で冒険をはじめる'}).click();
      await page.waitForURL('**/game/index.html');
      const state=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      let saved=await state();
      assert.equal(saved.version,5);assert.equal(saved.game.party.length,6);
      assert.ok(saved.game.party.every(x=>x.lv===1));
      assert.notEqual(saved.game.gold,999999);
      assert.deepEqual(saved.game.studyJournal,studyJournal);assert.deepEqual(saved.game.chants,chants);
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),old),null);
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),legacy+'.beforeV4'),null);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),learning);
      assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.settings.v1')),settings);
      await page.goto(base+'/game/study.html');
      await page.getByRole('heading',{name:'学習日誌',exact:true}).waitFor();
      saved=await state();assert.deepEqual(saved.game.studyJournal,studyJournal);
      await page.goto(base+'/game/index.html');
      await page.reload();assert.equal((await state()).game.party.length,6);
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({width,cutover:'pass',learning:'preserved',journal:'preserved',errors}));
      await context.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
