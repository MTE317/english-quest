import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { defaultPartySpecs } from '../js/game-state.js';
import { createCombatFixtureGame } from './combat-fixtures.js';
import { maxHp,maxMp } from '../js/character.js';
import { actionOptions,createBattle,makeEnemy,resolvePending,setPending,skillMp } from '../js/battle.js';
import { bindBattleMpBudget,closeBattleMpBudget,createBattleMpBudget,deliverBattleMp } from '../js/battle-mp-budget.js';

const data=await loadLiveData({legacySkillFixtures:true});
function fixture(job='merchant') {
  const specs=defaultPartySpecs(data); specs[0].job=job;
  const game=createCombatFixtureGame({...data,skillRefresh:undefined},specs);
  for (const m of game.party) {
    m.lv=25;m.combatRulesGeneration=1;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
  }
  return {game,m:game.party[0],target:game.party[1],...begin(game)};
}
function begin(game) {
  const b=createBattle(data,game,{enemies:[makeEnemy(data,'goblin',{lv:20})],seed:641});
  b.combatRulesGeneration=1;b.round=1;
  b.allies[0].civicInitialized=true;b.allies[0].supply=3;
  return {b};
}
function teach(c,id) {
  const raw=data.skills.get(id);
  c.m.learned.push(id);(c.m.skillLevels??={})[id]=1;
  if(raw.isFinal){c.m.loadout.ultimate=id;c.m.ultimateGauge=100;}
  else c.m.loadout.actions.push(id);
}
function pending(c,id,target) {
  c.b.turn={side:'ally',i:0,bleedProcessed:true};
  c.b.queue=[{side:'ally',i:1}];
  setPending(c.b,{type:'skill',skillId:id,target},{wordId:'mp-budget'});
}
const resolve=c=>resolvePending(data,c.game,c.b,true);
const listed=(c,id)=>actionOptions(data,c.game,c.b,0).skills.find(x=>x.skill.id===id);
const json=o=>JSON.parse(JSON.stringify(o));

test('one ledger survives a JSON round trip; actual Merchant A03 is generation, not a transfer',()=>{
  const id='merchant_A03',c=fixture();teach(c,id);
  const budget=createBattleMpBudget(3);
  bindBattleMpBudget(c.b,budget);
  c.target.mp=maxMp(data,c.target)-1;
  pending(c,id,1);assert(!resolve(c)?.blocked);
  assert.equal(budget.spent,1);
  assert.equal(c.target.mp,maxMp(data,c.target));
  const loaded=json({game:c.game,budget});
  const next={...loaded,m:loaded.game.party[0],target:loaded.game.party[1],...begin(loaded.game)};
  bindBattleMpBudget(next.b,loaded.budget);
  next.target.mp=0;
  pending(next,id,1);
  assert(!resolve(next)?.blocked);
  assert.equal(next.target.mp,2);
  assert.equal(loaded.budget.spent,3);
  assert.equal(next.b.allies[0].supply,2);
  assert.match(listed(next,id).reason,/生成枠/);
  const before=next.m.mp;
  pending(next,id,1);
  assert.match(resolve(next).blocked,/生成枠/);
  assert.equal(next.b.turn.i,0);
  assert.equal(next.m.mp,before);
  assert.equal(next.b.allies[0].supply,2);
});

test('restored mid-question action settles once using the restored ledger',()=>{
  const id='merchant_A03',c=fixture();teach(c,id);c.target.mp=0;
  const budget=createBattleMpBudget(2);bindBattleMpBudget(c.b,budget);
  pending(c,id,1);
  const loaded=json({game:c.game,b:c.b,budget});
  const restored={...loaded,m:loaded.game.party[0],target:loaded.game.party[1]};
  bindBattleMpBudget(restored.b,loaded.budget);
  assert(!resolve(restored)?.blocked);
  assert.equal(restored.target.mp,2);assert.equal(loaded.budget.spent,2);
  assert.throws(()=>resolve(restored),/答える問題がない/);
  assert.equal(restored.target.mp,2);assert.equal(loaded.budget.spent,2);
});

