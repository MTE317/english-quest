const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,headless:true,args:['--no-sandbox']});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const base=process.env.BASE_URL || 'http://127.0.0.1:8768';
    page.setDefaultTimeout(12000);
    await page.goto(base+'/game/index.html');
    await page.evaluate(async()=>{
      const {loadGameData}=await import('/game/js/gamedata.js');
      const {GameSession}=await import('/game/js/save.js');
      const {createNewGame,defaultPartySpecs}=await import('/game/js/game-state.js');
      const data=await loadGameData(),s=new GameSession();
      const game=createNewGame(data,defaultPartySpecs(data));
      game.storage.materials={slime_mat:2,essence_ice_1:3,essence_water_1:1};
      game.gold=10_000;
      if(!s.startNew(game))throw Error('save fixture refused');
    });
    await page.reload();
    await page.getByRole('link',{name:'工房',exact:true}).first().click();
    await page.locator('[data-workshop-item=sword_t2]').click();
    await page.getByLabel('使うエッセンス').selectOption('essence_water_1');
    await page.getByRole('button',{name:'制作する',exact:true}).click();
    await page.reload();
    const stored = async () => page.evaluate(async()=>{
      const {GameSession}=await import('/game/js/save.js');
      const s=new GameSession();
      return {paid:s.game.storage.gear.at(-1).craftPaidMaterials,stock:s.game.storage.materials,
        gold:s.game.gold,rating:s.game.storage.gear.at(-1).craftRating};
    });
    let result=await stored();
    assert.deepEqual(result.paid,{slime_mat:1,essence_water_1:1});
    assert.deepEqual(result.stock,{slime_mat:1,essence_ice_1:3});
    assert.equal(result.gold,9600);
    assert.ok(result.rating);
    await page.goto(base+'/game/index.html?facility=items');
    await page.getByRole('button',{name:'エッセンス交換',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'一括変換',exact:true}).count(),0);
    assert.match(await page.locator('body').innerText(),/同じ種類のエッセンス2個/);
    await page.getByLabel('交換先').selectOption('essence_water_1');
    page.once('dialog', dialog=>dialog.accept());
    await page.getByRole('button',{name:'交換する',exact:true}).click();
    await page.reload();
    result=await stored();
    assert.deepEqual(result.stock,{slime_mat:1,essence_ice_1:1,essence_water_1:1});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    console.log('390px工房／エッセンス選択・制作・保存再読込、道具屋の旧変換廃止: OK');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
