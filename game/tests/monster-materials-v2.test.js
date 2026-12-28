import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { loadRaw, measureSupply } from '../verification/monster-materials-v2/supply.mjs';
import { rollIntroGathering } from '../js/intro-crafting.js';
import { materialCandidates, monsterMaterialRows, rollMonsterMaterials } from '../js/monster-material-drops.js';
import { monsterLootSummary } from '../js/monster-rewards.js?v=comprehensive-audit-1';
import { rollBattleLoot, materialsForEnemy } from '../js/loot.js?v=individual-weapon-rules-1';
import { canCraft, craft, craftAccess, craftNeeds } from '../verification/legacy-adventure-v3/workshop.js?v=regional-craft-quality-1';
import { matchesNeed } from '../verification/legacy-town/material-needs.js';
import { startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown } from '../js/dungeon.js?v=return-rank-1';
import { stealableIds } from '../js/battle.js?v=battle-commands-1';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { isRecipeUnlocked } from '../js/recipe-unlocks.js';
import { GameSession } from '../js/save.js';
import { conversionPreview,convertMaterials } from '../js/essences.js?v=renown-only-1';
import { MemoryStorage,readJson,seededRng } from './helpers.js';

const raw=loadRaw();
const data=buildGameData({...raw,materialCraftRecipes:readJson('material_craft_recipes_v2.json'),
  recipeUnlocks:readJson('legacy/recipe_unlocks.json')});
const base=buildGameData({...raw,monsterMaterialDrops:null});
const newGame=()=>createNewGame(data,defaultPartySpecs(data));
const v2={monsterMaterialDropVersion:1};
const enemy=monsterId=>({monsterId});
const comparisons=measureSupply(data);
const obtainable=new Set(comparisons.flatMap(row=>[...Object.keys(row.supply),...Object.keys(row.bountySupply)]));
for (const id of data.introCrafting.sites.keys()) for (const material of rollIntroGathering(data,{introCraftingVersion:1},id,()=>0))
  obtainable.add(material.id);
const draws=(...list)=>()=>{ assert.ok(list.length,'more draws than expected');return list.shift(); };

test('公開662件に解放条件があり、刀・鞭のランク制限はない',()=>{
  const game=newGame();
  const rules=[...data.recipeUnlocks.requirements];
  assert.equal(rules.length,662);
  assert.equal(rules.filter(([,rule])=>rule.monster).length,373);
  assert.equal(rules.filter(([id])=>isRecipeUnlocked(data,game,id)).length,43);
  assert.equal(isRecipeUnlocked(data,game,'w5_sword_ward_ice'),false);
  assert.deepEqual(data.recipeUnlocks.requirements.get('u_oathblade'),{monster:'map1_castle_mordred'});
  assert.deepEqual(data.recipeUnlocks.requirements.get('sword_t14'),{star:7});
});

test('指定素材が手元にあっても未解放。勝利時の討伐はドロップなしでも解放し、次戦の全滅後も残る',()=>{
  const def=data.equipment.get('cr1_bow');
  const storage=new MemoryStorage(), session=new GameSession({storage});
  const game=newGame();
  game.gold=3000;
  game.storage.materials={nut_squirrel_mat:1,essence_beast_dragon_1:1};
  assert.equal(canCraft(data,game,def),false);
  const before=structuredClone(game);
  assert.throws(()=>craft(data,game,def,()=>{throw Error('抽選しない');}),/未解放/);
  assert.deepEqual(game,before);
  session.startNew(game);
  // エリート抽選廃止後、木の実リスが出て専用素材を落とさないシード。
  startRun(data,session,{dungeonId:'map1_grassland',seed:30});
  session.updateRun(run=>delete run.introCraftingVersion); // 更新前に開始済みの遠征と同じ、既知のドロップなしの種
  startNextBattle(data,session);
  const battle=session.run.battle;
  assert.ok(battle.enemies.some(e=>e.monsterId==='nut_squirrel'));
  assert.equal(isRecipeUnlocked(data,session.game,def.id),false);
  battle.enemies.forEach(e=>e.hp=0);
  battle.result='win';
  const {loot}=afterBattle(data,session);
  assert.ok(loot.materials.every(m=>m.id!=='nut_squirrel_mat'));
  assert.equal(isRecipeUnlocked(data,session.game,def.id),true);
  startNextBattle(data,session);
  session.game.party.forEach(m=>m.hp=0);
  session.run.battle.result='lose';
  assert.equal(afterBattle(data,session).wiped,true);
  const restored=new GameSession({storage}).game;
  assert.ok(restored.pendingRecipeUnlocks.includes(def.id));
  assert.equal(canCraft(data,restored,def),true);
  craft(data,restored,def,seededRng(901));
  assert.equal(restored.storage.materials.nut_squirrel_mat,undefined);
  assert.equal(isRecipeUnlocked(data,restored,def.id),true);
});

