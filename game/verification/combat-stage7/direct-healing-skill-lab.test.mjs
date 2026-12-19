import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { maxHp, maxMp } from '../../js/character.js';
import { makeEnemy, skillMp } from '../../js/battle.js';
import { equipStage7, purchaseStage7, stage7Options, startStage7Battle } from './runtime.mjs';
import { createHealingLab, resolveHealingLab, HEAL_DESIGN_ID, HEAL_LAB_ID } from './direct-healing-skill-lab.mjs';

const master = JSON.parse(execFileSync('python3', [
  fileURLToPath(new URL('./master.py', import.meta.url)),
], {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024}));
const base = await loadLiveData({legacySkillFixtures:true});
const fresh = () => createNewGame(base, defaultPartySpecs(base));

function fixture(level = 1) {
  const session = createHealingLab(base, fresh(), {master, verification: true});
  const { data, game } = session;
  const caster = game.party.findIndex(m => m.job === 'white_mage');
  assert.notEqual(caster, -1);
  const m = game.party[caster];
  m.lv = 30; m.ap = 100; m.hp = maxHp(data, m); m.mp = maxMp(data, m);
  const recipient = game.party[0];
  assert.notEqual(recipient, m);
  recipient.lv = 70; recipient.hp = 1;
  const paid = [purchaseStage7(session, m, HEAL_LAB_ID)];
  for (let i=1; i<level; i++) paid.push(purchaseStage7(session, m, HEAL_LAB_ID, {upgrade: true}));
  equipStage7(session, m, HEAL_LAB_ID);
  const battle = startStage7Battle(session, {seed: 30, enemies: [makeEnemy(data, 'm01_001', {lv: 5})]});
  battle.turn = {side: 'ally', i: caster};
  return {session, data, game, m, battle, caster, recipient, paid};
}

test('the isolated public-OFF candidate does not alias, mutate or migrate existing skill records', () => {
  const game = fresh(), original = structuredClone(base.skills.get('white_mage_A09'));
  assert(original.kind === 'attack');
  for (const options of [{}, {verification: true, run: {dungeonId: 'old'}}]) {
    const result = createHealingLab(base, game, {master, ...options});
    assert.equal(result.data, base);
    assert(!result.data.skills.has(HEAL_LAB_ID));
  }
  const {session} = fixture();
  assert.equal(session.data.skills.get('white_mage_A09').kind, 'attack');
  assert.equal(session.data.skills.get('white_mage_A09').name, original.name);
  assert.deepEqual(base.skills.get('white_mage_A09'), original);
  assert(!base.skills.has(HEAL_LAB_ID));
  assert(!session.unresolved.some(x => x.designId === HEAL_DESIGN_ID));
});

function cast(f, correct = true) {
  const {session, data, battle, caster, recipient, m} = f, prior = m.mp, targetPrior = recipient.hp;
  const option = stage7Options(session, battle, caster).skills.find(o => o.skill.id === HEAL_LAB_ID);
  assert.equal(option.reason, '');
  const cost = skillMp(data, m, option.skill, {battle, actor: caster});
  const before = m.hp, enemyHp = battle.enemies[0].hp;
  resolveHealingLab(session, battle, {type: 'skill', skillId: HEAL_LAB_ID, target: 0}, null, correct);
  assert.equal(battle.enemies[0].hp, enemyHp);
  assert.equal(m.hp, before);
  assert.equal(prior - m.mp, cost);
  assert.equal(option.skill.mp, 18);
  assert.equal(cost, 26); // Current shared character-level MP multiplier; candidate value is base MP.
  return recipient.hp - targetPrior;
}

test('engine heals one selected living ally, charges real MP and honors authored AP and ranks', () => {
  const lv1 = fixture(), lv5 = fixture(5);
  assert.deepEqual(lv1.paid, [15]);
  assert.deepEqual(lv5.paid, [15, 10, 15, 25, 35]);
  assert.equal(lv5.m.ap, 0);
  const h1 = cast(lv1), h5 = cast(lv5);
  assert(h1 > 0 && h5 > h1);
  assert(Math.abs(h5 - h1 * 1.5) < 2, {h1, h5});
  assert(cast(fixture(), false) < h1, 'incorrect answer uses the live healing multiplier');
});

test('invalid targets cannot redirect healing to self or spend MP, and healing stays capped', () => {
  const f = fixture(), {session, data, battle, recipient, m} = f;
  const cmd = {type: 'skill', skillId: HEAL_LAB_ID, target: 0};
  const mpBefore = m.mp;
  recipient.hp = 0;
  assert.throws(() => resolveHealingLab(session, battle, cmd, null, true), /living/);
  assert.throws(() => resolveHealingLab(session, battle, {...cmd, target: -1}, null, true), /living/);
  assert.equal(m.mp, mpBefore);
  assert(!battle.pending);
  recipient.hp = maxHp(data, recipient) - 1;
  assert.equal(cast(f), 1);
  assert.equal(recipient.hp, maxHp(data, recipient));
});

test('engine uses MND, not MAG, and retains curse and petrification behavior', () => {
  const reference = cast(fixture());
  const withMnd = fixture(), withMag = fixture(), cursed = fixture(), petrified = fixture();
  withMnd.battle.allies[withMnd.caster].buffs.mnd = [0.5, 3];
  withMag.battle.allies[withMag.caster].buffs.mag = [0.5, 3];
  assert(cast(withMnd) > reference);
  assert.equal(cast(withMag), reference);
  cursed.battle.allies[0].statuses.curse = 5;
  assert.equal(cast(cursed), 0);
  petrified.battle.allies[0].statuses.petrify = 5;
  const mp = petrified.m.mp;
  assert.throws(() => resolveHealingLab(petrified.session, petrified.battle,
    {type: 'skill', skillId: HEAL_LAB_ID, target: 0}, null, true), /non-petrified/);
  assert.equal(petrified.m.mp, mp);
});
