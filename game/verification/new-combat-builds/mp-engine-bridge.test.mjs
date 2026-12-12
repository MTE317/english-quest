import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { maxHp,maxMp } from '../../js/character.js';
import * as live from '../../js/battle.js';
import { createEngineMpBudget, loadMpBudgetEngine } from './mp-engine-bridge.mjs';

const data=await loadLiveData(), trial=await loadMpBudgetEngine();
const shrine='shrine_maiden_A09', bard='bard_A05';
const sum = game => game.party.reduce((total,m)=>total+m.mp,0);

function party() {
  const specs=defaultPartySpecs(data);
  specs[0].job='shrine_maiden';specs[1].job='bard';
  const game=createNewGame(data,specs);
  game.combatRulesGeneration=1;
  game.party.forEach((m,i)=>{
    m.lv=25;m.combatRulesGeneration=1;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
    if(i<2) {
      const skill=i?bard:shrine;m.learned.push(skill);m.loadout.actions=[skill];
      (m.skillLevels??={})[skill]=3;
    }
  });
  return game;
}
function start(engine,game) {
  const battle=engine.createBattle(data,game,{enemies:[engine.makeEnemy(data,'goblin',{lv:25})],seed:7});
  battle.combatRulesGeneration=1;battle.round=1;
  return battle;
}
function act(engine,game,b,i,action,correct=true) {
  b.turn={side:'ally',i,bleedProcessed:true};
  b.queue=[{side:'ally',i:1}];
  engine.setPending(b,action,{wordId:'mp-engine-bridge'});
  return engine.resolvePending(data,game,b,correct);
}
const give=(target)=>({type:'skill',skillId:bard,target});
const prayer={type:'skill',skillId:shrine,target:null};

test('unattached copy matches the current engine on a real source',()=>{
  const run=(e)=>{
    const game=party(), b=start(e,game);game.party[2].mp=0;
    const before=sum(game);
    assert(!act(e,game,b,0,prayer)?.blocked);
    assert(game.party[2].mp>0);
    return {delta:sum(game)-before, target:game.party[2].mp, caster:game.party[0].mp};
  };
  assert.deepEqual(run(trial), run(live));
});

test('prayer spends shared delivered-only MP budget across battle boundaries; support transfer is conserved',()=>{
  const game=party(), maxima=game.party.map(m=>maxMp(data,m));
  const budget=createEngineMpBudget(maxima,{ratio:3.5/maxima.reduce((a,b)=>a+b)});
  assert.equal(budget.initial,3);
  const b1=start(trial,game);budget.attach(b1);
  assert.throws(()=>budget.attach(b1), /already/);
  const deficient=game.party[2];
  deficient.mp=maxima[2]-1;
  const before=game.party[0].mp;
  assert(!act(trial,game,b1,0,prayer)?.blocked);
  assert.equal(game.party[0].mp,before-9);
  assert.equal(deficient.mp,maxima[2]);
  assert.equal(budget.remaining,2);
  // Same expedition; exactly two more generated MP, despite two deficient allies.
  const b2=start(trial,game);budget.attach(b2);
  deficient.mp=0;game.party[3].mp=0;
  assert(!act(trial,game,b2,0,prayer)?.blocked);
  assert.equal(deficient.mp+game.party[3].mp,2);
  assert.equal(budget.remaining,0);
  const b3=start(trial,game);budget.attach(b3);
  const mp=sum(game);
  assert.match(trial.actionOptions(data,game,b3,0).skills.find(row=>row.skill.id===shrine).reason,/生成枠/);
  assert.match(act(trial,game,b3,0,prayer).blocked,/生成枠/);
  assert.equal(sum(game),mp);
  assert(!b3.allies[0].once.includes(shrine));
  const bardFee=trial.skillMp(data,game.party[1],data.skills.get(bard),{battle:b3,actor:1});
  const beforeTransfer=deficient.mp;
  assert(!act(trial,game,b3,1,give(2))?.blocked);
  assert(deficient.mp>beforeTransfer);
  assert.equal(sum(game),mp-bardFee);
  const beforeNormal=sum(game);
  act(trial,game,b3,1,{type:'attack',target:0});
  assert(sum(game)>beforeNormal);
  assert.equal(budget.remaining,0);
  assert.equal(budget.events.filter(e=>e.kind==='generation').reduce((a,e)=>a+e.delivered,0),3);
  assert(budget.events.filter(e=>e.kind==='transfer').every(e=>e.delivered===e.debit&&!e.charged));
  assert(budget.events.some(e=>e.kind==='normal-exempt'&&e.delivered>0&&!e.charged));
});
