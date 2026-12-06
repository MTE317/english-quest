const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8791';
const saveKey = 'englishQuest.save.v2';

(async () => {
  const bundle = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH ?? await bundle.executablePath(),args:bundle?.args??['--no-sandbox']});
  try {
    const errors=[];
    const open = async () => {
      const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      page.setDefaultTimeout(18000);
      page.on('pageerror',error=>errors.push(error.message));
      return page;
    };
    const page = await open();
    const getSave = (source=page) => source.evaluate(key => JSON.parse(localStorage.getItem(key)),saveKey);
    await page.goto(base+'/game/party.html');
    const job=page.getByRole('combobox',{name:'ジョブ'});
    for (const id of ['warrior','bard','monk','bard']) await job.selectOption(id);
    assert.equal(await getSave(),null,'職をプレビューしただけではセーブも配布もない');
    await page.getByRole('button',{name:'この6人で冒険をはじめる'}).click();
    await page.waitForURL('**/game/index.html');
    await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.game?.equipmentTransition?.version===1,saveKey);
    const created = (await getSave()).game;
    const gear = created.party.flatMap(member=>Object.values(member.equip).filter(Boolean));
    assert.equal(created.party[0].job,'bard');
    assert.equal(created.party[0].equip.weapon.id,'instrument_t1');
    assert.equal(gear.length,24);
    assert.equal(new Set(gear.map(g=>g.uid)).size,24);
    assert.equal(created.storage.gear.length,0);
    assert.equal(created.gold,10000);
    await page.reload();
    await page.locator('main #facility-list').waitFor();
    assert.deepEqual((await getSave()).game.party.map(m=>m.equip),created.party.map(m=>m.equip));

    const old = await getSave();
    delete old.game.equipmentTransition;
    delete old.game.goldVersion;
    old.game.gold=125;
    old.game.facilities.equipment_shop=2;
    old.game.party[0].equip.body=null;
    old.game.party[0].hp=0;
    const stored={uid:1004,id:'light_body_t2',enh:2,rarity:'rare',affixes:{HP:10},enchants:[{stat:'MP',value:3}]};
    old.game.storage.gear.push(stored);
    const legacy = await open();
    await legacy.addInitScript(({key,old})=>{
      if (!sessionStorage.getItem('seeded-legacy-save')) {
        localStorage.setItem(key,JSON.stringify(old));
        sessionStorage.setItem('seeded-legacy-save','1');
      }
    },{key:saveKey,old});
    await legacy.goto(base+'/game/index.html');
    await legacy.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.game?.equipmentTransition?.restoredGold===3000,saveKey);
    const restored=(await getSave(legacy)).game;
    assert.equal(restored.gold,4250);
    assert.equal(restored.facilities.equipment_shop,undefined);
    assert.equal(restored.facilities.workshop,old.game.facilities.workshop);
    assert.equal(restored.party[0].hp,0);
    assert.deepEqual(restored.party[0].equip.body,stored);
    assert.deepEqual(restored.storage.gear,[]);
    await legacy.reload();
    await legacy.locator('main #facility-list').waitFor();
    assert.equal((await getSave(legacy)).game.gold,4250);
    assert.deepEqual((await getSave(legacy)).game.party[0].equip.body,stored);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({viewport:390,jobSelectionDoesNotIssue:true,createdGear:gear.length,uniqueUids:24,
      reloadedNewSave:true,legacyEquippedFromStorage:true,legacyGold:4250,legacyRefund:3000,legacyReloadNoDoubleGrant:true}));
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
