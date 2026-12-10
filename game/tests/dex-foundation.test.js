import test from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../../sim/balance.mjs';
import { MemoryStorage, readJson } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { DEX_COMBAT, DEX_STATS, installCombatRulebook, weaponAbilityContribution } from '../js/combat-rulebook.js';
import { battleStats, createBattle, makeEnemy, resolvePending, setPending, statModifier } from '../js/battle.js';
import { GameSession } from '../js/save.js';
import { LEARNING_KEY, SAVE_KEY } from '../js/storage.js';
import { startRun, returnAfterDefeat, returnToTown } from '../js/dungeon.js';
import { baseStat, computeStats, dexWeaponReference, makeGear, weaponPower, spellPower, equipmentAttackPreview, equipRecommended, maxHp, maxMp } from '../js/character.js';

const zero = loadData({ rules:'legacy', worldLayout: 'map5' });
const config = readJson('combat_rules.json');
const proposal = readJson('../docs/design/dex-job-rebalance/proposal.json');
const stage = () => {
  const data = structuredClone(zero);
  installCombatRulebook(data, { ...config, activeGeneration: DEX_COMBAT });
  return data;
};

function fresh() { return createNewGame(zero, defaultPartySpecs(zero)); }

function encounter(data, game) {
  const enemy = makeEnemy(data, 'slime', { lv: 1 });
  Object.assign(enemy, { hp: 99999, def: 0, res: 0, evasion: 0, weak: [], resist: [], strongWeak: [], immune: [] });
  const battle = createBattle(data, game, { enemies: [enemy], seed: 412 });
  battle.round = 1;
  battle.turn = { side: 'ally', i: 0, bleedProcessed: true };
  setPending(battle, { type: 'attack', target: 0 }, { wordId: 'staged' });
  return battle;
}

function normalHit(data, game, battle) {
  const hp = battle.enemies[0].hp;
  resolvePending(data, game, battle, true);
  return hp - battle.enemies[0].hp;
}

test('runtime config follows #281 v2 for all 50 jobs and 16 weapons; explicit legacy fixture retains generation zero', () => {
  assert.equal(proposal.revision, 'v2-measurement-refinement');
  assert.equal(zero.combatRulebook.activeGeneration, 0);
  assert.equal(config.jobGrades.length, 50);
  assert.equal(Object.keys(config.weaponWeights).length, 16);
  assert.deepEqual(config.jobGrades, proposal.jobs.map(({ id, grades }) => ({ id, grades })));
  assert.deepEqual(config.weaponWeights, proposal.weapon_weights);
  const member = fresh().party[0];
  member.combatRulesGeneration = DEX_COMBAT;
  assert.equal(computeStats(zero, member).dex, undefined);
});

test('missing, duplicate or invalid staged jobs and weights fail instead of silently substituting STR', () => {
  const data = structuredClone(zero);
  const [first, ...rest] = config.jobGrades;
  for (const jobGrades of [rest, [first, first, ...rest], [{ ...first, grades: { ...first.grades, dex: 'S' } }, ...rest]]) {
    assert.throws(() => installCombatRulebook(data, { ...config, jobGrades }), /戦闘規則の職/);
  }
  assert.throws(() => installCombatRulebook(data, { ...config, weaponWeights: { ...config.weaponWeights, gun: { str: .5, dex: .5, mag: 0 } } }), /gun/);
});

test('50 jobs × six levels compute every staged grade with the specified rounding and keep progression data', () => {
  const data = stage();
  const member = fresh().party[0];
  member.combatRulesGeneration = DEX_COMBAT;
  member.equip = Object.fromEntries(Object.keys(member.equip).map(slot => [slot, null]));
  const grade = { A: 4, B: 3, C: 2, D: 1 };
  for (const { id, grades } of proposal.jobs) for (const lv of [1, 5, 20, 40, 70, 99]) {
    Object.assign(member, { job: id, lv, xp: 19 });
    const before = structuredClone(member);
    const stats = computeStats(data, member);
    for (const key of DEX_STATS) {
      const g = grade[grades[key]];
      const expected = key === 'hp' ? 70 + 30*g + 9*g*(lv-1)
        : key === 'mp' ? 12 + 6*g + 2*(lv-1) : 8 + 6*g + 1.6*g*(lv-1);
      assert.ok(Math.abs(baseStat(data, member, key) - expected) < 1e-8, `${id} / ${lv}: ${key}`);
      assert.equal(stats[key], Math.round(expected), `${id} / ${lv}: ${key}`);
    }
    assert.deepEqual(member, before);
  }
});

