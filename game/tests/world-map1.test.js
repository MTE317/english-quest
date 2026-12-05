import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage, seededRng } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, afterBattle, flushPendingLoot, returnToTown, chooseWorldExit, surveyWorldExit, cancelWorldSurvey } from '../js/dungeon.js';
import { worldEntries, worldNode, worldGraph, worldDestinationInfo } from '../js/world-journey.js';
import { makeEncounter } from '../js/encounter.js';

const data = realGameData({ world: 'map1' });
function fixture(gameData = data) {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(createNewGame(gameData, defaultPartySpecs(gameData)));
  return { storage, session };
}
const start = (s, key = '01', d = data) => startRun(d, s, {
  dungeonId: worldNode(d, key).id, stoneId: '00', seed: 48312, quizState: { asked: 0 },
});
function win(s, d = data) {
  if (!s.run.battle) startNextBattle(d, s);
  s.run.battle.enemies.forEach(e => { e.hp = 0; });
  s.run.battle.result = 'win';
  afterBattle(d,s);
  flushPendingLoot(d,s);
}
function clear(s, d = data) {
  while (s.run.state === 'ready') win(s,d);
  assert.equal(s.run.state, 'cleared');
}
const survey = (s, dir) => surveyWorldExit(data,s,dir,s.run.worldVisit);
const enter = (s, dir) => chooseWorldExit(data,s,dir,s.run.worldVisit);
const step = (s,dir) => { assert.equal(survey(s,dir),null); return enter(s,dir); };

test('9地点で循環なし、最長4段。ストーンへの全方向と古城の専用入口は設計どおり', () => {
  const links = Object.fromEntries(data.worldRoutes.nodes.map(n => [n.key,Object.fromEntries(n.exits.map(e => [e.direction,e.to]))]));
  assert.deepEqual(links,{
    '01': {left:'02', forward:'08', right:'13'}, '02': {left:'map_stone_5',forward:'04',right:'03'},
    '03': {forward:'04',right:'06'}, '04': {forward:'map_stone_2'}, '06': {forward:'map_stone_2'},
    '08': {forward:'map_stone_2',right:'15'}, '13': {forward:'14',right:'map_stone_4'},
    '14': {left:'map_stone_3'}, '15': {},
  });
  const nodes = new Set(), leaves = new Set();
  function depth(key, path) {
    assert.ok(!path.includes(key));
    if (key.startsWith('map_stone_')) { leaves.add(key); return path.length; }
    nodes.add(key);
    return Math.max(path.length+1,...Object.values(links[key]).map(k=>depth(k,[...path,key])));
  }
  assert.equal(depth('01',[]),4);
  assert.equal(nodes.size,9);
  assert.equal(leaves.size,4);
});

for (const [stoneId,route] of Object.entries({
  map_stone_2: [['01','forward'],['08','forward']],
  map_stone_3: [['01','right'],['13','forward'],['14','left']],
  map_stone_4: [['01','right'],['13','right']],
  map_stone_5: [['01','left'],['02','left']],
})) test(`${stoneId}は実際の到達でだけ解放。再読込、帰還、入口なし`, () => {
  let { session:s,storage } = fixture();
  start(s);
  for (const [key,dir] of route) {
    assert.equal(s.run.dungeonId, worldNode(data,key).id);
    assert.throws(()=>survey(s,dir),/出口を選べません/);
    clear(s);
    assert.throws(()=>enter(s,dir),/調査/);
    survey(s,dir);
    assert.ok(!s.game.worldJourney.stones.includes(stoneId));
    s = new GameSession({ storage });
    assert.equal(s.run.worldSurvey,dir);
    const before = structuredClone({ party:s.game.party, backpack:s.run.backpack, day:s.game.day, gold:s.game.gold });
    const arrival = enter(s,dir);
    if (arrival) {
      assert.equal(arrival.stoneId,stoneId);
      assert.equal(s.run.worldFrontier,stoneId);
      assert.deepEqual({ party:s.game.party, backpack:s.run.backpack,day:s.game.day,gold:s.game.gold },before);
    }
  }
  assert.ok(s.game.worldJourney.stones.includes(stoneId));
  assert.deepEqual(worldEntries(data,s.game,stoneId),[]);
  returnToTown(data,s);
  s = new GameSession({ storage });
  assert.equal(s.run,null);
  assert.ok(s.game.worldJourney.stones.includes(stoneId));
});

test('古城を調査してから見送れる。入場ワープは入るまで解放しない', () => {
  const { session:s } = fixture();
  start(s); clear(s); step(s,'forward'); clear(s);
  const castle = worldNode(data,'15');
  assert.equal(worldDestinationInfo(data,castle),'★5・敵Lv23〜30・9戦・任意ボス');
  assert.equal(worldGraph(data,s.game,'spring').nodes.some(n=>n.key==='15'),false);
  survey(s,'right');
  cancelWorldSurvey(data,s,s.run.worldVisit);
  assert.ok(s.game.worldJourney.exits.includes('08:right'));
  assert.ok(!worldEntries(data,s.game).includes(castle));
  assert.throws(()=>enter(s,'right'),/調査/);
  step(s,'right');
  assert.ok(worldEntries(data,s.game).includes(castle));
  assert.equal(s.run.floor,1);
});

