import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { equipmentArmorStats, weaponPower, computeStats, gearDef } from '../../js/character.js';
import { createStage7 } from './runtime.mjs';
import { stage7EquipmentCoverage, equipStage7Common } from './gear-runtime.mjs';

const data=await loadLiveData();
const game=createNewGame(data,defaultPartySpecs(data));
const master=process.env.EQ_STAGE7_MASTER?JSON.parse(readFileSync(process.env.EQ_STAGE7_MASTER,'utf8')):null;
const fallback={
  sword_t2:{id:'sword_t2',slot:'weapon',star:1,category:'sword',hands:1,name:'鉄の剣',weight:3,base:{weaponPower:30}},
  light_head_t2:{id:'light_head_t2',slot:'head',star:1,category:'light',name:'旅人の布帽',weight:1,base:{DEF:3,HP:2,MP:3,RES:5}},
  staff_t2:{id:'staff_t2',slot:'weapon',star:1,category:'staff',hands:1,name:'鉄の杖',weight:3,base:{weaponPower:26},spellSupport:13},
};
const row=id=>master?.equipment?.find(x=>x.id===id)??fallback[id];

test('common +0 physical weapon and armor pass unchanged authored values to engine',()=>{
  const session=createStage7(data,game,{verification:true,sources:master??undefined});
  const member=session.game.party.find(m=>m.job==='warrior');
  const original=structuredClone(game);
  const before=computeStats(session.data,member);
  const w=equipStage7Common(session,member,'weapon',row('sword_t2'));
  assert.equal(weaponPower(session.data,member,w.gear),30);
  assert.equal(w.gear.enh,0);
  assert.deepEqual(w.gear.affixes,{});
  assert(session.game.storage.gear.some(g=>g.uid===w.replaced.uid));
  const oldHead=member.equip.head, prior=oldHead?equipmentArmorStats(session.data,member,oldHead):{def:0};
  const head=equipStage7Common(session,member,'head',row('light_head_t2'));
  assert.deepEqual(equipmentArmorStats(session.data,member,head.gear),{def:3,hp:2,mp:3,res:5});
  const after=computeStats(session.data,member);
  assert.equal(after.attack,30);
  assert.equal(after.def,before.def-prior.def+3);
  assert.equal(gearDef(session.data,head.gear).name,'旅人の布帽');
  assert.deepEqual(game,original);
  assert(!data.equipment.has(w.gear.id));
});

test('unsupported staff and candidate-only fixed effect are rejected without changing state',()=>{
  const session=createStage7(data,game,{verification:true,sources:master??undefined});
  const member=session.game.party.find(m=>m.job==='warrior');
  const before=structuredClone(session.game);
  assert(stage7EquipmentCoverage(session.data,row('staff_t2'),member).some(reason=>/magic/.test(reason)));
  assert.throws(()=>equipStage7Common(session,member,'weapon',row('staff_t2')),/magic/);
  assert.throws(()=>equipStage7Common(session,member,'weapon',{...row('sword_t2'),
    fixedEffects:[{id:'CUSTOM_TRIGGER',amount:1,registryStatus:'missing'}]}),/fixed effect/);
  assert.deepEqual(session.game,before);
});