test('unarmed is STR; weighted attacks keep separate weapon power and apply gun DEX ×.5 only once', () => {
  const data = stage();
  const game = fresh(), member = game.party[0];
  member.combatRulesGeneration = DEX_COMBAT;
  const stats = { str: 40, dex: 60, mag: 25 };
  for (const [id, weights] of Object.entries(proposal.weapon_weights)) {
    const type = data.weaponTypes.get(id);
    const expected = stats.str * weights.str + stats.dex * weights.dex + stats.mag * weights.mag;
    assert.equal(weaponAbilityContribution(data, stats, type), expected, id);
  }
  assert.equal(weaponAbilityContribution(data, stats, null), 40);
  const weapon = makeGear(game, 'gun_t1', { enh: 9, rarity: 'rare' });
  assert.deepEqual(dexWeaponReference(data, member, weapon, stats), { ability: 30, power: weaponPower(data, member, weapon) });
});

test('staged DEX uses existing buff caps and affects actual bow damage without changing enemy fields', () => {
  const data = stage();
  const game = fresh();
  for (const member of game.party) member.combatRulesGeneration = DEX_COMBAT;
  const m = game.party[0];
  m.equip.weapon = makeGear(game, 'bow_t1');
  const battle = encounter(data, game);
  assert.equal(battle.combatRulesGeneration, DEX_COMBAT);
  assert.equal(Object.hasOwn(battle.enemies[0], 'dex'), false);
  const before = battleStats(data, game, battle, 0);
  battle.partyBuffs.dex = [3, 2];
  battle.allies[0].buffs['down:dex'] = [0.1, 2];
  const after = battleStats(data, game, battle, 0);
  assert.equal(after.dex, before.dex * statModifier(data, 3, .1));
  assert.equal(after.str, before.str);
  const plain = encounter(data, game);
  assert.ok(normalHit(data, structuredClone(game), battle) > normalHit(data, structuredClone(game), plain));
});

test('interrupted pre-DEX answer completes identically when the staged rulebook is present', () => {
  const data = stage();
  const game = fresh();
  const battle = encounter(zero, game);
  assert.equal(battle.combatRulesGeneration, undefined);
  const oldParty = structuredClone(game), oldBattle = structuredClone(battle);
  const reloadParty = JSON.parse(JSON.stringify(game)), reloadBattle = JSON.parse(JSON.stringify(battle));
  assert.equal(battleStats(data, reloadParty, reloadBattle, 0).dex, undefined);
  assert.equal(normalHit(data, reloadParty, reloadBattle), normalHit(zero, oldParty, oldBattle));
  assert.deepEqual(reloadParty, oldParty);
  assert.deepEqual(reloadBattle, oldBattle);
});

test('#279 overrides provisional gun power and independently adjusts two-handed P and Q', () => {
  const data = stage();
  const game = fresh(), member = game.party[0];
  member.combatRulesGeneration = DEX_COMBAT;
  member.equipmentRulesGeneration = 0;
  const gun = makeGear(game, 'gun_t1');
  const legacyGun = weaponPower(zero, member, gun), stagedGun = weaponPower(data, member, gun);
  assert.ok(stagedGun > (legacyGun - 1) * .8 && stagedGun <= Math.ceil(legacyGun * .8));
  assert.equal(spellPower(data, member, gun), 0);
  const staff = makeGear(game, 'staff_t1');
  // Same gear/UID, two individual-hands generations. Only the two-handed factor changes.
  const p2 = weaponPower(data, member, staff), q2 = spellPower(data, member, staff);
  member.equipmentRulesGeneration = 1;
  const p1 = weaponPower(data, member, staff), q1 = spellPower(data, member, staff);
  assert.ok(p2 > (p1 - 1) * 1.6 && p2 <= Math.ceil(p1 * 1.6));
  assert.ok(q2 > (q1 - 1) * 1.6 && q2 <= Math.ceil(q1 * 1.6));
  member.equip.weapon = null;
  const bareRes = computeStats(data, member).res;
  member.equip.weapon = staff;
  assert.equal(computeStats(data, member).res, Math.round(bareRes + spellPower(data, member, staff) * .15));
  const instrument = makeGear(game, 'instrument_t1');
  member.equip.weapon = null;
  const bareMp = maxMp(data, member);
  member.equip.weapon = instrument;
  assert.equal(maxMp(data, member), Math.round(bareMp + spellPower(data, member, instrument) * .2));
});

