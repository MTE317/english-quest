import test from 'node:test';
import assert from 'node:assert/strict';
import {alchemyCatalog,alchemyApplies,alchemyGuardTargets,alchemyCategory,putAlchemyEffect,alchemyEffect,tickAlchemyEffects,stochasticExtra,rewardForAlchemyRun,selectAlchemyExpedition,applyAlchemyExpedition,monsterLurePatternWeight} from '../js/alchemy-v2.js';
import {brewMaterials,brew,canBrew} from '../js/workshop.js';
import {dropIncenseWeight} from '../js/drop-refresh-incense.js';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage,seededRng} from './helpers.js';
import {makeEnemy} from '../js/battle.js';
import {rollBattleLoot,materialsForEnemy} from '../js/loot.js';
import {roundGold} from '../js/gold.js';
const data=await loadLiveData();
const recipe=id=>data.alchemyRecipes.find(r=>r.result===id);
const fixture=()=>createNewGame(data,defaultPartySpecs(data));

test('公開調合は10系統40種類のみ、同帯素材・合意済み価格・効果・上限',()=>{
 const {items,recipes}=alchemyCatalog();
 assert.equal(items.length,40);assert.equal(recipes.length,40);
 assert.equal(data.alchemyRecipes.length,40);
 assert.equal(new Set(items.map(i=>i.id)).size,40);
 assert.equal(new Set(items.map(i=>i.alchemyV2.family)).size,10);
 for(const r of recipes){
   assert.equal(r.qty,'1');
   assert.equal(data.items.get(r.result).price,0);
 }
 const costs={offense:[180,650,2200,10000],search:[250,900,2500,12000],search_precise:[450,1800,4500,22000],reward_essence:[150,500,1600,7500],reward_gold:[250,1000,2500,14000],bounty_lure:[100,500,1200,5000],element_guard:[150,400,1050,4500],status_guard:[200,500,1400,5500],reward_powder:[300,450,700,1000],monster_lure:[150,300,700,2000]};
 for(const [family,prices] of Object.entries(costs))prices.forEach((gold,index)=>{
   const id=family+'_g'+(index+1),item=data.items.get(id);
   assert.equal(recipe(id).gold,gold);
   assert.equal(alchemyApplies(item.alchemyV2,item.alchemyV2.minStar),true);
   assert.equal(alchemyApplies(item.alchemyV2,item.alchemyV2.maxStar+1),false);
   assert.equal(alchemyApplies(item.alchemyV2,item.alchemyV2.minStar-1),false);
 });
 assert.equal(recipe('search_precise_g3').materials,'mana_band_5_8:3|essence_band_3_4:1');
 assert.equal(recipe('reward_powder_g1').materials,'mana_band_1_2:2|enchant_powder:1');
 assert.equal(recipe('return_feather'),undefined);
 assert.equal(data.items.get('return_feather').price,5000);
 assert.equal(data.items.get('return_feather').source,'店');
 assert.equal(data.items.get('element_guard_g1').value,30);
 assert.equal(data.items.get('status_guard_g1').value,40);
 assert.equal(data.items.get('reward_powder_g1').value,100);
 for(let grade=1;grade<=4;grade++){
   const item=data.items.get('bounty_lure_g'+grade);
   assert.equal(item.value,70);
   assert.match(item.description,/＋70pt（上限80%）/);
 }
 assert.equal(alchemyGuardTargets(data,data.items.get('element_guard_g1')).length,12);
 assert.equal(alchemyGuardTargets(data,data.items.get('status_guard_g1')).length,4);
 assert.equal(alchemyGuardTargets(data,data.items.get('offense_g1')).length,3);
 assert.equal(recipe('offense_g3').materials,'mana_band_5_8:1|essence_band_3_4:1');
 assert.equal(alchemyCategory(data.items.get('element_guard_g1')),'combat');
 assert.equal(recipe('reward_gold_g4').gold,14000);
 assert.equal(data.items.has('potion'),true);assert.equal(data.items.has('healing_incense'),true);
 for(const id of data.items.keys())assert.doesNotMatch(id,/^(buff_|debuff_|attack_|eres_|sres_|resist_|reward_mana|reward_stone|drop_incense_)/);
});

