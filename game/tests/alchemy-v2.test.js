import test from 'node:test';
import assert from 'node:assert/strict';
import {alchemyCatalog,alchemyGrade,putAlchemyEffect,alchemyEffect,tickAlchemyEffects,stochasticExtra,rewardForAlchemyRun,selectAlchemyExpedition,applyAlchemyExpedition,monsterLurePatternWeight,installAlchemyV2} from '../js/alchemy-v2.js';
test('新調合マスター：全781件、過去の公開範囲を含む、重複なし、同★素材・新等級',()=>{
 for(const [max,expected] of [[12,781],[10,651],[7,456]]){
  const {items,recipes}=alchemyCatalog(max);
  assert.equal(items.length,expected);assert.equal(recipes.length,expected);
  assert.equal(new Set(items.map(i=>i.id)).size,expected);
  assert.equal(new Set(recipes.map(i=>i.result)).size,expected);
  const by=new Map(items.map(i=>[i.id,i]));
  for(const r of recipes){
   const i=by.get(r.result);assert.ok(i);
   assert.match(r.materials,new RegExp('^mana_star_'+i.alchemyV2.star+':'));
   if(r.materials.includes('essence'))assert.match(r.materials,new RegExp('_'+alchemyGrade(i.alchemyV2.star)+':1$'));
   assert.ok(Number(r.qty)>0);
   const combatPrices=[600,1200,2400,3600,6000,7500,10500,15000,21000,30000,40000,50000];
   const support=['alchemy_search','alchemy_reward','alchemy_encounter'].includes(i.effect);
   assert.equal(r.gold,i.id==='return_feather'?10000:combatPrices[i.alchemyV2.star-1]/(support?2:1),i.id);
  }
 }
 const {items,recipes}=alchemyCatalog();
 assert.equal(items.find(i=>i.id==='attack_aoe_fire_7').value,400);
 assert.equal(items.find(i=>i.id==='reward_mana_1').value,50);
 assert.equal(recipes.find(r=>r.result==='search_precise_6').materials,'mana_star_6:5|essence_v2_any_3:1');
 assert.equal(recipes.find(r=>r.result==='buff_mnd_7').gold,10500);
 assert.equal(items.filter(i=>i.effect==='resist_elem_all').length,144);
 assert.ok(items.filter(i=>i.effect==='resist_status_all').every(i=>i.value<100));
});
test('同一薬の重複・持続・下位薬での延長禁止',()=>{
 const unit={};putAlchemyEffect(unit,'str',.4,4,true);
 tickAlchemyEffects(unit);assert.equal(unit.alchemyEffects.str.turns,4);
 tickAlchemyEffects(unit);putAlchemyEffect(unit,'str',.2,4);
 assert.equal(alchemyEffect(unit,'str'),.4);assert.equal(unit.alchemyEffects.str.turns,3);
 putAlchemyEffect(unit,'str',.4,4);assert.equal(unit.alchemyEffects.str.turns,4);
 for(let i=0;i<4;i++)tickAlchemyEffects(unit);assert.equal(alchemyEffect(unit,'str'),0);
});
test('報酬端数の確率処理と対象★',()=>{
 assert.equal(stochasticExtra(1,.5,()=>.1),1);
 assert.equal(stochasticExtra(1,.5,()=>.8),0);
 assert.equal(stochasticExtra(4,.5,()=>{throw Error('整数は抽選しない')}),2);
 assert.equal(rewardForAlchemyRun({alchemyReward:{star:3,key:'mana'}},3),'mana');
 assert.equal(rewardForAlchemyRun({alchemyReward:{star:3,key:'mana'}},4),null);
});

test('探索香は使用時に対象を選び、報酬枠と遭遇枠に固定',()=>{
 const data={items:new Map(alchemyCatalog(7).items.map(i=>[i.id,i])),weaponTypes:new Map([['sword',{}]])};
 const game={items:{search_precise_3:1,monster_lure_3:1}};
 const selection=selectAlchemyExpedition(data,game,{rewardId:'search_precise_3',encounterId:'monster_lure_3',searchTarget:{category:'weapon',kind:'sword'}});
 const run={};applyAlchemyExpedition(game,run,selection);
 assert.equal(run.dropIncense.multiplier,10);assert.equal(run.alchemyEncounter.key,'monster');assert.deepEqual(game.items,{});
});
test('魔物寄せは通常敵だけの図鑑未完成を優先',()=>{
 const data={monsters:new Map([['a',{season:'all'}],['b',{season:'all'}],['c',{season:'spring'}]]),monsterMaterialDrops:{drops:new Map([['a',{role:'normal'}],['b',{role:'normal'}],['c',{role:'seasonal'}]])}};
 const game={catalog:{defeats:{b:2}}};
 assert.equal(monsterLurePatternWeight(data,game,{enemies:['a','b']}),5);
 assert.equal(monsterLurePatternWeight(data,game,{enemies:['b']}),3);
 assert.equal(monsterLurePatternWeight(data,game,{enemies:['c']}),1);
});

