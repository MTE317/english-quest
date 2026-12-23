import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { maxHp, maxMp, computeStats } from '../js/character.js';
import { changeJob, availableJobs } from '../js/growth.js';
import { recoverTownParty } from '../js/town-recovery.js';
import { returnToTown, startRun } from '../js/dungeon.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';

const data = await loadLiveData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const assertRecovered = game => {
  for (const m of game.party) {
    assert.deepEqual(m.persist, []);
    assert.equal(m.persistState, undefined);
    assert.equal(m.room, undefined);
    assert.equal(m.hp, maxHp(data, m));
    assert.equal(m.mp, maxMp(data, m));
  }
};

test('町では死亡と全種類の状態異常を無料で解除し、正常な上限まで回復する', () => {
  const game = fresh();
  game.gold = 0;
  const retained = structuredClone({ items: game.items, storage: game.storage, party: game.party });
  const statuses = [...data.statusEffects.keys()];
  for (const m of game.party) {
    m.hp = 0; m.mp = 0;
    m.persist = [...statuses];
    m.persistState = Object.fromEntries(statuses.map(id => [id, { turns: 99, n: 2 }]));
    m.room = { hp: .5, mp: .5, sres: 1, spd1: 1 };
  }
  recoverTownParty(data, game);
  assertRecovered(game);
  assert.equal(game.gold, 0);
  assert.deepEqual(game.items, retained.items);
  assert.deepEqual(game.storage, retained.storage);
  assert.deepEqual(game.party, retained.party);
  const once = structuredClone(game);
  recoverTownParty(data, game);
  assert.deepEqual(game, once);
});

test('遠征中の読み込みでは回復せず、町の旧セーブだけ回復して再保存できる', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(fresh());
  session.enterDungeon({ dungeonId: 'map1_grassland' });
  session.game.party[0].hp = 0;
  session.game.party[1].mp = 0;
  session.game.party[2].persist = ['petrify'];
  session.game.party[2].persistState = { petrify: { turns: 99 } };
  const party = structuredClone(session.game.party), snapshot = structuredClone(session.run.snapshot);
  normalizeGame(data, session.game, session.run);
  recoverTownParty(data, session.game, session.run);
  assert.deepEqual(session.game.party, party);
  assert.deepEqual(session.run.snapshot, snapshot);
  session.save();
  const resumed = new GameSession({ storage });
  normalizeGame(data, resumed.game, resumed.run);
  assert.deepEqual(resumed.game.party, party);
  resumed.wipe(town => normalizeGame(data, town));
  assertRecovered(new GameSession({ storage }).game);
});

test('帰還の羽も通常帰還も、戦利品を保持して死亡・状態異常を完全回復する', () => {
  for (const feather of [false, true]) {
    const storage = new MemoryStorage(), session = new GameSession({ storage });
    const game = fresh();
    game.items.return_feather = 1;
    session.startNew(game);
    startRun(data, session, { dungeonId: 'map1_grassland', stoneId: '00', seed: 21, quizState: { asked: 0 } });
    session.run.state = feather ? 'ready' : 'cleared';
    const material = [...data.materials.keys()][0];
    session.run.backpack.materials[material] = 2;
    session.game.gold += 123;
    session.game.party[0].hp = 0;
    session.game.party[1].mp = 0;
    session.game.party[2].persist = ['petrify'];
    const gold = session.game.gold;
    returnToTown(data, session, feather ? 'return_feather' : null);
    const resumed = new GameSession({ storage });
    assert.equal(resumed.run, null);
    assertRecovered(resumed.game);
    assert.equal(resumed.game.gold, gold);
    assert.equal(resumed.game.storage.materials[material], (game.storage.materials[material] ?? 0) + 2);
    assert.equal(resumed.game.items.return_feather ?? 0, feather ? 0 : 1);
  }
});

test('町で転職・装備・最大値を変更した後も、新しい上限まで回復する', () => {
  const game = fresh(), member = game.party[0];
  game.gold = 10000;
  const job = availableJobs(data, game).find(job => job.id !== member.job);
  changeJob(data, game, 0, job.id);
  recoverTownParty(data, game);
  assertRecovered(game);
  // 新しい装備の実効値で回復する（旧宿泊効果は能力計算から除外）。
  const gear = Object.values(member.equip).find(Boolean);
  assert.ok(gear);
  gear.affixes = { ...gear.affixes, HP: 37, MP: 19 };
  member.hp = 1; member.mp = 0;
  recoverTownParty(data, game);
  assertRecovered(game);
  const stats = computeStats(data, member);
  member.room = { hp: .5, mp: .5, sres: 1, spd1: 1 };
  assert.deepEqual(computeStats(data, member), stats);
  normalizeGame(data, game);
  assertRecovered(game);
});

test('施設の現行UIに宿泊と有料治療の操作がなく、神殿は転職画面に一本化されている', () => {
  const source = readFileSync(new URL('../js/pages/town-page.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /stayInn|reviveCost|cureAtTemple|townRecoveryQuote|function inn\(/);
  assert.match(source, /detail: 'ジョブチェンジ', show: temple/);
  assert.match(source, /転職する仲間/);
  assert.doesNotMatch(source, /templeTab|templeExtras|ジョブ解放/);
  const inventory = readFileSync(new URL('../js/ui/storage-view.js', import.meta.url), 'utf8');
  assert.ok(inventory.includes("href:'index.html?facility=temple'"));
  assert.doesNotMatch(inventory, /tab=unlock/);
  assert.match(source, /facilityParam === 'inn' \? 'habitat'/);
});
