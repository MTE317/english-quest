// Isolated Chromium saves, not natural acquisition or a production save.
const assert = require('node:assert/strict');
const {chromium}=require('playwright-core');
const base=process.env.BASE_URL??'http://127.0.0.1:8799';
const widths=(process.env.TEST_WIDTH?[Number(process.env.TEST_WIDTH)]:[1280,390]);
const key='englishQuest.save.v4';
(async()=>{
 const pack=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const out=[];
 for(const width of widths){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??await pack.executablePath(),args:pack?.args??['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
  const page=await ctx.newPage();page.setDefaultTimeout(12000);
  const report={width,checks:[],errors:[]};out.push(report);
  page.on('pageerror',e=>report.errors.push(e.message));
  const nav=os=>page.goto(base+'/game/'+os);
  const state=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:typeof name==='string'});
  const stored=(s,uid)=>s.game.storage.gear.find(i=>i.uid===uid);
  const check=async(name,action)=>{
   try {await action();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));report.checks.push({name,ok:true});}
   catch(e){report.checks.push({name,ok:false,error:e.message.slice(0,430),body:(await page.locator('body').innerText()).slice(-500)});}
  };
  let fx;
  try {
   await check('setup independent save and test-only equipment fixture',async()=>{
    await nav('party.html');await button('この6人で冒険をはじめる').click();await page.waitForURL('**/game/index.html');
    fx=await page.evaluate(async k=>{
     const {loadGameData}=await import('/game/js/gamedata.js');
     const {makeGear,gearDef,canEquip}=await import('/game/js/character.js');
     const {dropRefreshPool}=await import('/game/js/drop-refresh.js');
     const {AFFIX_V2}=await import('/game/js/affix-rulebook-v2.js');
     const {RARITY_FIRST}=await import('/game/js/rarity-first.js');
     const d=await loadGameData(),s=JSON.parse(localStorage.getItem(k)),g=s.game;
     const defs=dropRefreshPool(d,1).flatMap(x=>x.defs).filter(x=>!x.unique);
     const target=defs.filter(x=>x.kind==='sword'&&x.id!==g.party[0].equip.weapon.id).find(x=>
       canEquip(d,g.party[0],'weapon',{id:x.id,enh:0}).ok);
     const other=defs.find(x=>x.id!==target?.id&&x.slot==='body');
     if(!target||!other)throw Error('no suitable master gear for the isolated transaction fixture');
     const sword=makeGear(g,target.id,{rarity:'rare',affixes:{STR:2,HP:8},affixOrigins:{STR:'common',HP:'common'},affixGeneration:AFFIX_V2,effectSchema:AFFIX_V2});
     Object.assign(sword,{dropRefresh:true,dropRarityGeneration:RARITY_FIRST});
     const salvage=makeGear(g,other.id,{rarity:'common'});
     g.gold=35000;g.storage.gear=[sword,salvage];
     Object.assign(g.storage.materials,{mana_star_1:12,enhancement_stone_star_1:12,enchant_powder:20});
     localStorage.setItem(k,JSON.stringify(s));
     return {sword:sword.uid,salvage:salvage.uid,salvageName:gearDef(d,salvage).name};
    },key);
   });
   if(!fx)continue;
   await check('paid strengthening',async()=>{
    await nav('index.html?facility=workshop');
    const before=await state();await button('強化する').click();const after=await state();
    assert.equal(stored(after,fx.sword).enh,(stored(before,fx.sword).enh??0)+1);
    assert(after.game.gold<before.game.gold);
    assert(after.game.storage.materials.enhancement_stone_star_1<before.game.storage.materials.enhancement_stone_star_1);
   });
   await check('paid enchantment',async()=>{
    await button('エンチャント').click();
    await page.getByText('① 全再付与',{exact:true}).click();
    const before=await state();await button('すべて再抽選する').click();const after=await state();
    assert(after.game.gold<before.game.gold);
    assert(after.game.storage.materials.enchant_powder<before.game.storage.materials.enchant_powder);
    assert.equal(stored(after,fx.sword).rarity,stored(before,fx.sword).rarity);
    assert.equal(stored(after,fx.sword).enh,stored(before,fx.sword).enh);
   });
   await check('dismantle gains materials',async()=>{
    await button('分解').click();
    const grid=page.getByRole('group',{name:'選択する一覧'});
    await grid.locator('button').filter({hasText:fx.salvageName}).first().click();
    const before=await state();
    page.once('dialog',d=>d.accept());await button(/^分解する（/).click();
    const after=await state();
    assert(!stored(after,fx.salvage));
    assert(after.game.storage.materials.enhancement_stone_star_1>before.game.storage.materials.enhancement_stone_star_1);
   });
   await check('return feather brew',async()=>{
    await nav('index.html?facility=items');await page.getByRole('tab',{name:'調合台',exact:true}).click();
    const region=page.getByRole('tabpanel');
    await region.locator('.brew-kind select').selectOption('support');
    await button(/^帰還の羽/,region).click();
    const before=await state();await button('調合する',region).click();const after=await state();
    assert.equal(after.game.items.return_feather,(before.game.items.return_feather??0)+1);
    assert.equal(after.game.gold,before.game.gold-10000);
    assert.equal(after.game.storage.materials.mana_star_1,before.game.storage.materials.mana_star_1-5);
   });
   await check('compare and equip test-only weapon',async()=>{
    await nav('party.html');await button(/^アルス.*戦士/).click();await button('装備').click();
    await page.getByRole('button',{name:/^武器/}).first().click();
    await page.locator('[data-gear-uid="'+fx.sword+'"]').click();
    await button('この装備に替える').click();
    assert.equal((await state()).game.party[0].equip.weapon.uid,fx.sword);
   });
   await check('paid job unlock and first transfer',async()=>{
    await nav('index.html?facility=temple');await button('ジョブ解放').click();
    const before=await state();
    await button(/^解放する（3,000 G）$/).click();
    const unlocked=await state(), job=unlocked.game.unlockedJobs.find(x=>!before.game.unlockedJobs.includes(x));
    assert.ok(job);assert.equal(unlocked.game.gold,before.game.gold-3000);
    const name=await page.evaluate(async id=>(await(await import('/game/js/gamedata.js')).loadGameData()).jobsById.get(id).name,job);
    await button('ジョブチェンジ').click();await button(name).click();
    page.once('dialog',d=>d.accept());await button(/^このジョブに転職する/).click();
    const after=await state();assert.equal(after.game.party[0].job,job);assert.equal(after.game.gold,unlocked.game.gold-500);
    fx.job=job;fx.jobName=name;
   });
   await check('learn, unequip and equip a skill',async()=>{
    await nav('party.html');await button(new RegExp('^アルス.*'+fx.jobName)).click();
    const before=await state();await button(/^覚える（AP 10）$/).click();
    const learned=await state(),m=learned.game.party[0],id=m.learned.find(x=>!before.game.party[0].learned.includes(x));
    assert(id);assert.equal(m.ap,before.game.party[0].ap-10);
    await button('セット').click();await page.locator('[data-item="'+id+'"]').click();
    const remove=button('取り外す');
    if(await remove.isVisible())await remove.click();
    await button('装着する').click();
    assert((await state()).game.party[0].loadout.actions.includes(id));
    await page.reload();assert((await state()).game.party[0].loadout.actions.includes(id));
   });
   await check('actual wipe settlement and fresh retry in an isolated save',async()=>{
    await nav('dungeon.html');await button('出発する').click();await button('攻撃').waitFor();
    const expected=await page.evaluate(async k=>{
     const s=JSON.parse(localStorage.getItem(k)), g=s.game, r=s.run, b=r.battle;
     const d=await(await import('/game/js/gamedata.js')).loadGameData();
     const {makeGear}=await import('/game/js/character.js');
     const gear=makeGear(g,g.party[0].equip.weapon.id,{rarity:'common'});
     r.backpack.gear.push(gear);r.backpack.materials.mana_star_1=4;r.earned.gold=100;
     g.gold+=100;
     g.party.forEach((m,i)=>m.hp=i===0?1:0);
     const e=b.enemies[0];
     Object.assign(e,{skillProfile:undefined,tactics:undefined,sureHit:true,str:3000,mag:3000,magicRate:0});
     b.turn=null;b.pending=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
     localStorage.setItem(k,JSON.stringify(s));
     return {gear:gear.uid,gold:r.snapshot.gold,material:(r.snapshot.storage.materials.mana_star_1??0)+2};
    },key);
    await page.reload();
    await page.waitForFunction(k=>!JSON.parse(localStorage.getItem(k)).run, key);
    const dead=await state();assert.equal(dead.game.gold,expected.gold);
    assert.equal(dead.game.storage.materials.mana_star_1,expected.material);
    assert(!stored(dead,expected.gear));assert(dead.game.party.every(m=>m.hp>0));
    await nav('dungeon.html');await button('出発する').click();await button('攻撃').waitFor();
    assert((await state()).run.battle);
    await page.reload();await button('攻撃').waitFor();
   });
  } finally{await browser.close();}
 }
 console.log(JSON.stringify(out,null,2));
 if(out.some(x=>x.errors.length||x.checks.some(y=>!y.ok)))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
