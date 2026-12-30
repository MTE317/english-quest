import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {equipRecommended,gearDef,computeStats} from '../js/character.js';
import {equipmentWeight} from '../js/equipment-weight.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {emptyMagicStoneState,assertOrdinaryMagicStoneMutation} from '../js/magic-stone-state.js';
const data=await loadLiveData({includeFixedEquipmentCatalog:true});
const c=data.fixedEquipmentCatalog;
const fresh=()=>createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
function grant(game,id,q){const gear=makeFixedEquipmentGear(c,game,id,q);game.storage.gear.push(gear);return gear;}
const allUIDs=g=>[...g.storage.gear,...g.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].map(x=>x.uid).sort((a,b)=>a-b);
test('fixed recommended kit scores real quality; invalid two-handed + shield proposals do not interrupt the search',()=>{
 const game=fresh(),m=game.party[0],old=m.equip.weapon,better=grant(game,old.id,3);
 grant(game,c.atStar(1).find(r=>r.category==='weapon'&&r.fixed.hands===2).id,3);
 grant(game,c.atStar(2).find(r=>r.category==='weapon').id,3);
 const ids=allUIDs(game),before=computeStats(data,m);
 assert.doesNotThrow(()=>equipRecommended(data,game,m,{targetStar:1}));
 assert.ok(equipmentWeight(data,m).ok);
 assert.equal(gearDef(data,m.equip.weapon).star,2,'a higher-star drop can be equipped immediately');
 assert.ok(computeStats(data,m).attack>=before.attack);
 assert.deepEqual(allUIDs(game),ids);
 assert.doesNotThrow(()=>normalizeGame(data,structuredClone(game)));
 assert.ok(game.storage.gear.includes(better)||Object.values(m.equip).includes(better));
});
test('same accessory series cannot be equipped twice, even across alternative quality plans',()=>{
 const g=fresh(),m=g.party[0];m.lv=12;
 const a=c.atStar(1).find(x=>x.category==='accessory');
 grant(g,a.id,2);grant(g,a.id,3);
 const alternatives=c.atStar(1).filter(x=>x.category==='accessory'&&x.series!==a.series);
 grant(g,alternatives[0].id,3);
 const before=allUIDs(g);
 equipRecommended(data,g,m);
 const acc=[m.equip.accessory1,m.equip.accessory2].filter(Boolean).map(x=>gearDef(data,x).series);
 assert.equal(new Set(acc).size,acc.length);assert.deepEqual(allUIDs(g),before);
 assert.doesNotThrow(()=>normalizeGame(data,structuredClone(g)));
});
test('recommendation allows same-group upgrade and retains dedicated magic stone',()=>{
 const g=fresh(),m=g.party[0],old=m.equip.weapon;
 const group=magicStoneCatalog.weaponGroup(gearDef(data,old).kind);
 const item=magicStoneCatalog.listItems().find(x=>x.group===group);
 g.magicStoneV1={...emptyMagicStoneState(),nextUid:2,instances:[{uid:'ms:1',itemId:item.itemId,ownerMemberId:m.id,slotIndex:0}]};
 const better=grant(g,old.id,3);
 const before=structuredClone(g);
 equipRecommended(data,g,m);
 assert.equal(m.equip.weapon.uid,better.uid);
 assert.doesNotThrow(()=>assertOrdinaryMagicStoneMutation(before,g,{weaponGroup:member=>member.equip.weapon?magicStoneCatalog.weaponGroup(gearDef(data,member.equip.weapon).kind):null}));
});
test('all 50 jobs can evaluate legal fixed equipment with real stats and preserve UID ownership',()=>{
 for(const job of data.jobs) {
   const g=fresh(),m=g.party[0];
   m.job=job.id;m.lv=22;m.visitedJobs=[job.id];m.loadout=null;m.learned=[];
   for(const r of c.atStar(3).filter(r=>['weapon','armor','shield','cloak','accessory'].includes(r.category)))grant(g,r.id,1);
   const before=allUIDs(g);
   assert.doesNotThrow(()=>equipRecommended(data,g,m,{forJobChange:true,targetStar:3}),job.id);
   assert.ok(equipmentWeight(data,m).ok,job.id);
   assert.ok(Object.values(computeStats(data,m)).every(Number.isFinite),job.id);
   assert.deepEqual(allUIDs(g),before,job.id);
 }
});

test('STEP7: new cloaks are eligible while accessory locks, weight and item identity survive',()=>{
  for(const kind of ['cloak_fast','cloak_dodge']){
    const g=fresh(),m=g.party[0];m.lv=120;
    const item=grant(g,c.atStar(12).find(r=>r.fixed.kind===kind).id,3);
    const trade=grant(g,c.atStar(12).find(r=>r.series==='acc_trade_dex').id,3);
    m.equipmentLocks={accessory1:true};
    const locked=m.equip.accessory1,ids=allUIDs(g);
    equipRecommended(data,g,m);
    assert.equal(m.equip.cloak?.uid,item.uid);
    assert.equal(m.equip.accessory1?.uid,locked?.uid);
    assert.ok(g.storage.gear.some(x=>x.uid===trade.uid)||m.equip.accessory2?.uid===trade.uid);
    assert.ok(equipmentWeight(data,m).ok);
    assert.deepEqual(allUIDs(g),ids);
  }
});
