import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { actionOptions, createBattle, makeEnemy, resolvePending, setPending } from '../js/battle.js';
import { maxHp, maxMp } from '../js/character.js';
import { chooseAction } from '../../sim/balance.mjs';

function fixture(job,id,level=1){
 const data=realGameData(),sp=defaultPartySpecs(data);
 sp[0].job=job;
 const game=createNewGame(data,sp);
 const m=game.party[0];
 m.learned=[...new Set([...m.learned,id])];
 m.skillLevels={...m.skillLevels,[id]:level};
 m.loadout.actions=[...new Set([...m.loadout.actions,id])];
 for(const p of game.party){p.lv=10;p.hp=maxHp(data,p);p.mp=maxMp(data,p);}
 const b=createBattle(data,game,{enemies:[makeEnemy(data,'goblin',{lv:1})],seed:386});
 b.round=1;b.turn={side:'ally',i:0};
 return {data,game,b};
}
const choose=(x,enabled)=>chooseAction(x.data,x.game,x.b,actionOptions(x.data,x.game,x.b,0),{supportAware:enabled});
test('verification only chooses a status that this skill level can clear',()=>{
 const id='white_mage_A03', low=fixture('white_mage',id), high=fixture('white_mage',id,2);
 for(const x of [low,high])x.b.allies[1].statuses.freeze={turns:3};
 assert.equal(choose(low,false).skillId,id);
 assert.notEqual(choose(low,true).skillId,id);
 const action=choose(high,true);
 assert.equal(action.skillId,id);assert.equal(action.target,1);
 setPending(high.b,action,{});
 resolvePending(high.data,high.game,high.b,true);
 assert.equal(high.b.allies[1].statuses.freeze,undefined);
});
test('verification MP support uses an eligible other target outside catalog fixtures',()=>{
 const id='bard_A05', x=fixture('bard',id);
 x.game.party[1].mp=0;
 assert.notEqual(choose(x,false).skillId,id);
 const action=choose(x,true);
 assert.equal(action.skillId,id);assert.equal(action.target,1);
 setPending(x.b,action,{});
 resolvePending(x.data,x.game,x.b,true);
 assert.ok(x.game.party[1].mp>0);
});

test('verification does not repeat the same defensive song while its per-member effect is active',()=>{
 const id='bard_A01', x=fixture('bard',id);
 const action=choose(x,true);
 assert.equal(action.skillId,id);
 setPending(x.b,action,{});
 resolvePending(x.data,x.game,x.b,true);
 assert.ok(x.b.allies.every(a=>a.masterEffects[id]?.remaining>0));
 x.b.turn={side:'ally',i:0};
 assert.equal(choose(x,false).skillId,id);
 assert.notEqual(choose(x,true).skillId,id);
});

test('isolated confusion and silence respect the live cleansing thresholds',()=>{
 const id='white_mage_A03';
 for(const [status,below,at] of [['confusion',1,2],['silence',2,3]]){
  const low=fixture('white_mage',id,below), high=fixture('white_mage',id,at);
  for(const x of [low,high])x.b.allies[1].statuses[status]={turns:3};
  assert.notEqual(choose(low,true).skillId,id);
  const action=choose(high,true);
  assert.equal(action.skillId,id);assert.equal(action.target,1);
  setPending(high.b,action,{});
  resolvePending(high.data,high.game,high.b,true);
  assert.equal(high.b.allies[1].statuses[status],undefined);
 }
});
