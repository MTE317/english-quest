import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeGame, normalizeSessionGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { SAVE_KEY } from '../js/save-format.js';
import { LEARNING_KEY, LearningStore, saveSettings } from '../js/storage.js';
import { Scheduler } from '../js/srs.js';
import { startRun, startNextBattle } from '../js/dungeon.js';
import { MemoryStorage, T0 } from './helpers.js';
import { makeBackup, inspectBackup, readBackupData, restoreBackup, backupStatus, markBackup,
  backupFilename, BACKUP_INTERVAL, BACKUP_META_KEY, SETTINGS_KEY } from '../js/save-backup.js';

const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const validate=state=>normalizeGame(data,structuredClone(state.game),structuredClone(state.run));
const raw=(storage,at=T0)=>JSON.stringify(makeBackup(storage,at));
function setup(Storage=MemoryStorage) {
  const storage=new Storage();
  const session=new GameSession({storage,now:()=>T0});
  assert.ok(session.startNew(createNewGame(data,defaultPartySpecs(data))));
  const scheduler=new Scheduler();
  new LearningStore(storage).reviewAnswer('test',scheduler,{id:'receipt',correct:false,time:T0,index:0});
  saveSettings({music:'off',newDailyLimit:'300'},storage);
  assert.ok(storage.getItem(SETTINGS_KEY));
  return {storage,session};
}
test('町の全データをバックアップ・復元し、別の正本と学習・設定を入れ替える',async()=>{
  const {storage,session}=setup();
  session.game.studyJournal={version:1,entries:[{id:1,date:'2026-11-21',category:'other',minutes:30}],ticketRanks:[],draws:[],nextId:2};
  assert.ok(session.save());
  const original=readBackupData(storage), json=raw(storage);
  const got=inspectBackup(json);
  assert.deepEqual(got.backup.data,original);
  assert.match(backupFilename(T0),/^EnglishQuest_\d{8}_\d{6}\.json$/);
  const dest=setup().storage;
  const stale=new GameSession({storage:dest});
  dest.setItem('englishQuest.save.v4','old');
  dest.setItem('unrelated','keep');
  await restoreBackup(dest,json,readBackupData(dest),validate,T0+100);
  const restored=new GameSession({storage:dest}); normalizeSessionGame(data,restored);
  assert.deepEqual(restored.game.studyJournal,session.game.studyJournal);
  assert.deepEqual(restored.game.party,session.game.party);
  assert.equal(restored.run,null);
  assert.equal(dest.getItem(SETTINGS_KEY),original.settings);
  const learned=JSON.parse(dest.getItem(LEARNING_KEY));
  assert.equal(learned.resetAt,T0+100);
  delete learned.resetAt;
  assert.deepEqual(learned,JSON.parse(original.learning));
  assert.equal(stale.save(),false);
  assert.equal(dest.getItem('englishQuest.save.v4'),'old');
  assert.equal(dest.getItem('unrelated'),'keep');
});
test('遠征・戦闘のチェックポイントは変更せず復元',async()=>{
  const {storage,session}=setup();
  startRun(data,session,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
  startNextBattle(data,session);
  assert.ok(session.save());
  const dest=new MemoryStorage();
  await restoreBackup(dest,raw(storage),readBackupData(dest),validate,T0+100);
  const restored=new GameSession({storage:dest});
  normalizeSessionGame(data,restored);
  assert.deepEqual(restored.run.battle,session.run.battle);
  assert.deepEqual(restored.run.snapshot,session.run.snapshot);
  assert.deepEqual(restored.game.party,session.game.party);
});
test('学習のみ・進行初期化後のデータも復元し、存在しない設定を消去',async()=>{
  const source=setup();
  assert.ok(source.session.deleteSave());
  source.storage.removeItem(SETTINGS_KEY);
  const dest=setup().storage;
  await restoreBackup(dest,raw(source.storage),readBackupData(dest),validate,T0+100);
  assert.equal(new GameSession({storage:dest}).hasSave,false);
  assert.equal(new LearningStore(dest).size,1);
  assert.equal(dest.getItem(SETTINGS_KEY),null);
});
test('破損・欠落・非対応セーブを拒否し、一切上書きしない',async()=>{
  const {storage}=setup();
  const expected=readBackupData(storage);
  const json=raw(storage), envelope=JSON.parse(json);
  envelope.data.settings='{}';
  for(const invalid of ['{',JSON.stringify(envelope),JSON.stringify({...envelope,version:2})]){
    await assert.rejects(restoreBackup(storage,invalid,expected,validate));
    assert.deepEqual(readBackupData(storage),expected);
  }
  const corrupt=new MemoryStorage(); corrupt.setItem(SAVE_KEY,JSON.stringify({version:4}));
  await assert.rejects(restoreBackup(storage,raw(corrupt),expected,validate),/現行v5/);
  corrupt.removeItem(SAVE_KEY);corrupt.setItem(LEARNING_KEY,JSON.stringify({v:2,words:{x:[]}}));
  await assert.rejects(restoreBackup(storage,raw(corrupt),expected,validate),/学習記録/);
  const unsupported=setup().storage, saved=JSON.parse(unsupported.getItem(SAVE_KEY));
  saved.game.adventureDesignVersion=0;
  unsupported.setItem(SAVE_KEY,JSON.stringify(saved));
  await assert.rejects(restoreBackup(storage,raw(unsupported),expected,validate));
  assert.deepEqual(readBackupData(storage),expected);
});
test('確認後の別タブ更新・将来版の正本は拒否する',async()=>{
  const {storage}=setup(),json=raw(storage),expected=readBackupData(storage);
  storage.setItem(SETTINGS_KEY,'{}');
  await assert.rejects(restoreBackup(storage,json,expected,validate),/確認後/);
  storage.setItem(SAVE_KEY,JSON.stringify({version:6}));
  const future=readBackupData(storage);
  await assert.rejects(restoreBackup(storage,json,future,validate),/新しいバージョン/);
  assert.deepEqual(readBackupData(storage),future);
});
test('書き込み途中に容量エラーがあっても元の全キーを戻す',async()=>{
  class FailureStorage extends MemoryStorage {
    armed=false; writes=0;
    setItem(k,v) {
      if(this.armed&&++this.writes===2){this.armed=false;throw Error('QuotaExceededError');}
      super.setItem(k,v);
    }
    removeItem(k) {
      if(this.armed&&++this.writes===2){this.armed=false;throw Error('QuotaExceededError');}
      super.removeItem(k);
    }
  }
  const dest=setup(FailureStorage).storage;
  dest.setItem(SETTINGS_KEY,'{"music":"on"}');
  const expected=readBackupData(dest);
  dest.armed=true;
  await assert.rejects(restoreBackup(dest,raw(setup().storage),expected,validate,T0+100),/元のセーブは保持/);
  assert.deepEqual(readBackupData(dest),expected);
});
test('7日の境界、未作成端末・バックアップ後・壊れた通知情報',()=>{
  const storage=new MemoryStorage();
  assert.equal(backupStatus(storage,T0).overdue,false);
  assert.equal(storage.getItem(BACKUP_META_KEY),null);
  storage.setItem(SAVE_KEY,'{}');
  assert.equal(backupStatus(storage,T0).overdue,false);
  assert.equal(backupStatus(storage,T0+BACKUP_INTERVAL-1).overdue,false);
  assert.equal(backupStatus(storage,T0+BACKUP_INTERVAL).overdue,true);
  assert.equal(markBackup(storage,T0+BACKUP_INTERVAL),true);
  assert.equal(backupStatus(storage,T0+BACKUP_INTERVAL).overdue,false);
  assert.equal(backupStatus(storage,T0+2*BACKUP_INTERVAL).overdue,true);
  storage.setItem(BACKUP_META_KEY,'{');
  assert.equal(backupStatus(storage,T0+2*BACKUP_INTERVAL).overdue,false);
});
