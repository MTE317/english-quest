import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSession, SaveStore, SAVE_VERSION } from '../js/save.js';
import { LearningStore, SAVE_KEY, SAVE_V4_KEY, LEARNING_KEY } from '../js/storage.js';
import { Scheduler } from '../js/srs.js';
import { encounterMonsters, learnMonsterElements } from '../js/monster-knowledge.js';
import { MemoryStorage, readJson, T0 } from './helpers.js';

const newGame = () => ({ day: 1, gold: 100, materials: { goblin_mat: 2 }, gear: [] });
const sch = new Scheduler(readJson('srs.json'));

/** 閉じて開き直したのと同じ：同じ保存場所から新しく読む */
const reopen = (mem) => new GameSession({ storage: mem, now: () => T0 });

test('セーブがなければ hasSave は false。はじめからで保存される', () => {
  const mem = new MemoryStorage();
  const s = reopen(mem);
  assert.equal(s.hasSave, false);
  assert.equal(s.loadStatus, 'none');
  s.startNew(newGame());
  const again = reopen(mem);
  assert.equal(again.hasSave, true);
  assert.deepEqual(again.game, newGame());
  assert.equal(again.state.version, 3);
});

test('自動保存は1つ：変えるたびに同じ場所に上書き', () => {
  const mem = new MemoryStorage();
  const s = reopen(mem);
  s.startNew(newGame());
  s.update((g) => { g.gold += 50; });
  s.update((g) => { g.day += 1; });
  const keys = [...mem.m.keys()];
  assert.deepEqual(keys, [SAVE_KEY]);
  assert.equal(reopen(mem).game.gold, 150);
  assert.equal(reopen(mem).game.day, 2);
});

test('戦闘が終わるたびに保存され、ダンジョンの途中で閉じても続きから', () => {
  const mem = new MemoryStorage();
  const s = reopen(mem);
  s.startNew(newGame());
  s.enterDungeon({ dungeonId: 'mossy_cave', stoneId: 'rs_1_001' });
  s.setBattle({ enemies: [{ id: 'slime', hp: 30 }], turn: 1 });
  s.endBattle((g) => { g.gold += 12; g.materials.goblin_mat += 1; });
  s.updateRun((run) => { run.floor = 2; });
  const again = reopen(mem);
  assert.equal(again.inDungeon, true);
  assert.equal(again.inBattle, false);
  assert.equal(again.run.floor, 2);
  assert.equal(again.run.battlesDone, 1);
  assert.equal(again.game.gold, 112);
});

test('戦闘の途中で閉じたら、その戦闘の開始時点から再開する', () => {
  const mem = new MemoryStorage();
  const s = reopen(mem);
  s.startNew(newGame());
  s.enterDungeon({ dungeonId: 'mossy_cave', stoneId: 'rs_1_001' });
  s.setBattle({ enemies: [{ id: 'slime', hp: 30 }], party: [{ hp: 5 }], turn: 1, seed: 42 });
  s.setBattle({ enemies: [{ id: 'slime', hp: 18 }], party: [{ hp: 1 }], turn: 2, seed: 42 });
  const again = reopen(mem);
  assert.equal(again.inBattle, true);
  assert.deepEqual(again.run.battle, { enemies: [{ id: 'slime', hp: 30 }], party: [{ hp: 5 }], turn: 1, seed: 42 });
});

test('全滅：入る前に戻り、すぐ保存される。開き直しても全滅はなかったことにならない', () => {
  const mem = new MemoryStorage();
  const s = reopen(mem);
  s.startNew(newGame());
  s.update((g) => { g.day = 5; });
  s.enterDungeon({ dungeonId: 'mossy_cave', stoneId: 'rs_1_001' });
  s.updateRun((run, g) => { g.day += 2; });
  s.endBattle((g) => { g.gold += 999; g.gear.push({ id: 'cr1_sword' }); g.materials.goblin_mat = 50; });
  s.setBattle({ turn: 3 });
  s.wipe();
  const again = reopen(mem);
  assert.equal(again.inDungeon, false);
  assert.deepEqual(again.game, { day: 5, gold: 100, materials: { goblin_mat: 2 }, gear: [] });
  assert.equal(again.state.lastWipe.dungeonId, 'mossy_cave');
});

