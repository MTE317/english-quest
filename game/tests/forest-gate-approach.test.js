import assert from 'node:assert/strict';
import test from 'node:test';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {battleRewards,createBattle,makeEnemy} from '../js/battle.js';
import {fixedBattleRewards} from '../js/monster-rewards.js';
import {MemoryStorage} from './helpers.js';

const data=await loadLiveData();
const id='map2_forest_king_gate', site='map2_stoneguard_pass', entry='map2_sluice_ruins';
const newGame=()=>createNewGame(data,defaultPartySpecs(data));
function approachFixture(dungeonId,floor,{legacy=false}={}){
 const storage=new MemoryStorage(),session=new GameSession({storage});
 session.startNew(newGame());
 startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:127});
 assert.equal(session.run.forestGateApproach.revision,1);
 session.updateRun(run=>{
  run.dungeonId=dungeonId;run.floor=floor;run.battleIndex=0;run.state='ready';
  run.route=structuredClone(data.dungeonFloors.filter(f=>f.dungeonId===dungeonId));
  delete run.bounty;
  delete run.levelBasedXp;
  if(legacy)delete run.forestGateApproach;
 });
 return {session,storage};
}
const bulk = b=>b.enemies.find(e=>e.monsterId==='map2_gate_bulk');
test('新遠征のブルク通常のみ単体化。旧遠征・旧戦闘・特殊技は維持',()=>{
 const a=approachFixture(id,3), b=approachFixture(id,3,{legacy:true});
 const fresh=bulk(startNextBattle(data,a.session)), old=bulk(startNextBattle(data,b.session));
 assert.equal(fresh.skillProfile.skills.find(x=>x.basic).targets,1);
 assert.equal(old.skillProfile.skills.find(x=>x.basic).targets,'all');
 assert.deepEqual(fresh.skillProfile.skills.filter(x=>!x.basic),old.skillProfile.skills.filter(x=>!x.basic));
 assert.equal(fresh.maxHp,old.maxHp);
 assert.equal(bulk(new GameSession({storage:a.storage}).run.battle).skillProfile.skills.find(x=>x.basic).targets,1);
 assert.equal(bulk(new GameSession({storage:b.storage}).run.battle).skillProfile.skills.find(x=>x.basic).targets,'all');
 assert.equal(bulk(a.session.run.bossEncounter).skillProfile.skills.find(x=>x.basic).targets,1);
});
test('旧EXP方式の対象4地点でのみ固定EXPが増え、AP・基礎値と再読込を保持',()=>{
 const a=approachFixture(site,1), old=approachFixture(site,1,{legacy:true}), other=approachFixture(entry,1);
 const b=startNextBattle(data,a.session), prior=startNextBattle(data,old.session), otherwise=startNextBattle(data,other.session);
 assert.equal(b.forestGateExperienceMultiplier,1.5);
 assert.equal(prior.forestGateExperienceMultiplier,undefined);
 assert.equal(otherwise.forestGateExperienceMultiplier,undefined);
 assert.equal(new GameSession({storage:a.storage}).run.battle.forestGateExperienceMultiplier,1.5);
 assert.deepEqual(b.enemies.map(e=>e.monsterId),prior.enemies.map(e=>e.monsterId));
 const rewards=(s,x)=>battleRewards(data,s.game,x,{dungeonId:site,levelBasedXp:false});
 const bumped=rewards(a.session,b), normal=rewards(old.session,prior);
 assert.ok(bumped.xp[0]>normal.xp[0]);
 assert.deepEqual(bumped.ap,normal.ap);
 const fixed=fixedBattleRewards(data,b.enemies,site);
 assert.deepEqual(fixed,fixedBattleRewards(data,prior.enemies,site));
 assert.equal(bumped.xp[0],Math.round(fixed.reduce((sum,x)=>sum+Math.round(x.exp*1.5),0)*4.6));
});
test('同じ対象内でも賞金首と未設定報酬は別扱い',()=>{
 const g=newGame(), foe=makeEnemy(data,'slime',{dungeonId:site});
 const b=createBattle(data,g,{enemies:[{...foe,bounty:true}],seed:12});
 const old=battleRewards(data,g,b,{dungeonId:site});
 b.forestGateExperienceMultiplier=1.5;
 assert.deepEqual(battleRewards(data,g,b,{dungeonId:site}),old);
});
