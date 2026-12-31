import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { SAVE_KEY } from '../js/save-format.js';
import { LEARNING_KEY } from '../js/storage.js';
import { startRun, startNextBattle, afterBattle } from '../js/dungeon.js';
import { battleMaxHp } from '../js/battle.js';
import { maxHp, maxMp, unequip } from '../js/character.js';
import { buyItem } from '../js/town.js';
import { JOB_ARENA_VERSION, JOB_ARENA_BOSS_VERSION, JOB_ARENA_TIERS } from '../js/arena-jobs.js';
import { CHAMPION_ARENA_VERSION, CHAMPION_TIERS } from '../js/arena-champions.js';
import { MemoryStorage, T0 } from './helpers.js';

const data = await loadPublicGameData();
const opening = { dungeonId: 'map1_grassland', stoneId: '00', seed: 117 };
const fresh = () => createNewGame(data, defaultPartySpecs(data));

function reopen(storage) {
  const session = new GameSession({ storage, now: () => T0 + 1 });
  assert.equal(session.loadStatus, 'ok');
  normalizeSessionGame(data, session);
  return session;
}

function checkpoint(inBattle = true, game = fresh()) {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage, now: () => T0 });
  assert.ok(session.startNew(game));
  if (inBattle) {
    startRun(data, session, opening);
    startNextBattle(data, session);
  }
  assert.ok(session.save());
  return storage;
}

const town = checkpoint(false).getItem(SAVE_KEY);
const battle = checkpoint().getItem(SAVE_KEY);

// 破損はテスト用の保存済みJSONだけに注入する。自動保存と明示保存の両方を確認。
function rejected(raw, damage, message) {
  const storage = new MemoryStorage();
  const state = JSON.parse(raw);
  damage(state);
  const before = JSON.stringify(state);
  storage.setItem(SAVE_KEY, before);
  storage.setItem(LEARNING_KEY, '{"v":2,"words":{}}');
  const session = new GameSession({ storage, now: () => T0 + 1 });
  assert.equal(session.loadStatus, 'ok');
  const page = new EventTarget();
  const dispose = session.installAutoSave(page);
  assert.throws(() => normalizeSessionGame(data, session), message, String(damage));
  page.dispatchEvent(new Event('pagehide'));
  dispose();
  assert.equal(session.loadStatus, 'unsupported');
  assert.equal(session.save(), false);
  assert.deepEqual(session.state, state);
  assert.equal(storage.getItem(SAVE_KEY), before);
  assert.equal(storage.getItem(LEARNING_KEY), '{"v":2,"words":{}}');
}

test('EQ0-01 勝利精算前の乱数・抽選地点の破損は再開前に止める', () => {
  for (const damage of [
    r => delete r.rng,
    r => delete r.fixedEquipmentRng,
    r => delete r.magicStoneRewardRng,
    ...[-1, 2 ** 32, 0.5, '0', null].flatMap(value => [
      r => { r.fixedEquipmentRng = value; }, r => { r.magicStoneRewardRng = value; },
    ]),
    r => delete r.fixedEquipmentDropSite,
    r => { r.fixedEquipmentDropSite.siteId = 'map1_well'; },
    r => { r.fixedEquipmentDropSite.star = 2; },
    r => { r.fixedEquipmentDropSite.category = 'unknown'; },
    r => { r.fixedEquipmentDropSite.category = 'weapon'; },
    r => { r.fixedEquipmentDropSite.revision = '3'; },
    r => { r.fixedEquipmentDropSite.revision = 3; },
    r => delete r.fixedEquipmentDropSite.groups,
    r => { r.fixedEquipmentDropSite.groups = ['blade']; },
    r => { r.fixedEquipmentDropSite.focus = { mode: 'category', category: 'weapon' }; },
    r => { r.equipmentFocus = { mode: 'category', category: 'weapon' }; },
    r => { r.equipmentFocus = { mode: 'category', category: 'unknown' }; },
    r => { r.dungeonId = r.fixedEquipmentDropSite.siteId = 'missing'; },
  ]) {
    rejected(battle, ({run}) => {
      run.battle.result = 'win';
      run.battle.enemies.forEach(e => { e.hp = 0; });
      damage(run);
    }, /乱数|固定装備|絞り込み/);
  }
});