test('全滅しても学習記録は残る', () => {
  const mem = new MemoryStorage();
  const learning = new LearningStore(mem);
  const s = reopen(mem);
  s.startNew(newGame());
  s.enterDungeon({ dungeonId: 'mossy_cave', stoneId: 'rs_1_001' });
  learning.recordAnswer('lx_r1_001', sch.review(null, true, T0), sch.dayOf(T0), true);
  s.wipe();
  const after = new LearningStore(mem);
  assert.equal(after.get('lx_r1_001').correct, 1);
  assert.equal(after.dailyTotal(sch.dayOf(T0)).answered, 1);
  assert.ok(mem.getItem(LEARNING_KEY));
});

test('取得数がない旧遠征では、直近に記録された宝箱の道具と現在の残数で精算する', () => {
  const mem = new MemoryStorage();
  const s = reopen(mem);
  s.startNew({ ...newGame(), items: { potion: 3, ether: 2 } });
  s.enterDungeon({ dungeonId: 'mossy_cave' });
  s.updateRun((run, game) => {
    delete run.acquiredItems;
    run.explorationNotices = [{ type: 'chest', item: 'potion' }];
    // 宝箱でポーションを1個拾い、ポーションとエーテルをそれぞれ1個消費した。
    game.items.ether = 1;
  });
  reopen(mem).wipe();
  assert.deepEqual(reopen(mem).game.items, { potion: 2, ether: 1 });
});

test('全滅しても図鑑は残り、報酬と依頼進捗は入場時に戻す', () => {
  const mem = new MemoryStorage();
  const s = reopen(mem);
  const before = {
    ...newGame(),
    party: [{ lv: 2, xp: 4, ap: { warrior: 2 }, learned: ['slash_1'], hp: 25 }],
    items: { potion: 3 },
    kills: { goblin: 2 },
    quests: [{ uid: 1, progress: 0, depositPaid: 30 }],
    catalog: {
      gear: ['wood_sword'], monsters: ['goblin'],
      affinities: { goblin: { elements: ['slash'], scanned: false } },
    },
  };
  s.startNew(before);
  s.enterDungeon({ dungeonId: 'mossy_cave' });
  const goblin = { monsterId: 'goblin', weak: ['fire', 'wind'], resist: ['dark'] };
  const boss = { monsterId: 'owl_boss', weak: ['ice', 'wind'], resist: ['fire', 'light'] };
  s.updateRun((run, game) => {
    encounterMonsters(game, [goblin, boss, { monsterId: 'unexamined_slime' }]);
    learnMonsterElements(game, goblin, ['fire', 'dark', 'none']);
    learnMonsterElements(game, boss, boss.weak, true);
    game.gold += 400;
    game.materials.goblin_mat += 5;
    game.gear.push({ id: 'cr1_sword' });
    game.catalog.gear.push('cr1_sword');
    game.party[0] = { lv: 3, xp: 20, ap: { warrior: 6 }, learned: ['slash_1', 'slash_2'], hp: 0 };
    game.items.potion -= 2;
    game.quests[0].progress = 1;
    game.kills.goblin += 1;
    game.catalog.defeats = { goblin: 3 };
  });
  const resumed = reopen(mem);
  resumed.wipe();
  const expectedCatalog = {
    gear: ['wood_sword', 'cr1_sword'], monsters: ['goblin', 'owl_boss', 'unexamined_slime'],
    affinities: {
      goblin: { elements: ['slash', 'fire', 'dark', 'none'], scanned: false },
      owl_boss: { elements: ['ice', 'wind'], scanned: true },
    },
    defeats: { goblin: 3 }, sightings: {},
  };
  const expected = { ...before, catalog: expectedCatalog, items: { potion: 1 },
    party: [{ ...before.party[0], lv: 3, xp: 20, ap: { warrior: 6 }, hp: 0 }] };
  assert.deepEqual(resumed.game, expected);
  assert.deepEqual(reopen(mem).game, expected);
});

