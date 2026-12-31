// Local public pages only. Synthetic save fixture in isolated browser contexts.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8796';
const key='englishQuest.save.v5';
const widths=process.env.AUDIT_WIDTHS?.split(',').map(Number)??[320,390,1280];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const width of widths){
   const context=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
   const page=await context.newPage();page.setDefaultTimeout(20000);
   const errors=[],httpErrors=[],dialogs=[],report={width};let phase='fixture';
   page.on('pageerror',e=>errors.push(e.message));
   page.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400&&!r.url().endsWith('/favicon.ico'))httpErrors.push([new URL(r.url()).pathname,r.status()]);});
   page.on('dialog',async d=>{dialogs.push([d.type(),d.message()]);await (d.type()==='confirm'?d.accept():d.dismiss());});
   const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
   const overflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow at '+width+'px');
   const dialogFits=async()=>assert.ok(await page.locator('dialog[open]').evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1;}),'dialog overflow at '+width+'px');
   try{
    await page.route(base+'/fixture',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">'}));
    await page.goto(base+'/fixture');
    const fixture=await page.evaluate(async()=>{
      const {loadGameData}=await import('/game/js/gamedata.js?v=loot-search-1');
      const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js?v=loot-search-1');
      const {GameSession}=await import('/game/js/save.js?v=loot-search-1');
      const {recoverTownParty}=await import('/game/js/town-recovery.js?v=loot-search-1');
      const {magicStoneCatalog}=await import('/game/js/magic-stone-catalog.js');
      const {magicStoneRecipeUnlockStar}=await import('/game/js/magic-stone-unlocks.js');
      const {quoteAdventureEffectsV4,adventureContextV4}=await import('/game/js/adventure-effects-v4.js?v=loot-search-1');
      const data=await loadGameData({fixedEquipmentPublicRelease:true}),game=createNewGame(data,defaultPartySpecs(data));
      for(const member of game.party)member.lv=15;
      recoverTownParty(data,game);
      game.gold=100000;game.items.return_feather=3;
      const item=magicStoneCatalog.listItems().find(i=>i.group==='all'&&magicStoneRecipeUnlockStar(data.magicStoneRecipesV1.get(i.itemId))===1);
      const recipe=data.magicStoneRecipesV1.get(item.itemId);
      for(const {id,qty} of recipe.options[0])game.storage.materials[id]=qty*2;
      game.storage.materials.ms_catalyst_blade=30;game.storage.materials.ms_catalyst_focus=20;
      const quote=quoteAdventureEffectsV4(game,adventureContextV4(data,game,'map1_grassland'),[{key:'loot_search'}]);
      const session=new GameSession();if(!session.startNew(game))throw Error('fixture start failed');
      return {itemId:item.itemId,name:item.name,recipe,quote};
    });
    phase='departure';
    await page.goto(base+'/game/dungeon.html');await page.locator('.atlas-destination:enabled').first().click();
    const depart=page.getByRole('button',{name:'出発する',exact:true});await depart.waitFor();
    const before=await read();
    await page.getByRole('button',{name:'追加効果 枠1 空き枠に追加',exact:true}).click();
    await page.getByLabel('追加効果の種類',{exact:true}).selectOption('loot_search');
    assert.ok(await page.getByText('装備・敵固有素材のドロップ率 90%',{exact:true}).isVisible());
    assert.match(await page.locator('dialog[open]').innerText(),/戦利品探索：必要 10個/);
    await dialogFits();
    await page.getByRole('button',{name:'設定する',exact:true}).click();
    assert.deepEqual((await read()).game,before.game);
    await overflow();
    await depart.click();
    await page.locator('.battle-screen').waitFor();
    const paid=await read();
    for(const [id,n] of Object.entries(fixture.quote.materials))assert.equal(before.game.storage.materials[id]-paid.game.storage.materials[id],n);
    assert.equal(paid.game.gold,before.game.gold-fixture.quote.gold);
    assert.equal(paid.run.adventureEffectsV4[0].key,'loot_search');
    assert.equal(paid.run.fixedEquipmentDropSite.revision,9);
    report.paid=Object.values(fixture.quote.materials).reduce((n,x)=>n+x,0);
    phase='battle';
    const attack=page.getByRole('button',{name:'攻撃',exact:true});
    const target=page.locator('.battle-targets button').first();
    const answers=page.locator('.battle-answers button');
    const victory=page.locator('.victory-screen');
    const next=page.locator('.battle-next');
    let nAnswers=0,reload=false;
    for(let steps=0;steps<90;steps++){
      await page.waitForFunction(()=>document.querySelector('.victory-screen,.battle-answers,.battle-next')||document.querySelector('.battle-commands .battle-command')&&!document.querySelector('.battle-controls')?.inert);
      if(await victory.isVisible())break;
      if(await next.isVisible()){await next.click();continue;}
      if(!await answers.first().isVisible()){
        await attack.click();
        await target.or(answers.first()).first().waitFor();
        if(await target.isVisible())await target.click();
        await answers.first().waitFor();
      }
      const q=(await read()).run.battle.pending.question;
      if(!reload){await page.reload();await answers.first().waitFor();assert.deepEqual((await read()).run.battle.pending.question,q);reload=true;}
      await answers.nth(q.answerIndex).click();nAnswers++;
      await page.locator('.battle-result').or(victory).first().waitFor();
    }
    await victory.waitFor();
    await overflow();
    const won=await read(),pack=won.run.backpack;
    const qty=Object.values(pack.materials).reduce((n,v)=>n+v,0);
    const header=await victory.locator('.victory-header strong').innerText();
    assert.ok(header.includes('装備 ×'+pack.gear.length));assert.ok(header.includes('素材 ×'+qty));
    assert.ok(header.includes(String(won.run.earned.gold)));
    if(pack.gear.length){
      await victory.locator('.fg-loot button').first().click();
      const details=page.locator('dialog.fg-dialog[open]');
      await details.waitFor();assert.ok(await details.locator('.fg-stats').count());await dialogFits();
      await details.getByRole('button',{name:'閉じる',exact:true}).click();await details.waitFor({state:'detached'});
      await overflow();
    }
    report.battle={answers:nAnswers,gear:pack.gear.length,materials:qty,gold:won.run.earned.gold,reload};
    phase='return';
    await page.getByRole('button',{name:/帰還の羽で帰る/}).click();
    const returnDialog=page.locator('dialog[open]');
    assert.match(await returnDialog.innerText(),new RegExp('装備 '+pack.gear.length+'個'));
    assert.match(await returnDialog.innerText(),new RegExp('素材 '+qty+'個'));
    await dialogFits();
    await returnDialog.getByRole('button',{name:'使って帰還',exact:true}).click();
    await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).run===null,key);
    const town=await read();
    assert.equal(town.game.items.return_feather,2);assert.equal(town.game.gold,won.game.gold);
    for(const gear of pack.gear)assert.equal(town.game.storage.gear.filter(x=>x.uid===gear.uid).length,1);
    for(const [id,n]of Object.entries(pack.materials))assert.equal(town.game.storage.materials[id],(paid.game.storage.materials[id]??0)+n);
    phase='inventory';
    await page.goto(base+'/game/party.html?tab=storage');
    await page.getByRole('button',{name:'素材',exact:true}).click();
    await page.locator('.inventory-icon-grid').first().waitFor();
    for (const tile of await page.locator('.inventory-icon-grid [data-stock-id]').all()) {
      const id=(await tile.getAttribute('data-stock-id')).slice('material:'.length);
      assert.equal(await tile.locator('.inventory-quantity').innerText(),'×'+town.game.storage.materials[id]);
    }
    await overflow();
    phase='workshop';
    await page.goto(base+'/game/index.html?facility=workshop');
    await page.getByRole('heading',{name:'魔石制作',exact:true}).waitFor();
    await page.getByLabel('武器系統',{exact:true}).selectOption('all');
    await page.getByRole('checkbox',{name:'制作可能のみ'}).check();
    const available=page.getByRole('button',{name:new RegExp('^'+fixture.name)});
    await available.first().click();
    const craft=page.getByRole('button',{name:'制作する',exact:true});
    await craft.waitFor();assert.ok(await craft.isEnabled());
    await overflow();
    const preCraft=await read();
    await craft.click();
    await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.length===1,key);
    const crafted=await read();
    assert.equal(crafted.game.gold,preCraft.game.gold-fixture.recipe.gold);
    for(const {id,qty}of fixture.recipe.options[0])assert.equal(crafted.game.storage.materials[id]??0,(preCraft.game.storage.materials[id]??0)-qty);
    assert.equal(crafted.game.magicStoneV1.instances[0].itemId,fixture.itemId);
    await page.reload();await page.getByRole('heading',{name:'魔石制作',exact:true}).waitFor();
    assert.equal((await read()).game.magicStoneV1.instances.length,1);
    await overflow();
    report.crafting={paid:fixture.recipe.gold,materials:fixture.recipe.options[0].reduce((n,m)=>n+m.qty,0),instances:1,reload:true};
    assert.deepEqual(errors,[]);assert.deepEqual(httpErrors,[]);assert.ok(dialogs.every(([type])=>type==='confirm'));
    console.log(JSON.stringify({...report,status:'ok',errors,httpErrors}));
   }catch(error){
    console.log(JSON.stringify({...report,status:'failed',phase,error:error.message,body:(await page.locator('body').innerText().catch(()=>'' )).slice(-3000),errors,httpErrors,dialogs}));
    process.exitCode=1;
   }finally{await context.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
