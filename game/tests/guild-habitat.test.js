import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage, readJson, realGameData } from './helpers.js';
import { buildGameData } from '../js/gamedata.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { encounterMonsters } from "../js/monster-knowledge.js";
import { buyGuildHabitat, guildHabitatOffers, guildHabitatInfo } from '../js/guild-habitat.js';
import { recordRecipeArrival, recordRecipeVictory } from '../js/recipe-unlocks.js';
import { monsterCatalogDetail } from '../js/ui/monster-catalog-view.js';

const GRASSLAND='map1_grassland', WELL='map1_well', CASTLE='map1_castle';
const create = () => {
  const data=realGameData({world:'map1'});
  const game=createNewGame(data,defaultPartySpecs(data));
  return {data,game};
};

test('初期状態では草原だけ販売。贈与・購入済み権はなく、所持金不足や未発見では無変更', () => {
  const {data,game}=create();
  assert.deepEqual(guildHabitatOffers(data,game), [{id:GRASSLAND,name:'川沿いの草原',price:300,purchased:false}]);
  assert.throws(()=>buyGuildHabitat(data,game,CASTLE),/未発見|まだ発見/);
  game.gold=299;
  const before=structuredClone(game);
  assert.throws(()=>buyGuildHabitat(data,game,GRASSLAND),/所持金/);
  assert.deepEqual(game,before);
  assert.equal(guildHabitatInfo(data,game,GRASSLAND,'spring'),null);
});

test('全部未遭遇でも購入でき、旧料金での購入は新料金への更新・再読込後も有効。図鑑は変更なし', () => {
  const {data,game}=create();
  const storage=new MemoryStorage(), session=new GameSession({storage});
  game.gold=100;
  const fees=data.balance.guild_habitat.fees;
  const currentFee=fees[GRASSLAND];
  fees[GRASSLAND]=100;
  delete game.habitatPurchases; // 旧セーブ
  session.startNew(game);
  const before=structuredClone(session.game.catalog);
  session.update(g=>assert.equal(buyGuildHabitat(data,g,GRASSLAND),true));
  session.update(g=>assert.equal(buyGuildHabitat(data,g,GRASSLAND),false));
  fees[GRASSLAND]=currentFee;
  const reloaded=new GameSession({storage});
  normalizeGame(data,reloaded.game);
  assert.equal(reloaded.game.gold,0);
  assert.deepEqual(reloaded.game.habitatPurchases,[GRASSLAND]);
  assert.deepEqual(reloaded.game.habitatPurchasePrices, {[GRASSLAND]:100});
  assert.deepEqual(reloaded.game.catalog,before);
  const { floors, slots }=guildHabitatInfo(data,reloaded.game,GRASSLAND,'spring');
  assert.equal(floors,data.dungeons.get(GRASSLAND).floors);
  assert.ok(slots.length>0);
  assert.ok(slots.every(slot=>slot.encounteredId===null));
  assert.equal(buyGuildHabitat(data,reloaded.game,GRASSLAND),false);
  assert.equal(reloaded.game.gold,0);
});

test('正体は全世界共通の遭遇で判明。季節が変わっても順序と枠数を維持し、複数購入済みの一覧を更新', () => {
  const {data,game}=create();
  game.worldJourney.seen.push('02');
  buyGuildHabitat(data,game,GRASSLAND); buyGuildHabitat(data,game,WELL);
  const prior=guildHabitatInfo(data,game,GRASSLAND,'spring').slots;
  encounterMonsters(game,[{monsterId:'slime'}]);
  const updated=guildHabitatInfo(data,game,GRASSLAND,'winter').slots;
  assert.equal(updated.length,prior.length);
  assert.ok(updated.some(slot=>slot.encounteredId==='slime'));
  assert.ok(guildHabitatInfo(data,game,WELL,'winter').slots.some(slot=>slot.encounteredId==='slime'));
  assert.deepEqual(updated.map(s=>s.seasonNames),prior.map(s=>s.seasonNames));
  assert.ok(prior.some((s,i)=>s.inSeason!==updated[i].inSeason));
});

test('権威データにある通常・ボス・賞金首を同じ枠にし、場所情報の古いマスターからは足さない', () => {
  const {data,game}=create();
  const node=data.worldRoutes.nodes.find(n=>n.id===GRASSLAND);
  node.habitat=[
    {id:'slime',season:'all'},
    {id:'map1_well_keeper',season:'spring'},
    {id:'map1_well_keeper',season:'summer'},
    {id:'bounty_01_1',season:'all'},
    {id:'not_runtime',season:'all'},
  ];
  assert.ok(data.monsters.has('bounty_01_1'));
  encounterMonsters(game,['slime','map1_well_keeper','bounty_01_1'].map(monsterId=>({monsterId})));
  buyGuildHabitat(data,game,GRASSLAND);
  const { slots:rows, recipes }=guildHabitatInfo(data,game,GRASSLAND,'winter');
  assert.deepEqual(recipes,{unlocked:0,total:0});
  assert.deepEqual(new Set(rows.map(r=>r.encounteredId)),new Set(['slime','map1_well_keeper','bounty_01_1']));
  assert.deepEqual(rows.find(r=>r.encounteredId==='map1_well_keeper'),
    {seasonNames:'春・夏',inSeason:false,encounteredId:'map1_well_keeper',hasLockedRecipe:false});
  assert.ok(rows.every(r=>Object.keys(r).sort().join(',')==='encounteredId,hasLockedRecipe,inSeason,seasonNames'));
  const unknown=data.monsters.get('map1_castle_lord');
  assert.deepEqual(monsterCatalogDetail(data,game,unknown),[]); // 未遭遇には抜け道がない
});