test('pending generation revalidates after shared ledger has been used by another battle',()=>{
  const id='merchant_A03',c=fixture(), other=fixture();
  for(const party of [c,other]){teach(party,id);party.target.mp=0;}
  const ledger=createBattleMpBudget(1);
  bindBattleMpBudget(c.b,ledger);bindBattleMpBudget(other.b,ledger);
  pending(c,id,1);pending(other,id,1);
  assert(!resolve(other)?.blocked);
  assert.match(resolve(c).blocked,/生成枠/);
  assert.equal(c.target.mp,0);assert.equal(c.b.allies[0].supply,3);
});

test('when MP generation is depleted, Merchant A09 retains HP effect but is not selectable for MP only',()=>{
  const id='merchant_A09',c=fixture();teach(c,id);
  bindBattleMpBudget(c.b,createBattleMpBudget(0));c.target.mp=0;
  assert.match(listed(c,id).reason,/補給できる/);
  pending(c,id,null);
  assert.match(resolve(c).blocked,/補給できる/);
  c.target.hp-=40;
  const injured=c.target.hp;
  assert.equal(listed(c,id).reason,'');
  pending(c,id,null);assert(!resolve(c)?.blocked);
  assert(c.target.hp>injured);assert.equal(c.target.mp,0);
  assert.equal(c.b.allies[0].supply,0);
});

test('Bard preflight preserves turn at fee-only MP; transfer only pays actual recipient gain',()=>{
  const id='bard_A05',c=fixture('bard');teach(c,id);bindBattleMpBudget(c.b,createBattleMpBudget(0));
  c.target.mp=0;
  const cost=skillMp(data,c.m,data.skills.get(id),{battle:c.b,actor:0});
  c.m.mp=cost;
  assert.match(listed(c,id).reason,/渡せるMPがない/);
  pending(c,id,1);assert.match(resolve(c).blocked,/渡せるMPがない/);
  assert.equal(c.m.mp,cost);assert.equal(c.b.turn.i,0);
  c.m.mp=cost+1;
  pending(c,id,1);assert(!resolve(c)?.blocked);
  assert.equal(c.m.mp,0);assert.equal(c.target.mp,1);
});

test('invalid state is rejected; closing cannot refill or re-bind the expedition',()=>{
  const c=fixture(), other=begin(c.game);
  assert.throws(()=>createBattleMpBudget(-1),/invalid/);
  assert.throws(()=>bindBattleMpBudget(c.b,{version:1,initial:1,spent:2,closed:false}),/invalid/);
  const ledger=createBattleMpBudget(5);
  bindBattleMpBudget(c.b,ledger);closeBattleMpBudget(ledger);
  assert.throws(()=>bindBattleMpBudget(other.b,ledger),/closed/);
  assert.throws(()=>bindBattleMpBudget(c.b,createBattleMpBudget(1)),/already/);
  c.target.mp=0;
  const args={kind:'generation',recipient:c.target,maximum:maxMp(data,c.target),request:9};
  assert.equal(deliverBattleMp(c.b,args),0);
  assert.equal(ledger.spent,0);
  assert.throws(()=>deliverBattleMp(c.b,{...args,kind:'unknown'}),/unknown/);
  assert.throws(()=>deliverBattleMp(c.b,{...args,request:-1}),/invalid/);
});

test('Merchant U01 remains a healing and barrier skill at zero generation budget',()=>{
  const id='merchant_U01',c=fixture();teach(c,id);
  bindBattleMpBudget(c.b,createBattleMpBudget(0));
  c.target.mp=0;c.target.hp-=35;const injured=c.target.hp;
  pending(c,id,null);assert(!resolve(c)?.blocked);
  assert.equal(c.m.ultimateGauge,0);
  assert.equal(c.target.mp,0);assert(c.target.hp>injured);
  assert(c.b.allies[1].masterEffects[id].shield>0);
});