test('敗北戦の討伐を図鑑に残してもレシピは解放せず、旧セーブの討伐履歴だけ移行する',()=>{
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(newGame());
  startRun(data,session,{dungeonId:'map1_grassland',seed:2});
  startNextBattle(data,session);
  session.run.battle.enemies.find(e=>e.monsterId==='nut_squirrel').hp=0;
  session.game.party.forEach(m=>m.hp=0);
  session.run.battle.result='lose';
  assert.equal(afterBattle(data,session).wiped,true);
  const restored=new GameSession({storage}).game;
  assert.ok(!restored.pendingRecipeUnlocks?.includes('cr1_bow'));
  assert.ok(restored.pendingRecipeUnlocks?.includes('craft_resist_status_res_poison')); // こちらは訪問条件
  assert.equal(restored.catalog.defeats.nut_squirrel,1);
  normalizeGame(data,restored);
  assert.equal(isRecipeUnlocked(data,restored,'cr1_bow'),false);
  delete restored.catalog.recipeProgress;
  restored.worldJourney.visited=['19'];
  normalizeGame(data,restored);
  assert.deepEqual(restored.catalog.recipeProgress,{star:3,victories:['nut_squirrel']});
  assert.equal(isRecipeUnlocked(data,restored,'cr1_bow'),true);
  assert.equal(isRecipeUnlocked(data,restored,'sword_t6'),true);
});

test('ストーン到達では解放せず、公開地区への初入場で下位★も解放して保存する',()=>{
  const storage=new MemoryStorage(), session=new GameSession({storage});
  const game=newGame();
  game.worldJourney.stones.push('map_stone_5');
  game.worldJourney.seen.push('37');
  normalizeGame(data,game);
  assert.equal(isRecipeUnlocked(data,game,'sword_t10'),false);
  session.startNew(game);
  startRun(data,session,{dungeonId:'map5_transport',worldStoneId:'map_stone_5',seed:2});
  assert.equal(isRecipeUnlocked(data,session.game,'sword_t10'),true);
  assert.equal(isRecipeUnlocked(data,session.game,'sword_t6'),true);
  assert.equal(isRecipeUnlocked(data,session.game,'sword_t12'),false);
  assert.equal(isRecipeUnlocked(data,session.game,'u_oathblade'),false);
  const resumed=new GameSession({storage});
  assert.equal(isRecipeUnlocked(data,resumed.game,'sword_t10'),true);
  startNextBattle(data,resumed);
  resumed.game.party.forEach(m=>m.hp=0);
  resumed.run.battle.result='lose';
  assert.equal(afterBattle(data,resumed).wiped,true);
  const returned=new GameSession({storage}).game;
  assert.equal(isRecipeUnlocked(data,returned,'sword_t10'),true);
  assert.ok(returned.pendingRecipeUnlocks.includes('sword_t10'));
  assert.ok(returned.pendingRecipeUnlocks.includes('sword_t6'));
  assert.ok(!returned.pendingRecipeUnlocks.includes('sword_t12'));
});

test('通常帰還時に新規レシピをまとめて保存し、確認後の再討伐では通知しない', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({storage});
  const game = newGame();
  const recipeIds = [...data.recipeUnlocks.requirements.keys()];
  const initiallyUnlocked = new Set(recipeIds.filter(id => isRecipeUnlocked(data, game, id)));
  session.startNew(game);

  function clearGrassland(current) {
    startRun(data, current, {dungeonId: 'map1_grassland', seed: 2});
    while (current.run.state !== 'cleared') {
      startNextBattle(data, current);
      current.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
      current.run.battle.result = 'win';
      afterBattle(data, current);
      flushPendingLoot(data, current);
    }
  }

  clearGrassland(session);
  const resumed = new GameSession({storage});
  const added = recipeIds.filter(id => !initiallyUnlocked.has(id) && isRecipeUnlocked(data, resumed.game, id));
  assert.ok(added.length > 1);
  assert.equal(resumed.game.pendingRecipeUnlocks, undefined);
  returnToTown(data, resumed);
  const returned = new GameSession({storage});
  assert.deepEqual(returned.game.pendingRecipeUnlocks, added);
  returned.transactTown(state => { delete state.pendingRecipeUnlocks; });

  clearGrassland(returned);
  returnToTown(data, returned);
  assert.equal(new GameSession({storage}).game.pendingRecipeUnlocks, undefined);
});

