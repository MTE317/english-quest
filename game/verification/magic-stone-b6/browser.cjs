// Disposable UI fixtures only: real recipe quotes, payment, capacity and persistence.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8789',key='englishQuest.save.v5';
const lowIds=['gem_all_atk_normal_low','gem_all_atk_weapon_skill_low','gem_all_atk_magic_low','gem_all_support_heal_low','gem_all_support_buff_low'];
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
     const item=magicStoneCatalog.item('gem_all_phys_slash_high');
     const recipe=data.magicStoneRecipesV1.get(item.itemId);
     if(recipe.options.length<2)throw Error('代替経路のある実レシピが必要です。');
     for(const m of recipe.options[1])game.storage.materials[m.id]=m.qty*2;
     if(recipe.options[1].find(m=>m.id==='ms_core_high')?.qty!==25)throw Error('上級原石必要数が不一致');
     game.storage.materials.ms_imprint_warrior=7; // retained old-generation material, never convertible
     game.storage.materials.ms_core_low=14;game.storage.materials.ms_core_mid=1;game.storage.materials.ms_core_high=49;
     game.gold=recipe.gold*2+500;game.party[1].lv=40;game.party[2].lv=120;
     for(const [i,itemId] of lowIds.entries())game.magicStoneV1.instances.push({uid:'ms:'+(i+1),itemId,ownerMemberId:null,slotIndex:null});
     game.magicStoneV1.nextUid=lowIds.length+1;
     const unknown=recipe.options[0].find(m=>m.id.startsWith('ms_unique_')&&!(game.storage.materials[m.id]>0));
     if(!unknown)throw Error('主代替素材差がありません。');
     const materials=[...data.materials.values()].filter(m=>/^(ms_imprint_|ms_unique_|ms_core_|ms_catalyst_)/.test(m.id));
     const icons={imprints:materials.filter(m=>m.id.startsWith('ms_imprint_')).length,unique:materials.filter(m=>m.id.startsWith('ms_unique_')).length,
       complete:materials.every(m=>{const icon=materialIcon(m);return icon?.getAttribute('data-item-icon')&&icon.style.backgroundImage.includes('.png');})};
     if(!new GameSession().startNew(game))throw Error('fixture save failed');
     return {name:item.name,unknown:data.materials.get(unknown.id).name,ids:game.party.map(m=>m.id),lowNames:lowIds.map(id=>magicStoneCatalog.item(id).name),icons};
   },lowIds);
   assert.deepEqual(fixture.icons,{imprints:65,unique:186,complete:true});
   const game=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).game,key);
   const overflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
   await page.goto(base+'/game/index.html?facility=workshop');
   await page.getByRole('heading',{name:'魔石制作・装着'}).waitFor();
   assert.equal(await page.locator('input[type=search]').count(),0);
   assert.equal(await page.getByRole('button',{name:'分解',exact:true}).count(),0);
   await page.getByLabel('武器系統',{exact:true}).selectOption('all');
   await page.getByLabel('魔石の等級',{exact:true}).selectOption('high');
   const detail=page.locator('.ms-recipe').filter({hasText:fixture.name}).first();
   await detail.locator('summary').click();
   await detail.locator('.ms-quote').waitFor();
   assert.match(await detail.innerText(),/未確認の固有素材/);
   assert.ok(!(await detail.innerText()).includes(fixture.unknown));
   assert.match(await detail.innerText(),/最大容量では装着できません/);
   await detail.getByLabel('制作経路').selectOption('1');
   await detail.getByLabel('制作数').fill('2');
   assert.match(await detail.innerText(),/制作可能数：2個/);
   assert.match(await detail.innerText(),/必要 50.*所持 50相当（現物 49）/);
   for(const n of [12,1,49])assert.match(await detail.innerText(),new RegExp('消費 '+n+' ／'));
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
   assert.equal(after.storage.materials.ms_imprint_warrior,7);
   assert.equal(after.storage.materials.ms_core_mid??0,0);
   assert.equal(after.storage.materials.ms_core_high??0,0);
   const high=page.locator('.ms-owned-row').filter({hasText:fixture.name}).first();
   await high.waitFor();
   assert.ok(await high.getByRole('button',{name:'装着する'}).isDisabled());
   assert.match(await high.innerText(),/容量/);
   await page.getByLabel('魔石の装着先').selectOption(fixture.ids[1]);
   assert.match(await page.locator('[aria-label="魔石"]').innerText(),/使用容量 0 \/ 3/);
   await high.getByRole('button',{name:'装着する'}).click();
   await page.waitForFunction(({key,id})=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.some(s=>s.ownerMemberId===id),{key,id:fixture.ids[1]});
   await page.getByLabel('魔石の装着先').selectOption(fixture.ids[2]);
   assert.match(await page.locator('[aria-label="魔石"]').innerText(),/使用容量 0 \/ 5/);
   assert.doesNotMatch(await page.locator('[aria-label="魔石"]').innerText(),/次の容量増加/);
   for(const [i,name] of fixture.lowNames.entries()){
     await page.locator('.ms-owned-row').filter({hasText:name}).getByRole('button',{name:'装着する'}).click();
     await page.waitForFunction(({key,id,n})=>JSON.parse(localStorage.getItem(key)).game.magicStoneV1.instances.filter(s=>s.ownerMemberId===id).length===n,{key,id:fixture.ids[2],n:i+1});
   }
   const equipped=(await game()).magicStoneV1.instances.filter(s=>s.ownerMemberId===fixture.ids[2]);
   assert.deepEqual(equipped.map(s=>s.slotIndex).sort((a,b)=>a-b),[0,1,2,3,4]);
   await page.reload();
   await page.getByRole('heading',{name:'魔石制作・装着'}).waitFor();
   await page.getByLabel('魔石の装着先').selectOption(fixture.ids[2]);
   assert.match(await page.locator('[aria-label="魔石"]').innerText(),/使用容量 5 \/ 5/);
   await page.goto(base+'/game/party.html?tab=storage');
   await page.getByText(/旧素材（新レシピ対象外・売却不可）.*合計 7個/).waitFor();
   assert.ok(await overflow());
   assert.deepEqual(errors,[]);
   console.log('magic stone B6 '+width+'px: hidden info, alternative x2, exact conversion, cancel/double tap, Lv1/40/120 capacity, fifth slot, reload OK');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
