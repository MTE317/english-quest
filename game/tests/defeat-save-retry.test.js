import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { MemoryStorage } from './helpers.js';
import { GameSession } from '../js/save.js';
import { SAVE_V4_KEY } from '../js/storage.js';
import { afterBattle, startNextBattle, startRun } from '../js/dungeon.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { maxHp, maxMp } from '../js/character.js';

const data=await loadLiveData();
for (const wipe of [true,false]) test(`公開版の${wipe?'全滅':'規定巡数超過'}の保存失敗で町へ戻さず、安全に一度だけ精算する`,()=>{
  class OneBlockedSettlement extends MemoryStorage {
    fail=false;
    setItem(key, value) {
      if(this.fail&&key===SAVE_V4_KEY&&!JSON.parse(value).run) throw Error('QuotaExceededError');
      super.setItem(key,value);
    }
  }
  const storage=new OneBlockedSettlement(), session=new GameSession({storage});
  assert.ok(session.startNew(createNewGame(data,defaultPartySpecs(data))));
  const beforeGold=session.game.gold;
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',worldStoneId:'map_stone_origin',seed:192});
  startNextBattle(data,session);
  const battle=session.run.battle;
  battle.result='lose';
  const defeated=battle.enemies[0];defeated.hp=0;
  if(wipe)for(const m of session.game.party)m.hp=0;
  session.run.earned.gold=321;
  assert.ok(session.save());
  const snapshot=structuredClone(session.state), persisted=storage.getItem(SAVE_V4_KEY);
  const before=session.game.catalog.defeats?.[defeated.monsterId]??0;
  storage.fail=true;
  assert.throws(()=>afterBattle(data,session),/保存できなかった/);
  assert.deepEqual(session.state,snapshot);
  assert.equal(storage.getItem(SAVE_V4_KEY),persisted);
  assert.equal(new GameSession({storage}).run.battle.result,'lose');
  storage.fail=false;
  assert.equal(afterBattle(data,session).wiped,wipe);
  const committed=new GameSession({storage});
  assert.equal(committed.run,null);
  assert.equal(committed.game.gold,beforeGold);
  assert.equal(committed.game.catalog.defeats[defeated.monsterId],before+1);
  assert.ok(committed.game.party.every(m=>m.hp===maxHp(data,m)&&m.mp===maxMp(data,m)));
});
