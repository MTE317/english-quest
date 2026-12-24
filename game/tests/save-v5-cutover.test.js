import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSession, SAVE_VERSION } from '../js/save.js';
import { SAVE_KEY, LEARNING_KEY } from '../js/storage.js';
import { MemoryStorage } from './helpers.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { startRun, startNextBattle } from '../js/dungeon.js';

const V2='englishQuest.save.v2', V4='englishQuest.save.v4';
const CHANTS='englishQuest.chantBackup.v2', SETTINGS='englishQuest.settings.v1';
const backupKeys=['beforeV4','beforeEquipmentWeight','beforeCombatGeneration','beforeEquipmentGeneration'].map(k=>V2+'.'+k);
const journal={version:1,entries:[{id:1,date:'2026-12-01',minutes:30}],ticketRanks:['star1'],draws:[{id:2,rank:'star1'}],nextId:3};
const chants={records:{x:{s:2}},daily:{a:2}};
const oldGame={gold:123456,party:[{lv:99}],storage:{gear:[],materials:{old:999}},studyJournal:journal,chants};
const legacy=(version,game=oldGame,savedAt=100)=>JSON.stringify({version,game,run:null,savedAt});
const data=await loadLiveData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const reopen=storage=>new GameSession({storage,now:()=>1000});
const learningRaw=JSON.stringify({v:2,words:{a:[1,2,3,4,1,0,1,1,1]}});
const settingsRaw=JSON.stringify({sound:false,theme:'dark'});
const preserved=(storage)=>{assert.equal(storage.getItem(LEARNING_KEY),learningRaw);assert.equal(storage.getItem(SETTINGS),settingsRaw);};
const seed=(storage)=>{storage.setItem(LEARNING_KEY,learningRaw);storage.setItem(SETTINGS,settingsRaw);};
const checkNewGame=(s)=>{assert.equal(s.state.version,SAVE_VERSION);assert.equal(s.game.gold,fresh().gold);assert.equal(s.game.party.length,6);assert.ok(s.game.party.every(m=>m.lv===1));assert.deepEqual(s.game.studyJournal,journal);assert.deepEqual(s.game.chants,chants);assert.equal(s.run,null);};

test('旧v1〜v4・控えは一切読み書きせず、現行v5のみ新規作成する',()=>{
  for(const version of [1,2,3,4]){
    const storage=new MemoryStorage();seed(storage);
    storage.setItem('englishQuest.save.v1',legacy(1));
    storage.setItem(version===4?V4:V2,legacy(version));
    storage.setItem('englishQuest.save.v3',legacy(3));
    for(const key of backupKeys)storage.setItem(key,legacy(3));
    storage.setItem(CHANTS,JSON.stringify(chants));
    storage.setItem(V2+'.broken','raw retained');
    const before=new Map(storage.m),get=storage.getItem.bind(storage),set=storage.setItem.bind(storage);
    const accessed=[];
    storage.getItem=k=>{accessed.push(k);return get(k);};
    storage.setItem=(k,v)=>{accessed.push(k);set(k,v);};
    storage.removeItem=k=>{throw Error('予期しない削除: '+k);};
    const s=reopen(storage);
    assert.equal(s.loadStatus,'none');assert.equal(s.hasSave,false);
    assert.equal(get(SAVE_KEY),null);
    assert.ok(s.startNew(fresh()));
    const resumed=reopen(storage);
    assert.equal(resumed.state.version,SAVE_VERSION);
    assert.equal(resumed.game.gold,fresh().gold);
    assert.ok(resumed.game.party.every(m=>m.lv===1));
    assert.notDeepEqual(resumed.game.studyJournal,journal);
    assert.notDeepEqual(resumed.game.chants,chants);
    assert.ok(accessed.every(k=>k===SAVE_KEY),JSON.stringify(accessed));
    for(const [k,v] of before)assert.equal(get(k),v,k);
    preserved(storage);
  }
});

test('旧正本が破損していても新規v5を妨げず、書き込み失敗でも旧キーは保持する',()=>{
  const storage=new MemoryStorage();seed(storage);
  storage.setItem(V4,'{broken');storage.setItem(backupKeys[0],legacy(3));
  const before=new Map(storage.m),s=reopen(storage),write=storage.setItem.bind(storage);
  storage.setItem=(k,v)=>{if(k===SAVE_KEY)throw Error('quota');write(k,v);};
  assert.equal(s.startNew(fresh()),false);
  assert.equal(s.hasSave,false);
  assert.deepEqual(storage.m,before);
  storage.setItem=write;
  assert.ok(s.startNew(fresh()));
  assert.equal(reopen(storage).loadStatus,'ok');
  for(const [k,v] of before)assert.equal(storage.getItem(k),v,k);
});

test('旧タブの書き戻しはv5に影響せず、現行v5の進行削除後も学習と使用済報酬を保持する',()=>{
  const storage=new MemoryStorage();seed(storage);
  const s=reopen(storage);assert.ok(s.startNew({...fresh(),studyJournal:journal,chants}));
  const stale=reopen(storage);
  storage.setItem(V4,legacy(4,{gold:999,studyJournal:{entries:[]}}));
  storage.setItem(V2,legacy(3,{gold:42}));
  assert.equal(reopen(storage).game.gold,fresh().gold);
  assert.ok(s.deleteSave());
  assert.equal(reopen(storage).hasSave,false);
  assert.equal(stale.save(),false);
  assert.ok(reopen(storage).startNew(fresh()));
  checkNewGame(reopen(storage));preserved(storage);
  assert.equal(storage.getItem(V2),legacy(3,{gold:42}));
});

test('現行v5で最初からやり直しても学習日誌・詠唱を引き継ぐ',()=>{
  const storage=new MemoryStorage();seed(storage);
  const s=reopen(storage);
  assert.ok(s.startNew({...fresh(),studyJournal:journal,chants}));
  s.transactTown(game=>{game.gold+=12345;});
  assert.ok(s.startNew(fresh()));
  checkNewGame(reopen(storage));preserved(storage);
});

test('v5進行削除の保存失敗では元のゲームと学習を失わない',()=>{
  const storage=new MemoryStorage();seed(storage);
  const s=reopen(storage);assert.ok(s.startNew({...fresh(),studyJournal:journal,chants}));
  const before=storage.getItem(SAVE_KEY),write=storage.setItem.bind(storage);
  storage.setItem=(k,v)=>{if(k===SAVE_KEY)throw Error('quota');write(k,v);};
  assert.equal(s.deleteSave(),false);
  assert.equal(storage.getItem(SAVE_KEY),before);checkNewGame(s);preserved(storage);
});

test('v5の公開遠征・戦闘中再開・全滅後の学習情報を保持する',()=>{
  const storage=new MemoryStorage();seed(storage);
  const s=reopen(storage);assert.ok(s.startNew({...fresh(),studyJournal:journal,chants}));
  startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:192});
  startNextBattle(data,s);const battle=structuredClone(s.run.battle);
  const resumed=reopen(storage);assert.deepEqual(resumed.run.battle,battle);
  assert.deepEqual(resumed.game.studyJournal,journal);
  resumed.wipe();assert.equal(reopen(storage).run,null);
  assert.deepEqual(reopen(storage).game.studyJournal,journal);
  assert.deepEqual(reopen(storage).game.chants,chants);preserved(storage);
  assert.deepEqual([...storage.m.keys()].sort(),[LEARNING_KEY,SAVE_KEY,SETTINGS].sort());
});
