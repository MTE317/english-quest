import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {worldBattleGoldBudget,worldEnemyGold,worldReferenceGold,worldBountyPrize} from '../js/world-economy.js';
import {goldForEnemy,rollBattleLoot} from '../js/loot.js';
import {roundGold,roundEquipmentGold} from '../js/gold.js';
import {makeWorldBountyOffer} from '../js/encounter.js';
import {activeRewardProfile} from '../js/monster-rewards.js';
import {enchantCost} from '../js/enchantment-roll.js';
import {enchantPowderCost} from '../js/workshop-materials.js';
import {makeEnemy} from '../js/battle.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeGear} from '../js/character.js';
import {enhanceQuote} from '../js/workshop.js';
import {stackSellPrice,sellStack} from '../js/shop-selling.js';
import {recordStudy,drawStudyReward,studyStoneWeights} from '../js/study-journal.js';
import {readJson,seededRng} from './helpers.js';
import {habitatPrice} from '../js/guild-habitat.js';
import {habitatCompletionMultiplier} from '../js/guild-habitat-rewards.js';
const data=await loadLiveData(),cfg=data.balance.world_economy;
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
test('全123地点・12★の公開報酬はテンプレートから独立、敵役割と頭数で増加し希少種はGに含めない',()=>{
 assert.equal(data.worldEconomyVersion,1);assert.equal(data.worldRoutes.nodes.length,123);
 for(let s=1;s<=12;s++){
  assert.equal(worldReferenceGold(data,s),cfg.referenceGoldByStar[s-1]);
  if(s>1)assert(worldReferenceGold(data,s)>worldReferenceGold(data,s-1));
  const sites=data.worldRoutes.nodes.filter(n=>n.rank===s);
  for(const n of sites){
   const node=data.dungeons.get(n.id),drop=data.dropTables.get(n.id);
   const enemy={monsterId:'test',boss:false},normal=[enemy,enemy],strong=[enemy,{...enemy,boss:true}];
   const single=worldBattleGoldBudget(data,s,[enemy]);
   assert(worldBattleGoldBudget(data,s,normal)>single);
   assert(worldBattleGoldBudget(data,s,strong)>worldBattleGoldBudget(data,s,normal));
   assert.equal(worldBattleGoldBudget(data,s,[...strong,{rare:{id:'rare'},boss:true}]),worldBattleGoldBudget(data,s,strong));
   assert.equal(worldBattleGoldBudget(data,s,[{rare:{id:'rare'}}]),0);
   const sum=strong.reduce((a,e)=>a+worldEnemyGold(data,s,e,strong),0);
   assert(Math.abs(sum-worldBattleGoldBudget(data,s,strong))<1e-8);
   const quote=goldForEnemy(data,n.id,enemy,()=>.5,null,normal);
   const copy={...data,dungeons:new Map(data.dungeons),dropTables:new Map(data.dropTables),economy:new Map(data.economy)};
   copy.dungeons.set(n.id,{...node,incomeMul:999});copy.dropTables.set(n.id,{...drop,goldShare:999,bossGoldMul:999});
   copy.economy.set(s,{...data.economy.get(s),run_income:123});
   assert.equal(goldForEnemy(copy,n.id,enemy,()=>.5,[],normal),quote);
  }
 }
});
test('現行の戦闘精算に新報酬、財宝香は1.3倍のみ適用する',()=>{
 const n=data.worldRoutes.nodes[0],pat=n.sections[0].formation.patterns[0];
 const enemies=pat.enemies.map(id=>makeEnemy(data,id,{dungeonId:n.id}));
 const g=fresh(),r=rollBattleLoot(data,g,n.id,1,enemies,()=>.5);
 assert.equal(r.gold,enemies.reduce((sum,e)=>sum+roundGold(data,worldEnemyGold(data,n.rank,e,enemies)),0));
 const boosted=rollBattleLoot(data,g,n.id,1,enemies,()=>.5,{ruleSnapshot:{alchemyReward:{...data.items.get('reward_gold_g1').alchemyV2,value:30}}});
 assert.equal(boosted.gold,roundGold(data,r.gold*1.3));
});
test('賞金首全配置で表示賞金と確定固定賞金が一致し、同一IDの値は一致する',()=>{
 let placements=0;const seen=new Map();
 for(const node of data.worldRoutes.nodes)for(const b of node.bounties){
  placements++;
  assert.equal(b.rewardGold,worldBountyPrize(data,b.rewardStar??node.rank));
  assert.equal(b.rewardGold,data.rewardProfiles[b.id].gold);
  if(seen.has(b.id))assert.equal(b.rewardGold,seen.get(b.id));
  seen.set(b.id,b.rewardGold);
  const row=data.dungeonFloors.find(r=>r.dungeonId===node.id&&r.floor===b.floors[0]);
  const offer=makeWorldBountyOffer(data,node.id,row,b,'all',()=>.4);
  assert.equal(activeRewardProfile(offer.enemies.find(e=>e.bounty)).gold,b.rewardGold);
 }
 assert.equal(placements,57);assert.equal(seen.size,45);
});
test('強化・再抽選の基準は全★で戦闘基準と一致し、強化素材は指定の10段階',()=>{
 const w=data.balance.equipment_economy;
 assert.deepEqual(w.workshopIncomeByStar,cfg.referenceGoldByStar);
 assert.deepEqual(w.starStones.costs,[2,2,3,3,4,5,6,7,8,10]);
 assert.deepEqual(w.manaMilestones,{'1':1,'3':1,'5':2,'7':4,'10':5});
 for(let s=1;s<=12;s++){
  const def=[...data.equipment.values()].find(x=>x.star===s&&x.slot==='weapon'&&!x.unique);
  const gear=makeGear(fresh(),def.id,{rarity:'common'});
  const q=enhanceQuote(data,fresh(),gear);
  assert.equal(q.price,roundEquipmentGold(worldReferenceGold(data,s)*.055));
  for(const [mode,ratio,powder] of [['reforge',.20,3],['full',.20,3],['single',.30,4],['value',.075,1]]){
   assert.equal(enchantCost(data,def,mode),roundEquipmentGold(worldReferenceGold(data,s)*ratio));
   assert.equal(enchantPowderCost(data,mode),powder);
  }
 }
});
test('全★の魔素、全系統5等級のエッセンスは旧収入を参照せず固定売価を使う',()=>{
 const g=fresh();
 for(const [id,mat] of data.materials){
  const price=mat.kind==='mana'?cfg.sale.manaByStar[mat.rank-1]:mat.essenceGradeVersion===2?cfg.sale.essenceByGrade[mat.essenceStage-1]:null;
  if(!price)continue;
  assert.equal(stackSellPrice(data,'material',id),price);
  g.storage.materials[id]=2;const before=g.gold;
  assert.equal(sellStack(data,g,'material',id,2),2*price);assert.equal(g.gold-before,2*price);
 }
});
test('学習ガチャ全★：同★70%、前★25%、前々★5%、上位★は出ない',()=>{
 const config=readJson('study_rewards.json');
 for(let star=1;star<=12;star++){
  const table=config.ranks['star'+star],weights=studyStoneWeights(data,table);
  assert.equal(weights.length,12);assert.equal(weights.reduce((a,b)=>a+b,0),100);
  assert.equal(weights[star-1],star===1?100:70);
  for(const [r,tier] of [[0,Math.max(1,star-2)],[.07,Math.max(1,star-1)],[.99999,star]]){
   const g=fresh();recordStudy(g,config,{date:'2026-12-26',category:config.categories[0],minutes:60},'2026-12-26',data);
   g.studyJournal.ticketRanks[0]='star'+star;
   const result=drawStudyReward(g,data,config,'stone',()=>r);
   assert.equal(result.id,'enhancement_stone_star_'+tier);
  }
 }
});
test('ギルド料金・完成倍率の計算は新戦闘収入とは独立',()=>{
 const without={...data,worldEconomyVersion:0,balance:{...data.balance,world_economy:undefined}};
 for(const n of data.worldRoutes.nodes){
  assert.equal(habitatPrice(data,n.id),habitatPrice(without,n.id));
  assert([3,4,5].includes(habitatCompletionMultiplier(n.rank)));
 }
 assert.equal(data.items.get('return_feather').price,5000);
});
