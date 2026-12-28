import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MemoryStorage } from './helpers.js';
import { loadData } from '../../sim/balance.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { conversionPreview, convertMaterials, essenceStage, essenceWeight } from '../js/essences.js';
import { essenceExchangeLimit, exchangeEssences } from '../verification/legacy-town/essence-exchange.js';
import { parseMaterialNeed } from '../verification/legacy-town/material-needs.js';
import { canCraft, craft, brew, enchant } from '../verification/legacy-adventure-v3/workshop.js';
import { makeGear } from '../js/character.js';
import { rollCommon } from '../js/enchantment-roll.js';
import { createBattle, makeEnemy, setPending, resolvePending } from '../js/battle.js';
import { materialsForEnemy } from '../js/loot.js';
import { GameSession } from '../js/save.js';
const data=loadData({adventureV4:false, rules:'legacy', worldLayout:'map5'});
const fresh=()=>{const g=createNewGame(data,defaultPartySpecs(data));g.storage.materials={};g.gold=1e7;return g;};

test('土と風はボス前の通年経路で集まり、序盤専用レシピの鍵は13地点に存在する',()=>{
 const routes=JSON.parse(readFileSync(new URL('../../data/legacy/world_routes.json',import.meta.url),'utf8'));
 for(const [key,materialId,target] of [['B','m01_001_mat','earth'],['F','mud_slime_mat','earth'],['F','wisp_dragonfly_mat','wind']]){
  const node=routes.nodes.find(n=>n.key===key),m=data.materials.get(materialId),monster=data.monsters.get(m.sourceMonster);
  assert.ok(node.pool.includes(monster.id));assert.equal(monster.season,'all');assert.ok(node.weights[monster.id]>0);
  assert.equal(data.essences.conversions[materialId],`essence_${target}_1`);
 }
 const active=new Set(routes.nodes.flatMap(n=>[...n.pool,n.bossId]));
 for(const r of data.recipes.filter(r=>Number(r.workshop_rank)<=3&&r.slot!=='shield'&&!['cr2_nox_requiem_staff','cr3_sylvan_guard_armor','cr_map3_coral_armguard'].includes(r.id)))for(const part of r.materials.split('|')){
  const id=part.split(':')[0],m=data.materials.get(id);
  assert.ok(m,`${r.id}: ${id}`);
  if(m.kind!=='essence')assert.ok(active.has(m.sourceMonster),`${r.id}: ${id}`);
 }
});

