import test from 'node:test';
import assert from 'node:assert/strict';
import {alchemyCatalog,alchemyGrade,putAlchemyEffect,alchemyEffect,tickAlchemyEffects,stochasticExtra,rewardForAlchemyRun,selectAlchemyExpedition,applyAlchemyExpedition,monsterLurePatternWeight} from '../js/alchemy-v2.js';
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