test('帯内魔素を1:1で下級から合算、任意エッセンス消費・異帯拒否・内訳変化で取消',()=>{
 const g=fixture(),r=recipe('search_precise_g3');
 g.gold=10000;
 g.storage.materials={mana_star_4:30,mana_star_5:1,mana_star_6:1,mana_star_8:2,mana_star_9:10,
   essence_v2_fire_2:7,essence_v2_fire_4:1,essence_v2_fire_3:1};
 const quote=brewMaterials(data,g,r);
 assert.deepEqual(quote.payment,{mana_star_5:1,mana_star_6:1,mana_star_8:1,essence_v2_fire_3:1});
 g.storage.materials.mana_star_5=0;
 const before=structuredClone(g);
 assert.throws(()=>brew(data,g,r,quote.payment),/消費内容/);assert.deepEqual(g,before);
 g.storage.materials.mana_star_5=1;
 brew(data,g,r,quote.payment);
 assert.equal(g.gold,5500);assert.equal(g.items.search_precise_g3,1);
 assert.equal(g.storage.materials.mana_star_4,30);assert.equal(g.storage.materials.mana_star_9,10);
 assert.equal(canBrew(data,g,r),false);
 assert.equal(canBrew(data,g,recipe('element_guard_g3')),true);

});

test('全40レシピを公開素材から実際に調合できる',()=>{
 for(const r of data.alchemyRecipes){
   const g=fixture();g.gold=r.gold;
   g.storage.materials=Object.fromEntries([...data.materials].filter(([,m])=>m.kind==='mana'||m.essenceGradeVersion===2||m.id==='enchant_powder').map(([id])=>[id,5]));
   g.items={};
   assert(canBrew(data,g,r),r.id);
   const q=brewMaterials(data,g,r);
   brew(data,g,r,q.payment);
   assert.equal(g.gold,0,r.id);assert.equal(g.items[r.result],1);
   for(const [id,n] of Object.entries(q.payment))assert.equal(g.storage.materials[id]??0,5-n);
 }
});

test('報酬・遭遇枠は等級の両端で有効、対象外は出発前に拒否。精密探索は出発地点の武器条件に従う',()=>{
 const g={items:{search_precise_g1:1,monster_lure_g1:1}};
 assert.throws(()=>selectAlchemyExpedition(data,g,{rewardId:'search_precise_g1',searchTarget:{category:'weapon',kind:'sword'}},3),/効果/);
 assert.throws(()=>selectAlchemyExpedition(data,g,{rewardId:'search_precise_g1',searchTarget:{category:'weapon',kind:'gun'}},1),/探索対象/);
 const sel=selectAlchemyExpedition(data,g,{rewardId:'search_precise_g1',encounterId:'monster_lure_g1',searchTarget:{category:'weapon',kind:'sword'}},2);
 const run={};applyAlchemyExpedition(g,run,sel);
 assert.deepEqual(g.items,{});
 assert.equal(dropIncenseWeight(run,1,'weapon','sword'),10);
 assert.equal(dropIncenseWeight(run,2,'weapon','sword'),10);
 assert.equal(dropIncenseWeight(run,3,'weapon','sword'),1);
 assert.equal(dropIncenseWeight(run,2,'weapon','axe'),1);
 assert(alchemyApplies(run.alchemyEncounter,2));
 assert(!alchemyApplies(run.alchemyEncounter,12));
 assert.equal(rewardForAlchemyRun({alchemyReward:{star:3,key:'mana'}},3),'mana'); // 開始済み遠征
 assert.equal(rewardForAlchemyRun({alchemyReward:{star:3,key:'mana'}},4),null);
});

