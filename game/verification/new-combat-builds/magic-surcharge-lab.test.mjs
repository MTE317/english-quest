import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { maxHp,maxMp } from '../../js/character.js';
import { createBattle,makeEnemy } from '../../js/battle.js';
import { resolveCappedMagicTrial,planMagicSurcharge } from './magic-surcharge-lab.mjs';

const data=await loadLiveData({legacySkillFixtures:true});
const id='black_mage_A01',passive='black_mage_P01',slot=0;
const initial=createNewGame(data,defaultPartySpecs(data).map((s,i)=>i===slot?{...s,job:'black_mage'}:s));
const m=initial.party[slot];
m.lv=10;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
m.learned=[id,passive];m.loadout.actions=[id];m.loadout.passives=[passive];
const baseEnemy=makeEnemy(data,'goblin',{lv:1});
// Constant, neutral non-lethal practice target, not a new enemy master value.
Object.assign(baseEnemy,{hp:100000,maxHp:100000,def:40,res:40,weak:[],strongWeak:[],resist:[],immune:[],evasion:0});

function cast(used,pickedBoost,seed=51){
  const game=structuredClone(initial);
  const battle=createBattle(data,game,{enemies:[structuredClone(baseEnemy)],seed});
  battle.round=1;battle.turn={side:'ally',i:slot,bleedProcessed:true};
  const res=resolveCappedMagicTrial(data,game,battle,{type:'skill',skillId:id,target:0},{cap:.4,used,pickedBoost});
  assert(!res.result?.blocked);
  return {plan:res.use,mp:m.mp-game.party[slot].mp,damage:baseEnemy.hp-battle.enemies[0].hp,clock:battle.actionClock};
}

test('capped magic pays only base MP and produces the original deterministic attack',()=>{
  const base=cast(.4,false),capped=cast(.4,true),above=cast(.47,true);
  assert.deepEqual(capped,base);assert.deepEqual(above,base);
  assert.equal(base.clock,1);assert.equal(base.plan.extraMp,0);
  assert(base.damage>0);
});

test('real engine pays +6 only with positive headroom and clips the bonus in the lab',()=>{
  const before=JSON.stringify(data.skills.get(passive));
  const base=cast(.4,false),short=cast(.3,true),full=cast(0,true);
  assert.equal(full.mp-base.mp,6);assert.equal(short.mp-base.mp,6);
  assert.equal(full.plan.bonus,.28);assert(Math.abs(short.plan.bonus-.1)<1e-10);
  assert(baselineDamageIncreases(base,short,full));
  assert.equal(JSON.stringify(data.skills.get(passive)),before);
});
const baselineDamageIncreases=(a,b,c)=>a.damage<b.damage&&b.damage<c.damage;

test('no inferred cap when classifier input is absent or invalid',()=>{
  assert.throws(()=>planMagicSurcharge({damage:.28,mp:6},{cap:.4}));
  assert.throws(()=>planMagicSurcharge({damage:.28,mp:6},{cap:-1,used:0}));
});