test('はずれは即帰還・一度だけ精算。再読込後、再訪は1戦目から', () => {
  let { session:s,storage } = fixture();
  start(s); clear(s); step(s,'right'); clear(s);
  const id = 'nut_squirrel_mat';
  const qty = s.game.storage.materials[id] ?? 0;
  s.run.backpack.materials[id] = 4;
  const gold = s.game.gold;
  assert.match(survey(s,'left').message,/町へ戻ってきた/);
  s = new GameSession({ storage });
  assert.equal(s.run,null);
  assert.equal(s.game.gold,gold);
  assert.equal(s.game.storage.materials[id],qty+4);
  assert.ok(s.game.worldJourney.exits.includes('13:left'));
  assert.throws(()=>surveyWorldExit(data,s,'left',1),/出口を選べません/);
  start(s,'13');
  assert.equal(s.run.floor,1);
});

test('井戸の中ボスから逃げると同じ戦闘に再戦。踏破前にストーン5へ進めない', () => {
  const { session:s } = fixture();
  start(s); clear(s); step(s,'left'); win(s); win(s);
  startNextBattle(data,s);
  assert.equal(s.run.floor,3);
  const enemies = structuredClone(s.run.battle.enemies);
  assert.deepEqual(enemies.map(e=>[e.monsterId,e.lv,e.boss]),[['map1_well_keeper',4,true]]);
  s.run.battle.enemies[0].hp -= 10;
  s.run.battle.result = 'fled';
  afterBattle(data,s);
  assert.throws(()=>survey(s,'left'),/出口を選べません/);
  startNextBattle(data,s);
  assert.deepEqual(s.run.battle.enemies.map(e=>[e.monsterId,e.hp]),enemies.map(e=>[e.monsterId,e.maxHp]));
  win(s);
  assert.equal(step(s,'left').stoneId,'map_stone_5');
});

test('四季・全戦闘の抽選で人数、強敵の群れ制限、敵別EXP/APを維持する', () => {
  const rng=seededRng(84051);
  for (const n of data.worldRoutes.nodes) for (let floor=1;floor<=n.battles;floor++) {
    const row=data.dungeonFloors.find(r=>r.dungeonId===n.id&&r.floor===floor);
    for (const {id:season} of data.seasons) for (let i=0;i<30;i++) {
      const es=makeEncounter(data,n.id,floor,rng,{season,boss:row.lastBattleIsBoss});
      if (row.lastBattleIsBoss) assert.equal(es.length,1);
      else {
        const {counts,maxCountLevel}=row.worldEncounter;
        assert.ok(es.length>=counts[0]&&es.length<=counts[1],`${n.id}/${floor}/${season}: ${es.length}`);
        if (maxCountLevel && es.length===counts[1]) assert.ok(es.every(e=>e.lv<=maxCountLevel));
      }
      assert.ok(es.every(e=>Number.isSafeInteger(data.monsters.get(e.monsterId).baseExp)
        && Number.isSafeInteger(data.monsters.get(e.monsterId).baseAp)));
    }
  }
});

test('旧7地点の進行中遠征は旧経路で再開し、帰還後にMAP1へ移る', () => {
  const old=realGameData({world:2});
  let {session:s,storage}=fixture(old);
  start(s,'A',old); clear(s,old);
  s=new GameSession({storage});
  normalizeGame(data,s.game,s.run);
  assert.equal(chooseWorldExit(data,s,'left',s.run.worldVisit),null);
  assert.equal(s.run.dungeonId,'region1_b');
  clear(s,data);
  returnToTown(data,s);
  normalizeGame(data,s.game);
  assert.deepEqual(worldEntries(data,s.game).map(n=>n.key),['01']);
  assert.ok(s.game.worldJourney.previous.visited.includes('B'));
  assert.ok(s.game.guildRecords.clears.includes('map1_grassland'));
});

test('見送って発見した道は、別の地点で全滅しても記録される', () => {
  let {session:s,storage}=fixture();
  start(s); clear(s);
  survey(s,'right');
  cancelWorldSurvey(data,s,s.run.worldVisit);
  step(s,'forward');
  startNextBattle(data,s);
  s.game.party.forEach(m=>{m.hp=0;});
  s.run.battle.result='lose';
  afterBattle(data,s);
  s=new GameSession({storage});
  assert.equal(s.run,null);
  assert.ok(s.game.worldJourney.exits.includes('01:right'));
  assert.ok(s.game.worldJourney.seen.includes('13'));
  assert.ok(!worldEntries(data,s.game).some(n=>n.key==='13'));
});

test('育成後の谷は★3・8戦、12種の固定敵を3区間で入れ替える。8戦目の後にだけMAP3へ', () => {
  const valley=worldNode(data,'14');
  assert.equal(worldDestinationInfo(data,valley),'★3・敵Lv5〜9・8戦・ボスなし');
  assert.equal(valley.pool.length,12);
  assert.deepEqual(valley.sections.map(({battles,counts})=>[battles,counts]), [[3,[2,3]],[3,[2,4]],[2,[3,5]]]);
  for (const id of valley.pool) {
    const m = data.monsters.get(id);
    assert.ok(m.dungeons.includes(valley.id));
    assert.ok(data.materials.has(m.materialCommon) && data.materials.has(m.materialRare));
    assert.ok(m.types.every(type=>data.monsterTypes.has(type)));
  }
  const { session:s }=fixture();
  start(s);clear(s);step(s,'right');clear(s);step(s,'forward');
  for (let i=1;i<=7;i++) {
    win(s);
    assert.throws(()=>survey(s,'left'),/出口を選べません/);
  }
  win(s);
  assert.equal(step(s,'left').stoneId,'map_stone_3');
});
