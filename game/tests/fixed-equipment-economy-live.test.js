import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {fixedCatalystId,FIXED_CATALYST_MATERIALS} from '../js/fixed-equipment-economy.js';
import {fixedExplorationId,fixedQualityMaterialId} from '../js/fixed-equipment-acquisition.js';
import {sellPrice,sellGear} from '../js/town.js';
import {bulkSellTargets,bulkSellQuote,sellGearMany} from '../js/bulk-gear-selling.js';
import {bulkDismantleTargets,bulkDismantleYield,dismantle,dismantleMany,enhance,enhanceQuote} from '../js/workshop.js';
import {stackSellPrice,stackSellStock} from '../js/shop-selling.js';
import {habitatRewardState,claimHabitatReward} from '../js/guild-habitat-rewards.js';
import {catalogMonsters} from '../js/monster-catalog.js';
const d=await loadLiveData({includeFixedEquipmentCatalog:true}), c=d.fixedEquipmentCatalog;
const fresh=()=>createNewGame(d,defaultPartySpecs(d),{fixedEquipment:true});
const put=(g,m,q)=>{const x=makeFixedEquipmentGear(c,g,m.id,q);g.storage.gear.push(x);return x;};
const weapon=c.models.find(m=>m.category==='weapon'&&m.star===1), armor=c.models.find(m=>m.category==='armor'&&m.star===1);
const filter={stars:[1],qualities:[0,2]};
test('fixed single/bulk sale actual rounded rates, quality filters, locks, stale snapshots, no enhancement',()=>{
  const g=fresh();
  for(const m of c.models){
    let prev=0;
    for(let q=0;q<4;q++){
      const gear=makeFixedEquipmentGear(c,g,m.id,q), p=sellPrice(d,gear);
      assert.equal(p,Math.round(d.balance.equipment_economy.sale.baseByStar[m.star-1]*[1,1.1,1.25,1.45][q]/5)*5);
      assert.ok(p>prev);prev=p;
    }
  }
  const a=put(g,weapon,0), b=put(g,armor,2), locked=put(g,weapon,2), excluded=put(g,weapon,3);
  locked.locked=true;
  assert.deepEqual(bulkSellTargets(d,g,filter),[a,b]);
  const quote=bulkSellQuote(d,[a,b]), before=structuredClone(g);
  assert.throws(()=>sellGearMany(d,g,filter,{...quote,total:quote.total+5}),/変わりました/);
  assert.throws(()=>sellGear(d,g,locked.uid),/保護/);
  assert.equal(enhanceQuote(d,g,a).unlocked,false);
  assert.throws(()=>enhance(d,g,a,()=>0),/強化できません/);
  assert.deepEqual(g,before);
  const sale=sellGearMany(d,g,filter,quote);
  assert.equal(sale.total,quote.total);assert.equal(g.gold,before.gold+quote.total);
  assert.deepEqual(g.storage.gear,[locked,excluded]);
  const price=sellPrice(d,excluded);assert.equal(sellGear(d,g,excluded.uid),price);
});
test('real workshop: only weapon, exact fixed catalyst yield, pre-confirmation, sale exclusion and saved stock',()=>{
  const g=fresh(), a=put(g,weapon,0), b=put(g,weapon,2), x=put(g,armor,2), locked=put(g,weapon,0);
  locked.locked=true;const id=fixedCatalystId(weapon.subtype);
  assert.ok(FIXED_CATALYST_MATERIALS.every(m=>d.materials.has(m.id)));
  assert.deepEqual(bulkDismantleTargets(d,g,filter),[a,b]);
  const quote={...bulkDismantleYield(d,[a,b]),uids:[a.uid,b.uid]};
  const before=structuredClone(g);
  assert.throws(()=>dismantleMany(d,g,filter),/確認/);
  assert.throws(()=>dismantleMany(d,g,filter,{...quote,catalysts:{[id]:3}}),/変わりました/);
  assert.throws(()=>dismantle(d,g,x),/武器以外/);
  assert.throws(()=>dismantle(d,g,locked),/分解できる/);
  assert.deepEqual(g,before);
  assert.match(dismantleMany(d,g,filter,quote,()=>{throw Error('unexpected RNG');}),/触媒/);
  assert.deepEqual(g.storage.gear,[x,locked]);assert.equal(g.storage.materials[id],2);assert.equal(g.gold,before.gold);
  assert.throws(()=>stackSellPrice(d,'material',id),/売却できません/);
  assert.ok(!stackSellStock(d,g).some(row=>row.id===id));
  assert.equal(normalizeGame(d,structuredClone(g)).storage.materials[id],2);
  for(const retired of ['equipment_stone_sword','enhancement_stone_star_1','mana_star_1']){
    const broken=structuredClone(g);broken.storage.materials[retired]=1;
    assert.throws(()=>normalizeGame(d,broken),/廃止済み/);
  }
});
test('all 123 sites, 20 regions, 370 real claim pathways replace equip stones and preserve exactly-once claims',()=>{
  const g=fresh(), nodes=d.worldRoutes.nodes.filter(n=>!n.pending);
  g.worldJourney.seen=nodes.map(n=>n.key);g.habitatPurchases=nodes.map(n=>n.id);
  const monsters=catalogMonsters(d).map(m=>m.id);
  g.catalog={monsters,defeats:Object.fromEntries(monsters.map(id=>[id,5]))};
  g.cleared=Object.fromEntries(nodes.map(n=>[n.id,1]));
  const r=habitatRewardState(d,g);assert.equal(r.rows.length,370);
  for(const row of r.rows){
    assert.equal(row.complete,true,row.key);
    const [scope,id]=row.key.split(':');
    const covered=nodes.filter(n=>scope==='site'?n.id===id:scope==='map'?Number(n.region??1)===Number(id):Number(n.region??1)<=(id==='map1-5'?5:20));
    const star=Math.max(...covered.map(n=>n.rank));
    assert.ok(Object.keys(row.materials).every(k=>!k.startsWith('equipment_stone_')));
    const choice=row.choices?.includes(fixedExplorationId(star))?fixedExplorationId(star):undefined;
    if(choice)assert.throws(()=>claimHabitatReward(d,g,row.key,'equipment_stone_sword'));
    const actual=claimHabitatReward(d,g,row.key,choice);
    assert.ok(actual.every(x=>!x.id.startsWith('equipment_stone_')&&(!x.id.startsWith('star_luck_')||x.id===fixedQualityMaterialId(star))));
    assert.throws(()=>claimHabitatReward(d,g,row.key),/受取済/);
  }
  assert.ok(habitatRewardState(d,g).rows.every(row=>row.claimed));
});
