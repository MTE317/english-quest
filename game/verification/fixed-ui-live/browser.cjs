const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8789';
const key='englishQuest.save.v5',learning='englishQuest.learning.v2';
(async()=>{
 const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
 try{
 for(const width of [320,390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{if(d.type()==='alert')errors.push(d.message());await d.accept();});
  await page.goto(base+'/game/index.html');
  const seed=await page.evaluate(async ({learning})=>{
   const {loadGameData}=await import('./js/gamedata.js?v=perf-step8-1');
   const {GameSession}=await import('./js/save.js?v=step9-debug-cleanup-1');
   const {createNewGame,defaultPartySpecs}=await import('./js/game-state.js?v=perf-step8-1');
   const {makeFixedEquipmentGear}=await import('./js/fixed-equipment.js');
   const data=await loadGameData({includeFixedEquipmentCatalog:true});
   const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
   game.catalog??={};
   game.catalog.gear=[...(game.catalog.gear??[]),'cloak_fast_s12','cloak_dodge_s12'];
   const old=game.party[0].equip.weapon;
   const gear=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,old.id,3);
   const protectedGear=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,old.id,1);
   protectedGear.locked=true;
   const saleGear=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,old.id,2);
   game.storage.gear.push(gear,protectedGear,saleGear);
   const {sellPrice}=await import('./js/town.js');
   const {magicStoneCatalog}=await import('./js/magic-stone-catalog.js');
   const gem=magicStoneCatalog.listItems().find(i=>i.unlockStar===1&&i.group==='all'&&i.exclusive!=='race');
   const recipe=data.magicStoneRecipesV1?.get(gem.itemId);
   if(!recipe)throw Error('正式魔石レシピがありません');
   if(recipe){game.gold=Math.max(game.gold,recipe.gold+500);for(const {id,qty} of recipe.options[0])game.storage.materials[id]=qty;}
   else{game.magicStoneV1.instances.push({uid:'ms:1',itemId:gem.itemId,ownerMemberId:null,slotIndex:null});game.magicStoneV1.nextUid=2;}
   const s=new GameSession();
   if(!s.startNew(game))throw Error('fixture save failed');
   localStorage.setItem(learning,JSON.stringify({v:2,words:{test:[0,1,1,1,1,1,1,1,1]}}));
   return {newUid:gear.uid,protectedUid:protectedGear.uid,oldUid:old.uid,oldGold:sellPrice(data,old),saleUid:saleGear.uid,saleGold:sellPrice(data,saleGear),gem:gem.name,hasRecipe:!!recipe,recipeGold:recipe.gold,recipeMaterials:recipe.options[0]};
  },{learning});
  const state=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).game,key);
  const overflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'px overflow');
  const detail=page.locator('dialog.fg-dialog[open]');
  const closeDetail=async()=>{
    await detail.getByRole('button',{name:'閉じる',exact:true}).click();
    await detail.waitFor({state:'detached'});
  };
  const checkDialog=async()=>{
    await detail.waitFor();
    assert.ok(await detail.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth+1 && r.bottom<=innerHeight+1 &&
        el.scrollWidth<=el.clientWidth+1 && !!el.querySelector('.fg-stats');
    }));
    await overflow();
  };
  await page.goto(base+'/game/party.html');
  await page.getByRole('button',{name:'装備',exact:true}).click();
  await page.getByRole('button',{name:'おまかせ装備',exact:true}).waitFor();
  assert.equal(await page.getByRole('combobox',{name:'おまかせ装備の対象★'}).count(),0);
  await overflow();
  await page.locator('.equipment-slots button').first().click();
  await page.locator('.fixed-ui-page button').filter({hasText:' +3'}).first().click();
  await checkDialog();
  assert.ok((await detail.innerText()).includes('装備後の変化'));
  assert.match(await detail.innerText(),/片手|両手/);
  assert.equal((await state()).party[0].equip.weapon.uid,seed.oldUid);
  await detail.getByRole('button',{name:'装備する',exact:true}).click();
  await page.waitForFunction(({key,uid})=>JSON.parse(localStorage.getItem(key)).game.party[0].equip.weapon.uid===uid,{key,uid:seed.newUid});
  assert.match(await page.locator('.equipment-slots button').first().innerText(),/片手|両手/);
  await overflow();
  await page.goto(base+'/game/party.html?tab=storage');
  await page.locator('.fixed-ui-page .fg-tile').first().waitFor();assert.equal(await page.locator('input[type=search]').count(),0);
  const inventory=page.locator('.fixed-ui-page .fg-tile');
  assert.equal(await detail.count(),0);
  const locked=inventory.filter({hasText:'保護中'}).first();
  await locked.click();
  await checkDialog();
  await detail.getByRole('button',{name:'保護解除'}).waitFor();
  await page.keyboard.press('Escape');
  await detail.waitFor({state:'detached'});
  assert.ok(await locked.evaluate(el=>document.activeElement===el));
  await inventory.first().click();
  await closeDetail();
  await overflow();
  await page.goto(base+'/game/index.html?facility=workshop');
  await page.getByRole('heading',{name:'魔石制作'}).waitFor();
  if(seed.hasRecipe){
    assert.equal(await page.locator('input[type=search]').count(),0);
    await page.getByLabel('武器系統',{exact:true}).selectOption('all');
    await page.getByRole('button',{name:new RegExp('^'+seed.gem)}).first().click();
    const before=await state();
    await page.getByRole('button',{name:'制作する'}).first().click();
    await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.length>0,key);
    const crafted=await state();assert.equal(crafted.gold,before.gold-seed.recipeGold);
    for(const {id,qty} of seed.recipeMaterials)assert.equal(crafted.storage.materials[id]??0,before.storage.materials[id]-qty);
    assert.equal(crafted.magicStoneV1.instances.length,1);
  }
  await page.goto(base+'/game/party.html');
  await page.getByRole('button',{name:'装備',exact:true}).click();
  await page.getByRole('button',{name:'魔石',exact:true}).click();
  await page.getByRole('button',{name:'装着する',exact:true}).first().click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.some(s=>s.ownerMemberId),key);
  await page.locator('.stone-slots button').first().click();
  await page.getByRole('button',{name:'解除する',exact:true}).first().click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.every(s=>!s.ownerMemberId),key);
  await overflow();
  assert.equal((await state()).storage.gear.find(g=>g.uid===seed.protectedUid).locked,true);
  assert.equal(await page.getByText(/分解/).count(),0);
  await page.goto(base+'/game/index.html?facility=workshop');await page.getByRole('heading',{name:'魔石制作'}).waitFor();
  await page.goto(base+'/game/index.html?facility=items&tab=sell');
  await page.getByRole('heading',{name:'装備売却'}).waitFor();
  const oldState=await state();
  await page.getByLabel('処分対象品質').selectOption('0');
  await inventory.first().click();
  await checkDialog();
  await detail.getByRole('button',{name:'売却',exact:true}).click();
  await page.waitForFunction(({key,uid})=>!JSON.parse(localStorage.getItem(key)).game.storage.gear.some(g=>g.uid===uid),{key,uid:seed.oldUid});
  const beforeSale=await state();
  assert.equal(beforeSale.gold,oldState.gold+seed.oldGold);
  assert.deepEqual(beforeSale.storage.materials,oldState.storage.materials);
  assert.equal(beforeSale.party[0].equip.weapon.uid,seed.newUid);
  await page.getByLabel('処分対象品質').selectOption('2');
  await inventory.first().click();
  await checkDialog();
  await detail.getByRole('button',{name:'売却',exact:true}).click();
  await page.waitForFunction(({key,uid})=>!JSON.parse(localStorage.getItem(key)).game.storage.gear.some(g=>g.uid===uid),{key,uid:seed.saleUid});
  const sold=await state();assert.equal(sold.gold,beforeSale.gold+seed.saleGold);assert.equal(sold.storage.gear.find(g=>g.uid===seed.protectedUid).locked,true);
  await overflow();
  const retained=await page.evaluate(learning=>JSON.parse(localStorage.getItem(learning)).words.test,learning);assert.ok(retained);
  await page.goto(base+'/game/index.html?facility=catalog');
  await page.getByRole('button',{name:'装備図鑑',exact:true}).click();
  const knownWeapon=page.locator('.fg-tile').filter({hasText:/片手|両手/}).first();
  await knownWeapon.waitFor();
  assert.match(await knownWeapon.innerText(),/片手|両手/);
  await knownWeapon.click();
  await detail.waitFor();
  assert.ok(await detail.locator('.fg-versions').count());
  assert.match(await detail.innerText(),/片手|両手/);
  await closeDetail();
  await overflow();
  const choose=(label,value)=>page.getByRole('combobox',{name:label,exact:true}).selectOption(value);
  await choose('装備の★','12');
  await choose('装備の種類','cloak');
  await choose('装備の詳細','mobility');
  assert.equal(await page.locator('.fg-grid > *').count(),3);
  assert.equal(await page.locator('.fg-grid .fg-unknown').count(),1);
  await page.locator('.fg-grid .fg-tile').first().click();
  await detail.locator('.fg-versions').waitFor();
  assert.match(await detail.innerText(),/旅・機動/);
  await closeDetail();
  await choose('装備の種類','accessory');
  await choose('装備の詳細','acc_trade');
  assert.equal(await page.locator('.fg-grid > *').count(),6);
  await overflow();
  await choose('装備の★','1');
  assert.equal(await page.getByLabel('装備の種類',{exact:true}).inputValue(),'');
  // Render real settled loot in isolation without changing the player's save.
  await page.addStyleTag({url:base+'/game/css/victory.css'});
  await page.evaluate(async()=>{
    const {loadGameData}=await import('./js/gamedata.js?v=perf-step8-1');
    const {FIXED_EQUIPMENT_SCHEMA}=await import('./js/fixed-equipment.js');
    const {createLootIcons}=await import('./js/ui/victory-view.js');
    const data=await loadGameData({includeFixedEquipmentCatalog:true});
    const gear=['weapon_fan_1h_s1','acc_stat_mp_s1','light_head_s1','cloak_null_s8'].map((id,i)=>
      ({id,quality:i===0?1:0,uid:i+1,equipmentSchema:FIXED_EQUIPMENT_SCHEMA}));
    const panel=document.createElement('section');
    panel.className='victory-screen';
    panel.append(createLootIcons(data,{gear}));
    document.querySelector('#view').replaceChildren(panel);
  });
  assert.equal(await detail.count(),0);
  assert.equal(await page.locator('.victory-loot-detail').count(),0);
  const drops=page.locator('.fg-loot button');
  assert.match(await drops.first().innerText(),/片手/);
  assert.ok(await drops.evaluateAll(list=>list[0].offsetTop===list[1].offsetTop));
  for(const [i,icon,label] of [[0,'fan','無属性'],[1,'accessory','最大MP'],[2,'light-head','物理防御'],[3,'cloak','光ダメージ']]){
    await drops.nth(i).click();
    await checkDialog();
    assert.equal(await detail.locator('[data-item-icon]').getAttribute('data-item-icon'),icon);
    assert.ok((await detail.innerText()).includes(label));
    assert.doesNotMatch(await detail.innerText(),/\dpt/);
    assert.ok(await detail.locator('.item-pixel-icon').evaluate(el=>getComputedStyle(el).backgroundImage.includes('item-icons.png')&&el.clientWidth===32));
    await closeDetail();
    await overflow();
  }
  // Inspect the actual ability panels on a fresh unsaved party.
  await page.goto(base+'/game/party.html');
  await page.waitForSelector('#view button');
  await page.evaluate(async ()=>{
    const {loadGameData}=await import('./js/gamedata.js?v=perf-step8-1');
    const {createNewGame,defaultPartySpecs}=await import('./js/game-state.js?v=perf-step8-1');
    const {makeFixedEquipmentGear}=await import('./js/fixed-equipment.js');
    const {elementResistancePanel}=await import('./js/ui/element-resistance.js?v=ally-symbols-2');
    const {statusSusceptibilityPanel}=await import('./js/ui/status-susceptibility.js?v=ally-symbols-2');
    const data=await loadGameData({includeFixedEquipmentCatalog:true});
    const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
    game.party[0].lv=120;
    game.party[0].equip.cloak=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,'cloak_travel_s1',0);
    game.party[0].equip.accessory1=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,'acc_status_venom_s2',0);
    document.querySelector('#view').replaceChildren(elementResistancePanel(data,game,0),statusSusceptibilityPanel(data,game,0));
  });
  assert.equal(await page.locator('.ally-legend li').count(),12);
  const fire=page.locator('.element-resistance .status-susceptibility-item').filter({hasText:'炎'});
  assert.equal(await fire.locator('dd').innerText(),'-');
  assert.equal(await fire.locator('dd').getAttribute('aria-label'),'標準');
  const normalStatuses=page.locator('.status-susceptibility dd[aria-label="標準"]');
  assert.ok(await normalStatuses.count());
  assert.ok((await normalStatuses.allTextContents()).every(text=>text==='-'));
  const poison=page.locator('.status-susceptibility-item').filter({has:page.getByText('毒',{exact:true})});
  assert.equal(await poison.locator('dd').innerText(),'○');
  assert.equal(await poison.locator('dd').getAttribute('aria-label'),'耐性');
  for(const panel of ['.element-resistance','.status-susceptibility']){
    assert.doesNotMatch(await page.locator(panel).innerText(),/[0-9%％]/);
    assert.equal(await page.locator(panel+' .ally-legend .ally-mark').allTextContents().then(m=>m.join('')),'×▲-○◎★');
  }
  await overflow();
  // Real candidate dialogs with a separate, unsaved party. Check visible changes,
  // unchanged rows and the same-symbol change from +2 to +20 on small screens.
  for (const [slot,id] of [['cloak','cloak_fire_s2'],['accessory1','acc_status_venom_s2']]) {
    await page.evaluate(async ({slot,id})=>{
      const {loadGameData}=await import('./js/gamedata.js?v=perf-step8-1');
      const {createNewGame,defaultPartySpecs}=await import('./js/game-state.js?v=perf-step8-1');
      const {makeFixedEquipmentGear}=await import('./js/fixed-equipment.js');
      const {fixedPicker}=await import('./js/ui/new-equipment-view.js');
      const data=await loadGameData({includeFixedEquipmentCatalog:true});
      const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
      const member=game.party[0];
      member.lv=120;
      member.equip.cloak=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,'cloak_travel_s1',0);
      game.storage.gear=[makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,id,0)];
      document.querySelector('#view').replaceChildren(fixedPicker({data,game,member,slot,state:{},readOnly:true}));
    },{slot,id});
    await inventory.first().click();
    await checkDialog();
    const panel=detail.locator('.fg-resistances');
    const shown=await panel.innerText();
    if(slot==='cloak'){
      assert.match(shown,/×0\.98/);
      assert.match(shown,/×0\.80/);
      assert.match(shown,/×1\.08/);
      const marks=await panel.locator('table[data-resist="element"] .ally-mark').allTextContents();
      assert.ok(marks.length && marks.every(text=>text==='-'));
    }else{
      assert.match(shown,/毒/);
      assert.ok(await panel.locator('table[data-resist="status"] .status-grade-resist').count());
    }
    assert.doesNotMatch(await detail.innerText(),/\dpt/);
    assert.ok(await detail.getByRole('button',{name:'装備する'}).isDisabled());
    assert.ok(await panel.locator('details:not([open])').count());
    await panel.getByText('変化しない耐性を見る',{exact:true}).click();
    await panel.getByText('耐性記号の見方',{exact:true}).click();
    assert.equal(await panel.locator('.ally-legend li').count(),6);
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await closeDetail();
  }
  await page.evaluate(async()=>{
    const {loadGameData}=await import('./js/gamedata.js?v=perf-step8-1');
    const {fixedGearView}=await import('./js/ui/fixed-equipment-bridge.js');
    const {gearTile}=await import('./js/ui/fixed-gear-dialog.js');
    const {FIXED_EQUIPMENT_SCHEMA}=await import('./js/fixed-equipment.js');
    const data=await loadGameData({includeFixedEquipmentCatalog:true});
    const grid=document.createElement('div');
    grid.className='fg-grid';
    for(const [uid,id,name] of [[1,'weapon_fan_1h_s1','風わたる白銀の舞扇'],[2,'weapon_bow_2h_s1','蒼天を渡る銀翼の長弓']]){
      const g=fixedGearView(data,{id,uid,quality:0,equipmentSchema:FIXED_EQUIPMENT_SCHEMA});
      grid.append(gearTile(data,{...g,name}));
    }
    document.querySelector('#view').replaceChildren(grid);
  });
  const renamed=page.locator('.fg-grid .fg-tile');
  for(const [i,hand,name] of [[0,'片手','風わたる白銀の舞扇'],[1,'両手','蒼天を渡る銀翼の長弓']]){
    assert.equal(await renamed.nth(i).locator('.fg-name').innerText(),name);
    assert.equal(await renamed.nth(i).locator('.fg-hands').innerText(),hand);
    assert.ok((await renamed.nth(i).getAttribute('aria-label')).includes(hand));
    await renamed.nth(i).click();
    await checkDialog();
    assert.ok((await detail.innerText()).includes(hand));
    assert.ok((await detail.innerText()).includes(name));
    await closeDetail();
  }
  await overflow();
  await page.goto(base+'/game/dungeon.html');
  await page.locator('.atlas-destination:enabled').first().click();
  await page.getByRole('button',{name:'出発する'}).waitFor();
  assert.equal(await page.locator('.equipment-focus').count(),0);
  assert.equal(await page.getByLabel('装備の種類',{exact:true}).count(),0);
  assert.equal(await page.getByLabel('装備の詳細',{exact:true}).count(),0);
  assert.equal(await page.getByText('装備ドロップの絞り込み',{exact:true}).count(),0);
  // Render the same production departure and field panels using a non-persisted selection.
  await page.evaluate(async ({key})=>{
    const {loadGameData}=await import('./js/gamedata.js?v=enemy-redesign-runtime-3');
    const {departureAdventureV4,fieldAdventureV4}=await import('./js/ui/adventure-effects-view.js?v=effect-preview-1');
    const data=await loadGameData({includeFixedEquipmentCatalog:true});
    const game=JSON.parse(localStorage.getItem(key)).game;
    const node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland');
    const entries=[{key:'monster'},{key:'discovery'}];
    const run={dungeonId:node.id,adventureSiteV4:node.id,adventureEffectsV4:entries,
      adventureLockedSlotsV4:['combat','combat2'],incense:{}};
    const session={game,run,readOnly:false};
    const departure=departureAdventureV4(data,session,node,{adventureSelection:entries},()=>{});
    const field=fieldAdventureV4(data,session,()=>{});
    document.querySelector('#view').replaceChildren(departure.panel,field.panel);
  },{key});
  for(const [effect,file] of [['monster','monster-search'],['discovery','dungeon-search']]){
    const icons=page.locator(`#view img[data-exploration-icon="${effect}"]`);
    assert.equal(await icons.count(),2);
    for(const icon of await icons.all()){
      await icon.evaluate(img=>img.decode());
      assert.ok(await icon.evaluate((img,file)=>img.naturalWidth===32&&img.naturalHeight===32&&
        img.width===32&&img.height===32&&img.src.endsWith('/'+file+'.png'),file));
    }
  }
  // Exercise the production picker and its exact automatically chosen payment.
  await page.evaluate(async ({key})=>{
    const {loadGameData}=await import('./js/gamedata.js?v=enemy-redesign-runtime-3');
    const {departureAdventureV4}=await import('./js/ui/adventure-effects-view.js?v=effect-preview-1');
    const data=await loadGameData({includeFixedEquipmentCatalog:true});
    const game=JSON.parse(localStorage.getItem(key)).game;
    game.gold=100000;
    game.storage.materials={ms_catalyst_blade:16,ms_catalyst_focus:14,ms_core_low:100};
    const node=data.worldRoutes.nodes.find(n=>n.id==='map1_woods');
    const session={game,readOnly:false},state={adventureSelection:[]};
    const render=()=>document.querySelector('#view').replaceChildren(departureAdventureV4(data,session,node,state,render).panel);
    render();
  },{key});
  await page.getByRole('button',{name:'追加効果 枠1 空き枠に追加'}).click();
  await page.getByLabel('追加効果の種類',{exact:true}).selectOption('loot_search');
  assert.ok(await page.getByText('装備・敵固有素材のドロップ率 90%',{exact:true}).isVisible());
  assert.ok(await page.getByText('戦利品探索：必要 20個 ／ 使用可能 22個（各素材を4個残し、多い順に自動消費）',{exact:true}).isVisible());
  await page.getByRole('button',{name:'設定する',exact:true}).click();
  assert.ok(await page.getByRole('button',{name:'追加効果 枠1 戦利品探索を変更'}).isVisible());
  assert.equal(await page.locator('#view .adventure-v4-material').count(),2);
  await page.getByRole('button',{name:'追加効果 枠2 空き枠に追加'}).click();
  await page.getByLabel('追加効果の種類',{exact:true}).selectOption('loot_search');
  assert.equal(await page.getByRole('button',{name:'設定する',exact:true}).isEnabled(),false);
  const picker=page.getByRole('dialog',{name:'追加効果の選択'});
  assert.equal(await picker.locator('.adventure-v4-payment').count(),0);
  // Reproduce the reported mixed-cost dialog: loot is already set in slot 1.
  await picker.getByLabel('追加効果の種類',{exact:true}).selectOption('discovery');
  const individual=picker.locator('.adventure-v4-payment');
  assert.match(await individual.locator('.adventure-v4-total').innerText(),/^追加効果費用\s*6,000 G$/);
  assert.equal(await individual.locator('.adventure-v4-material').count(),0);
  assert.doesNotMatch(await individual.innerText(),/戦利品探索|遠征費|出発時の合計/);
  await picker.getByRole('button',{name:'設定する',exact:true}).click();
  const total=page.locator('#view .adventure-v4-payment');
  assert.match(await total.innerText(),/出発時の合計[\s\S]*6,000 G/);
  assert.match(await total.innerText(),/戦利品探索：必要 20個/);
  assert.equal(await total.locator('.adventure-v4-material').count(),2);
  // Reopening loot in slot 1 must not show the discovery fee.
  await page.getByRole('button',{name:'追加効果 枠1 戦利品探索を変更'}).click();
  assert.match(await individual.innerText(),/追加効果費用[\s\S]*0 G/);
  assert.equal(await individual.locator('.adventure-v4-material').count(),2);
  assert.doesNotMatch(await individual.innerText(),/6,000 G|遠征費|出発時の合計/);
  await picker.getByRole('button',{name:'閉じる',exact:true}).click();
  await overflow();
  assert.deepEqual(errors,[]);
  console.log('fixed live '+width+'px '+(seed.hasRecipe?'craft':'fixture stone')+' equip/unequip, protected disposal and reload OK');
  await ctx.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
