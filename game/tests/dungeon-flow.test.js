import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle, flushPendingLoot,
  travelWorldExit, cancelWorldSurvey, enterWorldFrontier, returnItems, returnToTown } from '../js/dungeon.js';
import { worldNode, worldEntries } from '../js/world-journey.js';
import { dungeonDiscovery } from '../js/ui/dungeon-discovery.js';

const data = realGameData({ world: 'map2' });
function fixture() {
  const storage = new MemoryStorage(), session = new GameSession({ storage });
  session.startNew(createNewGame(data, defaultPartySpecs(data)));
  startRun(data, session, { dungeonId: worldNode(data, '01').id, stoneId: '00', seed: 48312, quizState: {} });
  return { storage, session };
}
function clear(session) {
  while (session.run.state === 'ready') {
    startNextBattle(data, session);
    if (session.run.state === 'bounty_choice') chooseWorldBounty(data, session, 'challenge', session.run.bountyEncounter.instanceId);
    session.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
    session.run.battle.result = 'win';
    afterBattle(data, session);
    flushPendingLoot(data, session);
  }
  assert.equal(session.run.state, 'cleared');
}

test('方向選択で移動を保存し、再読込しても出口の選び直しや調査取消はできない', () => {
  let { session, storage } = fixture();
  assert.throws(() => travelWorldExit(data, session, 'forward', session.run.worldVisit), /出口を選べません/);
  clear(session);
  const visit = session.run.worldVisit, before = structuredClone(session.run.backpack);
  travelWorldExit(data, session, 'forward', visit);
  session = new GameSession({ storage });
  assert.equal(session.run.dungeonId, worldNode(data, '08').id);
  assert.equal(session.run.state, 'ready');
  assert.equal(session.run.battle, null);
  assert.match(session.run.worldEntryNotice, /古い街道.*発見/);
  assert.deepEqual(dungeonDiscovery(session.run), {
    name: worldNode(data, '08').name, title: `「${worldNode(data, '08').name}」を発見した！`, image: 'art/map1-old-road.webp',
  });
  assert.deepEqual(session.run.backpack, before);
  assert.ok(session.game.worldJourney.exits.includes('01:forward'));
  assert.ok(session.game.worldJourney.paths.includes('01:forward'));
  assert.throws(() => travelWorldExit(data, session, 'left', visit), /出口を選べません/);
  assert.throws(() => cancelWorldSurvey(data, session, session.run.worldVisit), /出口を選べません/);
  startNextBattle(data, session);
  assert.equal(session.run.worldEntryNotice, undefined);
  assert.equal(dungeonDiscovery(session.run), null);
});

test('ストーン到着でワープ解放を保存し、回復可能なまま次地域へ継続できる', () => {
  let { session, storage } = fixture();
  clear(session); travelWorldExit(data, session, 'forward', session.run.worldVisit);
  clear(session);
  const visit = session.run.worldVisit, before = structuredClone(session.game.party);
  const arrival = travelWorldExit(data, session, 'forward', visit);
  assert.equal(arrival.stoneId, 'map_stone_2');
  session = new GameSession({ storage });
  assert.equal(session.run.worldFrontier, 'map_stone_2');
  assert.equal(session.run.battle, null);
  assert.equal(session.run.worldEntryNotice, '新たな地域「ヴェルデン地方」を発見した！ヴェルデンの転移石へのワープを解放した。');
  assert.equal(arrival.message, session.run.worldEntryNotice);
  assert.equal(dungeonDiscovery(session.run), null);
  assert.deepEqual(session.game.party, before);
  assert.ok(session.game.worldJourney.stones.includes('map_stone_2'));
  assert.throws(() => travelWorldExit(data, session, 'right', visit), /出口を選べません/);
  const node = worldEntries(data, session.game, 'map_stone_2')[0];
  enterWorldFrontier(data, session, node.id, visit);
  assert.equal(session.run.dungeonId, node.id);
  assert.equal(session.run.worldFrontier, undefined);
  assert.match(session.run.worldEntryNotice, /到着/);
  assert.equal(dungeonDiscovery(session.run), null);
});

test('発見済みの転移石には再訪の到着文だけを表示する', () => {
  const { session, storage } = fixture();
  session.game.worldJourney.stones.push('map_stone_2');
  clear(session);
  travelWorldExit(data, session, 'forward', session.run.worldVisit);
  clear(session);
  const arrival = travelWorldExit(data, session, 'forward', session.run.worldVisit);
  assert.equal(arrival.discovered, false);
  assert.equal(new GameSession({ storage }).run.worldEntryNotice, 'ヴェルデンの転移石に到着した。');
});

test('町につながる方向も一度だけ移動・精算する', () => {
  let { session, storage } = fixture();
  clear(session); travelWorldExit(data, session, 'right', session.run.worldVisit); clear(session);
  session.run.backpack.materials.nut_squirrel_mat = 4;
  const count = session.game.storage.materials.nut_squirrel_mat ?? 0;
  travelWorldExit(data, session, 'left', session.run.worldVisit);
  session = new GameSession({ storage });
  assert.equal(session.run, null);
  assert.equal(session.game.storage.materials.nut_squirrel_mat, count + 4);
  assert.ok(session.game.worldJourney.exits.includes('13:left'));
  assert.throws(() => travelWorldExit(data, session, 'left', 1), /出口を選べません/);
});

test('戦闘の合間に羽を消費し、踏破済み地点と遠征の戦利品を持ち帰る', () => {
  let { session, storage } = fixture();
  clear(session);
  assert.deepEqual(returnItems(data, session.game, session.run), []);
  assert.throws(() => returnToTown(data, session, 'return_feather'), /使えません/);
  travelWorldExit(data, session, 'forward', session.run.worldVisit);
  const unfinishedId = session.run.dungeonId;
  startNextBattle(data, session);
  assert.deepEqual(returnItems(data, session.game, session.run), []);
  assert.throws(() => returnToTown(data, session, 'return_feather'), /戦闘中/);
  session.run.battle.enemies.forEach(enemy => { enemy.hp = 0; });
  session.run.battle.result = 'win';
  afterBattle(data, session);
  flushPendingLoot(data, session);

  session = new GameSession({ storage });
  normalizeGame(data, session.game, session.run);
  const { gold } = session.game;
  const materials = Object.entries(session.run.backpack.materials);
  assert.ok(materials.length > 0);
  assert.deepEqual(returnItems(data, session.game, session.run), ['return_feather']);
  assert.throws(() => returnToTown(data, session), /踏破後/);
  returnToTown(data, session, 'return_feather');
  assert.throws(() => returnToTown(data, session, 'return_feather'), /遠征中ではありません/);

  session = new GameSession({ storage });
  normalizeGame(data, session.game);
  assert.equal(session.run, null);
  assert.equal(session.game.gold, gold);
  assert.equal(session.game.items.return_feather, undefined);
  assert.equal(session.game.cleared.map1_grassland, 1);
  assert.equal(session.game.cleared[unfinishedId], undefined);
  for (const [id, count] of materials) assert.equal(session.game.storage.materials[id], count);
});