test('旧購入記録で討伐レシピの全件数と匿名の目印を表示し、別地点の討伐も反映する', () => {
  const data=buildGameData({...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),
    recipeUnlocks:readJson('legacy/recipe_unlocks.json')});
  const game=createNewGame(data,defaultPartySpecs(data));
  game.worldJourney.seen.push('02');
  game.habitatPurchases=[GRASSLAND,WELL];
  const grassland=data.worldRoutes.nodes.find(node=>node.id===GRASSLAND);
  grassland.habitat.push({id:'slime',season:'winter'}); // 同じ敵の別季節の枠
  const info=(id,season='spring')=>guildHabitatInfo(data,game,id,season);
  const initial=info(GRASSLAND);
  assert.deepEqual(initial.recipes,{unlocked:0,total:16});
  assert.equal(initial.slots.filter(slot=>slot.hasLockedRecipe).length,3);
  assert.ok(initial.slots.every(slot=>slot.encounteredId===null));
  assert.deepEqual(info(GRASSLAND,'winter').recipes,initial.recipes);
  assert.deepEqual(info(WELL).recipes,{unlocked:0,total:8});

  encounterMonsters(game,[{monsterId:'slime'}]);
  recordRecipeArrival(data,game,'map5_sector_zero');
  assert.deepEqual(info(GRASSLAND).recipes,initial.recipes);
  assert.equal(info(WELL).slots.find(slot=>slot.encounteredId==='slime').hasLockedRecipe,true);
  recordRecipeVictory(data,game,[{monsterId:'slime',hp:0}]);
  assert.deepEqual(info(GRASSLAND).recipes,{unlocked:4,total:16});
  assert.deepEqual(info(WELL).recipes,{unlocked:4,total:8});
  assert.equal(info(GRASSLAND).slots.find(slot=>slot.encounteredId==='slime').hasLockedRecipe,false);
});

test('MAP1の価格は発見すると固定IDで出る。未設定の将来IDを誤販売しない', () => {
  const {data,game}=create();
  game.worldJourney.seen=data.worldRoutes.nodes.map(n=>n.key);
  const fees=Object.fromEntries(guildHabitatOffers(data,game).map(o=>[o.id,o.price]));
  assert.deepEqual(fees,{map1_grassland:300,map1_well:300,map1_woods:300,map1_old_road:300,map1_hill:400,map1_highway:300,map1_field:300,map1_valley:1100,map1_castle:4000});
  delete data.balance.guild_habitat.fees[CASTLE];
  assert.throws(()=>buyGuildHabitat(data,game,CASTLE),/準備中/);
});

test('MAP2〜5全36地点は発見後だけ承認済みの固定額で買え、未遭遇は匿名・再読込後の二重請求なし', async () => {
  const {loadData}=await import('../../sim/balance.mjs');
  const data=loadData({worldLayout:'map5'});
  const game=createNewGame(data,defaultPartySpecs(data));
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(game);
  const nodes=data.worldRoutes.nodes.filter(n=>n.region>=2);
  const fees=data.balance.guild_habitat.fees;
  assert.equal(fees.map2_sluice_ruins,600);
  assert.equal(fees.map5_sector_zero,16000);
  assert.equal(nodes.length,36);
  assert.equal(Object.keys(data.balance.guild_habitat.fees).length,123);
  assert.equal(Object.values(fees).reduce((sum,fee)=>sum+fee,0),2219700);
  assert.deepEqual(guildHabitatOffers(data,session.game).map(o=>o.id),[GRASSLAND]);
  assert.throws(()=>buyGuildHabitat(data,session.game,nodes[0].id),/未発見|まだ発見/);
  for(const n of nodes){
    const fee=fees[n.id];
    session.update(g=>{
      g.worldJourney.seen.push(n.key);
      g.gold=fee-1;
      const offer=guildHabitatOffers(data,g).find(o=>o.id===n.id);
      assert.equal(offer.price,fee,n.id);
      assert.equal(offer.purchased,false,n.id);
      assert.throws(()=>buyGuildHabitat(data,g,n.id),/所持金/,n.id);
      assert.equal(g.gold,fee-1,n.id);
      g.gold=fee;
      const catalog=structuredClone(g.catalog);
      assert.equal(buyGuildHabitat(data,g,n.id),true,n.id);
      assert.equal(g.gold,0,n.id);
      assert.deepEqual(g.catalog,catalog,n.id);
      const { slots:rows, floors }=guildHabitatInfo(data,g,n.id,'spring');
      assert.equal(floors,data.dungeonFloors.filter(row=>row.dungeonId===n.id).length,n.id);
      assert.equal(rows.length,new Set(n.habitat.map(e=>e.id)).size,n.id);
      assert.ok(rows.every(r=>r.encounteredId===null && Object.keys(r).length===4),n.id);
    });
  }
  const restored=new GameSession({storage});
  assert.equal(restored.game.habitatPurchases.length,36);
  for(const n of nodes)assert.equal(buyGuildHabitat(data,restored.game,n.id),false,n.id);
  assert.equal(restored.game.gold,0);
});
