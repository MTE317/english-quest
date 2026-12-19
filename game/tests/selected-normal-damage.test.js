import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createBattle,makeEnemy,nextTurn,resolvePending,setPending} from '../js/battle.js';
import {defaultPartySpecs} from '../js/game-state.js';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {equippedGame} from './combat-fixtures.js';
const base=await loadLiveData({legacySkillFixtures:true});
const id='test_only_selected_normal_power';

function fixture(enable){
  const balance=structuredClone(base.balance);
  balance.battle_formulas.crit_cap=0;
  balance.battle_formulas.ally_rand=[1,1];
  balance.battle_formulas.counter_affix_cap=1;
  const skills=new Map(base.skills);
  skills.set(id,{id,job:'warrior',name:id,kind:'passive',path:'lab',stage:1,apToLearn:1,cost:1,mp:0,
    effect:{master:true,rules:{selected_normal_damage:.2}}});
  const data={...base,skills,balance};
  const game=equippedGame({...data,skillRefresh:undefined},defaultPartySpecs(data));
  const m=game.party[0];
  m.equip.weapon.affixes={COUNTER:1000};
  if(enable){m.learned.push(id);m.loadout.passives.push(id);}
  m.learned.push('warrior_A01');m.loadout.actions.push('warrior_A01');
  for(const x of game.party.slice(1))x.hp=0;
  const enemy=Object.assign(makeEnemy(data,'slime',{lv:4}),{hp:99999,maxHp:99999,
    evasion:0,skillProfile:null,magicRate:0,str:1,sureHit:true});
  const b=createBattle(data,game,{enemies:[enemy],seed:6});
  b.combatFormula={mode:'split',equipmentElements:'C50'};
  b.round=2;
  return {data,game,b};
}
function run(mode,enabled){
  const {data,game,b}=fixture(enabled);
  if(mode==='counter'){
    b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
    nextTurn(data,game,b);
    assert(b.log.some(s=>s.includes('反撃')),'fixture should actually execute a counter');
  }else{
    b.turn={side:'ally',i:0};
    setPending(b,mode==='normal'?{type:'attack',target:0}:{type:'skill',skillId:'warrior_A01',target:0},null);
    resolvePending(data,game,b,true);
  }
  return {damage:99999-b.enemies[0].hp,rng:b.rng};
}
test('selected-normal passive buffs real selected attack without spending extra randomness',()=>{
  const off=run('normal',false),on=run('normal',true);
  assert(on.damage>off.damage);
  assert(Math.abs(on.damage-1.2*off.damage)<1.5);
  assert.equal(on.rng,off.rng);
});
test('weapon skill and actual normal-shaped counter do not trigger selected-normal passive',()=>{
  for(const source of ['skill','counter']){
    const off=run(source,false),on=run(source,true);
    assert(off.damage>0);assert.deepEqual(on,off);
  }
});
