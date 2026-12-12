import assert from 'node:assert/strict';
import test from 'node:test';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {afterBattle,startRun,startNextBattle} from '../js/dungeon.js';
import {battleRewards} from '../js/battle.js';
import {MemoryStorage} from './helpers.js';

const loaded=await loadLiveData();
const data={...loaded,balance:{...loaded.balance,thundercrest_basic_scope:{...loaded.balance.thundercrest_basic_scope,enabled:false}}};
const site='map4_thundercrest', enemyId='map4_ridge_zaig';
const enabled={...data,balance:{...data.balance,thundercrest_basic_scope:{...data.balance.thundercrest_basic_scope,enabled:true}}};
function start(config=data,{siteId=site,floor=4,legacy=false}={}){
 const storage=new MemoryStorage(), session=new GameSession({storage});
 session.startNew(createNewGame(config,defaultPartySpecs(config)));
 startRun(config,session,{dungeonId:'map1_grassland',stoneId:'00',seed:373});
 session.updateRun(run=>{
  // このテストは新行動公開前の遠征で、対象数ルールだけを分離して比較する。
  run.enemyTacticsRevision=5;
  run.dungeonId=siteId;run.floor=floor;run.battleIndex=0;run.state='ready';
  run.route=structuredClone(config.dungeonFloors.filter(f=>f.dungeonId===siteId));
  delete run.bounty;
  if(legacy)delete run.thundercrestBasicScope;
 });
 return {session,storage};
}
const zaig=b=>b.enemies.find(e=>e.monsterId===enemyId);
const attacks=e=>e.skillProfile.skills;
const base=e=>attacks(e).find(a=>a.basic&&a.kind==='attack');
test('対象数だけを新規遠征へ保存し、既存遠征、通常の報酬と特殊技を変えない',()=>{
 const candidate=start(enabled), old=start(enabled,{legacy:true});
 assert.equal(candidate.session.run.thundercrestBasicScope.targets,2);
 const changed=startNextBattle(enabled,candidate.session), unchanged=startNextBattle(enabled,old.session);
 const before=zaig(unchanged), after=zaig(changed);
 assert.equal(base(before).targets,'all');
 assert.deepEqual(base(after),{...base(before),targets:2});
 assert.deepEqual(attacks(after).filter(x=>!x.basic),attacks(before).filter(x=>!x.basic));
 assert.deepEqual({...after,skillProfile:before.skillProfile},before);
 assert.deepEqual(battleRewards(enabled,candidate.session.game,changed,{dungeonId:site}),
   battleRewards(enabled,old.session.game,unchanged,{dungeonId:site}));
 assert.equal(base(data.monsters.get(enemyId)).targets,'all');
});
test('保存再開と逃走後の再戦に適用し、調整を無効化しても既に出発済みの条件を維持',()=>{
 const fresh=start(enabled);
 startNextBattle(enabled,fresh.session);
 const resumed=new GameSession({storage:fresh.storage});
 assert.equal(base(zaig(resumed.run.battle)).targets,2);
 assert.equal(base(zaig(resumed.run.bossEncounter)).targets,2);
 resumed.run.battle.result='fled';
 afterBattle(data,resumed);
 assert.equal(resumed.run.floor,4);
 assert.equal(base(zaig(startNextBattle(data,resumed))).targets,2);
});
test('他地点・対象外の敵・無効時の新規遠征には適用しない',()=>{
 const disabled=start(data), normal=start(enabled,{floor:1});
 assert.equal(disabled.session.run.thundercrestBasicScope,undefined);
 assert.equal(base(zaig(startNextBattle(data,disabled.session))).targets,'all');
 assert.ok(!startNextBattle(enabled,normal.session).enemies.some(e=>e.monsterId===enemyId));
 const other='map4_firmament_altar';
 const a=start(enabled,{siteId:other,floor:6}), b=start(data,{siteId:other,floor:6});
 assert.deepEqual(startNextBattle(enabled,a.session).enemies,startNextBattle(data,b.session).enemies);
});
