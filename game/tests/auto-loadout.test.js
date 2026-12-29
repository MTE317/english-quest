import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {recommendAutoLoadout} from '../js/auto-loadout.js';
import {previewRecommendedLoadout} from '../js/recommendation-transaction.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {equipmentWeight} from '../js/equipment-weight.js';
import {SLOTS,gearDef} from '../js/character.js';
import {equippedMagicStones,emptyMagicStoneState} from '../js/magic-stone-state.js';
import {skillWeaponBlock} from '../js/growth.js';
const data=await loadLiveData({includeFixedEquipmentCatalog:true});
function fixture(){
  const g=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true}),m=g.party[0];m.lv=22;
  const add=(id,q)=>{const o=makeFixedEquipmentGear(data.fixedEquipmentCatalog,g,id,q);g.storage.gear.push(o);return o};
  for(const model of data.fixedEquipmentCatalog.atStar(3))add(model.id,1);
  const upgrade=add(m.equip.weapon.id,3),body=add(m.equip.body.id,3);
  const group=magicStoneCatalog.weaponGroup(gearDef(data,m.equip.weapon).kind);
  const proc=magicStoneCatalog.listItems().find(s=>s.group===group&&s.effectId==='proc_poison'&&s.rank==='low');
  const normal=magicStoneCatalog.listItems().find(s=>s.group==='all'&&s.effectId==='atk_normal'&&s.rank==='low');
  g.magicStoneV1={...emptyMagicStoneState(),nextUid:4,instances:[
    {uid:'ms:1',itemId:proc.itemId,ownerMemberId:m.id,slotIndex:0},
    {uid:'ms:2',itemId:normal.itemId,ownerMemberId:null,slotIndex:null},
    {uid:'ms:3',itemId:normal.itemId,ownerMemberId:g.party[1].id,slotIndex:0}
  ]};
  m.magicStoneLocks=['ms:1'];m.equipmentLocks={body:true};
  return {g,m,upgrade,body,group};
}
function spec(m,r,mode){
  const equipment=Object.fromEntries(SLOTS.map(s=>[s,r.equip[s]?.uid??null]));
  const stoneUids=Array(4).fill(null);for(const stone of r.stones)stoneUids[stone.slotIndex]=stone.uid;
  return {memberId:m.id,equipment,stoneUids,mode};
}
for(const mode of ['equipment','stones','both'])test('pure recommendation, valid owner/locks and idempotency '+mode,()=>{
  const {g,m,group}=fixture(),before=structuredClone(g);
  const r=recommendAutoLoadout(data,g,m,{mode,targetStar:3}),again=recommendAutoLoadout(data,g,m,{mode,targetStar:3});
  assert.deepEqual(r,again);assert.deepEqual(g,before);
  assert.equal(r.equip.body.uid,m.equip.body.uid);
  assert.equal(r.stones.find(s=>s.uid==='ms:1')?.slotIndex,0);
  assert.ok(!r.stones.some(s=>s.uid==='ms:3'));
  assert.equal(magicStoneCatalog.weaponGroup(gearDef(data,r.equip.weapon).kind),group);
  if(mode==='equipment')assert.deepEqual(r.stones,equippedMagicStones(g,m.id));
  if(mode==='stones')assert.deepEqual(r.equip,m.equip);
  const {draft}=previewRecommendedLoadout(data,g,spec(m,r,mode));
  assert.deepEqual(draft.storage.materials,g.storage.materials);assert.equal(draft.gold,g.gold);
  assert.ok(equipmentWeight(data,draft.party[0]).ok);
  const next=recommendAutoLoadout(data,draft,draft.party[0],{mode,targetStar:3});
  assert.equal(next.changedGear,0);assert.equal(next.changedStones,false);
  assert.ok(r.score>=r.beforeScore);
});
test('currently usable set skills are not disabled by optimization',()=>{
 const {g,m}=fixture();m.learned=['V2-warrior-A01'];m.loadout={actions:['V2-warrior-A01'],passives:[],ultimate:[]};
 const s=data.skills.get('V2-warrior-A01');assert.equal(skillWeaponBlock(data,m,s),'');
 const r=recommendAutoLoadout(data,g,m,{mode:'both',targetStar:3});
 assert.equal(skillWeaponBlock(data,{...m,equip:r.equip},s),'');
});
test('solver ignores illegally high-level and foreign-owned gear',()=>{
 const {g,m}=fixture();m.lv=1;
 const r=recommendAutoLoadout(data,g,m,{mode:'both',targetStar:3});
 assert.ok(Object.values(r.equip).filter(Boolean).every(x=>gearDef(data,x).star===1));
 const other=new Set(g.party.slice(1).flatMap(x=>Object.values(x.equip).filter(Boolean).map(y=>y.uid)));
 assert.ok(Object.values(r.equip).filter(Boolean).every(x=>!other.has(x.uid)));
});