test('素材・ゴールド報酬は実際の戦闘ドロップに反映、粉は帯内で倍増、エッセンス+20pt',()=>{
 const g=fixture(),dg='map1_grassland',node=data.worldRoutes.nodes.find(n=>n.id===dg),id=node.sections[0].formation.patterns[0].enemies[0];
 const enemy=makeEnemy(data,id,{dungeonId:dg});
 const normal=rollBattleLoot(data,g,dg,1,[enemy],seededRng(19),{ruleSnapshot:{}});
 const boosted=(item,star=1)=>rollBattleLoot(data,g,dg,1,[enemy],seededRng(19),{ruleSnapshot:{alchemyReward:{...data.items.get(item).alchemyV2,value:data.items.get(item).value}}});
 const powder=x=>x.materials.find(m=>m.id==='enchant_powder').count;
 assert.equal(powder(boosted('reward_powder_g1')),powder(normal)*2);
 const both=rollBattleLoot(data,g,dg,1,[enemy],seededRng(19),{ruleSnapshot:{alchemySlots:{
  combat:{...data.items.get('reward_gold_g1').alchemyV2,value:30},
  combat2:{...data.items.get('reward_powder_g1').alchemyV2,value:100}
 }}});
 assert.equal(both.gold,roundGold(data,normal.gold*1.3));assert.equal(powder(both),powder(normal)*2);
 assert.equal(boosted('reward_gold_g1').gold,roundGold(data,normal.gold*1.3));
 assert.equal(boosted('reward_gold_g2').gold,normal.gold);
 const drops=materialsForEnemy(data,dg,enemy,()=>.4,0,{alchemyReward:data.items.get('reward_essence_g1').alchemyV2});
 assert(drops.some(d=>d.id.startsWith('essence_v2_')));
 assert(!materialsForEnemy(data,dg,enemy,()=>.4,0,{}).some(d=>d.id.startsWith('essence_v2_')));
 assert.equal(stochasticExtra(4,1,()=>{throw Error('整数は抽選しない')}),4);
});

test('魔物寄せは新地域の通常敵にも有効、未討伐・1～4討伐だけを優先',()=>{
 const d={monsters:new Map([['a',{season:'all'}],['b',{role:'normal',season:'all'}],['c',{role:'strong',season:'all'}]]),monsterMaterialDrops:{drops:new Map([['a',{role:'normal'}]])}};
 const g={catalog:{defeats:{b:2}}};
 assert.equal(monsterLurePatternWeight(d,g,{enemies:['a','b']}),5);
 assert.equal(monsterLurePatternWeight(d,g,{enemies:['b']}),3);
 assert.equal(monsterLurePatternWeight(d,g,{enemies:['c']}),1);
 g.catalog.defeats.b=5;assert.equal(monsterLurePatternWeight(d,g,{enemies:['b']}),1);
});

test('v5町セーブだけを一度精算：存続品は1:1、廃止品は旧調合費の個数割を返還',()=>{
 const g=fixture(),session=new GameSession({storage:new MemoryStorage()});
 Object.assign(g.items,{search_1:3,search_2:8,eres_fire_4:2,monster_lure_9:1,buff_str_1:2,attack_single_fire_1:3,reward_mana_1:1});
 const initial=g.gold;
 session.startNew(g);normalizeSessionGame(data,session);
 assert.equal(session.game.items.search_g1,11);
 assert.equal(session.game.items.element_guard_g2,2);
 assert.equal(session.game.items.monster_lure_g4,1);
 assert.equal(session.game.items.buff_str_1,undefined);
 assert.equal(session.game.gold,initial+1500);
 normalizeSessionGame(data,session);assert.equal(session.game.gold,initial+1500);
});

