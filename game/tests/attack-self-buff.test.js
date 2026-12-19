import assert from 'node:assert/strict';
import {test} from 'node:test';
import {battleStats,createBattle,makeEnemy,resolvePending,setPending} from '../js/battle.js';
import {defaultPartySpecs} from '../js/game-state.js';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {equippedGame} from './combat-fixtures.js';
const base=await loadLiveData({legacySkillFixtures:true});
const id='test_only_attack_self_def';

function fixture({targets='all', dodge=0, invalid=false}={}){
  const skills=new Map(base.skills),orig=skills.get('warrior_A01');
  skills.set(id,{...orig,id,effect:{...orig.effect,tgt:targets,rules:{attack_self_buff:{
    values:invalid?{unknown:.2}:{def:.2},turns:3}}}});
  const data={...base,skills};
  const game=equippedGame({...data,skillRefresh:undefined},defaultPartySpecs(data));
  const actor=game.party[0];
  actor.learned.push(id);actor.loadout.actions.push(id);actor.mp=40;
  const enemies=[0,1].map(()=>Object.assign(makeEnemy(data,'slime',{lv:4}),{hp:99999,maxHp:99999,evasion:dodge}));
  const battle=createBattle(data,game,{enemies,seed:12});
  return {data,game,battle,actor};
}
function choose({data,game,battle},command,correct=true,i=0){
  battle.turn={side:'ally',i};
  setPending(battle,command,null);
  return resolvePending(data,game,battle,correct);
}
const use={type:'skill',skillId:id,target:0};
const guard={type:'redesignGuard'};
const effect=f=>f.battle.allies[0].masterEffects?.[id+':attack-self'];

test('attack buff is granted once, affects actor DEF and expires after its next 3 opportunities',()=>{
  const f=fixture(),{data,game,battle}=f;
  const before=[0,1].map(i=>battleStats(data,game,battle,i).def);
  choose(f,use);
  assert.equal(battle.enemies.filter(e=>e.hp<99999).length,2);
  assert.equal(effect(f).remaining,3);
  assert.deepEqual(effect(f).values,{def:.2});
  assert.equal(battleStats(data,game,battle,1).def,before[1]);
  assert(Math.abs(battleStats(data,game,battle,0).def-before[0]*1.2)<1e-8);
  choose(f,guard,true,1);
  assert.equal(effect(f).remaining,3);
  for (const remaining of [2,1]){choose(f,guard);assert.equal(effect(f).remaining,remaining);}
  choose(f,guard);assert.equal(effect(f),undefined);
  assert.equal(battleStats(data,game,battle,0).def,before[0]);
});
test('after-use buff works on an evaded attack; recast replaces rather than stacks and wrong answers scale it',()=>{
  const f=fixture({dodge:1});
  choose(f,use);
  assert(bothFull(f));assert.equal(effect(f).values.def,.2);
  choose(f,guard);assert.equal(effect(f).remaining,2);
  choose(f,use);assert.equal(effect(f).remaining,3);
  assert.equal(Object.values(f.battle.allies[0].masterEffects).filter(x=>x.skillId===id).length,1);
  const wrong=fixture();
  choose(wrong,use,false);
  assert(effect(wrong).values.def>0&&effect(wrong).values.def<.2);
});
function bothFull(f){return f.battle.enemies.every(e=>e.hp===99999);}
test('invalid rule and unaffordable action do not grant the stat buff',()=>{
  const a=fixture({invalid:true});choose(a,use);assert.equal(effect(a),undefined);
  const f=fixture();f.actor.mp=0;
  choose(f,use);
  assert.equal(effect(f),undefined);assert(bothFull(f));
});
