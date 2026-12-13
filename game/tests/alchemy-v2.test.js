import test from 'node:test';
import assert from 'node:assert/strict';
import {alchemyCatalog,alchemyGrade,putAlchemyEffect,alchemyEffect,tickAlchemyEffects,stochasticExtra,rewardForAlchemyRun,selectAlchemyExpedition,applyAlchemyExpedition,monsterLurePatternWeight,installAlchemyV2} from '../js/alchemy-v2.js';
test('新調合マスター：全651件、公開候補456件、重複なし、同★素材・新等級',()=>{
 for(const [max,expected] of [[10,651],[7,456]]){
  const {items,recipes}=alchemyCatalog(max);
  assert.equal(items.length,expected);assert.equal(recipes.length,expected);
  assert.equal(new Set(items.map(i=>i.id)).size,expected);
  assert.equal(new Set(recipes.map(i=>i.result)).size,expected);
  const by=new Map(items.map(i=>[i.id,i]));
  for(const r of recipes){
   const i=by.get(r.result);assert.ok(i);
   assert.match(r.materials,new RegExp('^mana_star_'+i.alchemyV2.star+':'));
   if(r.materials.includes('essence'))assert.match(r.materials,new RegExp('_'+alchemyGrade(i.alchemyV2.star)+':1$'));
   assert.ok(Number(r.qty)>0);assert.ok(r.gold>=0);
  }
 }
 const {items,recipes}=alchemyCatalog();
 assert.equal(items.find(i=>i.id==='attack_aoe_fire_7').value,800);
 assert.equal(items.find(i=>i.id==='reward_mana_1').value,50);
 assert.equal(recipes.find(r=>r.result==='search_precise_6').materials,'mana_star_6:5|essence_v2_any_3:1');
 assert.equal(recipes.find(r=>r.result==='buff_mnd_7').gold,3500);
 assert.equal(items.filter(i=>i.effect==='resist_elem_all').length,120);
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
 assert.equal(canBrew(data,game,r),true);brew(data,game,r);
 assert.equal(game.items.search_precise_1,1);assert.equal(game.storage.materials.mana_star_1,5);
 const feather=data.alchemyRecipes.find(r=>r.result==='return_feather');
 assert.equal(canBrew(data,game,feather),true);brew(data,game,feather);
 assert.equal(game.items.return_feather,11);assert.equal(game.gold,10000);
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
