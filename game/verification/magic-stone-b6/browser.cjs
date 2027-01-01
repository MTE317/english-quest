// Disposable UI fixtures only: real recipe quotes, payment, capacity and persistence.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8789',key='englishQuest.save.v5';
const lowIds=['gem_all_atk_normal_low','gem_all_atk_weapon_skill_low','gem_all_atk_magic_low','gem_all_support_heal_low','gem_all_atk_hit_low'];
(async()=>{
 const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
 try{
  for(const width of [320,390,1280]){
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
   const page=await ctx.newPage(),errors=[];
   let dismissNext=false,dialogCount=0;
   page.on('pageerror',e=>errors.push(e.message));
   page.on('dialog',async d=>{
     if(d.type()==='alert'){errors.push(d.message());await d.accept();return;}
     dialogCount++;
     if(dismissNext){dismissNext=false;await d.dismiss();}else await d.accept();
   });
   await page.goto(base+'/game/index.html');
   const fixture=await page.evaluate(async lowIds=>{
     const {loadGameData}=await import('./js/gamedata.js?v=perf-step8-1');
     const {GameSession}=await import('./js/save.js?v=step9-debug-cleanup-1');
     const {createNewGame,defaultPartySpecs}=await import('./js/game-state.js?v=perf-step8-1');
     const {magicStoneCatalog}=await import('./js/magic-stone-catalog.js');
     const {materialIcon}=await import('./js/ui/item-icons.js');
     const data=await loadGameData({includeFixedEquipmentCatalog:true});
     const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
     // This fixture verifies end-game crafting, not progression.
     game.magicStoneRecipeProgress={star:12,pendingFrom:null};
     const item=magicStoneCatalog.item('gem_all_phys_slash_high');
     const recipe=data.magicStoneRecipesV1.get(item.itemId);
     if(recipe.options.length!==1)throw Error('1品に対し制作経路は1つです。');
     const uniqueIds=recipe.options[0].filter(m=>m.id.startsWith('ms_unique_')).map(m=>m.id);
     if(uniqueIds.length!==3||new Set(uniqueIds).size!==3)throw Error('上級の固有素材は異なる3種です。');
     for(const m of recipe.options[0])game.storage.materials[m.id]=m.qty*2;
     if(recipe.options[0].find(m=>m.id==='ms_core_high')?.qty!==25)throw Error('上級原石必要数が不一致');
     game.storage.materials.ms_core_low=14;game.storage.materials.ms_core_mid=1;game.storage.materials.ms_core_high=49;
     game.gold=recipe.gold*2+500;game.party[1].lv=40;game.party[2].lv=120;
     for(const [i,itemId] of lowIds.entries())game.magicStoneV1.instances.push({uid:'ms:'+(i+1),itemId,ownerMemberId:null,slotIndex:null});
     game.magicStoneV1.nextUid=lowIds.length+1;
     const unknown=data.magicStoneRecipesV1.get('gem_all_phys_blunt_high').options[0].find(m=>m.id.startsWith('ms_unique_')&&!(game.storage.materials[m.id]>0));
     if(!unknown)throw Error('打撃の魔石の未確認素材が必要です。');
     const spare=[...data.materials.values()].find(m=>m.id.startsWith('ms_unique_')&&!uniqueIds.includes(m.id)&&m.id!==unknown.id);
     if(!spare)throw Error('所持品テスト用の固有素材が必要です。');
     game.storage.materials[spare.id]=3;
     game.storage.materials.adventure_jewel_bounty=4;
     const materials=[...data.materials.values()].filter(m=>/^(ms_imprint_|ms_unique_|ms_core_|ms_catalyst_)/.test(m.id));
     const icons={imprints:materials.filter(m=>m.id.startsWith('ms_imprint_')).length,unique:materials.filter(m=>m.id.startsWith('ms_unique_')).length,
       complete:materials.every(m=>{const icon=materialIcon(m);return icon?.getAttribute('data-item-icon')&&icon.style.backgroundImage.includes('.png');})};
     if(!new GameSession().startNew(game))throw Error('fixture save failed');
     return {uniqueIds,spareId:spare.id,spareName:spare.name,name:item.name,unknown:data.materials.get(unknown.id).name,ids:game.party.map(m=>m.id),lowNames:lowIds.map(id=>magicStoneCatalog.item(id).name),icons};
   },lowIds);
   assert.deepEqual(fixture.icons,{imprints:66,unique:355,complete:true});
   const game=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).game,key);
   const overflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
   await page.goto(base+'/game/index.html?facility=workshop');
   await page.getByRole('heading',{name:'魔石制作'}).waitFor();
   assert.equal(await page.locator('input[type=search]').count(),0);
   assert.equal(await page.getByRole('button',{name:'分解',exact:true}).count(),0);
   const pageSize=width<=760?8:16;
   assert.equal(await page.locator('.stone-grid .stone-tile').count(),pageSize);
   await page.getByRole('button',{name:'次のページ'}).click();
   assert.equal(await page.getByLabel('魔石のページ').inputValue(),'1');
   await page.getByLabel('武器系統',{exact:true}).selectOption('all');
   await page.getByLabel('魔石の等級',{exact:true}).selectOption('high');

   assert.equal(await page.getByLabel('魔石の装着先').count(),0);
   const detail=page.locator('.stone-detail');
   await page.locator('[data-item="gem_all_phys_slash_high"]').click();
   assert.match(await detail.innerText(),/斬撃の魔石/);
   assert.equal(await detail.getByLabel('制作経路').count(),0);
   await page.locator('[data-item="gem_all_phys_blunt_high"]').click();
   assert.match(await detail.innerText(),/？？？（未発見素材）/);
   assert.match(await detail.innerText(),/入手地域：/);
   assert.ok(!(await detail.innerText()).includes(fixture.unknown));
   await page.getByLabel('制作可能のみ').check();
   await page.locator('[data-item="gem_all_phys_slash_high"]').click();
   assert.equal(await detail.getByLabel('制作経路').count(),0);
   await detail.getByRole('button',{name:'MAX'}).click();
   assert.match(await detail.innerText(),/最大 2 個/);
   assert.match(await detail.innerText(),/換算後（現物 49）/);
   assert.match(await detail.innerText(),/50 \/ 50/);
   for(const n of [12,1,49])assert.match(await detail.innerText(),new RegExp('×'+n+'(、|\\s|$)'));
   assert.ok(await overflow());
   const before=await game();
   dismissNext=true;
   await detail.getByRole('button',{name:'制作する',exact:true}).click();
   await page.waitForTimeout(150);
   assert.deepEqual(await game(),before);
   const beforeDialogs=dialogCount;
   await detail.getByRole('button',{name:'制作する',exact:true}).evaluate(b=>{b.click();b.click();});
   await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.length===7,key);
   assert.equal(dialogCount,beforeDialogs+1);
   const after=await game();
   assert.equal(after.gold,500);
   assert.equal(after.storage.materials.ms_core_low,2);
   assert.equal(after.storage.materials.ms_imprint_warrior,undefined);
   assert.equal(after.storage.materials.ms_core_mid??0,0);
   assert.equal(after.storage.materials.ms_core_high??0,0);
   for(const id of fixture.uniqueIds)assert.equal(after.storage.materials[id]??0,0,id);
   const openStones=async()=>{
     await page.getByRole('button',{name:'装備',exact:true}).click();
     await page.getByRole('button',{name:'魔石',exact:true}).click();
   };
   await page.getByRole('link',{name:/装備の魔石へ/}).click();
   await page.getByRole('button',{name:'武具',exact:true}).waitFor();
   const equip=page.getByRole('button',{name:'装着する',exact:true});
   const member=i=>page.locator('.party-member-switch button').nth(i);
   const capacity=page.locator('.stone-ui');
   assert.match(await detail.innerText(),/斬撃の魔石/);
   assert.ok(await equip.isDisabled());
   assert.match(await detail.innerText(),/容量/);
   await page.getByLabel('空き枠 2',{exact:true}).click();
   assert.equal(await page.getByLabel('装着可能のみ').isChecked(),false);
   assert.ok(await page.locator('[data-item="gem_all_phys_slash_high"]').isVisible());
   await page.getByRole('button',{name:'武具',exact:true}).click();
   assert.equal(await page.locator('.equipment-slots li').count(),8);
   await page.getByRole('button',{name:'魔石',exact:true}).click();
   await member(1).click();
   assert.match(await capacity.innerText(),/使用容量 0 \/ 3/);
   await page.locator('[data-item="gem_all_phys_slash_high"]').click();
   await equip.click();
   await page.waitForFunction(({key,id})=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.some(s=>s.ownerMemberId===id),{key,id:fixture.ids[1]});
   await member(2).click();
   assert.match(await capacity.innerText(),/使用容量 0 \/ 5/);
   assert.doesNotMatch(await capacity.innerText(),/次の容量増加|仲間から移動/);
   const copies=page.locator('[data-item="gem_all_phys_slash_high"]');
   assert.equal(await copies.count(),1);
   assert.match(await copies.innerText(),/×2/);
   const move=page.getByRole('dialog',{name:'魔石の移動確認'});
   const preMove=await game();
   const moving=preMove.magicStoneV1.instances.find(s=>s.ownerMemberId===fixture.ids[1]);
   await copies.click();
   await page.getByLabel('魔石の移動元').selectOption(moving.uid);
   await equip.click();
   await move.getByRole('button',{name:'キャンセル'}).click();
   assert.deepEqual(await game(),preMove);
   await equip.click();
   await move.getByRole('button',{name:'移動して装着'}).click();
   await page.waitForFunction(({key,uid,id})=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.find(s=>s.uid===uid).ownerMemberId===id,{key,uid:moving.uid,id:fixture.ids[2]});
   assert.equal(await copies.count(),1);
   assert.match(await copies.innerText(),/×2/);
   // Replace a fitted high stone with a loose low stone in one transaction.
   await page.locator('.stone-slots button').first().click();
   await page.locator('[data-item="'+lowIds[0]+'"]').click();
   const beforeReplace=await game();
   dismissNext=true;
   await page.getByRole('button',{name:'付け替える',exact:true}).click();
   assert.deepEqual(await game(),beforeReplace);
   await page.getByRole('button',{name:'付け替える',exact:true}).click();
   await page.waitForFunction(({key,id,memberId})=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.some(s=>s.itemId===id&&s.ownerMemberId===memberId),
     {key,id:lowIds[0],memberId:fixture.ids[2]});
   const afterReplace=await game();
   assert.equal(afterReplace.magicStoneV1.revision,beforeReplace.magicStoneV1.revision+1);
   assert.equal(afterReplace.magicStoneV1.instances.length,beforeReplace.magicStoneV1.instances.length);
   assert.equal(afterReplace.magicStoneV1.instances.find(s=>s.uid===moving.uid).ownerMemberId,null);
   await page.locator('.stone-slots button').first().click();
   await page.getByRole('button',{name:'解除する',exact:true}).click();
   await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.every(s=>!s.ownerMemberId),key);
   for(const [i,id] of lowIds.entries()){
     await page.locator('[data-item="'+id+'"]').click();
    await equip.click();
     await page.waitForFunction(({key,id,n})=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.filter(s=>s.ownerMemberId===id).length===n,{key,id:fixture.ids[2],n:i+1});
   }
   const equipped=(await game()).magicStoneV1.instances.filter(s=>s.ownerMemberId===fixture.ids[2]);
   assert.deepEqual(equipped.map(s=>s.slotIndex).sort((a,b)=>a-b),[0,1,2,3,4]);
   await page.reload();
   await openStones();
   await member(2).click();
   assert.match(await capacity.innerText(),/使用容量 5 \/ 5/);
   // All owned types remain visible at full capacity; filtered state must not leak to another member.
   assert.ok(await page.locator('[data-item="gem_all_phys_slash_high"]').isVisible());
   assert.equal(await page.getByLabel('装着可能のみ').isChecked(),false);
   await page.getByLabel('装着可能のみ').check();
   await member(0).click();
   assert.equal(await page.getByLabel('装着可能のみ').isChecked(),false);
   await member(2).click();
   assert.ok(await overflow());
   await page.goto(base+'/game/party.html?tab=storage');
   const inventory=page.locator('.inventory-tabs-view');
   const tabs=inventory.locator('[data-storage-tab]');
   await tabs.first().waitFor();
   assert.deepEqual(await tabs.allTextContents(),['武具','素材','道具']);
   const beforeInventory=await game();
   const category=id=>inventory.locator('[data-storage-category="'+id+'"]');
   const stock=id=>inventory.locator('[data-stock-id="'+id+'"]');
   const stockDetail=inventory.locator('.inventory-detail');
   assert.ok(await stock('stone:gem_all_phys_slash_high').isVisible());
   await category('stone').click();
   const highStone=stock('stone:gem_all_phys_slash_high');
   await highStone.click();
   assert.match(await highStone.innerText(),/×2/);
   assert.match(await stockDetail.innerText(),/斬撃の魔石/);
   assert.ok(await overflow());

   await tabs.filter({hasText:'素材'}).click();
   await category('core').click();
   await stock('material:ms_core_low').click();
   assert.match(await stockDetail.innerText(),/所持数：2個/);
   await category('unique').click();
   const uniqueTile=stock('material:'+fixture.spareId);
   await uniqueTile.click();
   assert.equal(await uniqueTile.locator('[data-item-icon]').getAttribute('data-item-icon'),fixture.spareId);
   assert.match(await uniqueTile.innerText(),/×3/);
   assert.ok((await stockDetail.innerText()).includes(fixture.spareName));
   assert.equal(await category('retired').count(),0);
   assert.equal(await stock('retired').count(),0);
   assert.ok(await overflow());

   await tabs.filter({hasText:'道具'}).click();
   await category('jewel').click();
   const jewel=stock('material:adventure_jewel_bounty');
   await jewel.click();
   assert.equal(await jewel.locator('[data-item-icon]').getAttribute('data-item-icon'),'adventure_jewel_bounty');
   assert.match(await stockDetail.innerText(),/所持数：4個/);
   assert.deepEqual(await game(),beforeInventory);
   assert.ok(await overflow());
   assert.deepEqual(errors,[]);
   // In this disposable browser, simulate a retired-stock save from the old
   // release. The public page must stop before an automatic write.
   const incompatible=await page.evaluate(key=>{
     const saved=JSON.parse(localStorage.getItem(key));
     saved.game.storage.materials.ms_imprint_warrior=7;
     const raw=JSON.stringify(saved);localStorage.setItem(key,raw);
     return {raw,learning:localStorage.getItem('englishQuest.learning.v2')};
   },key);
   await page.goto(base+'/game/index.html?facility=workshop');
   await page.getByText(/現行マスターにない素材.*初期化/).waitFor();
   assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),incompatible.raw);
   assert.equal(await page.evaluate(()=>localStorage.getItem('englishQuest.learning.v2')),incompatible.learning);
   console.log('magic stone B6 '+width+'px: hidden info, alternative x2, exact conversion, cancel/double tap, transfer by UID, Lv1/40/120 capacity, fifth slot, reload, inventory tabs and counts OK');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
