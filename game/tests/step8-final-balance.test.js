import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { maxHp, equipRecommended } from '../js/character.js';
import { autoRecover } from '../js/auto-recovery.js';
import { buyItem } from '../js/town.js';
import { useItemOutsideBattle } from '../js/dungeon.js';
import { createBattle, makeEnemy, setPending, resolvePending } from '../js/battle.js';
import { civicItems } from '../js/civic-combat.js';
import { trioItems } from '../js/trio-combat.js';
import { brewMaterials, brewManaReserve, brew, canBrew } from '../verification/legacy-adventure-v3/workshop.js';
import { pinEnemyStatPreview, pinEnemyStatsForSite, encounterStatsForRun } from '../js/encounter-stat-preview.js';
import { makeEncounter } from '../js/encounter.js';
import { journeyTargetStar } from '../js/destination-star.js';
import { assertExpeditionWeight } from '../js/equipment-weight.js';
import { seededRng } from './helpers.js';

const data = await loadLiveData({adventureV4:false});
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const items = [['revive_salts', 10, 300], ['hi_revive_salts', 30, 1000], ['life_drop', 100, 5000]];
test('三段階の蘇生は購入・携帯・遠征中・戦闘中・商人/薬師の道具選択に共通', () => {
  for (const [id, pct, price] of items) {
    const g=fresh(); g.items={}; g.gold=10000;
    assert.equal(buyItem(data,g,id,1),1); assert.equal(g.gold,10000-price);
    g.party[0].hp=0;
    const expected=Math.max(1,Math.round(maxHp(data,g.party[0])*pct/100));
    assert.throws(()=>useItemOutsideBattle(data,g,id,1));
    assert.equal(g.items[id],1);
    useItemOutsideBattle(data,g,id,0); assert.equal(g.party[0].hp,expected);
    assert.equal(g.items[id]??0,0);
    const bgame=fresh(); bgame.items={[id]:1}; bgame.party[1].hp=0;
    const b=createBattle(data,bgame,{enemies:[makeEnemy(data,[...data.monsters.keys()][0],{lv:1})],seed:9});
    b.turn={side:'ally',i:0};
    setPending(b,{type:'item',itemId:id,target:1},{});
    assert.ok(!resolvePending(data,bgame,b,true).blocked);
    assert.equal(bgame.party[1].hp,Math.max(1,Math.round(maxHp(data,bgame.party[1])*pct/100)));
    assert.equal(bgame.items[id]??0,0);
    assert.deepEqual(civicItems(data,{items:{[id]:1}},{effect:{rules:{civic_items:'revive'}}}).map(x=>x.id),[id]);
    assert.deepEqual(trioItems(data,{items:{[id]:1}},{effect:{rules:{trio_items:'revive'}}}).map(x=>x.id),[id]);
  }
});
test('おまかせ回復は在庫とHP回復見込みに応じて三段階を使い分け、道具なしでは消費しない', () => {
  const g=fresh(); for(const m of g.party){m.mp=0;m.loadout={actions:[],passives:[],ultimate:null};}
  g.items={revive_salts:1,hi_revive_salts:1,life_drop:1};g.party[0].hp=0;
  const report=autoRecover(data,g,{useItems:false});
  assert.equal(report.steps.length,0);assert.equal(g.party[0].hp,0);
  assert.equal(autoRecover(data,g).steps[0].text.split('：')[0],'命の雫');
  assert.equal(g.items.life_drop,undefined);assert.equal(g.items.revive_salts,1);
  g.party[0].hp=0;
  assert.equal(autoRecover(data,g).steps[0].text.split('：')[0],'上気付け薬');
  g.party[0].hp=0;g.items={revive_salts:1,hi_revive_salts:1,life_drop:1,potion:10};
  const report2=autoRecover(data,g);
  assert.equal(report2.steps[0].text.split('：')[0],'気付け薬');
  assert.equal(g.items.life_drop,1);assert.equal(g.items.hi_revive_salts,1);
});
test('対象地点の地域ボスのみHP/STR/MAGを変更、取り巻き・中ボス・報酬・技・他地点には変更なし',()=>{
  for(const [site,id,hp,atk] of [['map6_ice_arena','map6_dorgan',.85,.90],['map19_last_arena','map19_arvel',.80,.90]]){
    const n=data.worldRoutes.nodes.find(n=>n.id===site);
    const run={worldVersion:2,dungeonId:site};pinEnemyStatPreview(data,run);pinEnemyStatsForSite(data,run,n);
    const d=encounterStatsForRun(data,run);
    const row=d.dungeonFloors.find(r=>r.dungeonId===site&&r.worldFixedEncounter?.boss===id);
    const enemies=makeEncounter(d,site,row.floor,seededRng(1));
    for(const e of enemies){
      const old=makeEnemy({...d,currentBattleOnly:false},e.monsterId,{dungeonId:site,boss:e.boss});
      // The only authored stat differences are the three tuned keys.
      for(const key of ['maxHp','hp','str','mag'])assert.equal(e[key],e.monsterId===id?Math.round(old[key]*(key.endsWith('Hp')||key==='hp'?hp:atk)):old[key],key);
      for(const key of ['def','res','spd','mp','actionCount','rewardProfile','skillProfile','gearGapStar'])assert.deepEqual(e[key],old[key],key);
      if(e.monsterId===id)assert.deepEqual([e.baseStats.hp,e.baseStats.str,e.baseStats.mag],[e.hp,e.str,e.mag]);
    }
    const elsewhere=makeEnemy(d,id,{boss:true}), old=makeEnemy({...d,currentBattleOnly:false},id,{boss:true});
    assert.deepEqual(elsewhere,old);
  }
  const mid=makeEnemy(data,'map19_balzark',{dungeonId:'map19_last_arena',boss:true});
  assert.deepEqual(mid,makeEnemy({...data,currentBattleOnly:false},'map19_balzark',{dungeonId:'map19_last_arena',boss:true}));
});
test('精霊招きの香は全四等級魔素1、支払い後の換算12個不足は警告だけ',()=>{
  for(const recipe of data.alchemyRecipes.filter(r=>r.result.startsWith('reward_essence_'))){
    const band=data.items.get(recipe.result).alchemyV2;
    assert.equal(recipe.materials,`mana_band_${band.minStar}_${band.maxStar}:1`);
    const g=fresh();g.gold=100000;g.storage.materials={['mana_star_'+band.minStar]:12};
    const quote=brewMaterials(data,g,recipe),before=structuredClone(g);
    assert.deepEqual(brewManaReserve(data,g,recipe,band.minStar,quote),{targetStar:band.minStar,available:11,recommended:12,low:true});
    assert.deepEqual(g,before);assert(canBrew(data,g,recipe));
    brew(data,g,recipe,quote.payment);
    assert.equal(g.storage.materials['mana_star_'+band.minStar],11);
    assert.equal(g.items[recipe.result],1);
  }
  const g=fresh(),recipe=data.alchemyRecipes.find(r=>r.result==='reward_essence_g2');
  g.storage.materials={mana_star_2:65,mana_star_3:1};
  assert.deepEqual(brewManaReserve(data,g,recipe,3),{targetStar:3,available:13,recommended:12,low:false});
});
test('対象★は前回行先・有効な現行行先を優先、装備推薦は任意で従来の制約とUIDを維持',()=>{
  const g=fresh(); const m=g.party[0];
  const node=data.worldRoutes.nodes.find(n=>n.rank===10&&!n.pending);
  g.worldJourney.lastDeparture={dungeonId:node.id};
  assert.equal(journeyTargetStar(data,g),10);
  const first=data.worldRoutes.nodes.find(n=>n.rank===1&&!n.pending);
  assert.equal(journeyTargetStar(data,g,first.id),1);
  assert.equal(journeyTargetStar(data,{worldJourney:{lastDeparture:{dungeonId:'missing'}}}),null);
  assert.throws(()=>equipRecommended(data,g,m,{targetStar:13}),/対象★/);
  const ids=g=>[...g.storage.gear,...g.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].map(a=>a.uid).sort();
  const before=ids(g);
  m.equipmentLocks={weapon:true};
  const locked=m.equip.weapon?.uid;
  equipRecommended(data,g,m,{targetStar:3});
  assert.equal(m.equip.weapon?.uid,locked);assert.deepEqual(ids(g),before);assertExpeditionWeight(data,g);
  const a=structuredClone(g),b=structuredClone(g);
  equipRecommended(data,a,a.party[0]);equipRecommended(data,b,b.party[0],{targetStar:null});
  assert.deepEqual(a,b);
});
