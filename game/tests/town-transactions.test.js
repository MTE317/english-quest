import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage, realGameData } from './helpers.js';
import { GameSession } from '../js/save.js';
import { SAVE_KEY, LEARNING_KEY } from '../js/storage.js';
import { makeGear } from '../js/character.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { dismantleMany, bulkDismantleYield, bulkDismantleTargets, enhance } from '../js/workshop.js';
import { sellGear } from '../js/town.js';

const data=realGameData({world:'map2'});
function fixture() {
  const mem=new MemoryStorage(), writer=mem.setItem.bind(mem);
  const g=createNewGame(data,defaultPartySpecs(data));
  g.storage.materials={enhancement_stone_1:3};
  g.storage.gear=[makeGear(g,'sword_t1'),makeGear(g,'sword_t1',{rarity:'artifact'})];
  const s=new GameSession({storage:mem,now:()=>100});
  s.startNew(g);
  mem.setItem(LEARNING_KEY,'unrelated-record');
  return {mem,writer,s};
}

test('町の容量不足では装備・素材・Gを保存済みと画面の両方に保持。再試行は一度だけ反映',()=>{
  const {mem,writer,s}=fixture(), before=structuredClone(s.game), raw=mem.getItem(SAVE_KEY);
  const uid=before.storage.gear[0].uid;
  const buyBack=game=>sellGear(data,game,uid);
  mem.setItem=(k,v)=>{if(k===SAVE_KEY)throw Error('QuotaExceededError');writer(k,v);};
  assert.throws(()=>s.transactTown(buyBack),/保存できなかったため/);
  assert.deepEqual(s.game,before);
  assert.equal(mem.getItem(SAVE_KEY),raw);
  assert.equal(mem.getItem(LEARNING_KEY),'unrelated-record');
  mem.setItem=writer;
  assert.equal(s.transactTown(buyBack),120);
  assert.equal(s.game.gold,before.gold+120);
  const after=new GameSession({storage:mem}).game;
  assert.equal(after.storage.gear.length,1);
  assert.throws(()=>s.transactTown(buyBack),/所持品にない/);
  assert.deepEqual(s.game,after);
  assert.equal(mem.getItem(LEARNING_KEY),'unrelated-record');
});

test('別画面で変更したセーブを古い町の取引は上書きしない。同時刻でも比較は保存内容',()=>{
  const {mem,s}=fixture(), oldTab=new GameSession({storage:mem,now:()=>100});
  const uid=s.game.storage.gear[0].uid;
  s.transactTown(game=>sellGear(data,game,uid));
  let called=false;
  assert.throws(()=>oldTab.transactTown(game=>{called=true;sellGear(data,game,uid);}),/再読み込み/);
  assert.equal(called,false);
  oldTab.load();
  assert.deepEqual(s.game,oldTab.game);
});

test('町の見積もり後に失敗しても装備中個体は無変更。遠征には町取引を使わない',()=>{
  const {mem,s}=fixture(), raw=mem.getItem(SAVE_KEY), before=structuredClone(s.game);
  assert.throws(()=>s.transactTown(game=>{enhance(data,game,game.party[0].equip.weapon,()=>0);throw Error('中止');}),/中止/);
  assert.deepEqual(s.game,before);
  assert.equal(mem.getItem(SAVE_KEY),raw);
  s.enterDungeon({dungeonId:'map1_grassland',stoneId:'00'});
  const run=structuredClone(s.run);
  assert.throws(()=>s.transactTown(()=>{}),/遠征中/);
  assert.deepEqual(s.run,run);
});

test('一括分解は確認時から対象個体や還元が変わると何も処分しない',()=>{
  const {s}=fixture(),g=s.game, filter={stars:[1],rarities:['common','artifact']};
  const gear=bulkDismantleTargets(data,g,filter);
  const expected={...bulkDismantleYield(data,gear),uids:gear.map(x=>x.uid)};
  g.storage.gear[1].enhancePaidFragments={1:2};
  const before=structuredClone(g);
  assert.throws(()=>dismantleMany(data,g,filter,expected),/対象か報酬/);
  assert.deepEqual(g,before);
  delete g.storage.gear[1].enhancePaidFragments;
  expected.uids[1]=99999;
  const beforeId=structuredClone(g);
  assert.throws(()=>dismantleMany(data,g,filter,expected),/対象か報酬/);
  assert.deepEqual(g,beforeId);
});
