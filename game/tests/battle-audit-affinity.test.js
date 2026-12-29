import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {maxHp,maxMp} from '../js/character.js';
import {makeFixedEquipmentGear,FIXED_EQUIPMENT_SCHEMA} from '../js/fixed-equipment.js';
import {createBattle,makeEnemy,setPending,resolvePending,skillAffinityTargets,collectBattleHits} from '../js/battle.js';
import {emptyMagicStoneState,expeditionMagicStoneSnapshot} from '../js/magic-stone-state.js';
import {learnMonsterElements} from '../js/monster-knowledge.js';

const d=await loadLiveData({fixedEquipmentPublicRelease:true});

function scene({stone=true,snapshot=true,temporary=false,skillId=null,job=null,strongWeak=['fire'],immune=['slash']}={}) {
  const g=createNewGame(d,defaultPartySpecs(d)),m=g.party[0];
  m.lv=25;if(job)m.job=job;m.equipmentSchema=FIXED_EQUIPMENT_SCHEMA;
  m.equip={weapon:makeFixedEquipmentGear(d.fixedEquipmentCatalog,g,'weapon_sword_1h_s1',0)};
  m.learned=skillId?[skillId]:[];m.loadout={actions:skillId?[skillId]:[],passives:[]};m.persist=[];
  m.hp=maxHp(d,m);m.mp=maxMp(d,m);
  const itemId='gem_blade_elem_fire_low';
  if(stone)g.magicStoneV1={...emptyMagicStoneState(),nextUid:2,instances:[{uid:'ms:1',itemId,ownerMemberId:m.id,slotIndex:0}]};
  const enemy=Object.assign(makeEnemy(d,'goblin',{lv:1}),{hp:100000,maxHp:100000,def:0,res:0,evasion:0,weak:[],resist:[],strongWeak,immune});
  const b=createBattle(d,g,{enemies:[enemy],seed:110,expeditionStoneSnapshot:snapshot?expeditionMagicStoneSnapshot(g):null});
  assert.equal(Boolean(b.magicStoneLoadouts),stone&&snapshot);
  b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};
  if(temporary)b.allies[0].weaponEnchant={element:'ice',remaining:2};
  const action=skillId?{type:'skill',skillId,target:0}:{type:'attack',target:0};
  const preview=()=>skillAffinityTargets(d,g,b,0,action,[0]).get(0);
  const hit=()=>{
    setPending(b,action,{});
    let resolve;
    const hits=collectBattleHits(b,()=>{resolve=resolvePending(d,g,b,true);});
    assert.ok(!resolve.blocked,resolve.blocked);
    return hits.find(x=>x.target.side==='enemy');
  };
  return {g,b,enemy,preview,hit};
}

test('magic stone preview uses converted affinity and hides unknown converted attributes without changing battle/save',()=>{
  const c=scene();
  learnMonsterElements(c.g,c.enemy,['slash']);
  const before=structuredClone({g:c.g,b:c.b});
  assert.equal(c.preview(),undefined,'fire is still unknown; do not reveal old slash-only immune label');
  assert.deepEqual({g:c.g,b:c.b},before);
  learnMonsterElements(c.g,c.enemy,['fire']);
  const knownBefore=structuredClone({g:c.g,b:c.b});
  assert.equal(c.preview(),'resist','slash immune plus 12% fire at 2x yields 0.24');
  assert.deepEqual({g:c.g,b:c.b},knownBefore);
  const hit=c.hit();
  assert.ok(hit.damage>0);
  assert.equal(hit.effectiveness,'resist');
});

test('without a persisted departure stone, actual and preview remain native; temporary replacement takes priority',()=>{
  for(const opts of [{stone:false},{snapshot:false}]){
    const c=scene(opts);
    learnMonsterElements(c.g,c.enemy,['slash']);
    assert.equal(c.preview(),'immune');
    assert.equal(c.hit().effectiveness,'immune');
  }
  const c=scene({temporary:true,immune:['slash','fire'],strongWeak:['ice']});
  learnMonsterElements(c.g,c.enemy,['ice']);
  assert.equal(c.preview(),'strongWeak');
  assert.equal(c.hit().effectiveness,'strongWeak');
});

// Fixed physical C8 and composed weapon/skill C50 both use the same conversion path in the target picker.
test('fixed physical and mixed authored skill previews use post-conversion shares',()=>{
  for(const opts of [
    {skillId:'V2-warrior-A01'},
    {skillId:'V2-hunter-A05',job:'hunter',immune:['slash','wind']}
  ]){
    const c=scene(opts);
    learnMonsterElements(c.g,c.enemy,['slash','wind']);
    assert.equal(c.preview(),undefined);
    learnMonsterElements(c.g,c.enemy,['fire']);
    assert.equal(c.preview(),'resist');
    const hit=c.hit();
    assert.ok(hit.damage>0);
    assert.equal(hit.effectiveness,'resist');
  }
});
