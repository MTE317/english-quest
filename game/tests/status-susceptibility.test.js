import test from 'node:test';
import assert from 'node:assert/strict';
import { realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { allyStatusSusceptibilities, susceptibilityGrade } from '../js/status-susceptibility.js';
import { computeStats, SIM_FORMULAS } from '../js/character.js';
import { evaluate } from '../js/expr.js';
const data = realGameData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));
test('記号の境界：通常・25%軽減・完全無効・弱点', () => {
  for (const [value, symbol] of [[1.5,'×'],[1.1,'▲'],[1,'-'],[.751,'-'],[.75,'○'],[.501,'○'],[.5,'◎'],[.001,'◎'],[0,'★']])
    assert.equal(susceptibilityGrade(value).symbol, symbol);
});
test('全状態異常を表示し、100%耐性だけを完全ガードにする', () => {
  const game = fresh();
  assert.equal(allyStatusSusceptibilities(data, game, 0).length, data.statusEffects.size);
  const controlled = { ...data, skills: new Map(data.skills) };
  const id = 'test_status_guard', skill = { id, kind: 'passive', effect: { mod: { sres: .5 } } };
  controlled.skills.set(id, skill);
  game.party[0].learned.push(id);
  game.party[0].loadout.passives.push(id);
  assert.ok(allyStatusSusceptibilities(controlled, game, 0).every(row => row.symbol === '◎'));
  skill.effect.mod.sres = 1;
  assert.ok(allyStatusSusceptibilities(controlled, game, 0).every(row => row.symbol === '★' && row.multiplier === 0));
});
test('毒無効のパッシブは毒・猛毒だけを完全ガードにする', () => {
  const game = fresh(), member = game.party[0];
  const id = 'test_poison_guard';
  data.skills.set(id, {id,kind:'passive',effect:{mod:{nopoison:1}}});
  member.learned.push(id); member.loadout.passives.push(id);
  const rows = allyStatusSusceptibilities(data, game, 0);
  assert.equal(rows.find(row => row.id === 'poison').symbol, '★');
  assert.equal(rows.find(row => row.id === 'toxic').symbol, '★');
  assert.notEqual(rows.find(row => row.id === 'sleep').symbol, '★');
  data.skills.delete(id);
});

test('初期6人と全基本職は支給装備のまま全状態異常が「-」になる', () => {
  const game = fresh();
  for (const [index, member] of game.party.entries()) {
    for (const row of allyStatusSusceptibilities(data, game, index))
      assert.equal(row.symbol, '-', `${member.job}: ${row.id}`);
  }
  for (const job of data.jobs.filter(job => job.tier === 'base')) {
    const specs = defaultPartySpecs(data);
    specs[3].job = job.id;
    const trial = createNewGame(data, specs);
    for (const row of allyStatusSusceptibilities(data, trial, 3))
      assert.equal(row.symbol, '-', `${job.id}: ${row.id}`);
  }
  const thief = computeStats(data, game.party.find(member => member.job === 'thief'));
  assert.ok(thief.statusResist < .25);
});
test('LUK基礎耐性は係数0.10、上限20%でレベルを問わず「-」', () => {
  for (const [LUK, Lv, expected] of [[32, 1, 32 / 260], [14, 1, 14 / 260], [10000, 1, .2], [10000, 99, .2]]) {
    const actual = evaluate(SIM_FORMULAS.status_resist, { LUK, Lv });
    assert.ok(Math.abs(actual - expected) < 1e-10);
    assert.equal(susceptibilityGrade(1 - actual).symbol, '-');
  }
});
