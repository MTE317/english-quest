import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {computeStats,maxHp,maxMp,attackSpellPower,scytheSpellPower,commonWeaponSupport} from '../js/character.js';
import {FIXED_EQUIPMENT_SCHEMA,makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {FIXED_SCYTHE_MAGIC_IDS,FIXED_INDIRECT_ATTACK_IDS,fixedScytheSpellEligible,isFixedPersonalDirect} from '../js/fixed-equipment-combat.js';
import {attackProfile,createBattle,makeEnemy,setPending,resolvePending} from '../js/battle.js';
import {equippedProficiency,proficiency,design} from '../js/f2.js';
import {equippedShieldType,skillEquipmentBlock} from '../js/skill-equipment.js';

test('live canonical skill rules and fixed weapon references agree with battle profile',async()=>{
  const d=await loadLiveData({includeFixedEquipmentCatalog:true}),c=d.fixedEquipmentCatalog;
  const game=createNewGame(d,defaultPartySpecs(d)),m=game.party[0];
  m.lv=110;m.equipmentSchema=FIXED_EQUIPMENT_SCHEMA;m.equip={};m.learned=[];m.loadout={actions:[],passives:[]};
  const make=(model,q=0)=>makeFixedEquipmentGear(c,game,model.id,q);
  const enemy=makeEnemy(d,'goblin',{lv:1});
  for(const model of c.models.filter(x=>x.category==='weapon')){
    m.equip={weapon:make(model,3)};
    const p=attackProfile(d,m,{},enemy,null);
    assert.equal(p.wt.id,model.subtype);
    assert.deepEqual(p.wt.elements,model.fixed.native_element.split('|'));
    assert.deepEqual(p.wt.traits,{});
    if(m.skillRefreshVersion>=15)assert.deepEqual([...p.basicShares.keys()],model.fixed.native_element.split('|'));
    assert.equal(commonWeaponSupport(d,m,m.equip.weapon),c.get('weapon_sword_1h_s'+model.star).qualityBase[3].weapon);
  }
  for(const type of new Set(c.models.filter(x=>x.category==='weapon').map(x=>x.subtype))){
    m.equip={weapon:make(c.models.find(x=>x.subtype===type&&x.category==='weapon'))};
    for(const s of d.skills.values()){
      assert.equal(equippedProficiency(d,m,s),proficiency(design(s),d.weaponTypes.get(type).name));
      assert.equal(typeof skillEquipmentBlock(d,m,s),'string');
    }
  }
  const scythe=c.get('weapon_scythe_2h_s12');m.equip={weapon:make(scythe,3)};
  for(const id of FIXED_SCYTHE_MAGIC_IDS){
    const s=d.skills.get(id);assert.ok(s,id);
    assert.equal(fixedScytheSpellEligible(s),true,id);
    assert.equal(attackSpellPower(d,m,s),scytheSpellPower(d,m),id);
  }
  for(const id of FIXED_INDIRECT_ATTACK_IDS){
    const s=d.skills.get(id);assert.ok(s,id);
    assert.equal(isFixedPersonalDirect(s,{voluntary:true}),false,id);
    assert.equal(attackSpellPower(d,m,s),0,id);
  }
  const sword=c.get('weapon_sword_1h_s12');
  const shield=c.models.find(x=>x.category==='shield'&&x.subtype==='shield'&&x.star===12);
  m.equip={weapon:make(sword),offhand:make(shield)};
  assert.equal(equippedShieldType(d,m),'shield');
  assert.equal(skillEquipmentBlock(d,m,{effect:{rules:{requires_shield:true}}}),'');
  m.equip={weapon:make(sword)};
  assert.notEqual(skillEquipmentBlock(d,m,{effect:{rules:{requires_shield:true}}}),'');
});

test('real selected whip normal attacks use fixed quality and do not auto-hit the second target',async()=>{
  const d=await loadLiveData({includeFixedEquipmentCatalog:true}),c=d.fixedEquipmentCatalog;
  const whip=c.models.find(x=>x.category==='weapon'&&x.subtype==='whip'&&x.star===12);
  function run(q,seed){
    const g=createNewGame(d,defaultPartySpecs(d)),m=g.party[0];
    m.lv=110;m.equipmentSchema=FIXED_EQUIPMENT_SCHEMA;
    m.equip={weapon:makeFixedEquipmentGear(c,g,whip.id,q)};
    m.loadout={actions:[],passives:[]};m.learned=[];m.persist=[];
    m.hp=maxHp(d,m);m.mp=maxMp(d,m);
    const enemies=[0,1].map(()=>Object.assign(makeEnemy(d,'goblin',{lv:1}),{hp:100000,maxHp:100000,def:0,res:0,evasion:0}));
    const ledger={m2:true};
    const b=createBattle(d,g,{enemies,seed,fixedPhoenixUsed:ledger});
    assert.deepEqual(b.fixedPhoenixUsed,ledger);assert.notEqual(b.fixedPhoenixUsed,ledger);
    b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};
    const before=b.enemies.map(x=>x.hp);
    setPending(b,{type:'attack',target:0},{});const result=resolvePending(d,g,b,true);
    assert.ok(!result.blocked,result.blocked);
    assert.equal(b.enemies[1].hp,before[1]);
    return before[0]-b.enemies[0].hp;
  }
  let lower=0,upper=0;
  for(let seed=100;seed<112;seed++){lower+=run(0,seed);upper+=run(3,seed);}
  assert.ok(lower>0);assert.ok(upper>lower, 'quality must improve actual damage, not just preview');
});
