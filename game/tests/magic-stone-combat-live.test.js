import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {maxHp,maxMp} from '../js/character.js';
import {FIXED_EQUIPMENT_SCHEMA,makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {createBattle,makeEnemy,setPending,resolvePending} from '../js/battle.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot} from '../js/magic-stone-state.js';

test('fixed weapon actual selected normal: same seeded roll, real element resistance, absent snapshot fails closed',async()=>{
  const d=await loadLiveData({includeFixedEquipmentCatalog:true}),c=d.fixedEquipmentCatalog;
  const sword=c.get('weapon_sword_1h_s1');
  assert.ok(sword);
  function run({seed,items=[],snapshot=true,weak=[],immune=[],def=0,res=0,enchant=false}){
    const g=createNewGame(d,defaultPartySpecs(d)),m=g.party[0];
    m.lv=40;m.equipmentSchema=FIXED_EQUIPMENT_SCHEMA;
    m.equip={weapon:makeFixedEquipmentGear(c,g,sword.id,0)};
    m.loadout={actions:[],passives:[]};m.learned=[];m.persist=[];
    m.hp=maxHp(d,m);m.mp=maxMp(d,m);
    g.magicStoneV1={...emptyMagicStoneState(),nextUid:items.length+1,
      instances:items.map((itemId,i)=>({uid:'ms:'+(i+1),itemId,ownerMemberId:m.id,slotIndex:i}))};
    const enemy=Object.assign(makeEnemy(d,'goblin',{lv:1}),{hp:100000,maxHp:100000,def,res,evasion:0,weak,resist:[],strongWeak:[],immune});
    const b=createBattle(d,g,{enemies:[enemy],seed,expeditionStoneSnapshot:snapshot?expeditionMagicStoneSnapshot(g):null});
    assert.equal(Boolean(b.magicStoneLoadouts),Boolean(snapshot&&items.length));
    b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};
    if(enchant)b.allies[0].weaponEnchant={element:'ice',remaining:2};
    setPending(b,{type:'attack',target:0},{});const result=resolvePending(d,g,b,true);
    assert.ok(!result.blocked,result.blocked);
    assert.equal(b.magicStoneRoot,undefined);
    return {damage:100000-b.enemies[0].hp,rng:b.rng,mp:m.mp};
  }
  // Same defense and seed: the converted part replaces slash even when fire is immune.
  const seed=110, plainHit=run({seed}).damage;
  assert.ok(plainHit>0);
  for(const [rank,share] of [['low',.20],['mid',.40],['high',.60]]){
    const items=['gem_blade_elem_fire_'+rank];
    assert.equal(run({seed,items}).damage,plainHit);
    assert.ok(Math.abs(run({seed,items,immune:['fire']}).damage-plainHit*(1-share))<=1);
    assert.ok(Math.abs(run({seed,items,weak:['fire']}).damage-plainHit*(1+.5*share))<=1);
  }
  const attack='gem_all_atk_normal_low',element='gem_blade_elem_fire_low';
  let plain=0,boosted=0,weakPlain=0,weakStone=0,immunePlain=0,immuneStone=0;
  for(let seed=100;seed<112;seed++){
    const baseline=run({seed});
    const power=run({seed,items:[attack]});
    assert.deepEqual(run({seed,items:['gem_all_atk_hit_mid']}),baseline);
    assert.deepEqual(run({seed,items:[attack],snapshot:false}),baseline);
    assert.equal(baseline.rng,power.rng);assert.equal(baseline.mp,power.mp);
    plain+=baseline.damage;boosted+=power.damage;
    const wp=run({seed,weak:['fire'],def:70,res:0}),ws=run({seed,weak:['fire'],def:70,res:0,items:[element]});
    weakPlain+=wp.damage;weakStone+=ws.damage;assert.equal(wp.rng,ws.rng);
    const ip=run({seed,immune:['fire']}),is=run({seed,immune:['fire'],items:[element]});
    immunePlain+=ip.damage;immuneStone+=is.damage;assert.equal(ip.rng,is.rng);
    assert.deepEqual(run({seed,items:[element],enchant:true}),run({seed,enchant:true}));
  }
  assert.ok(plain>0);assert.ok(boosted>plain);assert.ok(boosted<=plain*1.5+12);
  assert.ok(weakStone>weakPlain);assert.ok(immuneStone<immunePlain);
});
