// UI専用フィクスチャ（実戦の新機構発動の証拠ではない）。
// 既存の公開ページに戦闘側との合意済み表示状態を保存し、再開・対象選択・図鑑を確認する。
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8860';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  for(const width of [320,390,1280]){
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
   const page=await ctx.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(25000);
   await page.goto(base+'/game/index.html',{waitUntil:'domcontentloaded'});
   await page.getByRole('link',{name:'パーティーを作る',exact:true}).click();
   await page.getByRole('button',{name:'この6人で冒険をはじめる',exact:true}).click();
   await page.waitForURL('**/game/index.html');
   await page.goto(base+'/game/dungeon.html',{waitUntil:'domcontentloaded'});
   const depart=page.getByRole('button',{name:'出発する',exact:true});
   if(!await depart.count())await page.getByRole('button',{name:/川沿いの草原/}).click();
   await depart.click();
   await page.getByRole('button',{name:'攻撃',exact:true}).waitFor();
   const fixture=await page.evaluate(async()=>{
    const {GameSession}=await import('./js/save.js');
    const {learnMonsterPassive}=await import('./js/monster-knowledge.js');
    const s=new GameSession(),b=s.run.battle,enemy=b.enemies[0],round=b.round;
    enemy.redesignPassives=[{id:'not-seen',name:'未発動テスト能力',description:'隠された説明'}];
    enemy.redesignVisibleStates=[{id:'guard',label:'反射中テスト',description:'魔法反射（試験用）',expiresRound:round+1,count:1},
       {id:'old',label:'期限切れテスト',expiresRound:round-1}];
    enemy.redesignSpecialPending={label:'特殊予告テスト',targetNames:[s.game.party[0].name],round:round+1};
    enemy.redesignAppearance={kind:'phase',name:'変化テスト'};
    learnMonsterPassive(s.game,enemy,{name:'観測済みテスト',description:'観測された効果'});
    const split={...structuredClone(enemy),name:'分裂体・左',redesignDerived:'split',redesignAppearance:{kind:'split'},redesignVisibleStates:[],redesignSpecialPending:null};
    const fusion={...structuredClone(enemy),name:'合体体',redesignDerived:'fusion',redesignAppearance:{kind:'fusion',spriteIds:['slime','nut_squirrel']},redesignVisibleStates:[],redesignSpecialPending:null};
    const retired={...structuredClone(enemy),hp:0,redesignRetired:true};
    b.enemies=[enemy,retired,split,fusion];
    b.queue=b.queue.filter(u=>u.side==='ally'||u.i===0);
    if(!s.save())throw Error('fixture save failed');
    return {id:enemy.monsterId,name:enemy.name};
   });
   await page.reload({waitUntil:'domcontentloaded'});
   const cards=page.locator('.battle-enemies');
   await cards.waitFor();
   assert.equal(await cards.getAttribute('data-count'),'3');
   assert.equal(await cards.locator('.battle-enemy').count(),4);
   assert.equal(await cards.locator('.battle-enemy:visible').count(),3);
   assert.equal(await cards.locator('.redesign-fusion img').count(),2);
   assert.equal(await cards.locator('.redesign-small-form').count(),1);
   assert.match(await cards.innerText(),/特殊予告テスト|変化テスト/);
   assert.doesNotMatch(await cards.innerText(),/期限切れテスト|未発動テスト能力/);
   await cards.locator('.battle-enemy').first().click();
   const detail=page.locator('.battle-enemy-dialog[open]');
   await detail.waitFor();
   assert.match(await detail.innerText(),/反射中テスト/);
   assert.match(await detail.innerText(),/特殊予告テスト/);
   assert.match(await detail.innerText(),/観測済みテスト/);
   assert.doesNotMatch(await detail.innerText(),/期限切れテスト|未発動テスト能力|隠された説明/);
   assert.ok(await detail.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await detail.getByRole('button',{name:'閉じる',exact:true}).click();
   // 実際の対象選択。退場カードは隠しても残るため、合体体の添字は3のまま。
   await page.getByRole('button',{name:'攻撃',exact:true}).click();
   const fusionTarget=cards.locator('.battle-enemy').nth(3);
   await fusionTarget.waitFor();
   assert.match(await fusionTarget.getAttribute('aria-label'),/対象に選ぶ/);
   await fusionTarget.click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).run.battle.pending);
   const pending=await page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')).run.battle.pending);
   assert.equal(pending.action.target,3);
   await page.evaluate(async()=>{
     const {GameSession}=await import('./js/save.js');
     const s=new GameSession();s.rollbackRun();
   });
   await page.goto(base+'/game/index.html?facility=guild&tab=catalog');
   await page.getByRole('button',{name:'モンスター図鑑',exact:true}).click();
   const grid=page.getByRole('group',{name:'モンスター一覧'});
   await grid.waitFor();
   await page.getByLabel('発見済みのみ').check();
   await grid.getByRole('button',{name:new RegExp(fixture.name)}).first().click();
   const catalog=page.getByRole('region',{name:'モンスターの詳細'});
   assert.match(await catalog.innerText(),/確認した特殊能力/);
   assert.match(await catalog.innerText(),/観測済みテスト/);
   assert.doesNotMatch(await catalog.innerText(),/未発動テスト能力|隠された説明|反射中テスト/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);
   await ctx.close();
   console.log(JSON.stringify({width,battleResume:true,visibleOnly:true,fusionSprites:2,retiredIndex:true,targetIndex:3,catalogRollback:true,overflow:false,errors}));
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