test('236体、472固有素材、45地点・4季の実編成と一致',()=>{
  const config=data.monsterMaterialDrops;
  assert.equal(config.drops.size,236);
  assert.equal(config.materials.size,472);
  assert.equal(comparisons.length,180);
  assert.deepEqual(new Set(comparisons.flatMap(row=>[...Object.keys(row.foes),...Object.keys(row.bountyFoes)])),new Set(config.drops.keys()));
  for(const [id,row] of config.drops){
    assert.equal(monsterMaterialRows(data,id).length,5);
    assert.equal(data.materials.get(row.common).sourceMonster,id);
    assert.equal(data.materials.get(row.rare).rank,row.star);
    assert.deepEqual(monsterLootSummary(data,data.monsters.get(id)).materials,materialCandidates(data,id));
  }
});

test('5枠は独立。共通補正はエッセンスのみ、エリートはレアのみ。石は段階に応じて1種類',()=>{
  const id='slime';
  assert.deepEqual(rollMonsterMaterials(data,enemy(id),draws(.71,.9,.6,.29,.99,.5)),
    [{id:'essence_life_1',count:1},{id:'enhancement_stone_1',count:1}]);
  assert.deepEqual(rollMonsterMaterials(data,enemy(id),draws(.99,.99,.99,.99,.99),99),
    [{id:'essence_life_1',count:1}]);
  const eliteThreshold=.1*3;
  assert.ok(eliteThreshold>.1);
  assert.deepEqual(rollMonsterMaterials(data,{...enemy(id),eliteId:'elite'},draws(.99,(.1+eliteThreshold)/2,.99,.99,.99)),
    [{id:'slime_rare',count:1}]);
  const boss=[...data.monsterMaterialDrops.drops].find(([,m])=>m.role==='regionalBoss'&&m.star===3);
  assert.deepEqual(rollMonsterMaterials(data,enemy(boss[0]),draws(.9,.9,.99,.1,.29,0,.99)),[{id:'enhancement_stone_1',count:1}]);
  assert.deepEqual(rollMonsterMaterials(data,enemy(boss[0]),draws(.9,.9,.99,.1,.30,.999,.99)),[{id:'enhancement_stone_2',count:2}]);
});

test('全分類の確率は閾値未満、上限境界、各数量範囲に従う',()=>{
  const max=.99999;
  const samples=new Map();
  for(const [id,row] of data.monsterMaterialDrops.drops) if(!samples.has(row.role))samples.set(row.role,id);
  assert.equal(samples.size,7);
  for(const [role,id] of samples){
    const rows=monsterMaterialRows(data,id);
    const schedule=(success,Q)=>rows.flatMap(r=>[success ? r.chance-1e-6 : r.chance===1 ? max : r.chance,
      ...(success||r.chance===1?[...(r.slot==='stone'?[.95]:[]),...(r.min!==r.max?[Q]:[])]:[])]);
    const all=rollMonsterMaterials(data,enemy(id),draws(...schedule(true,max)));
    assert.deepEqual(all.map(r=>r.count),rows.map(r=>r.max),role);
    assert.equal(rollMonsterMaterials(data,enemy(id),draws(...schedule(false,0))).length,role==='strong'?1:0,role);
  }
});

test('全公開★1〜5のレシピを同じ素材で照合・実際に制作し、抽選枠と固定効果を確認する',()=>{
  let processed=0;
  for(const d of data.equipment.values()){
    const r=craftAccess(data,d)?.recipe;
    if(!r?.materialCraftV2)continue;
    const needs=craftNeeds(data,d,r);
    const game=newGame();
    game.catalog.recipeProgress={star:7,victories:[...data.recipeUnlocks.sourceMonsters]};
    game.rank='S';
    game.worldJourney.visited.push('01');
    const stock={};
    for(const need of needs){
      const id=need.id ?? [...obtainable].find(id=>matchesNeed(data,id,need));
      assert.ok(obtainable.has(id) || data.essenceDefs.has(id),d.id+':'+id);
      stock[id]=(stock[id]??0)+need.count;
    }
    game.storage.materials={...stock};
    game.gold=r.gold;
    assert.ok(canCraft(data,game,d),d.id);
    craft(data,game,d,seededRng(901));
    const gear=game.storage.gear.at(-1);
    assert.equal(gear.id,d.id);
    assert.equal(Object.keys(gear.affixes).length,4,d.id);
    assert.deepEqual(gear.craftPaidMaterials,stock,d.id);
    assert.deepEqual(gear.craftFixedEffects,craftAccess(base,base.equipment.get(d.id))?.recipe?.fixedEffects,d.id);
    assert.deepEqual(game.storage.materials,{},d.id);
    assert.equal(game.gold,0,d.id);
    for(const key of Object.keys({...d.intrinsicEffects,...gear.craftFixedEffects}))assert.equal(gear.affixes[key],undefined,d.id);
    assert.ok(gear.craftRating,d.id);
    if(d.star<=5)processed++;
  }
  assert.equal(processed,518);
});

