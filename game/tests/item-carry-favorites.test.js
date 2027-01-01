import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage } from './helpers.js';
import { loadSettings, saveSettings } from '../js/storage.js';
import { CARRY_FAVORITE_COUNT, loadCarryFavorites, saveCarryFavorite, restoreCarryFavorite } from '../js/item-carry-favorites.js';

const data={items:new Map([
  ['potion',{id:'potion',name:'回復薬',effect:'heal_hp'}],
  ['ether',{id:'ether',name:'魔力の水',effect:'heal_mp'}],
  ['return_feather',{id:'return_feather',name:'帰還の羽',effect:'return_town'}],
  ['smoke_ball',{id:'smoke_ball',name:'煙玉',effect:'escape'}],
  ['retired',{id:'retired',name:'旧道具',effect:'retired'}]
])};
const stock={potion:40,ether:20,return_feather:5,smoke_ball:20,retired:1};

test('初期は未登録3枠、登録・上書き・再読込で前回設定と他の枠を維持する',()=>{
  const storage=new MemoryStorage();
  const original={newDailyLimit:'300',itemCarryPresets:{dungeon:{potion:2},arena:{ether:3}}};
  saveSettings(original,storage);
  assert.equal(CARRY_FAVORITE_COUNT,3);
  assert.deepEqual(loadCarryFavorites(data,storage),[null,null,null]);
  const first={potion:19,return_feather:1};
  assert.equal(saveCarryFavorite(data,stock,0,first,'dungeon',storage),true);
  first.potion=1; // 登録後の仮選択変更では保存済みの内容を変えない。
  assert.equal(saveCarryFavorite(data,stock,1,{ether:20},'arena',storage),true);
  assert.equal(saveCarryFavorite(data,stock,2,{},'arena',storage),true);
  assert.deepEqual(loadCarryFavorites(data,storage),[{potion:19,return_feather:1},{ether:20},{}]);
  const loaded=loadCarryFavorites(data,storage);
  loaded[0].potion=2;
  assert.equal(loadCarryFavorites(data,storage)[0].potion,19);
  assert.equal(saveCarryFavorite(data,stock,1,{smoke_ball:20},'dungeon',storage),true);
  assert.deepEqual(loadSettings(storage),{...original,itemCarryFavorites:[{potion:19,return_feather:1},{smoke_ball:20},{}]});
});

test('共通お気に入りの呼び出しは在庫不足と闘技場除外を通知し登録内容を維持する',()=>{
  const storage=new MemoryStorage();
  const favorite={potion:15,ether:4,return_feather:1};
  saveCarryFavorite(data,stock,0,favorite,'dungeon',storage);
  const savedBefore=loadSettings(storage),lowStock={potion:10,ether:20,return_feather:0};
  assert.deepEqual(restoreCarryFavorite(data,lowStock,loadCarryFavorites(data,storage)[0],'arena'),{
    selection:{potion:10,ether:4},missing:{potion:5},excluded:{return_feather:1}
  });
  assert.deepEqual(restoreCarryFavorite(data,lowStock,favorite,'dungeon'),{
    selection:{potion:10,ether:4},missing:{potion:5,return_feather:1},excluded:{}
  });
  assert.deepEqual(restoreCarryFavorite(data,stock,favorite,'dungeon'),{
    selection:favorite,missing:{},excluded:{}
  });
  assert.deepEqual(loadSettings(storage),savedBefore);
  assert.deepEqual(lowStock,{potion:10,ether:20,return_feather:0});
  assert.deepEqual(restoreCarryFavorite(data,stock,{},'arena'),{selection:{},missing:{},excluded:{}});
});

test('不正登録・上限超過・在庫不足・闘技場の帰還の羽は拒否して設定を変更しない',()=>{
  const storage=new MemoryStorage();
  saveCarryFavorite(data,stock,0,{potion:20},'dungeon',storage);
  const before=loadSettings(storage);
  for(const [index,selection,mode] of [
    [-1,{},'dungeon'],[3,{},'dungeon'],[0.5,{},'dungeon'],[0,{potion:21},'arena'],
    [0,{ether:21},'dungeon'],[1,{return_feather:1},'arena'],[2,{retired:1},'dungeon'],
    [1,{potion:-1},'dungeon'],[0,{potion:1.5},'arena'],[0,{unknown:1},'arena']
  ]){
    assert.throws(()=>saveCarryFavorite(data,stock,index,selection,mode,storage));
    assert.deepEqual(loadSettings(storage),before);
  }
  assert.throws(()=>restoreCarryFavorite(data,stock,null,'dungeon'));
});

test('不正・余分な保存済み枠は無視し有効な枠や空の設定は維持する',()=>{
  const storage=new MemoryStorage();
  saveSettings({itemCarryFavorites:[{potion:21},{}, {return_feather:3},{potion:10}]},storage);
  assert.deepEqual(loadCarryFavorites(data,storage),[null,{}, {return_feather:3}]);
  saveSettings({itemCarryFavorites:[{retired:1},{unknown:1},{potion:-1}]},storage);
  assert.deepEqual(loadCarryFavorites(data,storage),[null,null,null]);
});

test('お気に入りの保存に失敗しても成功扱いせず前回の登録を維持する',()=>{
  const storage=new MemoryStorage();
  saveCarryFavorite(data,stock,0,{potion:20},'dungeon',storage);
  const before=loadSettings(storage);
  storage.setItem=()=>{throw Error('QuotaExceededError');};
  assert.equal(saveCarryFavorite(data,stock,0,{ether:20},'dungeon',storage),false);
  assert.equal(saveCarryFavorite(data,stock,1,{},'arena',storage),false);
  assert.deepEqual(loadSettings(storage),before);
});
