import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {fixedCatalystId,FIXED_CATALYST_MATERIALS} from '../js/fixed-equipment-economy.js';
import {sellPrice,sellGear} from '../js/town.js';
import {bulkSellTargets,bulkSellQuote,sellGearMany} from '../js/bulk-gear-selling.js';
import {bulkDismantleTargets,bulkDismantleYield,dismantle,dismantleMany,enhance,enhanceQuote} from '../js/workshop.js';
import {stackSellPrice,stackSellStock,sellStack} from '../js/shop-selling.js';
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
      assert.equal(p,Math.round([120,220,400,650,1000,1500,2200,3500,5000,7500,11000,16000][m.star-1]*[1,1.1,1.25,1.45][q]/5)*5);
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
test('fixed workshop cannot dismantle, sell still works and existing catalyst stock survives reload',()=>{
  const g=fresh(), a=put(g,weapon,0), id=fixedCatalystId(weapon.subtype);
  g.storage.materials[id]=2;
  assert.ok(FIXED_CATALYST_MATERIALS.every(m=>d.materials.has(m.id)));
  const before=structuredClone(g);
  assert.deepEqual(bulkDismantleTargets(d,g,{all:true}),[]);
  assert.throws(()=>bulkDismantleYield(d,[a]),/分解できません/);
  assert.throws(()=>dismantleMany(d,g,filter),/条件/);
  assert.throws(()=>dismantle(d,g,a),/分解できません/);
  assert.deepEqual(g,before);
  assert.equal(sellGear(d,g,a.uid),sellPrice(d,a));
  assert.equal(g.storage.materials[id],2);
  assert.equal(stackSellPrice(d,'material',id),300);
  assert.ok(stackSellStock(d,g).some(row=>row.id===id&&row.price===300));
  assert.equal(normalizeGame(d,structuredClone(g)).storage.materials[id],2);
  const gold=g.gold;assert.equal(sellStack(d,g,'material',id,1),300);assert.equal(g.gold,gold+300);assert.equal(g.storage.materials[id],1);
  for(const retired of ['equipment_stone_sword','enhancement_stone_star_1','mana_star_1']){
    const broken=structuredClone(g);broken.storage.materials[retired]=1;
    assert.throws(()=>normalizeGame(d,broken),/廃止済み/);
  }
});
test('all 123 sites, 20 regions, 372 real claim pathways replace equip stones and preserve exactly-once claims',()=>{
  const g=fresh(), nodes=d.worldRoutes.nodes.filter(n=>!n.pending);
  g.worldJourney.seen=nodes.map(n=>n.key);g.habitatPurchases=nodes.map(n=>n.id);
  const monsters=catalogMonsters(d).map(m=>m.id);
  g.catalog={monsters,defeats:Object.fromEntries(monsters.map(id=>[id,5]))};
  g.cleared=Object.fromEntries(nodes.map(n=>[n.id,1]));
  const r=habitatRewardState(d,g);assert.equal(r.rows.length,372);
  for(const row of r.rows){
    assert.equal(row.complete,true,row.key);
    assert.deepEqual(row.choices,[]);
    assert.ok(Object.keys(row.materials).length>0);
    assert.throws(()=>claimHabitatReward(d,g,row.key,'equipment_stone_sword'));
    const actual=claimHabitatReward(d,g,row.key);
    assert.ok(actual.every(x=>/^ms_(core|imprint)_/.test(x.id)));
    assert.equal(row.gold,undefined);
    assert.throws(()=>claimHabitatReward(d,g,row.key),/受取済/);
  }
  assert.equal(g.gold,10000);
  const stock=g.storage.materials;
  assert.deepEqual(['low','mid','high'].map(k=>stock['ms_core_'+k]),[8,69,160]);
  assert.equal(Object.entries(stock).filter(([k])=>k.startsWith('ms_imprint_')).reduce((s,[,v])=>s+v,0),531);
  assert.deepEqual(r.milestones.map(x=>x.total),[5,10,15,20]);
  assert.ok(habitatRewardState(d,g).rows.every(row=>row.claimed));
});
