import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame, defaultPartySpecs, normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {SAVE_KEY} from '../js/save-format.js';
import {startRun,startNextBattle} from '../js/dungeon.js';
import {MemoryStorage} from './helpers.js';

const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const retired=['alchemy','weapon_workshop','armor_workshop','accessory_workshop','equipment_shop','warehouse','inn'];
function assertClean(game){
  assert.equal(Object.hasOwn(game,'rankFacilityVersion'),false);
  for(const id of retired)assert.equal(Object.hasOwn(game.facilities,id),false,id);
}

test('固定装備公開の新規セーブは廃止施設とランク移行マーカーを作らない',()=>{
  const game=fresh();assertClean(game);
  assert.deepEqual(game.facilities,{workshop:1,item_shop:1,temple:1});
  const storage=new MemoryStorage(), session=new GameSession({storage});
  assert.ok(session.startNew(game));
  const loaded=new GameSession({storage});normalizeSessionGame(data,loaded);
  assertClean(loaded.game);assert.ok(loaded.save());
  assertClean(JSON.parse(storage.getItem(SAVE_KEY)).game);
});

test('現行の途中遠征と学習・装備・報酬を保ったまま旧施設の保存項目だけを除く',()=>{
  const storage=new MemoryStorage(),session=new GameSession({storage});
  const game=fresh();game.studyJournal={version:1,entries:[{id:1,minutes:30}]};
  assert.ok(session.startNew(game));
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
  startNextBattle(data,session);
  assert.ok(session.run.battle);
  const serialized=value=>JSON.parse(JSON.stringify(value));
  const before=serialized(session.state);
  for(const state of [session.game,session.run.snapshot]){
    for(const id of retired)state.facilities[id]=9;
    state.rankFacilityVersion=2;
  }
  assert.ok(session.save());
  const loaded=new GameSession({storage});normalizeSessionGame(data,loaded);
  assertClean(loaded.game);assertClean(loaded.run.snapshot);
  assert.deepEqual(serialized(loaded.game),before.game);
  assert.deepEqual(serialized(loaded.run),before.run);
  assert.ok(loaded.save());
  const reopened=new GameSession({storage});normalizeSessionGame(data,reopened);
  assert.deepEqual(serialized(reopened.run),before.run);
});