test('旧セーブでも遠征中の初遭遇と相性調査は全滅後に残る', () => {
  const mem = new MemoryStorage();
  const s = reopen(mem);
  s.startNew(newGame()); // 旧セーブには catalog 自体がない
  const enemy = { monsterId: 'slime' };
  s.enterDungeon({ dungeonId: 'mossy_cave' });
  s.updateRun((run, game) => {
    encounterMonsters(game, [enemy]);
    learnMonsterElements(game, enemy, ['fire']);
  });
  s.wipe();
  s.enterDungeon({ dungeonId: 'mossy_cave' });
  s.updateRun((run, game) => {
    encounterMonsters(game, [enemy]);
    learnMonsterElements(game, enemy, ['fire', 'ice'], true);
  });
  s.wipe();
  assert.deepEqual(reopen(mem).game.catalog.monsters, ['slime']);
  assert.deepEqual(reopen(mem).game.catalog.affinities.slime, { elements: ['fire', 'ice'], scanned: true });
});

test('町に帰ると run がなくなり、ダンジョンで得たものは残る', () => {
  const mem = new MemoryStorage();
  const s = reopen(mem);
  s.startNew(newGame());
  s.enterDungeon({ dungeonId: 'mossy_cave' });
  s.endBattle((g) => { g.gold += 30; });
  assert.throws(() => { s.setBattle({}); s.leaveDungeon(); }, /戦闘の途中/);
  s.endBattle();
  s.leaveDungeon();
  const again = reopen(mem);
  assert.equal(again.inDungeon, false);
  assert.equal(again.game.gold, 130);
});

test('ダンジョンの中で入り直すことはできない', () => {
  const s = reopen(new MemoryStorage());
  s.startNew(newGame());
  s.enterDungeon({ dungeonId: 'a' });
  assert.throws(() => s.enterDungeon({ dungeonId: 'b' }));
});

test('壊れたセーブは別の場所に残し、broken として知らせる', () => {
  const mem = new MemoryStorage();
  mem.setItem(SAVE_KEY, '{こわれている');
  const s = reopen(mem);
  assert.equal(s.loadStatus, 'broken');
  assert.equal(s.hasSave, false);
  assert.equal(mem.getItem(`${SAVE_KEY}.broken`), '{こわれている');
});

test('JSONとして有効でも町・遠征の外枠が不正なら、原本と控えを残し自動保存しない', () => {
  for (const [game, run] of [[[], null], [true, null], [newGame(), 'bad'], [newGame(), []]]) {
    const mem = new MemoryStorage();
    const raw = JSON.stringify({ version: 4, game, run });
    mem.setItem(SAVE_V4_KEY, raw);
    const loaded = reopen(mem);
    assert.equal(loaded.loadStatus, 'broken');
    assert.equal(loaded.hasSave, false);
    assert.equal(loaded.save(), false);
    assert.equal(mem.getItem(SAVE_V4_KEY), raw);
    assert.equal(mem.getItem(`${SAVE_V4_KEY}.broken`), raw);
  }
});

test('町と入場時の写しの仲間・装備一覧が壊れていたら、空にせず原本を保全する', () => {
  for (const [game, run] of [
    [{ ...newGame(), party: {} }, null],
    [{ ...newGame(), party: [null] }, null],
    [{ ...newGame(), storage: { gear: {} } }, null],
    [newGame(), { snapshot: [] }],
    [newGame(), { snapshot: { ...newGame(), party: {} } }],
  ]) {
    const mem = new MemoryStorage();
    const raw = JSON.stringify({ version: SAVE_VERSION, game, run });
    mem.setItem(SAVE_V4_KEY, raw);
    const loaded = reopen(mem);
    assert.equal(loaded.loadStatus, 'broken');
    assert.equal(loaded.save(), false);
    assert.equal(mem.getItem(SAVE_V4_KEY), raw);
    assert.equal(mem.getItem(`${SAVE_V4_KEY}.broken`), raw);
  }
});

test('v1・v2の外枠をv3として読み、読込時点では保存内容を書き換えない', () => {
  for (const version of [1, 2]) {
    const mem = new MemoryStorage();
    const raw = JSON.stringify({ version, game: newGame(), run: null });
    mem.setItem(SAVE_KEY, raw);
    const loaded = reopen(mem);
    assert.equal(loaded.loadStatus, 'ok');
    assert.equal(loaded.state.version, 3);
    assert.deepEqual(loaded.game, newGame());
    assert.equal(mem.getItem(SAVE_KEY), raw);
  }
});

