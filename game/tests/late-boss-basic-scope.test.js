import assert from 'node:assert/strict';
import test from 'node:test';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {afterBattle,startRun,startNextBattle} from '../js/dungeon.js';
import {battleRewards} from '../js/battle.js';
import {MemoryStorage} from './helpers.js';

const enabled=await loadLiveData();
const rule=enabled.balance.late_boss_basic_scopes;
const disabled={...enabled,balance:{...enabled.balance,late_boss_basic_scopes:{...rule,enabled:false}}};
const enemy=(battle,id)=>battle.enemies.find(e=>e.monsterId===id);
const basic=e=>e.skillProfile.skills.find(a=>a.basic&&a.kind==='attack');
function start(data,{site,floor,old=false}){
 const storage=new MemoryStorage(),session=new GameSession({storage});
 session.startNew(createNewGame(data,defaultPartySpecs(data)));
 startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:386});
 session.updateRun(run=>{
  // このテストは新行動公開前の遠征で、対象数ルールだけを分離して比較する。
  run.enemyTacticsRevision=5;
  run.dungeonId=site;
  run.floor=floor;
  run.battleIndex=0;
  run.state='ready';
  run.route=structuredClone(data.dungeonFloors.filter(f=>f.dungeonId===site));
  delete run.bounty;
  if(old)delete run.lateBossBasicScopes;
 });
 return {session,storage};
}
for(const row of rule.encounters){
 test(row.enemy+': only the basic attack changes on a new run',()=>{
  const newRun=start(enabled,row),activeOldRun=start(enabled,{...row,old:true});
  assert.deepEqual(newRun.session.run.lateBossBasicScopes.encounters,
   rule.encounters.map(({site,floor,enemy,targets})=>({site,floor,enemy,targets})));
  const changed=startNextBattle(enabled,newRun.session),unchanged=startNextBattle(enabled,activeOldRun.session);
  const before=enemy(unchanged,row.enemy), after=enemy(changed,row.enemy);
  assert.equal(basic(before).targets,'all');
  assert.deepEqual(basic(after),{...basic(before),targets:2});
  assert.deepEqual(after.skillProfile.skills.filter(x=>!x.basic),before.skillProfile.skills.filter(x=>!x.basic));
  assert.deepEqual({...after,skillProfile:before.skillProfile},before);
  assert.deepEqual(battleRewards(enabled,newRun.session.game,changed,{dungeonId:row.site}),
    battleRewards(enabled,activeOldRun.session.game,unchanged,{dungeonId:row.site}));
  assert.equal(basic(enabled.monsters.get(row.enemy)).targets,'all');
 });
 test(row.enemy+': saved encounter and retry preserve the departure rule',()=>{
  const current=start(enabled,row);
  startNextBattle(enabled,current.session);
  const resumed=new GameSession({storage:current.storage});
  assert.equal(basic(enemy(resumed.run.battle,row.enemy)).targets,2);
  assert.equal(basic(enemy(resumed.run.bossEncounter,row.enemy)).targets,2);
  resumed.run.battle.result='fled';
  afterBattle(disabled,resumed);
  assert.equal(resumed.run.floor,row.floor);
  assert.equal(basic(enemy(startNextBattle(disabled,resumed),row.enemy)).targets,2);
  const beforeActivation=start(disabled,row);
  assert.equal(beforeActivation.session.run.lateBossBasicScopes,undefined);
  assert.equal(basic(enemy(startNextBattle(enabled,beforeActivation.session),row.enemy)).targets,'all');
 });
}
test('Azravel, Orion and other encounters are outside the new scope',()=>{
 for(const [site,floor,id,targets] of [
  ['map5_sector_zero',10,'map5_null_azravel','all'],
  ['map4_firmament_altar',3,'map4_canopy_orion',2],
  ['map4_thundercrest',4,'map4_ridge_zaig',2],
 ]){
  const live=startNextBattle(enabled,start(enabled,{site,floor}).session);
  const prior=startNextBattle(disabled,start(disabled,{site,floor}).session);
  assert.deepEqual(live.enemies,prior.enemies);
  assert.equal(basic(enemy(live,id)).targets,targets);
 }
});
