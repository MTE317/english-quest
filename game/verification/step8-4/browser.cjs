const assert=require('node:assert/strict');
const { chromium }=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8784';
(async()=>{
 const packaged=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await packaged.executablePath(),args:packaged?.args??['--no-sandbox']});
 try{
  for(const width of [320,390,1000]){
   const page=await browser.newPage({viewport:{width,height:844}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+'/game/index.html');
   await page.evaluate(async()=>{
    const {loadGameData}=await import('./js/gamedata.js?v=step7-load-1');
    const {createNewGame,defaultPartySpecs}=await import('./js/game-state.js');
    const {GameSession}=await import('./js/save.js');
    const {makeGear}=await import('./js/character.js');
    const d=await loadGameData(),g=createNewGame(d,defaultPartySpecs(d));
    const m=g.party[0];m.lv=30;
    g.gold=10000;g.storage.materials.mana_star_1=12;
    // A real, legal stronger version of the same weapon guarantees a comparison candidate.
    const better=makeGear(g,'sword_t5',{enh:5,rarity:'rare'});
    g.storage.gear.push(better);
    if(!new GameSession().startNew(g))throw Error('test save failed');
   });
   await page.goto(base+'/game/party.html');
   await page.getByRole('button',{name:'1人目・アルス・戦士'}).click();
   await page.getByRole('button',{name:'装備',exact:true}).click();
   const target=page.getByRole('combobox',{name:'おまかせ装備の対象★'});
   assert.equal(await target.inputValue(),'');
   await target.selectOption('3');
   assert.equal(await target.inputValue(),'3');
   const snapshot=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('englishQuest.save.v5')));
   const before=await snapshot();
   await page.getByRole('button',{name:'おまかせ装備',exact:true}).click();
   const dialog=page.getByRole('dialog');
   await dialog.waitFor({timeout:10000}).catch(async e=>{ throw Error(e.message+'\n'+(await page.locator('body').innerText()).slice(-1200)+'\n'+errors.join('；')); });
   assert.match(await dialog.innerText(),/対象★3/);
   assert.match(await dialog.innerText(),/直接攻撃補正/);
   await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();
   assert.deepEqual((await snapshot()).game.party,before.game.party);
   assert.deepEqual((await snapshot()).game.storage,before.game.storage);
   await page.getByRole('button',{name:'おまかせ装備',exact:true}).click();
   await dialog.getByRole('button',{name:'この装備に変更する'}).click();
   await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.goto(base+'/game/index.html?facility=items');
   const region=page.getByRole('region',{name:'道具屋の施設'});
   await region.getByRole('tab',{name:'調合台',exact:true}).click();
   await page.locator('.brew-kind select').selectOption('reward');
   await page.locator('.brew-star select').selectOption('1');
   await page.getByRole('button',{name:/^精霊招きの香・初級/}).click();
   assert.match(await page.locator('.shop-detail').innerText(),/調合後の★1魔素換算：11個/);
   const brew=page.getByRole('button',{name:'調合する',exact:true});
   assert.equal(await brew.isEnabled(),true);
   await brew.click();
   const post=await snapshot();
   assert.equal(post.game.items.reward_essence_g1,1);
   assert.equal(post.game.storage.materials.mana_star_1,11);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert.deepEqual(errors,[]);
   console.log(width+'px: 対象★・確認/キャンセル/適用・魔素警告・調合を確認');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
