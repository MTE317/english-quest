import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { maxHp, maxMp } from '../js/character.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import {
  startRun, startNextBattle, afterBattle, returnToTown, continueRun, lateRestStop, restStopGuide,
} from '../js/dungeon.js';

const data = await loadLiveData();

function setup(key, floor, legacy = false) {
  const storage = new MemoryStorage();
  const s = new GameSession({ storage });
  const game = createNewGame(data, defaultPartySpecs(data));
  const node = data.worldRoutes.nodes.find(n => n.key === key);
  const worldStoneId = 'map_stone_' + node.region;
  game.worldJourney.stones.push(worldStoneId);
  game.worldJourney.visited.push(key);
  for (const m of game.party) m.lv = 70;
  s.startNew(game);
  startRun(data, s, { dungeonId:node.id, worldStoneId, stoneId:'00', seed:481 });
  s.updateRun(r => {
    if (legacy) delete r.lateRestVersion;
    delete r.bounty;
    r.floor = floor;
  });
  startNextBattle(data, s);
  const [hurt, down, full] = s.game.party;
  hurt.hp = 1;
  hurt.mp = 0;
  down.hp = 0;
  full.hp = maxHp(data, full);
  full.mp = maxMp(data, full);
  return { s, storage };
}

function win(s) {
  for (const e of s.run.battle.enemies) e.hp = 0;
  s.run.battle.result = 'win';
  afterBattle(data, s);
}

test('休息は対象4地点の勝利時だけ。戦闘不能・旧遠征・他の地点には加算しない', () => {
  for (const [key,floor,hp,mp] of [
    ['05',4,0,0], ['05',5,35,25], ['38',2,0,0], ['38',3,35,25],
    ['36',2,35,25], ['36',4,35,25], ['36',6,35,25], ['36',8,50,40],
    ['45',3,35,25], ['45',6,35,25], ['45',9,50,40],
    ['36',3,0,0], ['43',3,0,0], ['45',2,0,0],
  ]) {
    const {s} = setup(key,floor);
    const prev = setup(key,floor,true).s;
    win(s);
    win(prev);
    const [hurt,down,full] = s.game.party;
    assert.equal(hurt.hp, prev.game.party[0].hp + Math.round(maxHp(data,hurt)*hp/100));
    assert.equal(hurt.mp, prev.game.party[0].mp + Math.round(maxMp(data,hurt)*mp/100));
    assert.equal(down.hp,0);
    assert.equal(full.hp,maxHp(data,full));
    assert.equal(full.mp,maxMp(data,full));
    assert.equal(prev.run.state,'ready');
    assert.equal(s.run.state,key === '45' && floor === 3 ? 'return_point' : 'ready');
    assert.deepEqual(s.run.earned,prev.run.earned);
    assert.deepEqual(s.run.backpack,prev.run.backpack);
    assert.equal(s.run.rng,prev.run.rng);
    assert.throws(() => returnToTown(data,prev));
  }
});

test('古い地下墓地と廃棄された工廠の最終戦前は通常休息のみ。再開と逃走で重複しない', () => {
  for (const key of ['05','38']) {
    const node = data.worldRoutes.nodes.find(n => n.key === key);
    const {s,storage} = setup(key,node.battles - 1);
    assert.equal(s.run.lateRestVersion,2);
    assert.match(restStopGuide(node.id),/最終戦.*35%.*25%/);
    win(s);
    assert.equal(s.run.state,'ready');
    assert.deepEqual(lateRestStop(s.run),{hp:35,mp:25,canReturn:false});
    assert.throws(() => returnToTown(data,s));
    const snapshot = g => g.party.map(m => [m.hp,m.mp]);
    const after = snapshot(s.game);
    const reloaded = new GameSession({storage});
    assert.deepEqual(snapshot(reloaded.game),after);
    startNextBattle(data,reloaded);
    assert.ok(reloaded.run.battle.enemies.some(e => e.boss));
    reloaded.run.battle.result = 'fled';
    afterBattle(data,reloaded);
    const retry = new GameSession({storage});
    assert.equal(retry.run.floor,node.battles);
    assert.deepEqual(snapshot(retry.game),after);
    assert.throws(() => returnToTown(data,retry));
  }
});

test('出発済みの休息版1は新しい2地点に休息を追加せず、竜窟と零号の休息を維持する', () => {
  for (const [key,floor] of [['05',5],['38',3],['36',8],['45',3],['45',9]]) {
    const {s,storage} = setup(key,floor);
    s.updateRun(r => { r.lateRestVersion = 1; });
    const old = new GameSession({storage});
    const added = key === '05' || key === '38';
    const control = setup(key,floor,added).s;
    win(old);
    win(control);
    assert.deepEqual(lateRestStop(old.run),lateRestStop(control.run));
    assert.equal(old.run.state,control.run.state);
    assert.deepEqual(old.game.party.map(m => [m.hp,m.mp]),control.game.party.map(m => [m.hp,m.mp]));
  }
});

test('零号3戦目の帰還は羽を消費せず戦利品を保持し、踏破扱いにしない', () => {
  const {s,storage} = setup('45',3);
  const site = s.run.dungeonId;
  win(s);
  const carried = s.run.backpack.gear.map(x => x.uid);
  assert.ok(carried.length);
  const feathers = s.game.items.return_feather;
  const restored = new GameSession({storage});
  assert.ok(lateRestStop(restored.run).canReturn);
  returnToTown(data,restored);
  assert.equal(restored.run,null);
  assert.equal(restored.game.items.return_feather,feathers);
  assert.ok(!restored.game.cleared?.[site]);
  for (const uid of carried) assert.equal(restored.game.storage.gear.filter(x=>x.uid===uid).length,1);
});

test('先へ進むと無料帰還は終了し、逃走・再読込で休息は繰り返されない', () => {
  const {s,storage} = setup('45',3);
  win(s);
  const hp = s.game.party[0].hp;
  continueRun(s);
  assert.throws(() => returnToTown(data,s));
  startNextBattle(data,s);
  s.run.battle.result = 'fled';
  afterBattle(data,s);
  const restored = new GameSession({storage});
  assert.equal(restored.run.state,'ready');
  assert.equal(restored.run.floor,4);
  assert.equal(restored.game.party[0].hp,hp);
  assert.throws(() => returnToTown(data,restored));
});

test('敵能力版5は強敵3体・中ボス2体だけを差し替え、旧版4も再開可能', () => {
  const {revisions,combat} = data.encounterStatPreview;
  for (const [star,ids] of [
    [6,['map4_den_baruk','map4_den_ohrun','map4_den_rhodra']],
    [7,['map4_future_berio','map5_null_orthez']],
  ]) {
    const prev = revisions.get(star+':4'), next = revisions.get(star+':5');
    assert.deepEqual([...prev.keys()],[...next.keys()]);
    assert.deepEqual(combat.get(star+':4'),combat.get(star+':5'));
    const changed = [];
    for (const [id, old] of prev) {
      const row = next.get(id);
      if (row === old) continue;
      changed.push(id);
      assert.ok(row.hp < old.hp && row.str < old.str && row.mag < old.mag);
      assert.deepEqual(row,{...old,hp:row.hp,str:row.str,mag:row.mag});
    }
    assert.deepEqual(changed.sort(),ids);
  }
});
