// Test-only opt-in of the exact production pages on a disposable loopback
// origin; no public entry point, deployed save, or production flag is changed.
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8765';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use an isolated loopback origin only');
const key='englishQuest.save.v5',learn='englishQuest.learning.v2';
const flags={fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true,craftingNoQualityV1:true};
const widths=(process.env.WIDTHS??'320,390,1280').split(',').map(Number);
async function stage(context){
  await context.setExtraHTTPHeaders({'X-EQ-Crafting-Preview':'1'});
}
async function createParty(page){
  await page.goto(base+'/game/index.html');
  await page.getByRole('link',{name:/パーティーを作る/}).click();
  await page.getByRole('button',{name:'この6人で冒険をはじめる',exact:true}).click();
  await page.locator('#facility-list').waitFor();
}
function read(page){return page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);}
async function overflow(page,label){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' document overflow');}
async function fixture(page){
  return page.evaluate(async flags=>{
    const {loadGameData}=await import('./js/gamedata.js?v=collection-xp-d-1');
    const {GameSession}=await import('./js/save.js?v=collection-xp-d-1');
    const {normalizeSessionGame}=await import('./js/game-state.js?v=collection-xp-d-1');
    const {defaultEquipmentChoice,quoteEquipmentCraft}=await import('./js/crafting-recipes-v1.js');
    const {magicStoneCatalog}=await import('./js/magic-stone-catalog.js');
    const {sellPrice}=await import('./js/town.js?v=collection-xp-d-1');
    const data=await loadGameData(flags),s=new GameSession();normalizeSessionGame(data,s);
    const model=data.fixedEquipmentCatalog.get(s.game.party[0].equip.weapon.id);
    const c=defaultEquipmentChoice(data,s.game,model.id),q=quoteEquipmentCraft(data,s.game,c);
    const gem=magicStoneCatalog.listItems().find(i=>i.unlockStar===1&&i.group==='all'&&i.exclusive!=='race');
    const recipe=data.magicStoneRecipesV1.get(gem.itemId);
    s.transactTown(g=>{
      g.gold=Math.max(g.gold,100000+q.gold+recipe.gold);
      for(const {id,qty} of [...q.materials,...recipe.options[0]]){
        g.storage.materials[id]=(g.storage.materials[id]??0)+qty*3;
        (g.discoveredMaterials??={})[id]=true;
      }
    });
    return {id:model.id,name:model.name,subtype:model.subtype,cost:q.gold,payments:q.payments,gem:gem.name,gemGold:recipe.gold,oldUid:s.game.party[0].equip.weapon.uid,oldSale:sellPrice(data,s.game.party[0].equip.weapon)};
  },flags);
}
async function exerciseTown(browser,width){
  const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,acceptDownloads:true});
  await stage(ctx);const page=await ctx.newPage();page.setDefaultTimeout(40000);
  const errors=[],httpErrors=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push([r.status(),new URL(r.url()).pathname]);});
  page.on('dialog',async d=>{if(d.type()==='alert')errors.push(d.message());await d.accept();});
  try{
    await createParty(page);assert.equal((await read(page)).game.party.length,6);assert.equal((await read(page)).game.craftingNoQualityV1,true);
    await overflow(page,'new party');
    const seed=await fixture(page); // synthetic affordable stock, UI boundary only
    await page.goto(base+'/game/index.html?facility=workshop');
    await page.getByRole('heading',{name:'魔石制作',exact:true}).waitFor();
    await page.getByRole('tab',{name:'装備制作',exact:true}).click();
    const workshop=page.getByRole('region',{name:'装備制作',exact:true});
    await workshop.waitFor();await workshop.getByLabel('装備分類').selectOption('weapon');
    await workshop.getByLabel('武器種').selectOption(seed.subtype);
    await workshop.locator('.stone-grid button').filter({hasText:seed.name}).first().click();
    await overflow(page,'equipment craft');
    const before=(await read(page)).game;
    assert.match(await workshop.locator('.stone-detail').innerText(),/未制作/);
    assert.doesNotMatch(await workshop.innerText(),/品質 \+/);
    await workshop.getByRole('button',{name:'この組み合わせを制作目標にする',exact:true}).click();
    await page.getByText('目標に設定済み',{exact:true}).waitFor();
    const pinned=(await read(page)).game;assert.equal(pinned.craftingTargetV1.itemId,seed.id);
    await workshop.getByRole('button',{name:'制作する',exact:true}).click();
    await page.waitForFunction(({key,id})=>JSON.parse(localStorage.getItem(key)).game.craftedEquipmentV1?.[id]===true,{key,id:seed.id});
    const crafted=(await read(page)).game;assert.equal(crafted.gold,before.gold-seed.cost);
    for(const [id,n] of Object.entries(seed.payments))assert.equal(crafted.storage.materials[id]??0,before.storage.materials[id]-n);
    assert.equal(crafted.craftingTargetV1,null);
    const item=crafted.storage.gear.find(g=>g.id===seed.id);assert.ok(item);
    await page.reload();await page.getByRole('tab',{name:'装備制作',exact:true}).click();
    await workshop.getByLabel('装備分類').selectOption('weapon');await workshop.getByLabel('武器種').selectOption(seed.subtype);
    await workshop.locator('.stone-grid button').filter({hasText:seed.name}).first().click();
    assert.match(await workshop.locator('.stone-detail').innerText(),/制作済み/);
    await page.getByRole('tab',{name:'魔石制作',exact:true}).click();
    await page.getByLabel('武器系統',{exact:true}).selectOption('all');
    await page.getByRole('button',{name:new RegExp('^'+seed.gem)}).first().click();
    const beforeStone=(await read(page)).game;
    await page.getByRole('button',{name:'制作する',exact:true}).first().click();
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).game.magicStoneV1.instances.length===1,key);
    assert.equal((await read(page)).game.gold,beforeStone.gold-seed.gemGold);
    await overflow(page,'magic workshop');
    await page.goto(base+'/game/party.html');
    await page.getByRole('button',{name:'装備',exact:true}).click();
    await page.locator('.equipment-slots button').first().click();
    await page.locator('.fixed-ui-page button').filter({hasText:seed.name}).first().click();
    const detail=page.locator('dialog.fg-dialog[open]');await detail.waitFor();
    assert.doesNotMatch(await detail.innerText(),/品質 \+/);
    await detail.getByRole('button',{name:'装備する',exact:true}).click();
    await page.waitForFunction(({key,uid})=>JSON.parse(localStorage.getItem(key)).game.party[0].equip.weapon.uid===uid,{key,uid:item.uid});
    await overflow(page,'equip crafted gear');
    await page.getByRole('button',{name:'魔石',exact:true}).click();
    await page.getByRole('button',{name:'装着する',exact:true}).first().click();
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).game.magicStoneV1.instances.some(s=>s.ownerMemberId),key);
    await page.locator('.stone-slots button').first().click();
    await page.getByRole('button',{name:'解除する',exact:true}).first().click();
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).game.magicStoneV1.instances.every(s=>!s.ownerMemberId),key);
    await page.goto(base+'/game/index.html?facility=items&tab=sell');
    await page.getByRole('heading',{name:'装備売却'}).waitFor();
    assert.equal(await page.getByLabel('処分対象品質').count(),0);
    const beforeSale=(await read(page)).game;
    await page.locator('.fixed-ui-page .fg-tile').filter({hasText:seed.name}).first().click();
    await page.locator('dialog.fg-dialog[open]').getByRole('button',{name:'売却',exact:true}).click();
    await page.waitForFunction(({key,uid})=>!JSON.parse(localStorage.getItem(key)).game.storage.gear.some(g=>g.uid===uid),{key,uid:seed.oldUid});
    assert.equal((await read(page)).game.gold,beforeSale.gold+seed.oldSale);
    assert.equal((await read(page)).game.party[0].equip.weapon.uid,item.uid);
    assert.equal((await read(page)).game.craftedEquipmentV1[seed.id],true);
    await overflow(page,'sell');
    await page.goto(base+'/game/party.html?tab=storage');
    await page.locator('[data-storage-tab="materials"]').click();
    await page.locator('[data-storage-category="craft-common"]').click();
    await page.locator('.inventory-icon-tile').first().click();
    assert.ok(await page.locator('.inventory-detail').isVisible());
    await overflow(page,'materials');
    // Guild view is tested via a genuine purchase, not fabricated discovery.
    await page.goto(base+'/game/index.html?facility=guild&tab=habitat');
    await page.getByRole('button',{name:/ダンジョン情報を購入する/}).first().click();
    await page.getByText('素材の傾向',{exact:true}).waitFor();
    assert.equal(await page.getByText('同★装備の種類別割合',{exact:true}).count(),0);
    await overflow(page,'guild');
    // Export and genuinely restore the crafted save, including the craft ledger.
    await page.goto(base+'/game/backup.html');await page.getByRole('button',{name:'バックアップを保存',exact:true}).waitFor();
    const saved=await read(page);const down=page.waitForEvent('download');
    await page.getByRole('button',{name:'バックアップを保存',exact:true}).click();
    const downloaded=await down,json=await readFile(await downloaded.path(),'utf8');
    await page.evaluate(k=>{let s=JSON.parse(localStorage.getItem(k));s.game.gold+=123;localStorage.setItem(k,JSON.stringify(s));},key);
    await page.getByLabel('バックアップファイル').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(json)});
    await page.getByRole('heading',{name:'復元内容の確認'}).waitFor();
    await page.getByRole('button',{name:'このデータを復元'}).click();
    await page.getByText(/復元しました。/).waitFor();
    assert.deepEqual((await read(page)).game,saved.game);
    await overflow(page,'backup');
    assert.deepEqual(errors,[]);assert.deepEqual(httpErrors,[]);
    console.log(JSON.stringify({width,profile:'crafting',syntheticStock:true,workshop:true,magic:true,equip:true,stoneEquipRemove:true,sale:true,materials:true,guild:true,backup:true,errors:errors.length,httpErrors:httpErrors.length}));
  }finally{await ctx.close();}
}
async function exerciseNaturalBattle(browser,width){
  const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
  await stage(ctx);const page=await ctx.newPage();page.setDefaultTimeout(40000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',async d=>{if(d.type()==='alert')errors.push(d.message());await d.accept();});
  const named=name=>page.getByRole('button',{name,exact:true});
  const daily=()=>page.evaluate(k=>Object.values(JSON.parse(localStorage.getItem(k)||'{}').daily??{}).reduce((s,r)=>s+r[0],0),learn);
  try{
    await createParty(page);await page.goto(base+'/game/dungeon.html');
    await page.getByRole('combobox',{name:'冒険する地域'}).waitFor();
    await page.getByRole('button',{name:/川沿いの草原/}).click();
    const depart=named('出発する');await depart.waitFor();
    await depart.evaluate((element,seed)=>{const now=Date.now,random=Math.random;element.addEventListener('click',()=>{const time=now();Date.now=()=>time;Math.random=()=>((time^seed)>>>0)/2**32;},{capture:true,once:true});element.addEventListener('click',()=>{Date.now=now;Math.random=random;},{once:true});},117);
    await depart.click();await page.locator('.battle-screen').waitFor();
    assert.ok((await read(page)).run.craftingLootV1);assert.ok((await read(page)).run.bossCraftingV1);
    const choices=page.locator('.battle-answers button'),attack=named('攻撃'),target=page.locator('.battle-targets button').first(),next=page.locator('.battle-next'),win=page.locator('.victory-screen');
    let count=0,won=false;
    while(count<40){
      await page.waitForFunction(()=>document.querySelector('.victory-screen,.battle-controls:not([inert]) .battle-answers,.battle-controls:not([inert]) .battle-next')||document.querySelector('.battle-commands .battle-command')&&!document.querySelector('.battle-controls').inert||document.querySelector('#view h2')?.textContent.includes('全滅'));
      if(await win.isVisible()){won=true;break;}
      if(await page.getByRole('heading',{name:'パーティーは全滅した…',exact:true}).isVisible())break;
      if(await next.isVisible()){await next.click();await next.waitFor({state:'hidden'});continue;}
      if(!await choices.first().isVisible()){
        await attack.click();await target.or(choices.first()).first().waitFor();if(await target.isVisible())await target.click();await choices.first().waitFor();
      }
      let q=(await read(page)).run.battle.pending.question;
      if(count===0){await page.reload();await choices.first().waitFor();assert.deepEqual((await read(page)).run.battle.pending.question,q);assert.equal(await daily(),0);}
      await choices.nth(q.answerIndex).click();await page.locator('.battle-result').waitFor();count++;assert.equal(await daily(),count);
      if(count===1){await page.reload();await next.or(attack).or(win).first().waitFor();assert.equal(await daily(),1);}
    }
    assert.ok(count>0);assert.ok(won,'first starter encounter did not win within 40 correct answers');
    const pre=(await read(page));assert.equal(pre.run.backpack.gear.length,0);
    const materials=Object.values(pre.run.backpack.materials).reduce((a,b)=>a+b,0);
    await overflow(page,'natural battle victory');
    assert.equal(await win.getByText(/装備 ×0/).count(),0);
    await page.reload();await page.locator('.ex-field').waitFor();assert.deepEqual((await read(page)).run.backpack,pre.run.backpack);assert.equal(await daily(),count);
    if(pre.run.state==='cleared'){
      await named('町に帰る').click();await named('町へ戻る').click();await page.locator('#facility-list').waitFor();
    }else{
      await page.getByRole('button',{name:/帰還の羽で帰る/}).click();await named('使って帰還').click();
      await page.getByRole('heading',{name:'遠征精算完了'}).waitFor();
    }
    const returned=await read(page);assert.equal(returned.run,null);
    for(const [id,quantity] of Object.entries(pre.run.backpack.materials))assert.equal(returned.game.storage.materials[id]??0,(pre.game.storage.materials[id]??0)+quantity);
    assert.equal(returned.game.storage.gear.length,0);assert.equal(await daily(),count);
    await page.goto(base+'/game/index.html');await page.locator('#facility-list').waitFor();
    const afterReload=await read(page);assert.deepEqual(afterReload.game.storage,returned.game.storage);assert.equal(afterReload.game.gold,returned.game.gold);assert.equal(await daily(),count);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,profile:'crafting',syntheticStock:false,firstBattleWin:true,questions:count,materials,gear:0,resume:true,return:true,errors:0}));
  }finally{await ctx.close();}
}
(async()=>{
 const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
 try{
   for(const width of widths){await exerciseTown(browser,width);await exerciseNaturalBattle(browser,width);}
   // Public profile, fresh disposable context: no staged workshop or save flag.
   const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true});const page=await context.newPage();
   await createParty(page);assert.equal((await read(page)).game.craftingNoQualityV1,undefined);
   await page.goto(base+'/game/index.html?facility=workshop');await page.getByRole('heading',{name:'魔石制作',exact:true}).waitFor();
   assert.equal(await page.getByRole('tab',{name:'装備制作',exact:true}).count(),0);
   await context.close();console.log('public control unchanged');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
