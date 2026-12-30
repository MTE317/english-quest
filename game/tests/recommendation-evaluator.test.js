import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {makeAutoEvaluator} from '../js/recommendation-evaluator.js';
import {rolePriorities} from '../js/recommendation-roles.js';
import {equipmentTargetStar} from '../js/destination-star.js';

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
  return {game,member,stone,evaluate:makeAutoEvaluator(data,game,member)};
}
test('attack, healing and control scores ignore stone effects and preserve the inputs',()=>{
  for(const [job,skill,weapon,ids] of [
    ['black_mage','V2-black_mage-A01','weapon_staff_1h_s1',['atk_magic','support_mp','elem_fire']],
    ['white_mage','V2-white_mage-A01','weapon_staff_1h_s1',['support_heal']],
    ['warrior','V2-warrior-A01','weapon_sword_1h_s1',['proc_poison','pursuit_dot']]
  ]){
    const {game,member,stone,evaluate}=fixture(job,skill,weapon);
    const gems=ids.map((id,i)=>stone(id,i)), before=structuredClone({member,gems});
    const base=evaluate(member);
    assert.ok(Number.isFinite(base));
    assert.equal(makeAutoEvaluator(data,game,member)(member,gems),base);
    assert.deepEqual({member,gems},before);
  }
  assert.ok(rolePriorities('warrior',[data.skills.get('V2-white_mage-A01')])[1]>rolePriorities('warrior',[])[1]);
});
test('each member uses their own ten-level band, including both endpoints',()=>{
  for(let lv=1;lv<=120;lv++)assert.equal(equipmentTargetStar({lv}),Math.floor((lv-1)/10)+1);
});
test('real fixed gear quality and star deficit produce finite and comparable scores',()=>{
  const {game,member,evaluate}=fixture();
  const better={...member,equip:{...member.equip,weapon:makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,member.equip.weapon.id,3)}};
  assert.ok(evaluate(better,[])>evaluate(member,[]));
  assert.equal(makeAutoEvaluator(data,game,member,{targetStar:1})(member),evaluate(member));
  const high={...member,equip:{...member.equip,weapon:makeFixedEquipmentGear(data.fixedEquipmentCatalog,game,'weapon_sword_1h_s3',0)}};
  assert.ok(evaluate(high)>evaluate(member));
});
test('all fifty live jobs and all 895 current catalog skills score finite without state writes',()=>{
  const {game,member}=fixture();
  let total=0;
  for(const s of data.skills.values()){
    if(!data.jobsById.has(s.job))continue;
    const m={...member,job:s.job,visitedJobs:[s.job],learned:[s.id],loadout:{actions:s.kind==='passive'||s.isFinal?[]:[s.id],passives:s.kind==='passive'?[s.id]:[],ultimate:s.isFinal?[s.id]:[]}};
    const before=structuredClone(m), score=makeAutoEvaluator(data,game,m)(m);
    assert.ok(Number.isFinite(score),s.id);assert.deepEqual(m,before,s.id);total++;
  }
  assert.equal(total,895);
});
