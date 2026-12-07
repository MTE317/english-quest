import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage, realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { encounterMonsters } from "../js/monster-knowledge.js";
import { buyGuildHabitat, guildHabitatOffers, guildHabitatSlots } from '../js/guild-habitat.js';
import { monsterCatalogDetail } from '../js/ui/monster-catalog-view.js';

const GRASSLAND='map1_grassland', WELL='map1_well', CASTLE='map1_castle';
const create = () => {
  const data=realGameData({world:'map1'});
  const game=createNewGame(data,defaultPartySpecs(data));
  return {data,game};
};

test('初期状態では草原だけ販売。贈与・購入済み権はなく、所持金不足や未発見では無変更', () => {
  const {data,game}=create();
  assert.deepEqual(guildHabitatOffers(data,game), [{id:GRASSLAND,name:'川沿いの草原',price:100,purchased:false}]);
  assert.throws(()=>buyGuildHabitat(data,game,CASTLE),/未発見|まだ発見/);
  game.gold=99;
  const before=structuredClone(game);
  assert.throws(()=>buyGuildHabitat(data,game,GRASSLAND),/所持金/);
  assert.deepEqual(game,before);
  assert.equal(guildHabitatSlots(data,game,GRASSLAND,'spring'),null);
});

test('全部未遭遇でも一回購入でき、セーブをまたいでも二重請求しない。図鑑は変更なし', () => {
  const {data,game}=create();
  const storage=new MemoryStorage(), session=new GameSession({storage});
  game.gold=100;
  delete game.habitatPurchases; // 旧セーブ
  session.startNew(game);
  const before=structuredClone(session.game.catalog);
  session.update(g=>assert.equal(buyGuildHabitat(data,g,GRASSLAND),true));
  session.update(g=>assert.equal(buyGuildHabitat(data,g,GRASSLAND),false));
  const reloaded=new GameSession({storage});
  normalizeGame(data,reloaded.game);
  assert.equal(reloaded.game.gold,0);
  assert.deepEqual(reloaded.game.habitatPurchases,[GRASSLAND]);
  assert.deepEqual(reloaded.game.catalog,before);
  const slots=guildHabitatSlots(data,reloaded.game,GRASSLAND,'spring');
  assert.ok(slots.length>0);
  assert.ok(slots.every(slot=>slot.encounteredId===null));
  assert.equal(buyGuildHabitat(data,reloaded.game,GRASSLAND),false);
  assert.equal(reloaded.game.gold,0);
});

test('正体は全世界共通の遭遇で判明。季節が変わっても順序と枠数を維持し、複数購入済みの一覧を更新', () => {
  const {data,game}=create();
  game.worldJourney.seen.push('02');
  buyGuildHabitat(data,game,GRASSLAND); buyGuildHabitat(data,game,WELL);
  const prior=guildHabitatSlots(data,game,GRASSLAND,'spring');
  encounterMonsters(game,[{monsterId:'slime'}]);
  const updated=guildHabitatSlots(data,game,GRASSLAND,'winter');
  assert.equal(updated.length,prior.length);
  assert.ok(updated.some(slot=>slot.encounteredId==='slime'));
  assert.ok(guildHabitatSlots(data,game,WELL,'winter').some(slot=>slot.encounteredId==='slime'));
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
  const rows=guildHabitatSlots(data,game,GRASSLAND,'winter');
  assert.deepEqual(new Set(rows.map(r=>r.encounteredId)),new Set(['slime','map1_well_keeper','bounty_01_1']));
  assert.deepEqual(rows.find(r=>r.encounteredId==='map1_well_keeper'),{seasonNames:'春・夏',inSeason:false,encounteredId:'map1_well_keeper'});
  assert.ok(rows.every(r=>Object.keys(r).sort().join(',')==='encounteredId,inSeason,seasonNames'));
  const unknown=data.monsters.get('map1_castle_lord');
  assert.deepEqual(monsterCatalogDetail(data,game,unknown),[]); // 未遭遇には抜け道がない
});

test('MAP1の価格は発見すると固定IDで出る。未設定の将来IDを誤販売しない', () => {
  const {data,game}=create();
  game.worldJourney.seen=data.worldRoutes.nodes.map(n=>n.key);
  const fees=Object.fromEntries(guildHabitatOffers(data,game).map(o=>[o.id,o.price]));
  assert.deepEqual(fees,{map1_grassland:100,map1_well:200,map1_woods:150,map1_old_road:150,map1_hill:200,map1_highway:150,map1_field:150,map1_valley:800,map1_castle:2300});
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
  assert.equal(fees.map2_sluice_ruins,250);
  assert.equal(fees.map5_sector_zero,6500);
  assert.equal(nodes.length,36);
  assert.equal(Object.keys(data.balance.guild_habitat.fees).length,45);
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
      const rows=guildHabitatSlots(data,g,n.id,'spring');
      assert.equal(rows.length,new Set(n.habitat.map(e=>e.id)).size,n.id);
      assert.ok(rows.every(r=>r.encounteredId===null && Object.keys(r).length===3),n.id);
    });
  }
  const restored=new GameSession({storage});
  assert.equal(restored.game.habitatPurchases.length,36);
  for(const n of nodes)assert.equal(buyGuildHabitat(data,restored.game,n.id),false,n.id);
  assert.equal(restored.game.gold,0);
});
