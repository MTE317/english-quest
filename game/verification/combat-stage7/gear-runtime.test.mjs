import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { equipmentArmorStats, weaponPower, computeStats, gearDef, gearEffects } from '../../js/character.js';
import { makeEnemy } from '../../js/battle.js';
import { createStage7,startStage7Battle,stage7Resolve } from './runtime.mjs';
import { stage7EquipmentCoverage, equipStage7Common, equipStage7Progression } from './gear-runtime.mjs';

const data=await loadLiveData();
const game=createNewGame(data,defaultPartySpecs(data));
const master=process.env.EQ_STAGE7_MASTER?JSON.parse(readFileSync(process.env.EQ_STAGE7_MASTER,'utf8')):null;
const fallback={
  sword_t2:{id:'sword_t2',slot:'weapon',star:1,category:'sword',hands:1,name:'鉄の剣',weight:3,base:{weaponPower:30}},
  light_head_t2:{id:'light_head_t2',slot:'head',star:1,category:'light',name:'旅人の布帽',weight:1,base:{DEF:3,HP:2,MP:3,RES:5}},
  dr1_guard_sword:{id:'dr1_guard_sword',slot:'weapon',star:1,category:'sword',hands:1,name:'衛兵の剣',weight:3,base:{weaponPower:27},fixedEffects:[{id:'DEF',amount:3,registryStatus:'linked'}]},
  greatsword_t2:{id:'greatsword_t2',slot:'weapon',star:1,category:'greatsword',hands:2,name:'鉄の大剣',weight:6,base:{weaponPower:47}},
  small_shield_t1:{id:'small_shield_t1',slot:'shield',star:1,category:'small_shield',name:'小盾',weight:2,base:{DEF:4,HP:0,MP:0,RES:1}},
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


test('engine rarity/strength is applied once to authored weapons, preserving the ★1 gap reference',()=>{
  const session=createStage7(data,game,{verification:true,sources:master??undefined});
  const member=session.game.party.find(m=>m.job==='warrior');
  const sightings=[];
  for(const [rarity,enhancement] of [['common',0],['rare',0],['rare',5],['rare',10],['epic',10]]){
    const {gear}=equipStage7Progression(session,member,'weapon',row('sword_t2'),{rarity,enhancement});
    assert.equal(gear.rarity,rarity);assert.equal(gear.enh,enhancement);
    sightings.push(weaponPower(session.data,member,gear));
    assert.deepEqual(gear.affixes,{});
  }
  assert.deepEqual(sightings,[30,39,45,52,58]);
  assert.equal(session.game.storage.gear.filter(g=>g.id==='__stage7_progression_sword_t2').length,4);
  assert(!data.equipment.has('__stage7_progression_sword_t2'));
  const before=structuredClone(session.game);
  const collision={...row('sword_t2'),base:{weaponPower:31}};
  assert.throws(()=>equipStage7Progression(session,member,'weapon',collision),/Conflicting/);
  assert.deepEqual(session.game,before);
});

test('quality curves preserve armor cohorts and never amplify supported flat fixed properties',()=>{
  const load=()=>{
    const session=createStage7(data,game,{verification:true,sources:master??undefined});
    return {session,member:session.game.party.find(m=>m.job==='warrior')};
  };
  const first=load(),second=load();
  equipStage7Common(second.session,second.member,'head',row('light_head_t2'));
  const stats=({session,member},rarity,enhancement)=>{
    const {gear}=equipStage7Progression(session,member,'head',row('light_head_t2'),{rarity,enhancement});
    return equipmentArmorStats(session.data,member,gear);
  };
  const neutral=stats(first,'common',0);
  assert.deepEqual(neutral,{def:3,hp:2,mp:3,res:5});
  const advanced=stats(first,'rare',10);
  assert.deepEqual(stats(second,'rare',10),advanced);
  assert(advanced.def>neutral.def);
  const perGear=enhancement=>{
    const {session,member}=load();
    const {gear,def}=equipStage7Progression(session,member,'weapon',row('dr1_guard_sword'),{rarity:'rare',enhancement});
    return gearEffects(gear,def,session.data,member);
  };
  assert.equal(perGear(0).DEF,3);
  assert.equal(perGear(10).DEF,3);
});

test('two-handed progression obeys shield rules, invalid values are transactional, and a real attack uses the enhanced weapon',()=>{
  const ctx=()=>{
    const session=createStage7(data,game,{verification:true,sources:master??undefined});
    const member=session.game.party.find(m=>m.job==='warrior');
    return {session,member};
  };
  const blocked=ctx();
  const knight=blocked.session.game.party.find(m=>m.job==='knight');
  equipStage7Progression(blocked.session,knight,'offhand',row('small_shield_t1'));
  assert(knight.equip.offhand);
  const original=structuredClone(blocked.session.game);
  assert.throws(()=>equipStage7Progression(blocked.session,knight,'weapon',row('greatsword_t2'),{rarity:'rare'}));
  assert.throws(()=>equipStage7Progression(blocked.session,blocked.member,'weapon',row('sword_t2'),{rarity:'unique'}),/Invalid/);
  assert.throws(()=>equipStage7Progression(blocked.session,blocked.member,'weapon',row('sword_t2'),{enhancement:11}),/Invalid/);
  assert.deepEqual(blocked.session.game,original);
  const strike=enhancement=>{
    const {session,member}=ctx();
    const {gear}=equipStage7Progression(session,member,'weapon',row('greatsword_t2'),{enhancement});
    const before=weaponPower(session.data,member,gear);
    const enemy=makeEnemy(session.data,'goblin',{lv:1});
    enemy.hp=10000;enemy.maxHp=10000;enemy.evasion=0;
    const battle=startStage7Battle(session,{enemies:[enemy],seed:51,firstBattle:true});
    battle.turn={side:'ally',i:session.game.party.indexOf(member),bleedProcessed:true};
    stage7Resolve(session,battle,{type:'attack',target:0},{wordId:'gear-progression-test'},true);
    return {power:before,damage:10000-enemy.hp};
  };
  const a=strike(0),b=strike(10);
  assert.equal(a.power,47);
  assert(a.damage>0&&b.damage>a.damage);
});
