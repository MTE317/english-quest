// Browser integration on localhost. This prepares disposable saves only.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8789';
const key='englishQuest.save.v5';
(async()=>{
 const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
 try {
  for(const width of [320,390,1280]) for(const mode of ['equipment','stones','both']) {
   const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
   const page=await ctx.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'/game/index.html');
   const fixture=await page.evaluate(async()=>{
    const {loadGameData}=await import('./js/gamedata.js?v=perf-step8-1');
    const {GameSession}=await import('./js/save.js?v=step9-debug-cleanup-1');
    const {createNewGame,defaultPartySpecs}=await import('./js/game-state.js?v=perf-step8-1');
    const {makeFixedEquipmentGear}=await import('./js/fixed-equipment.js');
    const {magicStoneCatalog}=await import('./js/magic-stone-catalog.js');
    const data=await loadGameData({includeFixedEquipmentCatalog:true});
    const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
    const member=game.party[0], weapon=member.equip.weapon;
    member.lv=20; // capacity 2 allows fixed + loose lower-rank stone in this fixture
    const type=data.fixedEquipmentCatalog.get(weapon.id).subtype;
    const group=magicStoneCatalog.weaponGroup(type);
    const upgrade=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,weapon.id,3);
    const body=member.equip.body;
    const bodyUpgrade=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,body.id,3);
    game.storage.gear.push(upgrade,bodyUpgrade);
    game.magicStoneV1.instances.push(
      {uid:'ms:1',itemId:'gem_'+group+'_proc_poison_low',ownerMemberId:member.id,slotIndex:0},
      {uid:'ms:2',itemId:'gem_all_atk_normal_low',ownerMemberId:null,slotIndex:null});
    game.magicStoneV1.nextUid=3;
    const session=new GameSession();
    const assertFixture=session.startNew(game);
    if(!assertFixture)throw Error('fixture save failed');
    return {memberId:member.id,weaponUid:weapon.uid,upgradeUid:upgrade.uid,bodyUid:body.uid,bodyUpgradeUid:bodyUpgrade.uid};
   });
   const game=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).game,key);
   const overflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
   await page.goto(base+'/game/party.html');
   await page.getByRole('button',{name:'装備',exact:true}).click();
   const modeChoice=page.getByLabel('おまかせ装備の変更対象',{exact:true});
   await modeChoice.selectOption(mode);
   await page.locator('.auto-loadout-locks summary').click();
   // An explicitly fixed stone must remain, even under a joint optimization.
   const stoneLock=page.locator('.auto-loadout-lock').filter({hasText:'毒の魔石'}).locator('input');
   await stoneLock.check();
   const armorLock=page.locator('.auto-loadout-lock').filter({hasText:/^体：/}).locator('input').first();
   await armorLock.check();
   const before=await game();
   assert.deepEqual(before.party[0].magicStoneLocks,['ms:1']);
   assert.equal(before.party[0].equipmentLocks.body,true);
   await page.getByRole('button',{name:'おまかせ装備',exact:true}).click();
   const dialog=page.locator('dialog.recommendation-dialog[open]');
   await dialog.waitFor();
   assert.match(await dialog.innerText(),mode==='equipment'?/装備のみ/:mode==='stones'?/魔石のみ/:/装備と魔石/);
   assert.match(await dialog.innerText(),/魔石容量/);
   assert.equal(await dialog.getByText('装着中スキルの使用可否（装備条件）',{exact:true}).count(),1);
   await dialog.getByRole('button',{name:'キャンセル'}).click();
   await dialog.waitFor({state:'detached'});
   assert.deepEqual(await game(),before,'cancel must not change game state');
   await page.getByRole('button',{name:'おまかせ装備',exact:true}).click();
   await dialog.waitFor();
   assert.ok(await overflow());
   assert.ok(await dialog.evaluate(el=>{
     const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1;
   }));
   await dialog.getByRole('button',{name:mode==='stones'?'この魔石に変更する':mode==='both'?'この装備・魔石に変更する':'この装備に変更する',exact:true}).click();
   await dialog.getByRole('heading',{name:'おまかせ装備の結果'}).waitFor();
   const after=await game();
   assert.deepEqual(after.party[0].magicStoneLocks,['ms:1']);
   const stone1=after.magicStoneV1.instances.find(s=>s.uid==='ms:1');
   assert.equal(stone1.ownerMemberId,fixture.memberId);
   assert.equal(stone1.slotIndex,0);
   if(mode==='equipment')assert.deepEqual(after.magicStoneV1.instances,before.magicStoneV1.instances);
   else assert.equal(after.magicStoneV1.instances.find(s=>s.uid==='ms:2').ownerMemberId,fixture.memberId);
   if(mode==='stones')assert.deepEqual(after.party[0].equip,before.party[0].equip);
   else assert.equal(after.party[0].equip.weapon.uid,fixture.upgradeUid);
   assert.equal(after.party[0].equip.body.uid,fixture.bodyUid);
   assert.ok(after.storage.gear.some(g=>g.uid===fixture.bodyUpgradeUid));
   assert.equal(after.gold,before.gold);
   assert.deepEqual(after.storage.materials,before.storage.materials);
   assert.deepEqual(after.party.slice(1),before.party.slice(1));
   await dialog.getByRole('button',{name:'閉じる'}).click();
   await page.reload();
   await page.getByRole('button',{name:'装備',exact:true}).click();
   await page.locator('.auto-loadout-locks summary').click();
   assert.ok(await stoneLock.isChecked());
   assert.ok(await armorLock.isChecked());
   assert.ok(await overflow());
   assert.deepEqual(errors,[]);
   console.log('auto loadout '+mode+' '+width+'px: cancel, confirm, lock, reload OK');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