test('EQ0-01 乱数0と最大値、従来の抽選世代、廃止前の絞り込みを再抽選せず復元する', () => {
  for (const revision of [undefined, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    const storage = new MemoryStorage();
    const state = JSON.parse(battle);
    const run = state.run;
    run.fixedEquipmentRng = 0;
    run.fixedEquipmentDropSite = revision>=4 ? {...run.fixedEquipmentDropSite,revision} : {star:1,siteId:run.dungeonId,category:null,revision};
    if (revision === 3) {
      run.magicStoneRewardRng = 0xffffffff;
      run.equipmentFocus = run.fixedEquipmentDropSite.focus = { mode: 'precise', category: 'accessory', subtype: 'acc_stat' };
    } else if(revision>=4) run.magicStoneRewardRng=0xffffffff;
    else delete run.magicStoneRewardRng;
    storage.setItem(SAVE_KEY, JSON.stringify(state));
    assert.ok(reopen(storage).save());
    const actual = reopen(storage).run;
    assert.equal(actual.fixedEquipmentRng, 0);
    assert.equal(actual.magicStoneRewardRng, run.magicStoneRewardRng);
    assert.deepEqual(actual.fixedEquipmentDropSite, JSON.parse(JSON.stringify(run.fixedEquipmentDropSite)));
  }
});

test('EQ0-01 闘技場2種は通常遠征の抽選情報や遠征袋を必要としない', () => {
  for (const tier of [
    { jobArenaBossVersion: JOB_ARENA_BOSS_VERSION, arenaTier: JOB_ARENA_TIERS[0].id },
    { championArenaVersion: CHAMPION_ARENA_VERSION, arenaTier: CHAMPION_TIERS[0].id },
  ]) {
    const storage = checkpoint(false);
    const session = reopen(storage);
    session.enterDungeon({ challenge: 'arena', jobArenaVersion: JOB_ARENA_VERSION, ...tier },
      (run, game) => { run.fixedEquipmentSchema = game.fixedEquipmentSchema; });
    const loaded = reopen(storage);
    assert.equal(loaded.run.arenaTier, tier.arenaTier);
    assert.equal(loaded.run.fixedEquipmentDropSite, undefined);
    loaded.rollbackRun();
    assert.equal(reopen(storage).run, null);
  }
});

test('EQ0-02 所持金と道具数の異常を町・遠征・全滅復元用の写しで拒否する', () => {
  for (const value of [-1, 1.5, '0', 'X', null, 2 ** 53]) {
    rejected(town, s => { s.game.gold = value; }, /所持金/);
    rejected(town, s => { s.game.items.return_feather = value; }, /道具/);
    rejected(battle, s => { s.run.snapshot.gold = value; }, /所持金/);
    rejected(battle, s => { s.game.items.potion = value; }, /道具/);
  }
  rejected(town, s => { delete s.game.items; }, /道具/);
  rejected(battle, s => { s.run.snapshot.items = []; }, /道具/);
  rejected(battle, s => { s.run.acquiredItems.potion = -1; }, /道具/);
});

test('EQ0-02 負数や桁あふれによる購入は決済前に止まり、0個・残金ちょうどの購入は一度だけ成立', t => {
  const game = fresh();
  for (const id of ['return_feather', 'potion']) {
    for (const value of [-1, 0.1, '0', null, NaN, 2 ** 53]) {
      for (const target of [{ gold: value }, { items: { [id]: value } }]) {
        const invalid = { ...game, ...target };
        const before = structuredClone(invalid);
        assert.throws(() => buyItem(data, invalid, id), /所持金|道具/);
        assert.deepEqual(invalid, before);
      }
    }
  }
  game.items.return_feather = Number.MAX_SAFE_INTEGER;
  assert.throws(() => buyItem(data, game, 'return_feather'), /所持数/);
  assert.equal(game.items.return_feather, Number.MAX_SAFE_INTEGER);
  game.gold = 5000;
  game.items.return_feather = 0;
  const storage = checkpoint(false, game);
  const session = reopen(storage);
  const buy = () => session.transactTown(g => buyItem(data, g, 'return_feather'));
  const before = storage.getItem(SAVE_KEY);
  t.mock.method(session.store, 'write', () => false, { times: 1 });
  assert.throws(buy, /保存/);
  assert.equal(storage.getItem(SAVE_KEY), before);
  assert.equal(session.game.gold, 5000);
  assert.equal(session.game.items.return_feather, 0);
  assert.equal(buy(), 1);
  assert.throws(buy, /お金が足りない/);
  const paid = reopen(storage);
  assert.equal(paid.game.gold, 0);
  assert.equal(paid.game.items.return_feather, 1);
});

test('EQ0-03 遠征中の負数・非整数・上限超過は一律回復や切り捨てをせず拒否する', () => {
  const member = JSON.parse(battle).game.party[0];
  for (const [key, limit] of [['hp', maxHp(data, member)], ['mp', maxMp(data, member)]]) {
    for (const value of [-10, 0.5, '1', null, limit + 1, 99999]) {
      rejected(battle, s => { s.game.party[0][key] = value; }, /HP|MP/);
      rejected(battle, s => { s.run.snapshot.party[0][key] = value; }, /HP|MP/);
    }
  }
});

test('EQ0-03 最大HP上昇中、HP0・MP0を保持し、全滅後は戦闘中の一時効果を残さない', () => {
  const storage = checkpoint();
  const session = reopen(storage);
  const b = session.run.battle;
  b.allies[0].masterEffects.meal = { gardenHp: 0.2, remaining: 2 };
  const boosted = battleMaxHp(data, session.game, b, 0);
  assert.ok(boosted > maxHp(data, session.game.party[0]));
  session.game.party[0].hp = boosted;
  session.game.party[1].hp = session.game.party[1].mp = 0;
  assert.ok(session.save());
  const saved = storage.getItem(SAVE_KEY);
  rejected(saved, s => { s.game.party[0].hp++; }, /HP/);
  rejected(saved, s => { s.run.snapshot.party[0].hp = boosted; }, /HP/);
  const resumed = reopen(storage);
  assert.equal(resumed.game.party[0].hp, boosted);
  assert.equal(resumed.game.party[1].hp, 0);
  assert.equal(resumed.game.party[1].mp, 0);
  resumed.game.party.forEach(m => { m.hp = 0; });
  resumed.run.battle.result = 'lose';
  assert.ok(resumed.save());
  assert.equal(afterBattle(data, reopen(storage)).wiped, true);
  const home = reopen(storage);
  assert.equal(home.run, null);
  assert.equal(home.game.party[0].hp, maxHp(data, home.game.party[0]));
  assert.equal(home.game.party[1].mp, maxMp(data, home.game.party[1]));
});

test('EQ0-04 空の所持品と空き装備枠は許可し、在庫の欠損・空要素・重複・範囲外は拒否する', () => {
  assert.ok(reopen(checkpoint(false)).save());
  for (const stock of [s => s.game.storage, s => s.run.backpack, s => s.run.snapshot.storage]) {
    rejected(battle, s => { delete stock(s).gear; }, /装備/);
    rejected(battle, s => { stock(s).gear = [null]; }, /装備/);
    rejected(battle, s => { stock(s).gear = [false]; }, /装備/);
    rejected(battle, s => { stock(s).gear.push(s.game.party[0].equip.weapon); }, /装備/);
    rejected(battle, s => { stock(s).materials = []; }, /素材/);
  }
  rejected(town, s => { delete s.game.storage; }, /装備/);
  rejected(town, s => { s.game.storage.gear = [null]; }, /装備/);
  rejected(battle, s => { delete s.run.backpack; }, /装備/);
  rejected(battle, s => { s.game.party[0].equip.weapon.quality = 4; }, /品質/);
  const game = fresh();
  unequip(data, game, game.party[0], 'weapon');
  const storage = checkpoint(true, game);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).run.snapshotGearEncoding, 'uid-v1');
  const restored = reopen(storage);
  assert.equal(restored.game.party[0].equip.weapon, null);
  assert.deepEqual(restored.run.snapshot.storage.gear, game.storage.gear);
});