test('新しい版のセーブは読めるが上書きしない', () => {
  const mem = new MemoryStorage();
  const raw = JSON.stringify({ version: SAVE_VERSION + 1, game: { x: 1 }, run: null });
  mem.setItem(SAVE_KEY, raw);
  const s = reopen(mem);
  assert.equal(s.loadStatus, 'newer');
  assert.equal(s.save(), false);
  assert.throws(() => s.update(() => {}));
  assert.equal(mem.getItem(SAVE_KEY), raw);
});

test('閉じるとき（pagehide）にも保存する', () => {
  const mem = new MemoryStorage();
  const s = reopen(mem);
  s.startNew(newGame());
  s.state.game.gold = 777; // 保存せずに変えた
  const listeners = {};
  const target = { addEventListener: (n, f) => { listeners[n] = f; }, removeEventListener() {} };
  s.installAutoSave(target);
  listeners.pagehide();
  assert.equal(reopen(mem).game.gold, 777);
});

test('SaveStore：はじめからで学習記録は消えない', () => {
  const mem = new MemoryStorage();
  mem.setItem(LEARNING_KEY, '{"v":1,"words":{}}');
  const s = reopen(mem);
  s.startNew(newGame());
  s.deleteSave();
  assert.equal(new SaveStore(mem).read().status, 'none');
  assert.ok(mem.getItem(LEARNING_KEY));
});

test('出題・回答・取消・自動保存ではゲームを書き込まず、学習回答は残す', () => {
  const mem = new MemoryStorage();
  let writes = 0;
  const setItem = mem.setItem.bind(mem);
  mem.setItem = (key, value) => { if (key === SAVE_KEY) writes++; setItem(key, value); };
  const s = reopen(mem);
  s.startNew({ ...newGame(), party: [{ hp: 100, mp: 20 }], items: { potion: 3 } });
  s.enterDungeon({ dungeonId: 'mossy_cave', quiz: { asked: 0 } });
  s.setBattle({ enemies: [{ hp: 30 }], pending: null, seed: 42 });
  const checkpoint = mem.getItem(SAVE_KEY), before = writes;
  s.run.battle.pending = { question: { wordId: 'one' } };
  s.save();
  s.updateRun((run, game) => {
    run.quiz.asked++;
    run.battle.enemies[0].hp = 10;
    run.battle.pending = null;
    game.party[0].hp = 40;
    game.party[0].mp = 5;
    game.items.potion--;
  });
  const learning = new LearningStore(mem);
  learning.recordAnswer('one', sch.review(null, true, T0), sch.dayOf(T0), true);
  const page = new EventTarget(), doc = new EventTarget();
  doc.visibilityState = 'hidden';
  page.document = doc;
  const uninstall = s.installAutoSave(page);
  page.dispatchEvent(new Event('pagehide'));
  doc.dispatchEvent(new Event('visibilitychange'));
  uninstall();
  assert.equal(writes, before);
  assert.equal(mem.getItem(SAVE_KEY), checkpoint);
  const again = reopen(mem);
  assert.equal(again.game.party[0].hp, 100);
  assert.equal(again.game.party[0].mp, 20);
  assert.equal(again.game.items.potion, 3);
  assert.equal(again.run.quiz.asked, 0);
  assert.equal(again.run.battle.pending, null);
  assert.equal(new LearningStore(mem).get('one').correct, 1);
});

for (const result of ['win', 'fled']) test(`${result}確定直後も保存し、再開後に報酬を一度だけ精算できる`, () => {
  const mem = new MemoryStorage(), s = reopen(mem);
  s.startNew(newGame());
  s.enterDungeon({ dungeonId: 'mossy_cave' });
  s.setBattle({ enemies: [{ hp: 30 }], result: null });
  s.run.battle.result = result;
  s.run.battle.enemies[0].hp = 0;
  assert.equal(s.save(), true);
  const again = reopen(mem);
  assert.equal(again.run.battle.result, result);
  again.endBattle(g => { g.gold += 12; });
  assert.equal(reopen(mem).game.gold, 112);
  assert.equal(reopen(mem).inBattle, false);
  again.setBattle({ enemies: [{ hp: 50 }] });
  assert.equal(reopen(mem).run.battle.enemies[0].hp, 50);
  assert.equal(reopen(mem).game.gold, 112);
});

