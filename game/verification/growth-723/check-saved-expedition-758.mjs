import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { battleRewards, createBattle, makeEnemy } from '../js/battle.js';
import { startRun, startNextBattle, afterBattle } from '../js/dungeon.js';

const data=await loadLiveData();
const legacy={...data,balance:{...data.balance,rewards:{...data.balance.rewards,level_based_xp:undefined}}};
test('更新前の遠征を読み込み: 旧報酬・新必要EXP・再精算防止',()=>{
 const old={...legacy,balance:{...legacy.balance,player:{...legacy.balance.player,xp_to_next:'round(45 + 10 * (Lv - 1) + 0.12 * (Lv - 1)^2)'}}};
 const storage=new MemoryStorage(),session=new GameSession({storage});
 const initial=createNewGame(old,defaultPartySpecs(old));
 session.startNew(initial);
 const dungeonId='map1_grassland';
 startRun(old,session,{dungeonId,stoneId:'00',seed:192});
 startNextBattle(old,session);
 // Historical saves omit the field (rather than recording false).
 session.updateRun(run=>{delete run.levelBasedXp;run.battle.enemies.forEach(e=>e.hp=0);run.battle.result='win';});
 const resumed=new GameSession({storage});
 assert.equal(resumed.run.levelBasedXp,undefined);
 assert.equal(resumed.game.party[0].lv,1);
 const oldReward=battleRewards(old,resumed.game,resumed.run.battle,{dungeonId}).xp;
 assert.ok(oldReward[0]>=72 && oldReward[0]<170);
 const actual=afterBattle(data,resumed);
 assert.deepEqual(actual.growth.map(row=>row.xp),oldReward);
 const reloaded=new GameSession({storage});
 assert.equal(reloaded.game.party[0].lv,2);
 assert.equal(reloaded.game.party[0].xp,oldReward[0]-72);
 assert.throws(()=>afterBattle(data,reloaded),/戦闘はまだ終わっていません/);
});

