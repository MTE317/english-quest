import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear, SLOTS, canEquip, maxHp, maxMp } from '../js/character.js';
import { changeJobAndRecommend, jobChangeFee } from '../js/growth.js';
import { equipmentWeight } from '../js/equipment-weight.js';
import { GameSession } from '../js/save.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const empty = () => Object.fromEntries(SLOTS.map(slot => [slot, null]));
const owned = game => [...game.storage.gear, ...game.party.flatMap(m => Object.values(m.equip).filter(Boolean))]
  .sort((a,b) => a.uid-b.uid);

function fixture(data) {
  const specs = defaultPartySpecs(data);
  specs[0].job = 'warrior';
  const game = createNewGame(data, specs);
  game.gold = 999999;
  const m = game.party[0];
  m.equip = empty();
  game.storage.gear = [];
  m.equip.weapon = makeGear(game, 'greatsword_t1', {locked:true});
  m.equipmentLocks = { weapon:true, body:true, accessory1:true };
  const tome = makeGear(game, 'tome_t2', {enh:5});
  game.storage.gear.push(tome, makeGear(game,'light_body_t1'));
  return {game,m,tome};
}

test('転職時に固定枠を解除し旧装備も候補にして新職向け装備を選び、全個体と他の仲間を保持', () => {
  const data=realGameData();
  const {game,m,tome}=fixture(data);
  const before=structuredClone(owned(game)), other=structuredClone(game.party.slice(1));
  const learned=structuredClone(m.learned), loadout=structuredClone(m.loadout), ap=m.ap;
  const gold=game.gold, fee=jobChangeFee(data,m,'black_mage');
  assert.equal(changeJobAndRecommend(data,game,0,'black_mage'),fee);
  const next=game.party[0];
  assert.equal(next.job,'black_mage');
  assert.equal(next.equip.weapon.uid,tome.uid);
  assert.equal(next.equipmentLocks,undefined);
  assert.deepEqual(owned(game),before);
  assert.deepEqual(game.party.slice(1),other);
  assert.deepEqual(next.learned,learned);
  assert.deepEqual(next.loadout,loadout);
  assert.equal(next.ap,ap);
  assert.equal(game.gold,gold-fee);
  assert.ok(next.hp<=maxHp(data,next) && next.mp<=maxMp(data,next));
});

test('重量制でも旧固定枠・旧重量超過を妨げにせず、新職の重量内で再装備する', async () => {
  const raw=await loadLiveData({publishEquipment:false});
  const data={...raw,balance:{...raw.balance,equipment_weight:{...raw.balance.equipment_weight,enabled:true}}};
  const {game,m,tome}=fixture(data);
  for(const [slot,id] of [['head','heavy_head_t2'],['body','heavy_body_t2'],['arm','heavy_arm_t2']])
    m.equip[slot]=makeGear(game,id);
  m.equipmentLocks={weapon:true,head:true,body:true,arm:true};
  assert.equal(equipmentWeight(data,m,m.equip,'black_mage').ok,false);
  const before=structuredClone(owned(game)),other=structuredClone(game.party.slice(1));
  changeJobAndRecommend(data,game,0,'black_mage');
  const next=game.party[0];
  assert.equal(next.job,'black_mage');
  assert.equal(equipmentWeight(data,next).ok,true);
  assert.equal(next.equipmentLocks,undefined);
  assert.equal(next.equip.weapon?.uid,tome.uid);
  assert.ok(SLOTS.every(slot=>!next.equip[slot]||canEquip(data,next,slot,next.equip[slot]).ok));
  assert.deepEqual(owned(game),before);
  assert.deepEqual(game.party.slice(1),other);
});

test('未解放・同職・料金不足では装備も料金も変えない', () => {
  const data=realGameData(),{game}=fixture(data);
  for(const id of ['not-a-job','warrior']){
    const before=structuredClone(game);
    assert.throws(()=>changeJobAndRecommend(data,game,0,id));
    assert.deepEqual(game,before);
  }
  game.gold=0;
  const before=structuredClone(game);
  assert.throws(()=>changeJobAndRecommend(data,game,0,'black_mage'),/ゴールド/);
  assert.deepEqual(game,before);
});

test('所持品不足なら空欄で転職可能、町保存の失敗は転職も装備も取り消す', () => {
  const data=realGameData(),{game,m}=fixture(data);
  m.equip=empty();game.storage.gear=[];
  const storage=new MemoryStorage(), session=new GameSession({storage});
  assert.ok(session.startNew(game));
  const before=structuredClone(session.game);
  const write=storage.setItem.bind(storage);
  storage.setItem=()=>{throw Error('quota');};
  assert.throws(()=>session.transactTown(g=>changeJobAndRecommend(data,g,0,'black_mage')),/保存できなかった/);
  assert.deepEqual(session.game,before);
  storage.setItem=write;
  session.transactTown(g=>changeJobAndRecommend(data,g,0,'black_mage'));
  const loaded=new GameSession({storage}).game;
  assert.equal(loaded.party[0].job,'black_mage');
  assert.ok(SLOTS.every(slot=>loaded.party[0].equip[slot]===null));
  assert.equal(loaded.storage.gear.length,0);
});
