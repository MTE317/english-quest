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
import {emptyMagicStoneState} from '../js/magic-stone-state.js';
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
function spec(m,r){
  const equipment=Object.fromEntries(SLOTS.map(s=>[s,r.equip[s]?.uid??null]));
  return {memberId:m.id,equipment};
}
test('pure equipment search preserves owners and locks, including after repeated use',()=>{
  const {g,m,group}=fixture(),before=structuredClone(g);
  const r=recommendAutoLoadout(data,g,m),again=recommendAutoLoadout(data,g,m);
  assert.deepEqual(r,again);assert.deepEqual(g,before);
  assert.equal(r.equip.body.uid,m.equip.body.uid);
  assert.ok(!Object.hasOwn(r,'stones'));
  assert.equal(magicStoneCatalog.weaponGroup(gearDef(data,r.equip.weapon).kind),group);
  const {draft}=previewRecommendedLoadout(data,g,spec(m,r));
  assert.deepEqual(draft.magicStoneV1,before.magicStoneV1);
  assert.deepEqual(draft.storage.materials,g.storage.materials);assert.equal(draft.gold,g.gold);
  assert.ok(equipmentWeight(data,draft.party[0]).ok);
  const next=recommendAutoLoadout(data,draft,draft.party[0]);
  assert.equal(next.changedGear,0);
  assert.ok(r.score>=r.beforeScore);
});
test('currently usable set skills are not disabled by optimization',()=>{
 const {g,m}=fixture();m.learned=['V2-warrior-A01'];m.loadout={actions:['V2-warrior-A01'],passives:[],ultimate:[]};
 const s=data.skills.get('V2-warrior-A01');assert.equal(skillWeaponBlock(data,m,s),'');
 const r=recommendAutoLoadout(data,g,m);
 assert.equal(skillWeaponBlock(data,{...m,equip:r.equip},s),'');
});
test('solver accepts higher-star drops at Lv1 and ignores foreign-owned gear',()=>{
 const {g,m}=fixture();m.lv=1;
 const r=recommendAutoLoadout(data,g,m);
 assert.ok(Object.values(r.equip).filter(Boolean).some(x=>gearDef(data,x).star===3));
 assert.ok(equipmentWeight(data,{...m,equip:r.equip}).ok);
 const other=new Set(g.party.slice(1).flatMap(x=>Object.values(x.equip).filter(Boolean).map(y=>y.uid)));
 assert.ok(Object.values(r.equip).filter(Boolean).every(x=>!other.has(x.uid)));
});

test('previous destinations, explicit star overrides and available stones leave the same score and kit',()=>{
  const {g,m}=fixture();
  delete m.magicStoneLocks;
  g.magicStoneV1=emptyMagicStoneState();
  const expected=recommendAutoLoadout(data,g,m);
  for(const rank of [1,12]){
    const node=data.worldRoutes.nodes.find(n=>!n.pending&&n.rank===rank);
    g.worldJourney.lastDeparture={dungeonId:node.id};
    assert.deepEqual(recommendAutoLoadout(data,g,m,{targetStar:rank}),expected);
  }
  const common=magicStoneCatalog.listItems().find(s=>s.group==='all'&&s.effectId==='atk_normal'&&s.rank==='low');
  g.magicStoneV1.nextUid=3;
  g.magicStoneV1.instances=[
    {uid:'ms:1',itemId:common.itemId,ownerMemberId:m.id,slotIndex:0},
    {uid:'ms:2',itemId:common.itemId,ownerMemberId:null,slotIndex:null}
  ];
  assert.deepEqual(recommendAutoLoadout(data,g,m),expected);
  for(const mode of ['both','stones'])assert.throws(()=>recommendAutoLoadout(data,g,m,{mode}),/装備のみ/);
});
