import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { maxHp, maxMp } from '../js/character.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import {
  startRun, startNextBattle, afterBattle, returnToTown, continueRun, flushPendingLoot,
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
    if (legacy) r.lateRestVersion = 1;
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

test('全7旧休息地点でも新旧遠征とも自動回復・無料帰還を行わない', () => {
  for (const [key,floor] of [
    ['36',2], ['36',4], ['36',6], ['36',8], ['45',3], ['45',6], ['45',9],
    ['36',3], ['43',3], ['45',2],
  ]) {
    const {s} = setup(key,floor);
    const prev = setup(key,floor,true).s;
    assert.equal(s.run.lateRestVersion,undefined);
    win(s); win(prev);
    assert.deepEqual(s.game.party,prev.game.party);
    assert.equal(s.game.party[0].hp,1);
    assert.equal(s.game.party[0].mp,0);
    assert.equal(s.game.party[1].hp,0);
    assert.equal(s.run.state,'ready');
    assert.equal(prev.run.state,'ready');
    assert.deepEqual(s.run.earned,prev.run.earned);
    assert.deepEqual(s.run.backpack,prev.run.backpack);
    assert.equal(s.run.rng,prev.run.rng);
    assert.throws(() => returnToTown(data,s),/踏破後/);
  }
});

test('既に休息済みのv5帰還ポイントは回復を取り消さず羽による帰還に移行する', () => {
  const {s,storage} = setup('45',3,true);
  win(s);
  s.updateRun((r,g)=>{
    r.state='return_point';
    g.party[0].hp=Math.min(maxHp(data,g.party[0]),g.party[0].hp+100);
    g.party[0].mp=Math.min(maxMp(data,g.party[0]),g.party[0].mp+10);
    g.items.return_feather=2;
  });
  const site=s.run.dungeonId, party=structuredClone(s.game.party), carried=structuredClone(s.run.backpack);
  const restored=new GameSession({storage});
  normalizeSessionGame(data,restored);
  assert.equal(restored.run.state,'ready');
  assert.equal(restored.run.lateRestVersion,undefined);
  assert.deepEqual(restored.game.party,party);
  assert.deepEqual(restored.run.backpack,carried);
  assert.deepEqual(new GameSession({storage}).run,restored.run);
  assert.throws(()=>returnToTown(data,restored),/踏破後/);
  returnToTown(data,restored,'return_feather');
  assert.equal(restored.run,null);
  assert.equal(restored.game.items.return_feather,1);
  assert.ok(!restored.game.cleared?.[site]);
  for(const {uid} of carried.gear) assert.equal(restored.game.storage.gear.filter(x=>x.uid===uid).length,1);
});

test('旧休息後の保留戦利品・戦闘中のセーブは消失・重複しない', () => {
  const {s,storage} = setup('45',3,true);
  const battle = structuredClone(s.run.battle);
  s.save();
  const resumed=new GameSession({storage});
  normalizeSessionGame(data,resumed);
  assert.deepEqual(resumed.run.battle,battle);
  win(resumed);
  resumed.updateRun(r=>{
    r.state='loot'; r.afterLoot='return_point';
    r.pendingLoot=[{type:'material',id:'enchant_powder',count:3}];
  });
  const reloaded=new GameSession({storage});
  normalizeSessionGame(data,reloaded);
  const before=reloaded.run.backpack.materials.enchant_powder??0;
  flushPendingLoot(data,reloaded); flushPendingLoot(data,reloaded);
  assert.equal(reloaded.run.state,'ready');
  assert.equal(reloaded.run.backpack.materials.enchant_powder,before+3);
  assert.throws(()=>returnToTown(data,reloaded),/踏破後/);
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
