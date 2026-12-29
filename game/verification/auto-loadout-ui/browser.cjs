// Browser integration on localhost. This prepares disposable saves only.
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8789';
const key='englishQuest.save.v5';
(async()=>{
 const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
 try {
  for(const width of [320,390,1280]) {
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
    member.lv=20;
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
   await page.locator('.auto-loadout-locks').waitFor();
   assert.equal(await page.getByLabel('おまかせ装備の変更対象').count(),0);
   const tabs=page.getByRole('group',{name:'装備のメニュー'});
   assert.deepEqual(await tabs.getByRole('button').allTextContents(),['武具','魔石']);
   assert.equal(await tabs.getByRole('button',{name:'武具'}).getAttribute('aria-pressed'),'true');
   assert.doesNotMatch(await page.locator('#view').evaluate(view=>{
     const copy=view.cloneNode(true);
     copy.querySelector('.stone-tabs').remove();
     return copy.textContent;
   }),/魔石|使用容量|変更対象|おまかせ装備の対象★/);
   await page.locator('.auto-loadout-locks summary').click();
   assert.equal(await page.locator('.auto-loadout-lock input').count(),8);
   assert.doesNotMatch(await page.locator('.auto-loadout-locks').innerText(),/魔石/);
   const armorLock=page.locator('.auto-loadout-lock').filter({hasText:/^体：/}).locator('input').first();
   await armorLock.check();
   const before=await game();
   assert.match(await page.locator('.auto-loadout-locks summary').innerText(),/1枠/);
   assert.equal(before.party[0].equipmentLocks.body,true);
   await page.getByRole('button',{name:'おまかせ装備',exact:true}).click();
   const dialog=page.locator('dialog.recommendation-dialog[open]');
   await dialog.waitFor();
   assert.doesNotMatch(await dialog.innerText(),/魔石|変更対象|装備のみ/);
   assert.doesNotMatch(await dialog.innerText(),/対象★|Lvから推定|直接攻撃補正|被ダメージ補正|★不足|補正悪化|回復魔法の威力には攻撃補正/);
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
   await dialog.getByRole('button',{name:'この装備に変更する',exact:true}).click();
   await dialog.getByRole('heading',{name:'おまかせ装備の結果'}).waitFor();
   const after=await game();
   assert.doesNotMatch(await dialog.innerText(),/魔石|変更対象/);
   assert.doesNotMatch(await dialog.innerText(),/対象★|Lvから推定|直接攻撃補正|被ダメージ補正|★不足|補正悪化|回復魔法の威力には攻撃補正/);
   assert.deepEqual(after.magicStoneV1,before.magicStoneV1);
   assert.equal(after.party[0].equip.weapon.uid,fixture.upgradeUid);
   assert.equal(after.party[0].equip.body.uid,fixture.bodyUid);
   assert.ok(after.storage.gear.some(g=>g.uid===fixture.bodyUpgradeUid));
   assert.equal(after.gold,before.gold);
   assert.deepEqual(after.storage.materials,before.storage.materials);
   assert.deepEqual(after.party.slice(1),before.party.slice(1));
   await dialog.getByRole('button',{name:'閉じる'}).click();
   await page.reload();
   await page.getByRole('button',{name:'装備',exact:true}).click();
   await page.locator('.auto-loadout-locks summary').click();
   assert.deepEqual((await game()).magicStoneV1,before.magicStoneV1);
   assert.ok(await armorLock.isChecked());
   assert.ok(await overflow());
   assert.deepEqual(errors,[]);
   console.log('equipment only '+width+'px: cancel, confirm, lock, reload OK');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
