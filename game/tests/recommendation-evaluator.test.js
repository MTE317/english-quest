import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {makeAutoEvaluator} from '../js/recommendation-evaluator.js';
import {rolePriorities} from '../js/recommendation-roles.js';

const data=await loadLiveData({includeFixedEquipmentCatalog:true});
function fixture(job='warrior',id='V2-warrior-A01',weapon='weapon_sword_1h_s1'){
  const game=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
  const member=game.party[0];
  Object.assign(member,{job,lv:22,visitedJobs:[job],learned:id?[id]:[],loadout:{actions:id?[id]:[],passives:[],ultimate:[]}});
  member.equip.weapon=makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,weapon,0);
  member.equip.offhand=null;
  const group=magicStoneCatalog.weaponGroup(data.fixedEquipmentCatalog.get(weapon).subtype);
  const stone=(id,slotIndex=0,g=group)=>({uid:'ms:'+(slotIndex+1),slotIndex,ownerMemberId:member.id,
    itemId:magicStoneCatalog.listItems().find(s=>s.effectId===id&&['all',g].includes(s.group)&&s.rank==='low').itemId});
  return {game,member,stone,evaluate:makeAutoEvaluator(data,game,member,{targetStar:1})};
}
test('neutral evaluator bases values on active learned skills and scores only eligible action/group',()=>{
  const {evaluate,member,stone}=fixture('black_mage','V2-black_mage-A01','weapon_staff_1h_s1');
  const base=evaluate(member,[]);
  assert.ok(evaluate(member,[stone('atk_magic')])>base);
  assert.ok(evaluate(member,[stone('support_mp')])>base);
  assert.ok(evaluate(member,[stone('elem_fire')])>base);
  assert.equal(evaluate(member,[stone('support_heal')]),base);
  assert.equal(evaluate(member,[stone('elem_fire',0,'blade')]),base);
});
test('healing equipment values support stones; no healing skill means no benefit',()=>{
  const {evaluate,member,stone}=fixture('white_mage','V2-white_mage-A01','weapon_staff_1h_s1');
  const base=evaluate(member,[]);
  assert.ok(evaluate(member,[stone('support_heal')])>base);
  assert.equal(evaluate(member,[stone('atk_magic')]),base);
  const blank=fixture('white_mage',null,'weapon_staff_1h_s1');
  assert.equal(blank.evaluate(blank.member,[blank.stone('support_heal')]),blank.evaluate(blank.member,[]));
  assert.ok(rolePriorities('warrior',[data.skills.get('V2-white_mage-A01')])[1]>rolePriorities('warrior',[])[1]);
});
test('eligible proc and pursuit interact without double credit or mutation',()=>{
  const {evaluate,game,member,stone}=fixture();
  const proc=stone('proc_poison'),pursuit=stone('pursuit_dot',1);
  const before=structuredClone({game,member,proc,pursuit});
  const base=evaluate(member,[]);
  const procValue=evaluate(member,[proc]),pursuitValue=evaluate(member,[pursuit]),both=evaluate(member,[proc,pursuit]);
  assert.ok(procValue>base&&pursuitValue>base);
  assert.ok(both-procValue>pursuitValue-base);
  assert.equal(evaluate(member,[proc,{...proc,uid:'ms:4',slotIndex:3}]),procValue);
  assert.equal(evaluate(member,[proc,proc]),procValue);
  assert.deepEqual({game,member,proc,pursuit},before);
});
test('real fixed gear quality and star deficit produce finite and comparable scores',()=>{
  const {game,member,evaluate}=fixture();
  const better={...member,equip:{...member.equip,weapon:makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,member.equip.weapon.id,3)}};
  assert.ok(evaluate(better,[])>evaluate(member,[]));
  assert.ok(makeAutoEvaluator(data,game,member,{targetStar:3})(member,[])<evaluate(member,[]));
});
test('all fifty live jobs and all 850 current catalog skills score finite without state writes',()=>{
  const {game,member}=fixture();
  let total=0;
  for(const s of data.skills.values()){
    if(!data.jobsById.has(s.job))continue;
    const m={...member,job:s.job,visitedJobs:[s.job],learned:[s.id],loadout:{actions:s.kind==='passive'||s.isFinal?[]:[s.id],passives:s.kind==='passive'?[s.id]:[],ultimate:s.isFinal?[s.id]:[]}};
    const before=structuredClone(m), score=makeAutoEvaluator(data,game,m,{targetStar:3})(m,[]);
    assert.ok(Number.isFinite(score),s.id);assert.deepEqual(m,before,s.id);total++;
  }
  assert.equal(total,850);
});