test('公開版の検査前の画面離脱、検査後の不正な再保存と取引で正常な原本を上書きしない', t => {
  const storage = checkpoint();
  const before = storage.getItem(SAVE_KEY);
  const session = new GameSession({ storage, now: () => T0 + 1 });
  const page = new EventTarget();
  const dispose = session.installAutoSave(page);
  page.dispatchEvent(new Event('pagehide'));
  assert.equal(storage.getItem(SAVE_KEY), before);
  normalizeSessionGame(data, session);
  t.mock.method(console, 'warn', () => {});
  for (const damage of [
    s => delete s.run.fixedEquipmentRng,
    s => { s.game.party[0].hp = -1; },
    s => { s.game.gold = -1; },
    s => { s.run.backpack.gear = [null]; },
  ]) {
    const valid = structuredClone(session.state);
    damage(session);
    page.dispatchEvent(new Event('pagehide'));
    assert.equal(session.save(), false);
    assert.equal(storage.getItem(SAVE_KEY), before);
    session.state = valid;
  }
  assert.throws(() => session.updateRun(r => { r.snapshot.items.return_feather = -1; }), /保存/);
  assert.equal(storage.getItem(SAVE_KEY), before);
  assert.equal(session.run.snapshot.items.return_feather, 1);
  session.game.party[0].hp--;
  page.dispatchEvent(new Event('pagehide'));
  dispose();
  assert.equal(reopen(storage).game.party[0].hp, session.game.party[0].hp);
});