test('旧版の戦闘途中セーブは読め、その地点を再開の基準として終了まで保持する', () => {
  const mem = new MemoryStorage();
  mem.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, game: newGame(), run: {
    acquiredItems: {}, battle: { enemies: [{ hp: 18 }], pending: { question: { wordId: 'one' } } },
  } }));
  const s = reopen(mem), checkpoint = mem.getItem(SAVE_KEY);
  s.run.battle.enemies[0].hp = 10;
  s.save();
  assert.equal(mem.getItem(SAVE_KEY), checkpoint);
  assert.equal(reopen(mem).run.battle.enemies[0].hp, 18);
});


const V4_BACKUP = SAVE_KEY + '.beforeV4';
const upgradeAll = (game) => Object.assign(game, {
  affixRulesGeneration: 2, equipmentRulesGeneration: 1, combatRulesGeneration: 1,
});

test('v4: new integrated town saves use v4; public/partial saves continue as v3', () => {
  for (const mark of [undefined, { combatRulesGeneration: 1, equipmentRulesGeneration: 1 }, upgradeAll({})]) {
    const mem = new MemoryStorage();
    assert.equal(reopen(mem).startNew(Object.assign(newGame(), mark)), true);
    assert.equal(reopen(mem).state.version, mark?.affixRulesGeneration ? 4 : 3);
    assert.equal(mem.getItem(V4_BACKUP), null);
  }
});

test('v4: a v3 checkpoint and its snapshots stay v3 until returned to town', () => {
  for (const finish of ['wipe', 'leaveDungeon']) {
    const mem = new MemoryStorage(), session = reopen(mem);
    session.startNew(newGame());
    session.enterDungeon({ dungeonId: 'test', worldVersion: 2 });
    session.setBattle({ turn: 2 });
    const resumed = reopen(mem);
    assert.equal(resumed.state.version, 3);
    assert.equal(resumed.run.battle.turn, 2);
    assert.equal(resumed.save(), true);
    assert.equal(mem.getItem(V4_BACKUP), null);
    resumed.endBattle();
    if (finish === 'wipe') resumed.wipe(upgradeAll);
    else resumed.leaveDungeon(upgradeAll);
    assert.equal(reopen(mem).state.version, 4);
    assert.equal(JSON.parse(mem.getItem(V4_BACKUP)).run.battlesDone, 1);
    assert.equal(reopen(mem).run, null);
  }
});

test('v4: one exact backup covers concurrent rules; fail backup/live separately and retry atomically', () => {
  const mem = new MemoryStorage(), session = reopen(mem), older = SAVE_KEY + '.beforeEquipmentGeneration';
  mem.setItem(older, '{"prior":true}');
  mem.setItem(LEARNING_KEY, '{"separate":true}');
  session.startNew({ ...newGame(), gear: [{ id: 'sword', uid: 33, affixes: { STR: 7 } }] });
  const original = mem.getItem(SAVE_KEY), originalWrite = mem.setItem.bind(mem);
  const successfulBackups = [];
  let fail = V4_BACKUP;
  mem.setItem = (key, value) => {
    if (key === fail) throw new Error('QuotaExceededError');
    if (key.endsWith('.beforeV4')) successfulBackups.push(value);
    originalWrite(key, value);
  };
  assert.throws(() => session.transactTown(g => { upgradeAll(g); g.gold -= 10; }), /保存/);
  assert.equal(mem.getItem(SAVE_KEY), original);
  assert.equal(mem.getItem(V4_BACKUP), null);
  fail = SAVE_V4_KEY;
  assert.throws(() => session.transactTown(g => { upgradeAll(g); g.gold -= 10; }), /保存/);
  assert.equal(mem.getItem(SAVE_KEY), original);
  assert.deepEqual(successfulBackups, [original]);
  assert.equal(session.state.version, 3);
  assert.equal(session.game.gold, 100);
  fail = null;
  const stale = reopen(mem);
  session.transactTown(g => { upgradeAll(g); g.gold -= 10; });
  const saved = mem.getItem(SAVE_V4_KEY), loaded = reopen(mem);
  assert.equal(loaded.state.version, 4);
  assert.equal(loaded.game.gold, 90);
  assert.deepEqual(loaded.game.gear, JSON.parse(original).game.gear);
  assert.deepEqual(successfulBackups, [original]);
  assert.equal(mem.getItem(older), '{"prior":true}');
  assert.equal(mem.getItem(SAVE_KEY + '.beforeCombatGeneration'), null);
  assert.equal(mem.getItem(LEARNING_KEY), '{"separate":true}');
  assert.equal(stale.save(), false);
  assert.equal(stale.startNew(newGame()), false);
  assert.equal(stale.deleteSave(), false);
  assert.equal(mem.getItem(SAVE_V4_KEY), saved);
});

