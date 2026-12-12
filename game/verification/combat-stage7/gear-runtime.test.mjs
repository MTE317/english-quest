import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { equipmentArmorStats, weaponPower, computeStats, gearDef, gearEffects } from '../../js/character.js';
import { equipmentWeight } from '../../js/equipment-weight.js';
import { allyElementMultiplier, makeEnemy, nextTurn } from '../../js/battle.js';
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
  cr1_ring:{id:'cr1_ring',slot:'accessory',star:1,category:'ring',name:'小鬼の指輪',weight:0,base:{STR:3},fixedEffects:[{id:'NORMAL_DMG',amount:6,registryStatus:'linked'}]},
  craft_resist_elem_res_slash:{id:'craft_resist_elem_res_slash',slot:'accessory',star:1,category:'ring',name:'刃除けの指輪',weight:0,base:{STR:3},fixedEffects:[{id:'ELEM_RES:slash',amount:8,registryStatus:'linked'}]},
  ring_t2:{id:'ring_t2',slot:'accessory',star:1,category:'ring',name:'赤銅の指輪',weight:0,base:{STR:4}},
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

test('designed accessory and a current common affix affect real combat once in two zero-weight slots',()=>{
  const ring=row('cr1_ring');
  const run=(position,enchantment=0,withFixed=true)=>{
    const session=createStage7(data,game,{verification:true,sources:master??undefined});
    const member=session.game.party.find(m=>m.job==='warrior');
    const before=computeStats(session.data,member);
    const weight=equipmentWeight(session.data,member);
    const opts={rarity:'rare',enhancement:enchantment,affixPositions:position};
    const a=equipStage7Progression(session,member,'accessory1',withFixed?ring:{...ring,fixedEffects:[]},opts);
    const b=equipStage7Common(session,member,'accessory2',row('ring_t2'));
    assert(a.gear.uid!==b.gear.uid);
    assert.deepEqual(equipmentWeight(session.data,member),weight);
    assert.equal(gearEffects(a.gear,a.def,session.data,member).NORMAL_DMG,withFixed?6:undefined);
    assert.equal(equipmentArmorStats(session.data,member,b.gear).str,4);
    const stats=computeStats(session.data,member);
    assert((stats.str??0)>(before.str??0));
    const enemy=makeEnemy(session.data,'goblin',{lv:1});
    enemy.hp=10000;enemy.maxHp=10000;enemy.evasion=0;
    const battle=startStage7Battle(session,{enemies:[enemy],seed:51,firstBattle:true});
    battle.turn={side:'ally',i:session.game.party.indexOf(member),bleedProcessed:true};
    stage7Resolve(session,battle,{type:'attack',target:0},{wordId:'gear-affix-test'},true);
    return {damage:10000-enemy.hp,affix:a.gear.affixes.STR,stat:stats.str,
      base:equipmentArmorStats(session.data,member,a.gear).str};
  };
  const plain=run({},0,false);
  const noAffix=run({});
  const withAffix=run({STR:1});
  const enhanced=run({STR:1},10);
  assert(plain.damage>0&&noAffix.damage>plain.damage&&withAffix.damage>noAffix.damage);
  assert.equal(noAffix.stat,plain.stat);
  assert.equal(withAffix.base,noAffix.base);
  assert.equal(withAffix.stat-noAffix.stat,Math.ceil(withAffix.affix));
  assert.equal(enhanced.affix,withAffix.affix);
  assert(enhanced.base>withAffix.base&&enhanced.damage>withAffix.damage);
});

test('affix position, slot budget, unsupported triggers, and fixed duplicate validation preserve state',()=>{
  const session=createStage7(data,game,{verification:true,sources:master??undefined});
  const member=session.game.party.find(m=>m.job==='warrior'),original=structuredClone(session.game);
  const defs=session.data.equipment;
  const attempt=(affixPositions,rarity='rare')=>equipStage7Progression(session,member,'accessory1',row('cr1_ring'),{rarity,affixPositions});
  assert.throws(()=>attempt({STR:0},'common'),/slot count/);
  assert.throws(()=>attempt({STR:0,DEX:0,HP:0}),/slot count/);
  assert.throws(()=>attempt({STR:1.1}),/Unsupported/);
  assert.throws(()=>attempt({'STATUS_ON_HIT:poison':0}),/Unsupported/);
  assert.throws(()=>attempt({NORMAL_DMG:0}),/Unsupported/);
  assert.throws(()=>equipStage7Common(session,member,'accessory1',{...row('ring_t2'),base:{MAG:4}}),/primary/);
  assert.deepEqual(session.game,original);
  assert.equal(session.data.equipment,defs);
});

test('elemental resistance rolls affect matching real enemy hits only; fixed accessory base is not reduced twice',()=>{
  const specialist=row('craft_resist_elem_res_slash');
  const standard=row('ring_t2');
  const sample=(element,mode,enhancement,enemySplit)=>{
    const session=createStage7(data,game,{verification:true,sources:master??undefined});
    const i=session.game.party.findIndex(m=>m.job==='warrior'), member=session.game.party[i];
    const variant=mode==='fixed'?specialist:mode==='weakness'
      ?{...specialist,fixedEffects:[{...specialist.fixedEffects[0],amount:-8}]}:{...standard,base:specialist.base};
    const affixPositions=mode==='rolled'?{'ELEM_RES:slash':1}:{};
    const gear=equipStage7Progression(session,member,'accessory1',variant,{rarity:'rare',enhancement,affixPositions});
    const enemy=makeEnemy(session.data,'goblin',{lv:11});
    enemy.magicRate=0;enemy.skillProfile=null;enemy.attackElement=element;enemy.sureHit=true;
    enemy.str=60;
    const battle=startStage7Battle(session,{enemies:[enemy],seed:51,firstBattle:true},{enemySplit});
    session.game.party.forEach((m,j)=>{if(j!==i)m.hp=0;else m.hp=5000});
    battle.turn=null;
    battle.queue=[{side:'enemy',i:0},{side:'ally',i}];
    const expected=allyElementMultiplier(session.data,session.game,battle,i,element);
    nextTurn(session.data,session.game,battle);
    const damage=5000-member.hp;
    if(mode==='fixed') {
      const equipped=structuredClone(gear.gear);
      const next=equipStage7Common(session,member,'accessory1',variant);
      assert.notEqual(next.gear.uid,equipped.uid);
      assert.deepEqual(session.game.storage.gear.find(g=>g.uid===equipped.uid),equipped);
    }
    assert(!data.equipment.has(gear.gear.id));
    return {base:equipmentArmorStats(session.data,member,gear.gear).str, damage, expected,
      resist:gearEffects(gear.gear,gear.def,session.data,member)['ELEM_RES:slash']??0};
  };
  for(const enemySplit of [false,true]){
    const plain=sample('slash','plain',0,enemySplit);
    const fixed=sample('slash','fixed',0,enemySplit);
    const rolled=sample('slash','rolled',0,enemySplit);
    assert.equal(fixed.base,plain.base);
    assert.equal(fixed.resist,8);
    assert.equal(fixed.expected,0.92);
    assert(fixed.damage<plain.damage&&fixed.damage>0);
    assert(rolled.resist>0&&rolled.damage<plain.damage);
    assert(sample('slash','weakness',0,enemySplit).damage>plain.damage);
    assert.equal(sample('pierce','fixed',0,enemySplit).damage,sample('pierce','plain',0,enemySplit).damage);
    const enhanced=sample('slash','fixed',10,enemySplit);
    assert(enhanced.base>fixed.base);
    assert.equal(enhanced.resist,fixed.resist);
  }
});
