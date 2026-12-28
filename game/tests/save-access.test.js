import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSession } from '../js/save.js';
import { SAVE_KEY } from '../js/save-format.js';
import { MemoryStorage } from './helpers.js';
import { blockedSaveMessage } from '../js/ui/save-access.js';

test('未来版の形を読まず、破損とともに新規開始を止める案内を返す',()=>{
 for(const [raw,re] of [['{broken',/上書きせず/],[JSON.stringify({version:999,game:null,run:{unknown:true}}),/新しいバージョン/]]){
  const storage=new MemoryStorage();
  storage.setItem(SAVE_KEY,raw);
  const session=new GameSession({storage});
  assert.match(blockedSaveMessage(session),re);
  assert.equal(session.save(),false);
  assert.equal(session.startNew({party:[]}),false);
  assert.equal(session.deleteSave(),false);
  assert.equal(storage.getItem(SAVE_KEY),raw);
 }
});

test('正常な新規・初期化済み・現行v5は進行可能なまま',()=>{
 const storage=new MemoryStorage(),session=new GameSession({storage});
 assert.equal(blockedSaveMessage(session),null);
 assert.equal(session.startNew({party:[],storage:{gear:[]}}),true);
 assert.equal(blockedSaveMessage(session),null);
 assert.equal(session.deleteSave(),true);
 assert.equal(blockedSaveMessage(session),null);
});