test('60種・属性優先・主種族の固定対応を持ち、通常素材だけを変換する',()=>{
 assert.equal(data.essenceDefs.size,60);
 for(const m of data.materials.values()){
  const target=data.essences.conversions[m.id];
  if(m.kind!=='common'){assert.equal(target,undefined);continue;}
  const e=data.materials.get(target);assert.ok(e,m.id);
  assert.equal(e.essenceStage,essenceStage(m.rank));
  if(m.element && m.element!=='none')assert.equal(e.element,m.element,m.id);
  else {const source=data.monsters.get(m.sourceMonster);assert.ok(source,m.id);assert.ok(e.types.includes(source.types[0]),m.id);}
 }
});
test('基礎対策の炎・氷・雷・光・闇はMAP1の通年通常敵を倒して変換できる',()=>{
 const sources=[
  ['08','map1_malgin','fire'],['01','map1_lepus','ice'],['01','map1_carabus','thunder'],
  ['03','map1_phalena','light'],['08','map1_rascal','dark'],
 ];
 for(const [key,id,family] of sources){
  const node=data.worldRoutes.nodes.find(n=>n.key===key);
  assert.ok(node.sections.some(s=>s.formation?.patterns.some(p=>
   p.weight>0&&s.formation.counts[p.count]>0&&p.enemies.includes(id))),id);
  const m=data.monsters.get(id);
  assert.equal(m.season,'all',id);
  assert.equal(m.role,'normal',id);
  const enemy=makeEnemy(data,id,{dungeonId:node.id});
  assert.ok(materialsForEnemy(data,node.id,enemy,()=>0).some(row=>row.id===m.materialCommon),id);
  const g=fresh(), target=`essence_${family}_1`;
  g.storage.materials={[m.materialCommon]:5};
  convertMaterials(data,g,{essenceId:target,count:1});
  assert.deepEqual(g.storage.materials,{[target]:1},id);
 }
});
test('異なる素材を合算し、段階は混ぜず、端数・レア・季節限定レア・ボスを残す',()=>{
 const g=fresh();
 const pairs=Object.entries(data.essences.conversions).filter(([,id])=>id==='essence_beast_dragon_1').slice(0,2).map(([id])=>id);
 const upper=Object.entries(data.essences.conversions).find(([,id])=>id==='essence_beast_dragon_2')[0];
 g.storage.materials={[pairs[0]]:2,[pairs[1]]:4,[upper]:4};
 for(const kind of ['rare','season_rare','boss']){const m=[...data.materials.values()].find(m=>m.kind===kind);if(m)g.storage.materials[m.id]=10;}
 const before=structuredClone(g.storage.materials),gold=g.gold;
 convertMaterials(data,g);
 assert.equal(g.storage.materials.essence_beast_dragon_1,1);
 assert.equal(pairs.reduce((n,id)=>n+(g.storage.materials[id]??0),0),1);
 assert.equal(g.storage.materials[upper],4);assert.equal(g.gold,gold);
 for(const [id,n] of Object.entries(before))if(!pairs.includes(id))assert.equal(g.storage.materials[id],n);
 assert.throws(()=>convertMaterials(data,g));
});
test('旧昇格素材も全量が変換対象となり、昇格用の取り置きをしない',()=>{
 const g=fresh();g.rank='E+';g.storage.materials={fort_bandit_mat:10};
 g.quests=[{type:'gather',rank:2,count:3,materialIds:['fort_bandit_mat']}];
 const p=conversionPreview(data,g)[0];assert.equal(p.reserved,0);assert.equal(p.output,2);
 convertMaterials(data,g);assert.equal(g.storage.materials.fort_bandit_mat,undefined);
});
test('不正な個数・不足時は在庫を変更しない',()=>{
 const g=fresh();g.storage.materials={slime_mat:4};
 const old=structuredClone(g);
 for(const count of [0,-1,1.5,NaN,Infinity,3])assert.throws(()=>convertMaterials(data,g,{essenceId:'essence_life_1',count}));
 assert.deepEqual(g,old);
});
test('エッセンス交換は同じ段階の別種に2対1で行い、在庫のみを更新して保存する', () => {
  const g = fresh();
  const sourceId = 'essence_life_2', targetId = 'essence_beast_dragon_2';
  g.storage.materials = { [sourceId]: 5, essence_life_1: 7, slime_mat: 4 };
  const storage = new MemoryStorage(), session = new GameSession({ storage });
  session.startNew(g);
  assert.equal(essenceExchangeLimit(data, session.game, sourceId), 2);
  session.transactTown(game => exchangeEssences(data, game, { sourceId, targetId, count: 2 }));
  const restored = new GameSession({ storage }).game;
  assert.deepEqual(restored.storage.materials, { [sourceId]: 1, [targetId]: 2, essence_life_1: 7, slime_mat: 4 });
  assert.equal(restored.gold, g.gold);
  assert.equal(essenceExchangeLimit(data, restored, sourceId), 0);

  exchangeEssences(data, restored, { sourceId: 'essence_life_1', targetId: 'essence_spirit_1', count: 1 });
  exchangeEssences(data, restored, { sourceId: 'essence_life_1', targetId: 'essence_spirit_1', count: 2 });
  assert.equal(restored.storage.materials.essence_spirit_1, 3);
  exchangeEssences(data, restored, { sourceId: targetId, targetId: sourceId, count: 1 });
  assert.equal(Object.hasOwn(restored.storage.materials, targetId), false);
  assert.equal(restored.storage.materials[sourceId], 2);
});
test('エッセンス交換では在庫不足、不正な個数、同種・段階違い・通常素材を拒否する', () => {
  const g = fresh();
  const sourceId = 'essence_life_1', targetId = 'essence_spirit_1';
  g.storage.materials = { [sourceId]: 3, essence_spirit_2: 2, slime_mat: 10 };
  const before = structuredClone(g);
  for (const count of [0, -1, 1.5, Infinity, 2]) {
    assert.throws(() => exchangeEssences(data, g, { sourceId, targetId, count }));
  }
  for (const rejected of [sourceId, 'essence_spirit_2', 'slime_mat', 'unknown']) {
    assert.throws(() => exchangeEssences(data, g, { sourceId, targetId: rejected, count: 1 }));
  }
  assert.throws(() => exchangeEssences(data, g, { sourceId: 'slime_mat', targetId, count: 1 }));
  assert.deepEqual(g, before);
});
test('既存素材はロードで変換せず、変換後も保存・再ロードで同じ在庫になる',()=>{
 const g=fresh();g.storage.materials={slime_mat:7,goblin_rare:3};
 const storage=new MemoryStorage(),s=new GameSession({storage});s.startNew(g);s.save();
 let restored=new GameSession({storage});assert.deepEqual(restored.game.storage.materials,g.storage.materials);
 convertMaterials(data,restored.game);restored.save();
 assert.deepEqual(new GameSession({storage}).game.storage.materials,{slime_mat:2,goblin_rare:3,essence_life_1:1});
});
test('汎用製作は種類不問・段階一致、調合は指定系統を消費する',()=>{
 const g=fresh(),def=data.equipment.get('sword_t1');
 g.storage.materials={slime_mat:100,essence_life_2:2};assert.equal(canCraft(data,g,def),false);
 g.storage.materials.essence_life_1=1;assert.equal(canCraft(data,g,def),true);craft(data,g,def);
 assert.equal(g.storage.materials.essence_life_1??0,0);assert.equal(g.storage.materials.slime_mat,100);
 g.storage.materials.essence_beast_dragon_1=1;
 brew(data,g,data.alchemyRecipes.find(r=>r.id==='rc_buff_str_1'));
 assert.equal(g.items.buff_str_1,2);assert.equal(g.storage.materials.essence_beast_dragon_1??0,0);
});
test('まとめ調合は通常2回と同じ素材・安い金額で2回分以上作れ、上位レア条件も維持する',()=>{
 for(const r of data.alchemyRecipes.filter(r=>r.id.includes('batch'))){
  const base=data.alchemyRecipes.find(b=>b.result===r.result&&!b.id.includes('batch'));
  assert.ok(Number(r.qty)>=Number(base.qty)*2,r.id);assert.ok(Number(r.gold)<Number(base.gold)*2,r.id);
  const a=parseMaterialNeed(data,r.materials),b=parseMaterialNeed(data,base.materials);
  assert.equal(a.length,b.length);
  a.forEach((n,i)=>{assert.equal(n.count,b[i].count*2);assert.deepEqual({...n,count:0},{...b[i],count:0});});
  assert.ok(Number(r.workshop_rank)>=Number(base.workshop_rank));
 }
});
test('エッセンスの段階差は重みだけに反映し、粉は毎回必要',()=>{
 const g=fresh(),def=data.equipment.get('sword_t1'),e=data.materials.get('essence_fire_1');
 assert.deepEqual([1,4,7,10].map(star=>essenceWeight(data,{star},e)),[4,3,2,1.5]);
 assert.equal(essenceWeight(data,{star:1},data.materials.get('essence_fire_4')),4);
 const gear=makeGear(g,def.id);g.storage.gear.push(gear);g.storage.materials[e.id]=2;
 const old=structuredClone(g);assert.throws(()=>enchant(data,g,gear,e.id));assert.deepEqual(g,old);
 g.storage.materials.enchant_powder=4;enchant(data,g,gear,e.id,()=>.5);
 assert.equal(g.storage.materials[e.id],1);assert.equal(g.storage.materials.enchant_powder??0,0);
 // Two equally weighted effects: boosting STR by four gives 80%, by 1.5 gives 60%.
 const tiny={...data,affixes:[{slot:'weapon',stat:'STR',min:10,max:20,weight:1},{slot:'weapon',stat:'MAG',min:10,max:20,weight:1}],enchantOverrides:[]};
 function draw(weight,r){let i=0;return rollCommon(tiny,def,'common',1,()=>i++===0?r:.5,{preferred:['STR'],preferenceWeight:weight,weightedOnly:true});}
 assert.ok('STR' in draw(4,.7));assert.ok('MAG' in draw(1.5,.7));
 assert.deepEqual(draw(4,.1),draw(1.5,.1));
});
test('生命の薬は一時的に受けるHP回復を20%増やす',()=>{
 function heal(tonic){const g=fresh();g.party[0].lv=40;g.party[0].hp=1;g.items.potion=1;g.items.life_tonic=1;
  const b=createBattle(data,g,{enemies:[makeEnemy(data,'slime')],seed:1});
  const use=itemId=>{b.turn={side:'ally',i:0};setPending(b,{type:'item',itemId,target:0},{});resolvePending(data,g,b,true);};
  if(tonic)use('life_tonic');g.party[0].hp=1;use('potion');return g.party[0].hp-1;}
 assert.equal(heal(true),Math.round(heal(false)*1.2));
});