test('v4: a failed town cutover blocks expedition rather than starting one under a v3 envelope', () => {
  const mem = new MemoryStorage(), session = reopen(mem);
  session.startNew(newGame());
  const original = mem.getItem(SAVE_KEY), originalWrite = mem.setItem.bind(mem);
  mem.setItem = (key, value) => {
    if (key === V4_BACKUP) throw new Error('QuotaExceededError');
    originalWrite(key, value);
  };
  upgradeAll(session.game);
  assert.throws(() => session.enterDungeon({ dungeonId: 'test' }), /保存/);
  assert.equal(session.run, null);
  assert.equal(mem.getItem(SAVE_KEY), original);
});

test('v4: if the initial expedition snapshot does not fit, no entry or charge is retained', () => {
  const mem = new MemoryStorage(), session = reopen(mem);
  session.startNew(upgradeAll(newGame()));
  const original = mem.getItem(SAVE_V4_KEY), write = mem.setItem.bind(mem);
  mem.setItem = (key, value) => {
    if (key === SAVE_V4_KEY && JSON.parse(value).run) throw new Error('QuotaExceededError');
    write(key, value);
  };
  assert.throws(() => session.enterDungeon({ dungeonId: 'test', worldVersion: 2 }, (_, g) => { g.gold -= 50; }), /出発を取り消しました/);
  assert.equal(session.run, null);
  assert.equal(session.game.gold, 100);
  assert.equal(mem.getItem(SAVE_V4_KEY), original);
});

test('v4 ignores a later ordinary v3 write to the old slot and repairs the legacy marker on save', () => {
  const mem = new MemoryStorage(), oldTab = reopen(mem);
  oldTab.startNew(newGame());
  const original = mem.getItem(SAVE_KEY);
  const migrated = reopen(mem);
  migrated.transactTown(game => { upgradeAll(game); game.gold = 350; });
  const live = mem.getItem(SAVE_V4_KEY);
  assert.equal(JSON.parse(mem.getItem(SAVE_KEY)).retiredSaveSlot, true);
  assert.equal(oldTab.store.isCurrent(), false);
  assert.equal(oldTab.save(), false);
  // The unpatched v3 client writes the old key without checking its last read.
  mem.setItem(SAVE_KEY, JSON.stringify({ ...JSON.parse(original), game: { ...newGame(), gold: 999 } }));
  assert.equal(migrated.store.byteSize(), live.length);
  assert.equal(reopen(mem).game.gold, 350);
  assert.equal(mem.getItem(SAVE_V4_KEY), live);
  assert.equal(mem.getItem(V4_BACKUP), original);
  const resumed = reopen(mem);
  assert.equal(resumed.save(), true);
  assert.equal(JSON.parse(mem.getItem(SAVE_KEY)).retiredSaveSlot, true);
  assert.equal(resumed.deleteSave(), true);
  assert.equal(mem.getItem(SAVE_KEY), null);
  assert.equal(mem.getItem(SAVE_V4_KEY), null);
  assert.equal(mem.getItem(V4_BACKUP), original);
});

test('v4: writing an old-client marker may fail independently without rolling back the canonical transaction', () => {
  const mem = new MemoryStorage(), session = reopen(mem);
  session.startNew(newGame());
  const original = mem.getItem(SAVE_KEY), write = mem.setItem.bind(mem);
  mem.setItem = (key, value) => {
    if (key === SAVE_KEY) throw new Error('simulated marker failure');
    write(key, value);
  };
  session.transactTown(g => { upgradeAll(g); g.gold -= 10; });
  assert.equal(mem.getItem(SAVE_KEY), original);
  assert.equal(reopen(mem).game.gold, 90);
  assert.equal(mem.getItem(V4_BACKUP), original);
  mem.setItem = write;
  assert.equal(reopen(mem).save(), true);
  assert.equal(JSON.parse(mem.getItem(SAVE_KEY)).retiredSaveSlot, true);
  assert.equal(reopen(mem).game.gold, 90);
});

