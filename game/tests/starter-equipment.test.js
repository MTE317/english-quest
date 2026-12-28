import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { loadData } from '../../sim/balance.mjs';
import { MemoryStorage, realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { aptitudeGrade, equipFromStorage, gearDef, makeGear, maxHp, maxMp, unequip } from '../js/character.js';
import { equipmentWeight } from '../js/equipment-weight.js';
import { changeJob, learnAndEquipSkill } from '../js/growth.js';
import { goldScale } from '../js/gold.js';
import { GameSession } from '../js/save.js';
import { actionOptions, createBattle, makeEnemy, nextTurn, setPending } from '../js/battle.js';
import { returnAfterDefeat, returnToTown, startRun } from '../js/dungeon.js';
import { enchant, enhanceQuote } from '../verification/legacy-adventure-v3/workshop.js';
import { gearDropPool } from '../js/gear-drop-rules.js';

const data = realGameData({ world: 'map2' });
const fresh = (job = null) => createNewGame(data, defaultPartySpecs(data).map(spec => job ? { ...spec, job } : spec));
const pieces = (member) => Object.values(member.equip ?? {}).filter(Boolean);
const allGear = (game) => [...game.storage.gear, ...game.party.flatMap(pieces)];
function assertUnique(game) {
  const uids = allGear(game).map(g => g.uid);
  assert.equal(new Set(uids).size, uids.length);
  assert.ok(uids.every(uid => uid < game.nextUid));
}

const expected = {
  warrior: ['sword_t1', 'heavy'], knight: ['sword_t1', 'heavy'],
  monk: ['fist_t1', 'medium'], thief: ['dagger_t1', 'medium'], hunter: ['bow_t1', 'medium'],
  black_mage: ['tome_t1', 'light'], white_mage: ['staff_t1', 'light'], bard: ['instrument_t1', 'light'],
};

test('基本8職すべて、同職6人でも別UIDで武器と防具3部位を満タン装着。配列順に依存しない', () => {
  // 同種★1を先頭に置いても、t1基本品でなければ採用しない。
  const decoy = { ...data.equipment.get('sword_t1'), id: 'not_a_starter', recipeId: 'different' };
  const reordered = { ...data, equipment: new Map([[decoy.id, decoy], ...data.equipment]) };
  for (const [job, [weapon, weight]] of Object.entries(expected)) {
    const game = createNewGame(reordered, defaultPartySpecs(data).map(spec => ({ ...spec, job })));
    assert.equal(game.storage.gear.length, 0);
    assert.equal(game.gold, 10000);
    assert.equal(allGear(game).length, 24);
    assertUnique(game);
    for (const member of game.party) {
      assert.deepEqual(pieces(member).map(g => g.id), [weapon, ...['head', 'body', 'arm'].map(slot => `${weight}_${slot}_t1`)]);
      for (const gear of pieces(member)) {
        const def = data.equipment.get(gear.id);
        assert.equal(def.star, 1);
        assert.equal(aptitudeGrade(data, job, def), 'S');
        assert.equal(gear.rarity, 'common');
        assert.equal(gear.enh, 0);
        assert.deepEqual(gear.affixes, {});
        assert.deepEqual(gear.affixOrigins, {});
        assert.equal(gear.enchants, undefined);
      }
      assert.equal(member.hp, maxHp(data, member));
      assert.equal(member.mp, maxMp(data, member));
    }
  }
});

test('新規は読み込み・転職・全滅復元後も追給なし。元の装備を外して手放しても再支給しない', () => {
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(fresh());
  const { game } = session;
  const member = game.party[0];
  const discarded = member.equip.head.uid;
  unequip(data, game, member, 'head');
  game.storage.gear = game.storage.gear.filter(g => g.uid !== discarded);
  changeJob(data, game, 0, 'monk');
  const present = [...allGear(game).map(g => g.uid)].sort((a, b) => a - b);
  session.enterDungeon({ dungeonId: 'map1_grassland', worldVersion: 2 });
  for (const m of game.party) m.hp = 0;
  session.wipe(town => normalizeGame(data, town));
  const resumed = new GameSession({ storage });
  normalizeGame(data, resumed.game, resumed.run);
  assert.equal(resumed.game.party[0].equip.head, null);
  assert.deepEqual(allGear(resumed.game).map(g => g.uid).sort((a,b) => a-b), present);
  assert.ok(resumed.game.party.every(m => m.hp === maxHp(data, m)));
  assertUnique(resumed.game);
});

test('基本8職の同職6人で片手武器だけに★1盾を支給し、保存・再開後も重複や余剰がない', async () => {
  const live = await loadLiveData();
  assert.equal(live.introEquipmentTrial.publicRelease,true);
  for (const [job, [oldWeapon, weight]] of Object.entries(expected)) {
    const weaponId = job === 'knight' ? 'spear_t2' : oldWeapon.replace('_t1', '_t2');
    const game = createNewGame(live, defaultPartySpecs(live).map(spec => ({ ...spec, job })));
    const storage = new MemoryStorage();
    new GameSession({ storage }).startNew(game);
    const resumed = new GameSession({ storage });
    normalizeGame(live, resumed.game);
    const hasShield = !['monk', 'hunter', 'black_mage'].includes(job);
    assert.equal(allGear(resumed.game).length, hasShield ? 18 : 12);
    assert.equal(resumed.game.storage.gear.length, 0);
    assertUnique(resumed.game);
    for (const member of resumed.game.party) {
      assert.equal(member.equip.weapon.id, weaponId);
      assert.equal(member.equip.body.id, `${weight}_body_t2`);
      assert.equal(member.equip.offhand?.id ?? null, hasShield ? 'shield_t1' : null);
      assert.ok(equipmentWeight(live, member).ok);
      for (const gear of pieces(member)) {
        const def = gearDef(live, gear);
        assert.equal(def.star, 1);
        assert.match(def.name, /初期装備/);
        assert.equal(gear.rarity, 'common');
        assert.equal(gear.enh, 0);
        assert.deepEqual(gear.affixes, {});
        assert.deepEqual(gear.affixOrigins, {});
        assert.equal(gear.introEquipmentTrial, 1);
        assert.equal(gear.dropRarityGeneration, 1);
        assert.deepEqual(gear.affixPositions, {});
        assert.equal(live.equipment.get(gear.id).star, 1);
        assert.equal(enhanceQuote(live, resumed.game, gear).unlocked, true);
        assert.throws(() => enchant(live, resumed.game, gear), /再付与できません/);
      }
      assert.equal(member.hp, maxHp(live, member));
      assert.equal(member.mp, maxMp(live, member));
    }
  }
  assert.ok([...live.equipment.values()].every(def => def.star >= 1));
  assert.equal(live.equipmentTiers.has(0), false);
  assert.ok(Object.values(gearDropPool(live, 0, 2, 1)).every(items => items.length === 0));
});

test('公開版の騎士は初期APで盾打ちを習得して使用でき、盾を外して再開しても再支給されない', async () => {
  const live = await loadLiveData();
  const game = createNewGame(live, defaultPartySpecs(live));
  const index = game.party.findIndex(m => m.job === 'knight');
  const knight = game.party[index];
  const shield = knight.equip.offhand;
  learnAndEquipSkill(live, knight, 'V2-knight-A03');
  const battle = createBattle(live, game, { enemies: [makeEnemy(live, 'slime')], seed: 918 });
  const reason = () => actionOptions(live, game, battle, index).skills.find(x => x.skill.id === 'V2-knight-A03').reason;
  assert.equal(reason(), '');
  unequip(live, game, knight, 'offhand');
  assert.match(reason(), /盾/);
  const storage = new MemoryStorage();
  new GameSession({ storage }).startNew(game);
  const resumed = new GameSession({ storage });
  normalizeGame(live, resumed.game);
  assert.equal(resumed.game.party[index].equip.offhand, null);
  assert.deepEqual(resumed.game.storage.gear, [shield]);
  assert.equal(allGear(resumed.game).length, 17);
});

test('旧装備の検証用設定では盾の入手後に盾打ちを使える。既存の槍と盾は読み込み後も保持する', () => {
  const live = loadData({ worldLayout: 'map5' });
  const game = createNewGame(live, defaultPartySpecs(live));
  const knightIndex = game.party.findIndex(m => m.job === 'knight');
  const knight = game.party[knightIndex];
  assert.equal(knight.equip.weapon.id, 'spear_t2');
  assert.equal(knight.equip.offhand, null);

  assert.equal(knight.ap, 20);
  learnAndEquipSkill(live, knight, 'knight_A01');
  learnAndEquipSkill(live, knight, 'knight_A03');
  assert.equal(knight.ap, 0);
  const shieldBashReason = () => {
    const battle = createBattle(live, game, { enemies: [makeEnemy(live, 'slime')], seed: 918 });
    return actionOptions(live, game, battle, knightIndex).skills.find(x => x.skill.id === 'knight_A03').reason;
  };
  assert.notEqual(shieldBashReason(), '');
  const shield = makeGear(game, 'shield_t1');
  game.storage.gear.push(shield);
  equipFromStorage(live, game, knight, 'offhand', shield.uid);
  assert.equal(shieldBashReason(), '');

  const previousData = { ...live, startingEquipment: undefined };
  const existing = createNewGame(previousData, defaultPartySpecs(previousData));
  const oldKnight = existing.party.find(m => m.job === 'knight');
  assert.equal(oldKnight.equip.weapon.id, 'spear_t1');
  assert.equal(oldKnight.equip.offhand.id, 'shield_t1');
  const originalEquipment = structuredClone(oldKnight.equip);
  normalizeGame(live, existing);
  assert.deepEqual(oldKnight.equip, originalEquipment);
});

test('旧町セーブは装着済み品と強化・エンチャント・素材・道具を保持。倉庫を優先し、旧単位を換算後に補償する', () => {
  const old = fresh();
  delete old.equipmentTransition;
  old.gold = 135;
  delete old.goldVersion;
  old.facilities = { equipment_shop: 4, workshop: 2, item_shop: 2 };
  const member = old.party[0];
  member.equip.head = null;
  old.party[1].equip.arm = null;
  const caster = old.party.find(m => m.job === 'black_mage');
  caster.equip.weapon = null;
  member.hp = 0;
  const kept = member.equip.body;
  const options = { enh: 3, rarity: 'rare', affixes: { HP: 5 }, affixOrigins: { HP: 'common' } };
  Object.assign(kept, options, { enchants: [{ stat: 'MP', value: 6 }] });
  const existing = makeGear(old, 'heavy_head_t2', options);
  existing.uid = 500;
  const unsuitable = makeGear(old, 'sword_t2');
  old.storage.gear.push(existing, unsuitable);
  old.nextUid = 1;
  old.storage.materials = { beast_essence_t1: 3 };
  old.items = { potion: 3 };
  const snapshot = structuredClone({ equipped: kept, existing, materials: old.storage.materials, items: old.items });
  normalizeGame(data, old);
  assert.deepEqual(member.equip.body, snapshot.equipped);
  assert.deepEqual(member.equip.head, snapshot.existing);
  assert.deepEqual(old.storage.gear, [unsuitable]);
  assert.equal(caster.equip.weapon.id, 'tome_t1', '不得意武器で初期技能を制限しない');
  assert.equal(old.party[1].equip.arm.uid, 501);
  assert.equal(old.party[1].equip.arm.id, 'heavy_arm_t1');
  assert.equal(member.hp, maxHp(data, member));
  assert.deepEqual(old.storage.materials, snapshot.materials);
  assert.deepEqual(old.items, snapshot.items);
  assert.equal(old.facilities.equipment_shop, undefined);
  assert.equal(old.facilities.workshop, 2);
  assert.equal(old.facilities.item_shop, 2);
  assert.equal(old.gold, 135 * goldScale(data) + 20000);
  assert.deepEqual(old.equipmentTransition, { version: 1, shopLevel: 4, restoredGold: 20000 });
  assertUnique(old);
  const once = structuredClone(old);
  normalizeGame(data, old);
  assert.deepEqual(old, once);
});

test('ランク由来の旧品ぞろえと記録のある投資を区別し、旧Lv12はLv11までの現行投資表で補償する', () => {
  const makeOld = oldShop => {
    const old = fresh();
    delete old.equipmentTransition;
    delete old.rankFacilityVersion;
    old.rank = 'R04';
    old.rankPoints = 51;
    old.facilities = { weapon_workshop: 4 };
    if (oldShop != null) old.facilities.equipment_shop = oldShop;
    normalizeGame(data, old);
    assert.equal(old.rank, 'C');
    assert.equal(old.facilities.workshop, 4);
    assert.equal(old.facilities.equipment_shop, undefined);
    return old;
  };
  assert.equal(makeOld(null).equipmentTransition.restoredGold, 0);
  assert.equal(makeOld(12).equipmentTransition.restoredGold, 2044000);
});

test('旧遠征は待機と復元元の補填を行わず、踏破帰還・敗北では精算後に一度だけ補填する', () => {
  for (const defeat of [false, true]) {
    const storage = new MemoryStorage();
    const session = new GameSession({ storage });
    const old = fresh();
    delete old.equipmentTransition;
    old.facilities.equipment_shop = 2;
    old.party[0].equip.head = null;
    session.startNew(old);
    startRun(data, session, { dungeonId: 'map1_grassland', seed: 413, quizState: null });
    const battle = createBattle(data, session.game, {
      enemies: [makeEnemy(data, 'slime', { dungeonId: 'map1_grassland' })], seed: 918,
    });
    nextTurn(data, session.game, battle);
    setPending(battle, { type: 'attack', target: 0 }, { wordId: 'saved-question' });
    session.setBattle(battle);
    session.run.backpack.gear.push(makeGear(session.game, 'heavy_head_t2', { enh: 2 }));
    session.game.gold += 1000;
    session.save();
    const resumed = new GameSession({ storage });
    const before = structuredClone(resumed.state);
    normalizeGame(data, resumed.game, resumed.run);
    assert.deepEqual(resumed.state, before);
    assert.equal(resumed.game.equipmentTransition, undefined);
    assert.equal(resumed.run.snapshot.equipmentTransition, undefined);
    assert.equal(resumed.game.facilities.equipment_shop, 2);
    assert.equal(resumed.run.snapshot.party[0].equip.head, null);

    if (defeat) {
      resumed.run.battle.result = 'lose';
      resumed.run.battle.allies.forEach((_, i) => { resumed.game.party[i].hp = 0; });
      assert.equal(returnAfterDefeat(data, resumed, town => normalizeGame(data, town)), true);
      assert.ok(resumed.game.party.every(m => m.hp === maxHp(data, m)));
      assert.equal(resumed.game.party[0].equip.head.id, 'heavy_head_t1');
      assert.equal(resumed.game.gold, old.gold + 3000);
    } else {
      resumed.endBattle();
      resumed.run.state = 'cleared';
      returnToTown(data, resumed);
      // ダンジョン画面が帰還精算の直後に呼ぶ入口。持ち帰った装備を新規作成より優先する。
      normalizeGame(data, resumed.game);
      assert.equal(resumed.game.party[0].equip.head.id, 'heavy_head_t2');
      assert.equal(resumed.game.party[0].equip.head.enh, 2);
      assert.equal(resumed.game.gold, old.gold + 1000 + 3000);
    }
    resumed.save();
    assert.equal(resumed.run, null);
    assertUnique(resumed.game);
    const again = new GameSession({ storage });
    normalizeGame(data, again.game, again.run);
    assert.deepEqual(again.game, resumed.game, '再読み込みで補償・装備が増えない');
  }
});
