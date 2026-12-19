import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
import { maxHp,maxMp } from '../../js/character.js';
import { actionOptions,createBattle,makeEnemy,setPending,resolvePending,skillMp } from '../../js/battle.js';
import { beginBattleTelemetry,finishBattleTelemetry,measureRouteCommand } from './route-mp-telemetry.mjs';

const data=await loadLiveData({legacySkillFixtures:true});
const id='black_mage_A01';
function fixture(mp){
  const game=createNewGame(data,defaultPartySpecs(data).map((s,i)=>i===0?{...s,job:'black_mage'}:s));
  const m=game.party[0];
  m.hp=maxHp(data,m);m.mp=mp??maxMp(data,m);
  m.learned=[id];m.loadout.actions=[id];
  const b=createBattle(data,game,{enemies:[makeEnemy(data,'goblin',{lv:1})],seed:51});
  b.round=1;b.turn={side:'ally',i:0,bleedProcessed:true};
  return {game,b,opts:actionOptions(data,game,b,0)};
}
function execute(f,action){
  setPending(f.b,action,{wordId:'route-mp-test'});
  return resolvePending(data,f.game,f.b,true);
}

test('telemetry reads actual skill payment without changing final battle or party state',()=>{
  const control=fixture(), probe=fixture();
  const action={type:'skill',skillId:id,target:0};
  const expected=skillMp(data,control.game.party[0],data.skills.get(id),{battle:control.b,actor:0});
  const stats=beginBattleTelemetry(probe.game,probe.b,{data,battle:1});
  execute(control,action);
  measureRouteCommand(data,probe.game,probe.b,probe.opts,action,stats,()=>execute(probe,action));
  assert.deepEqual(control.b,probe.b);
  assert.deepEqual(control.game,probe.game);
  const row=finishBattleTelemetry(stats,probe.game,probe.b,{questions:1,correct:1});
  assert.equal(row.skillPaid,expected);
  assert.equal(row.byJob.black_mage.calls,1);
});

test('normal attack with an MP-blocked skill is distinguished from available normal attack',()=>{
  const f=fixture(0),action={type:'attack',target:0};
  const report=beginBattleTelemetry(f.game,f.b,{data,battle:1});
  measureRouteCommand(data,f.game,f.b,f.opts,action,report,()=>execute(f,action));
  assert.equal(report.normal,1);
  assert.equal(report.mpBlockedNormal,1);
  assert.deepEqual(report.firstMpStop.skillIds,[id]);
  assert(report.normalNet>0);
});