test('an existing v4 on the legacy key relocates without recomputing rewards or the backup', () => {
  const mem = new MemoryStorage();
  const originalBackup = JSON.stringify({ version: 3, game: newGame(), run: null });
  const prior = { version: 4, game: upgradeAll(newGame()), run: { worldVersion: 2, snapshot:newGame(), acquiredItems:{}, battle:{turn:4} } };
  mem.setItem(SAVE_KEY, JSON.stringify(prior));
  mem.setItem(V4_BACKUP, originalBackup);
  const session = reopen(mem);
  assert.equal(session.run.battle.turn, 4);
  assert.equal(session.save(), true);
  assert.deepEqual(reopen(mem).run, prior.run);
  assert.equal(mem.getItem(V4_BACKUP), originalBackup);
});

test('do not fall back to stale v3 after an invalid or missing canonical record', () => {
  const mem = new MemoryStorage(), session = reopen(mem);
  session.startNew(upgradeAll(newGame()));
  const marker = mem.getItem(SAVE_KEY);
  mem.removeItem(SAVE_V4_KEY);
  const lost = reopen(mem);
  assert.equal(lost.loadStatus, 'broken');
  assert.equal(lost.startNew(newGame()), false);
  assert.equal(mem.getItem(SAVE_KEY), marker);
  mem.setItem(SAVE_KEY, JSON.stringify({version:3,game:newGame(),run:null}));
  mem.setItem(SAVE_V4_KEY, '{broken');
  assert.equal(reopen(mem).loadStatus, 'broken');
  assert.equal(mem.getItem(SAVE_V4_KEY+'.broken'), '{broken');
});

test('v4 packs unchanged warehouse gear by UID and restores changed/deleted items from the snapshot', () => {
  const mem=new MemoryStorage(), session=reopen(mem);
  const init=upgradeAll({ ...newGame(), storage:{gear:[
    { uid:51, id:'sword', enh:2, affixes:{STR:5} },
    { uid:52, id:'dagger', enh:0, affixes:{DEX:3} },
    { uid:53, id:'staff', enh:0, affixes:{MAG:5} },
  ],materials:{example_mat:2}} });
  session.startNew(init);
  session.enterDungeon({dungeonId:'test',worldVersion:2});
  const town=structuredClone(session.run.snapshot);
  assert.equal(JSON.parse(mem.getItem(SAVE_V4_KEY)).run.snapshotGearEncoding,'uid-v1');
  assert.deepEqual(JSON.parse(mem.getItem(SAVE_V4_KEY)).run.snapshot.storage.gear,[51,52,53]);
  session.updateRun((_,g)=>{
    g.storage.gear.shift();
    g.storage.gear[0].affixes.DEX=17;
    g.storage.gear.push({uid:54,id:'hammer',affixes:{}});
    g.storage.gear.reverse();
  });
  const packed=JSON.parse(mem.getItem(SAVE_V4_KEY));
  assert.deepEqual(packed.run.snapshot.storage.gear,[...town.storage.gear.slice(0,2),53]);
  const resumed=reopen(mem);
  assert.deepEqual(resumed.run.snapshot,town);
  assert.equal(resumed.run.snapshotGearEncoding,undefined);
  resumed.game.storage.gear.find(x=>x.uid===53).affixes.MAG=21;
  assert.deepEqual(resumed.run.snapshot,town,'the live item must not alias the restore snapshot');
  resumed.wipe();
  assert.deepEqual(reopen(mem).game.storage,town.storage);
});

test('v4 rejects an impossible reference instead of copying older storage into a migrated expedition', () => {
  const mem=new MemoryStorage();
  mem.setItem(SAVE_KEY,JSON.stringify({version:3,game:newGame(),run:null}));
  const broken=JSON.stringify({version:4,game:{...newGame(),storage:{gear:[]}},run:{
    snapshotGearEncoding:'uid-v1',snapshot:{storage:{gear:[458]}},
  }});
  mem.setItem(SAVE_V4_KEY,broken);
  assert.equal(reopen(mem).loadStatus,'broken');
  assert.equal(mem.getItem(SAVE_V4_KEY),broken);
  assert.equal(mem.getItem(SAVE_V4_KEY+'.broken'),broken);
});