test('旧素材上書きの回避と調合実行・任意等級・帰還上限',async()=>{
 const {canBrew,brew}=await import('../js/workshop.js');
 const {effectiveAlchemyRecipe}=await import('../js/individual-equipment.js');
 const mats=new Map([['mana_star_1',{name:'魔素★1',rank:1,kind:'mana'}]]);
 for(const family of ['beast_dragon','spirit','machine','soul','wing_bug','humanoid_demon','life','fire','ice','wind','earth','thunder','water','light','dark']){
  const id='essence_v2_'+family+'_1';
  mats.set(id,{id,name:id,kind:'essence',essenceGradeVersion:2,essenceStage:1});
 }
 mats.set('essence_fire_1',{name:'旧炎',kind:'essence',essenceStage:1});
 const data={balance:{alchemy_v2:{enabled:true,maxStar:1},loot_refresh:{active:true,essenceRefresh:{enabled:true}}},materials:mats,items:new Map(),alchemyRecipes:[]};
 installAlchemyV2(data);
 const r=data.alchemyRecipes.find(r=>r.result==='search_precise_1');
 data.materialAlchemyRecipes[r.id]='mana_star_1:1';
 assert.equal(effectiveAlchemyRecipe(data,r),r);
 const game={items:{return_feather:10},gold:20000,storage:{materials:{mana_star_1:10,essence_fire_1:1}}};
 assert.equal(canBrew(data,game,r),false);
 game.storage.materials.essence_v2_fire_1=1;
 const poor={...structuredClone(game),gold:299};const beforePoor=structuredClone(poor);
 assert.equal(canBrew(data,poor,r),false);
 assert.throws(()=>brew(data,poor,r),/お金|ゴールド|不足/);
 assert.deepEqual(poor,beforePoor);
 assert.equal(canBrew(data,game,r),true);brew(data,game,r);
 assert.equal(game.gold,19700);
 assert.equal(game.items.search_precise_1,1);assert.equal(game.storage.materials.mana_star_1,5);
 const feather=data.alchemyRecipes.find(r=>r.result==='return_feather');
 assert.equal(canBrew(data,game,feather),true);brew(data,game,feather);
 assert.equal(game.items.return_feather,11);assert.equal(game.gold,9700);
});
test('混合交換：同等級3個を1個へ、異等級は拒否',async()=>{
 const {exchangeMixedEssences}=await import('../js/essence-exchange.js');
 const def=(id,grade)=>({id,name:id,essenceGradeVersion:2,essenceStage:grade});
 const data={balance:{loot_refresh:{active:true,essenceRefresh:{enabled:true}}},essenceDefs:new Map([['a',def('a',1)],['b',def('b',1)],['c',def('c',1)],['d',def('d',2)]])};
 const game={storage:{materials:{a:2,b:1,d:1}}};
 assert.throws(()=>exchangeMixedEssences(data,game,{sources:[{id:'a',count:2},{id:'d',count:1}],targetId:'c'}));
 assert.deepEqual(game.storage.materials,{a:2,b:1,d:1});
 exchangeMixedEssences(data,game,{sources:[{id:'a',count:2},{id:'b',count:1}],targetId:'c'});
 assert.deepEqual(game.storage.materials,{c:1,d:1});
});

