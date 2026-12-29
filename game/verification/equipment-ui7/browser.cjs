const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8770';
const preview=base+'/docs/design/equipment-ui-20261229/';
(async()=>{
 const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
 try{
  for(const width of [320,390,520]){
   const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
   const page=await context.newPage(),errors=[],failed=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('response',r=>{if(r.url().startsWith(base+'/')&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))failed.push(r.url());});
   page.setDefaultTimeout(25000);
   const btn=name=>page.getByRole('button',{name,exact:true});
   const overflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'px horizontal overflow at '+page.url());
   const raw=()=>page.evaluate(()=>Object.entries(localStorage).sort(([a],[b])=>a.localeCompare(b)));
   await page.goto(base+'/game/save.html');
   await page.getByRole('link',{name:'パーティーを作ってはじめる'}).waitFor();
   const initial=await page.evaluate(async()=>{
    const {loadGameData}=await import('/game/js/gamedata.js?v=perf-step8-1');
    const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js?v=perf-step8-1');
    const {GameSession}=await import('/game/js/save.js?v=step9-debug-cleanup-1');
    const data=await loadGameData({fixedEquipmentPublicRelease:true}),game=createNewGame(data,defaultPartySpecs(data));
    const gold=game.gold;
    game.gold=987654;
    const session=new GameSession();
    if(!session.startNew(game))throw Error('fixture save failed');
    localStorage.setItem('englishQuest.learning.v2',JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}}));
    localStorage.setItem('englishQuest.settings.v1',JSON.stringify({music:'off',effects:'off',stonePriority:'exact'}));
    return {gold};
   });
   const before=await raw();
   const unchanged=async()=>{assert.deepEqual(await raw(),before,'preview accessed real save/settings');await overflow();};
   await page.goto(preview+'preview.html');
   await btn('装備比較').click();await btn('+3').click();
   assert.match(await page.locator('.quality-title').innerText(),/\+3/);
   await unchanged();

   await page.goto(preview+'ui2/preview.html');
   await page.getByRole('region',{name:'品質別装備候補'}).waitFor();
   await page.locator('[data-view=stones]').click();
   const search=page.getByLabel('魔石の名前検索');
   const capacity=page.locator('.quality-capacity');
   for(const [star,cap] of [['1',2],['5',3],['9',4],['12',4]]){
    await page.getByLabel('攻略到達★').selectOption(star);
    assert.match(await capacity.innerText(),new RegExp('0 / '+cap));
   }
   await search.fill('下級・刀剣系・獣狩りの魔石');
   const race=page.locator('.magic-stone-row').filter({hasText:'下級・刀剣系・獣狩りの魔石'});
   assert.ok(await race.getByRole('button',{name:'装着'}).isDisabled());
   assert.match(await race.innerText(),/種族情報未確認/);
   await page.locator('#species').check();
   await race.getByRole('button',{name:'装着'}).click();
   assert.match(await capacity.innerText(),/1 \/ 4/);
   await page.locator('#expedition').check();
   assert.ok(await race.getByRole('button',{name:'外す'}).isDisabled());
   await page.locator('#expedition').uncheck();
   await race.getByRole('button',{name:'外す'}).click();
   assert.match(await capacity.innerText(),/0 \/ 4/);
   await search.fill('下級・刀剣系・炎の魔石');
   const fire=page.locator('.magic-stone-row').filter({hasText:'下級・刀剣系・炎の魔石'});
   assert.match(await fire.innerText(),/変換割合 12%/);
   assert.match(await fire.innerText(),/固定物理の変換 8%/);
   await unchanged();

   await page.goto(preview+'ui3/preview.html');
   const detail=page.getByRole('region',{name:'制作詳細'});
   await detail.waitFor();
   await page.getByLabel('武器系統',{exact:true}).selectOption('blade');
   await page.getByLabel('等級',{exact:true}).selectOption('low');
   assert.match(await detail.innerText(),/変換割合 12%/);
   assert.match(await detail.innerText(),/固定物理の変換 8%/);
   await page.getByLabel('制作個数').fill('2');await page.getByLabel('制作個数').press('Tab');
   await btn('魔石を2個制作').click();await btn('キャンセル').click();
   assert.match(await page.locator('#gold').innerText(),/180,000 G/);
   await btn('魔石を2個制作').click();await btn('確定する').click();
   assert.match(await detail.innerText(),/所持 2個/);
   assert.match(await page.locator('#gold').innerText(),/179,000 G/);
   await page.locator('#expedition').check();
   assert.ok(await btn('魔石を2個制作').isDisabled());
   await unchanged();

   await page.goto(preview+'ui4/preview.html');
   await page.locator('#list button').first().waitFor();
   await btn('魔石').click();
   await page.locator('#group').selectOption('blade');
   await page.locator('#rank').selectOption('low');
   assert.match(await page.locator('#detail').innerText(),/変換割合 12%/);
   assert.match(await page.locator('#detail').innerText(),/固定物理の変換 8%/);
   await unchanged();

   await page.goto(preview+'ui5/preview.html');
   await page.getByRole('region',{name:'ドロップ追加効果'}).waitFor();
   await page.getByLabel('効果 1',{exact:true}).selectOption('quality');
   assert.ok(await btn('報酬の表示例へ').isDisabled());
   await page.getByLabel('この地点を踏破済み').check();
   await btn('報酬の表示例へ').click();
   assert.match(await page.getByRole('region',{name:'報酬合計'}).innerText(),/装備 4個.*素材 5個/s);
   await unchanged();

   // This is a separate browser fixture with the existing v5 format, NOT
   // evidence that any future save generation is already implemented.
   await page.goto(base+'/game/save.html');
   await page.getByRole('heading',{name:'進み具合',exact:true}).waitFor();
   assert.deepEqual(await raw(),before);
   await page.getByText('ゲーム進行の初期化',{exact:true}).click();
   page.once('dialog',d=>d.dismiss());
   await btn('セーブを消す').click();assert.deepEqual(await raw(),before);
   page.once('dialog',d=>d.accept());
   await btn('セーブを消す').click();
   await page.getByRole('link',{name:'パーティーを作ってはじめる'}).click();
   await btn('この6人で冒険をはじめる').click();
   await page.waitForURL('**/game/index.html');
   await page.locator('#facility-list').waitFor();
   const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')));
   assert.equal(saved.game.party.length,6);assert.equal(saved.game.gold,initial.gold);
   assert.ok(saved.game.party.every(m=>m.lv===1));assert.equal(saved.run,null);
   const after=new Map(await raw()), prior=new Map(before);
   assert.equal(after.get('englishQuest.learning.v2'),prior.get('englishQuest.learning.v2'));
   assert.equal(after.get('englishQuest.settings.v1'),prior.get('englishQuest.settings.v1'));
   await overflow();
   assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
   await context.close();console.log('UI7 UI1-5 design + current reset preservation OK at '+width+'px');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