test('低★素材・指定外エッセンスで代用不可。表示と同じ選択を実費にする',()=>{
  const game=newGame();
  game.catalog.recipeProgress.star=3;
  const silver=data.equipment.get('sword_t6');
  game.storage.materials={slime_mat:15,essence_ice_1:3};
  assert.equal(canCraft(data,game,silver),false);
  const material=[...data.monsterMaterialDrops.materials.values()].find(m=>m.kind==='common'&&m.rank===3);
  game.storage.materials[material.id]=2;
  game.storage.materials.essence_water_1=1;
  assert.equal(canCraft(data,game,silver,{essenceId:'essence_water_2'}),false);
  craft(data,game,silver,seededRng(902),{essenceId:'essence_water_1'});
  assert.deepEqual(game.storage.gear.at(-1).craftPaidMaterials,{[material.id]:2,essence_water_1:1});
  assert.deepEqual(game.storage.materials,{slime_mat:15,essence_ice_1:3});
  assert.deepEqual(conversionPreview(data,game),[]);
  assert.throws(()=>convertMaterials(data,game));
  assert.equal(game.storage.materials.slime_mat,15);
});

test('新遠征は素材5枠だけ、旧遠征は素材・装備・金額を従来どおり精算',()=>{
  const game=newGame();
  const dungeon='map1_well';
  const id='map1_well_keeper';
  assert.deepEqual(materialsForEnemy(data,dungeon,enemy(id),()=>.999,0,v2),[]);
  assert.deepEqual(materialsForEnemy(data,dungeon,enemy('slime'),()=>0,0,{map1CraftingVersion:1}),
    materialsForEnemy(base,dungeon,enemy('slime'),()=>0,0,{map1CraftingVersion:1}));
  const newLoot=rollBattleLoot(data,game,dungeon,1,[enemy('slime')],()=>0,{ruleSnapshot:v2});
  assert.equal(newLoot.gear.length,0);
  assert.equal(newLoot.materials.length,5);
  assert.equal(newLoot.gold,rollBattleLoot(data,game,dungeon,1,[enemy('slime')],()=>0,
    {ruleSnapshot:{map1CraftingVersion:data.map1Crafting.version}}).gold);
});


test('開始済み遠征を新旧それぞれ継続し、戦闘中・帰還・再読込で素材を二重受領しない',()=>{
  for(const rules of [base,data]){
    const storage=new MemoryStorage(),first=new GameSession({storage});
    const game=newGame();
    game.storage.materials={map1_almiraj_horn:2,slime_mat:3};
    first.startNew(game);
    startRun(rules,first,{dungeonId:'map1_grassland',seed:71});
    const battle=startNextBattle(rules,first);
    assert.equal(first.run.monsterMaterialDropVersion,rules===data?1:undefined);
    const resumed=new GameSession({storage});
    assert.equal(resumed.inBattle,true);
    assert.equal(resumed.run.monsterMaterialDropVersion,first.run.monsterMaterialDropVersion);
    assert.deepEqual(resumed.run.battle.enemies,battle.enemies);
    for(const e of resumed.run.battle.enemies)if(rules===data)
      assert.deepEqual(stealableIds(data,e),[data.monsterMaterialDrops.drops.get(e.monsterId).essence]);
    for(let i=0;i<3;i++){
      if(!resumed.inBattle)startNextBattle(data,resumed);
      const b=resumed.run.battle;
      b.enemies.forEach(e=>e.hp=0);
      b.result='win';
      afterBattle(data,resumed);
      assert.throws(()=>afterBattle(data,resumed),/終わっていません/);
    }
    assert.equal(resumed.run.state,'cleared');
    const backpack={...resumed.run.backpack.materials};
    returnToTown(data,resumed);
    const stock={map1_almiraj_horn:2,slime_mat:3};
    for(const [id,n] of Object.entries(backpack))stock[id]=(stock[id]??0)+n;
    assert.deepEqual(new GameSession({storage}).game.storage.materials,stock);
    assert.throws(()=>returnToTown(data,resumed));
    assert.deepEqual(new GameSession({storage}).game.storage.materials,stock);
  }
});
