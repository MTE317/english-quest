import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {SAVE_KEY} from '../js/save-format.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle} from '../js/dungeon.js';

const data=await loadLiveData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));

for(const mode of ['town','town equipment adoption','expedition snapshot'])test('現行v5の不正な整形対象を自動保存しない: '+mode,()=>{
  const storage=new MemoryStorage(), source=new GameSession({storage,now:()=>123});
  const g=fresh();
  g.studyJournal={version:1,entries:[]};
  assert(source.startNew(g));
  if(mode==='expedition snapshot'){
    startRun(data,source,{dungeonId:'map1_grassland',stoneId:'00',seed:123});
    startNextBattle(data,source);
  }
  const raw=JSON.parse(storage.getItem(SAVE_KEY));
  // Valid JSON, valid outer v5 and current generation flags, but an invalid
  // nested shape which makes normalization throw after partial changes.
  (mode==='expedition snapshot'?raw.run.snapshot:raw.game).unlockedJobs={notAnArray:true};
  if(mode==='town equipment adoption')raw.game.introEquipmentTrialMaxStar=data.introEquipmentTrial.maxStar-1;
  raw.game.trainingRewardDay=123;
  const before=JSON.stringify(raw);
  storage.setItem(SAVE_KEY,before);
  const reopened=new GameSession({storage,now:()=>456});
  assert.equal(reopened.loadStatus,'ok');
  const initial=structuredClone(reopened.state);
  assert.throws(()=>normalizeSessionGame(data,reopened));
  // The live town/dungeon/party page installs this handler before loading
  // the master data and calling normalizeSessionGame.
  const target=new EventTarget();
  const dispose=reopened.installAutoSave(target);
  target.dispatchEvent(new Event('pagehide'));
  dispose();
  assert(storage.getItem(SAVE_KEY)===before,'automatically overwrote the invalid original save');
  assert.equal(reopened.loadStatus,'unsupported');
  assert.equal(reopened.save(),false);
  assert.deepEqual(reopened.state,initial);
  // An explicit reset can still preserve learning history if the user
  // chooses one in the save-management page (no real data is modified here).
  assert(reopened.deleteSave());
  assert(reopened.startNew(fresh()));
  assert.deepEqual(reopened.game.studyJournal,g.studyJournal);
});