test('適用済み旧効果の残り戦闘は維持（比較・進行中v5用）',()=>{
 const unit={};putAlchemyEffect(unit,'str',.4,4,true);
 tickAlchemyEffects(unit);assert.equal(unit.alchemyEffects.str.turns,4);
 tickAlchemyEffects(unit);putAlchemyEffect(unit,'str',.2,4);
 assert.equal(alchemyEffect(unit,'str'),.4);assert.equal(unit.alchemyEffects.str.turns,3);
 for(let i=0;i<3;i++)tickAlchemyEffects(unit);assert.equal(alchemyEffect(unit,'str'),0);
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

test('現行v5の共通香は到達済みの最高★帯に1:1で統合・羽の在庫とGは維持',()=>{
 const game=fixture(),session=new GameSession({storage:new MemoryStorage()});
 const node=data.worldRoutes.nodes.find(n=>n.rank===8);
 game.worldJourney.visited.push(node.key);
 Object.assign(game.items,{element_guard:4,status_guard:3,reward_powder:2,monster_lure:1,return_feather:11});
 const gold=game.gold;
 session.startNew(game);normalizeSessionGame(data,session);
 for(const [family,count] of Object.entries({element_guard:4,status_guard:3,reward_powder:2,monster_lure:1})){
  assert.equal(session.game.items[family],undefined);
  assert.equal(session.game.items[family+'_g3'],count);
 }
 assert.equal(session.game.items.return_feather,11);assert.equal(session.game.gold,gold);
 normalizeSessionGame(data,session);assert.equal(session.game.items.element_guard_g3,4);
});
test('新4系統は同★帯の素材のみ、他帯から代用しない',()=>{
 const g=fixture();g.gold=1e6;
 g.storage.materials={mana_star_4:30,mana_star_9:30,essence_v2_fire_2:30,essence_v2_ice_5:30,enchant_powder:10};
 for(const family of ['element_guard','status_guard','reward_powder','monster_lure'])assert.equal(canBrew(data,g,recipe(family+'_g3')),false);
 g.storage.materials.mana_star_6=5;g.storage.materials.essence_v2_water_4=2;
 const guard=recipe('element_guard_g3');
 assert.deepEqual(brewMaterials(data,g,guard).payment,{mana_star_6:1,essence_v2_water_4:1});
 assert.equal(canBrew(data,g,guard),true);
 const powder=recipe('reward_powder_g3');assert.deepEqual(brewMaterials(data,g,powder).payment,{mana_star_6:2,enchant_powder:1});
});

test('旧帰還の羽レシピや改変した見積りでは公開調合を実行できない',()=>{
 const g=fixture();g.gold=100000;g.storage.materials={mana_star_1:10};
 const old={id:'rc_return_feather',result:'return_feather',qty:'1',materials:'mana_star_1:2',gold:600};
 const before=structuredClone(g);
 assert.equal(canBrew(data,g,old),false);assert.throws(()=>brew(data,g,old),/レシピ/);assert.deepEqual(g,before);
 const altered={...recipe('search_g1'),gold:0};
 brew(data,g,altered);assert.equal(g.gold,100000-250);
});
test('全40品の出発判定は対象★帯のみ。開始済み共通効果は保存した範囲を維持',async()=>{
 const {selectSharedIncense,incenseBuffs}=await import('../js/dungeon.js');
 for(const r of data.alchemyRecipes){
  const item=data.items.get(r.result),info=item.alchemyV2,g={items:{[item.id]:1}};
  const target=info.slot==='combat'?alchemyGuardTargets(data,item)[0][0]:item.effect==='alchemy_search'
   ?{category:'armor',kind:info.family==='search_precise'?'heavy':null}:undefined;
  for(const star of [info.minStar,info.maxStar])assert.doesNotThrow(()=>selectSharedIncense(data,g,{rank:star},{combat:{id:item.id,target}}));
  for(const star of [info.minStar-1,info.maxStar+1])assert.throws(()=>selectSharedIncense(data,g,{rank:star},{combat:{id:item.id,target}}),/★帯/);
 }
 const old={incense:{combat:{itemId:'element_guard',key:'eres:fire',value:.3,battles:2,minStar:1,maxStar:12}}};
 assert.deepEqual(incenseBuffs(old,12),{'eres:fire':[.3,9999]});
});