test('分類・★ごとの一覧と探索対象・戦闘アイテムの分類',async()=>{
 const {alchemyCategory,alchemySearchTargets,battleItemCategory}=await import('../js/alchemy-v2.js');
 const {items}=alchemyCatalog(7);
 const count={};for(const item of items){const c=alchemyCategory(item);count[c]=(count[c]??0)+1;}
 assert.deepEqual(count,{buff:77,element:84,single:84,area:84,status:28,debuff:35,search:14,support:50});
 const data={weaponTypes:new Map([['sword',{name:'剣'}]])};
 assert.equal(alchemySearchTargets(data,false).length,5);
 assert.equal(alchemySearchTargets(data,true).length,8);
 assert.equal(battleItemCategory(items.find(x=>x.id==='attack_single_fire_1')),'attack');
 assert.equal(battleItemCategory(items.find(x=>x.id==='buff_mnd_1')),'buff');
});
test('公開相当の全MAPデータで調合・戦闘・遠征報酬・帰還を接続',async()=>{
 const {buildGameData}=await import('../js/gamedata.js');
 const {loadRaw}=await import('../verification/monster-materials-v2/supply.mjs');
 const {readJson,MemoryStorage}=await import('./helpers.js');
 const {createNewGame,defaultPartySpecs}=await import('../js/game-state.js');
 const {GameSession}=await import('../js/save.js');
 const {startRun,startNextBattle,afterBattle,chooseWorldBounty,returnToTown}=await import('../js/dungeon.js');
 const {brew}=await import('../js/workshop.js');
 const {setPending,resolvePending,targetKind,battleStats}=await import('../js/battle.js');
 const raw={...loadRaw({currentMap1:true}),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('recipe_unlocks.json')};
 raw.balance.loot_refresh.active=true;
 raw.balance.alchemy_v2={enabled:true,maxStar:7};
 const data=buildGameData(raw);
 assert.equal(data.alchemyRecipes.length,456);
 const game=createNewGame(data,defaultPartySpecs(data));
 assert.equal(game.items.return_feather,1);
 game.gold=100000;game.storage.materials.mana_star_1=20;
 game.storage.materials.essence_v2_beast_dragon_1=1;
 game.storage.materials.essence_v2_fire_1=1;
 for(const id of ['buff_str_1','attack_single_fire_1','reward_stone_1'])brew(data,game,data.alchemyRecipes.find(r=>r.result===id));
 assert.equal(game.gold,98500);
 const session=new GameSession({storage:new MemoryStorage()});session.startNew(game);
 startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:18005,quizState:{asked:0},alchemySelection:{rewardId:'reward_stone_1'}});
 assert.equal(session.run.alchemyReward.key,'stone');
 assert.equal(session.game.items.reward_stone_1,undefined);
 for(let n=0;n<3;n++){
  startNextBattle(data,session);
  if(session.run.state==='bounty_choice')chooseWorldBounty(data,session,'skip',session.run.bountyEncounter.instanceId);
  if(n===0){
   const b=session.run.battle,g=session.game;
   const before=battleStats(data,g,b,0).str;
   b.turn={side:'ally',i:0,bleedProcessed:true};
   setPending(b,{type:'item',itemId:'buff_str_1'},{});
   resolvePending(data,g,b,true);
   assert.ok(battleStats(data,g,b,0).str>before);
   assert.equal(b.allies[0].alchemyEffects.str.turns,4);
   assert.equal(targetKind(data,{type:'item',itemId:'attack_single_fire_1'}),'enemy');
   b.turn={side:'ally',i:0,bleedProcessed:true};
   const hp=b.enemies[0].hp;
   setPending(b,{type:'item',itemId:'attack_single_fire_1',target:0},{});
   resolvePending(data,g,b,true);
   assert.ok(b.enemies[0].hp<hp);
  }
  session.updateRun(run=>{run.battle.enemies.forEach(e=>e.hp=0);run.battle.result='win';});
  const result=afterBattle(data,session);
  if(n===2)assert.equal(result.loot.materials.find(m=>m.id==='enhancement_stone_star_1')?.count,1);
 }
 returnToTown(data,session);
 assert.equal(session.run,null);
 assert.ok(session.game.storage.materials.enhancement_stone_star_1>=1);
});

test('調合は下級魔素の合算をプレビューと決済で共有し、二重計上・内訳変更を防ぐ',async()=>{
  const {brew,brewMaterials,canBrew}=await import('../js/workshop.js');
  const materials=new Map([1,2,3,4].map(rank=>['mana_star_'+rank,{rank,kind:'mana',name:'魔素 ★'+rank}]));
  const {items,recipes}=alchemyCatalog(3);
  const data={materials,items:new Map(items.map(item=>[item.id,item]))};
  const recipe=recipes.find(r=>r.result==='attack_single_fire_3');
  const essence='essence_v2_fire_2';
  materials.set(essence,{name:'炎のエッセンスⅡ',kind:'essence'});
  const g={gold:100000,items:{},storage:{materials:{mana_star_1:7,mana_star_2:4,mana_star_3:3,mana_star_4:50,[essence]:1}}};
  const q=brewMaterials(data,g,recipe);
  assert.deepEqual(q.payment,{mana_star_1:5,mana_star_2:4,mana_star_3:2,[essence]:1});
  g.storage.materials.mana_star_1=4;
  const before=structuredClone(g);
  assert.ok(canBrew(data,g,recipe));
  assert.throws(()=>brew(data,g,recipe,q.payment),/消費内容/);
  assert.deepEqual(g,before);
  g.storage.materials.mana_star_1=7;
  brew(data,g,recipe,q.payment);
  assert.deepEqual(g.storage.materials,{mana_star_1:2,mana_star_3:1,mana_star_4:50});
  const mixed={...recipe,materials:'mana_star_3:1|mana_star_2:1'};
  g.storage.materials={mana_star_1:5,mana_star_2:4,mana_star_4:50};
  assert.equal(canBrew(data,g,mixed),false);
  const snapshot=structuredClone(g);
  assert.throws(()=>brew(data,g,mixed),/足りません/);
  assert.deepEqual(g,snapshot);
  g.storage.materials.mana_star_1=10;
  brew(data,g,mixed);
  assert.deepEqual(g.storage.materials,{mana_star_4:50});
});