test('same-gear bow recommendation prefers equal DEX over STR and magic/heal baselines ignore DEX', () => {
  const data = stage(), game = createNewGame(data, defaultPartySpecs(data));
  const member = game.party[0];
  member.equip = Object.fromEntries(Object.keys(member.equip).map(slot => [slot, null]));
  member.equip.weapon = makeGear(game, 'bow_t1');
  const strength = makeGear(game, 'bow_t1', { affixes: { STR: 30 } });
  const dexterity = makeGear(game, 'bow_t1', { affixes: { DEX: 30 } });
  member.equipmentLocks = { offhand: true };
  game.storage.gear = [strength, dexterity];
  equipRecommended(data, game, member);
  assert.equal(member.equip.weapon.uid, dexterity.uid);
  const noDex = makeGear(game, 'staff_t1'), dexStaff = makeGear(game, 'staff_t1', { affixes: { DEX: 30 } });
  member.equip.weapon = noDex;
  const baseline = equipmentAttackPreview(data, member);
  member.equip.weapon = dexStaff;
  const changed = equipmentAttackPreview(data, member);
  assert.equal(changed.heal, baseline.heal);
  assert.equal(changed.spell, baseline.spell);
  assert.equal(changed.normal, baseline.normal);
});

test('town migration fully recovers, stores one pre-change save, preserves items and learning on reload', () => {
  const data = stage(), storage = new MemoryStorage(), session = new GameSession({ storage, now: () => 7 });
  const game = fresh();
  game.party[0].hp = 0;
  game.party[1].hp = 20; game.party[1].mp = 1;
  session.startNew(game);
  storage.setItem(LEARNING_KEY, 'untouched');
  const oldRaw = storage.getItem(SAVE_KEY);
  normalizeGame(data, session.game);
  assert.equal(session.game.party[0].hp, maxHp(data, session.game.party[0]));
  assert.equal(session.game.party[1].hp, maxHp(data, session.game.party[1]));
  assert.equal(session.game.party[1].mp, maxMp(data, session.game.party[1]));
  assert.deepEqual(session.game.storage, game.storage);
  assert.deepEqual(session.game.items, game.items);
  assert.deepEqual(session.game.party.map(m => [m.xp, m.ap]), game.party.map(m => [m.xp, m.ap]));
  assert.ok(session.save());
  const migrationKey = SAVE_KEY + '.beforeCombatGeneration';
  assert.equal(storage.getItem(migrationKey), oldRaw);
  const reload = new GameSession({ storage, now: () => 7 });
  normalizeGame(data, reload.game);
  assert.deepEqual(reload.game, session.game);
  assert.ok(reload.save());
  assert.equal(storage.getItem(migrationKey), oldRaw);
  assert.equal(storage.getItem(LEARNING_KEY), 'untouched');
  const newGame = createNewGame(data, defaultPartySpecs(data));
  assert.ok(newGame.party.every(m => m.combatRulesGeneration === DEX_COMBAT && m.hp === maxHp(data, m) && m.mp === maxMp(data, m)));
});

test('legacy in-progress expedition and its snapshot do not migrate; town return and defeat do', () => {
  for (const defeat of [false, true]) {
    const data = stage(), storage = new MemoryStorage(), session = new GameSession({ storage });
    session.startNew(fresh());
    startRun(zero, session, { dungeonId: 'map1_grassland', stoneId: '00', quizState: { asked: 0 }, seed: 219 });
    session.setBattle(encounter(zero, session.game));
    const pending = structuredClone(session.run.battle.pending);
    const snapshot = structuredClone(session.run.snapshot);
    normalizeGame(data, session.game, session.run);
    assert.equal(session.game.combatRulesGeneration, undefined);
    assert.equal(session.run.snapshot.combatRulesGeneration, undefined);
    assert.deepEqual(session.run.snapshot, snapshot);
    assert.deepEqual(session.run.battle.pending, pending);
    if (defeat) {
      for (const member of session.game.party) member.hp = 0;
      session.run.battle.result = 'lose';
      returnAfterDefeat(data, session, game => normalizeGame(data, game));
      assert.ok(session.game.party.every(m => m.hp === maxHp(data, m)));
    } else {
      session.run.battle = null; session.run.state = 'cleared';
      returnToTown(data, session);
      normalizeGame(data, session.game);
      assert.ok(session.save());
    }
    assert.equal(session.run, null);
    assert.equal(new GameSession({ storage }).game.combatRulesGeneration, DEX_COMBAT);
  }
});

test('a refused migration backup leaves original save, UID and learning untouched', () => {
  const storage = new MemoryStorage(), game = fresh(), data = stage();
  const session = new GameSession({ storage });
  session.startNew(game);
  const oldRaw = storage.getItem(SAVE_KEY);
  storage.setItem(LEARNING_KEY, 'untouched');
  const write = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    if (key.endsWith('.beforeCombatGeneration')) throw Error('QuotaExceededError');
    write(key, value);
  };
  normalizeGame(data, session.game);
  assert.equal(session.game.combatRulesGeneration, DEX_COMBAT);
  assert.equal(session.save(), false);
  assert.equal(storage.getItem(SAVE_KEY), oldRaw);
  assert.equal(storage.getItem(LEARNING_KEY), 'untouched');
  assert.equal(new GameSession({ storage }).game.party[0].equip.weapon.uid, game.party[0].equip.weapon.uid);
});
