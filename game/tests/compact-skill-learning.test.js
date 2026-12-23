import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { refreshUltimateTraining, skillMaxLevel, learnBlock } from '../js/growth.js';
import { filterLearning, learningCatalog, learningState, learningEntry, trainSkill } from '../js/skill-learning.js';
import { MemoryStorage } from './helpers.js';

const data = await loadLiveData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const slash = data.skills.get('V2-warrior-A01');
const ultimate = data.skills.get('V2-warrior-U01');

test('経験職だけを表示し、現職を先頭にして重複と不明な職を除く', () => {
  const m = fresh().party[0];
  m.visitedJobs = ['knight', 'warrior', 'knight', 'unknown'];
  assert.deepEqual(learningCatalog(data, m, '*').jobs, ['warrior', 'knight']);
  assert.equal(learningCatalog(data, m, 'hero').selected, 'warrior');
  assert.ok(learningCatalog(data, m, '*').skills.every(s => ['warrior', 'knight'].includes(s.job)));
  assert.equal(learningState(m).kind, 'actions');
  m.visitedJobs = data.jobs.map(j => j.id);
  assert.equal(learningCatalog(data, m, '*').skills.length, 850);
});

test('同じ一覧のまま未習得の必要AP、次の強化AP、MAXへ切り替わる', () => {
  const m = fresh().party[0];
  const initial = learningState(m, slash);
  const entries = () => learningCatalog(data, m).skills.map(s => learningEntry(data, m, s));
  const order = () => filterLearning(entries(), {}).map(e => e.skill.id);
  const original = order();
  m.ap = 0;
  assert.match(learningEntry(data, m, slash).reason, /AP/);
  assert.equal(learningEntry(data, m, slash).ap, slash.apToLearn);
  m.learned = [slash.id, ultimate.id];
  assert.equal(learningEntry(data, m, slash).ap, slash.effect.levels[0].ap);
  assert.deepEqual(learningState(m, slash), initial);
  assert.equal(learningState(m, ultimate).kind, 'ultimate');
  assert.equal(learningEntry(data, m, ultimate).completedLabel, '習得済み');
  assert.deepEqual(order(), original);
  m.skillLevels = { [slash.id]: skillMaxLevel(slash) };
  assert.deepEqual(order(), original);
  assert.equal(learningEntry(data, m, slash).completedLabel, 'MAX');
  assert.equal(learningEntry(data, m, slash).ap, undefined);
});

test('強化段階がない技能と奥義は習得済み、最終強化した技能はMAXを表示し、追加APを求めない', () => {
  const m = fresh().party[0];
  m.visitedJobs = data.jobs.map(j => j.id);
  const { skills } = learningCatalog(data, m, '*');
  m.learned = skills.map(s => s.id);
  m.skillLevels = Object.fromEntries(skills.map(s => [s.id, skillMaxLevel(s)]));
  const rows = skills.map(s => learningEntry(data, m, s));
  for (const { skill, full, completedLabel, ap } of rows) {
    assert.ok(full);
    assert.equal(ap, undefined);
    assert.equal(completedLabel, skill.isFinal || !skill.effect.levels?.length ? '習得済み' : 'MAX');
  }
  assert.deepEqual(filterLearning(rows, { ready: true }), []);
});

test('効果分類・装備中・装備条件・AP順を組み合わせ、完了済みは必要APの昇順でも降順でも末尾にする', () => {
  const base = { skill: slash, category: '攻撃', ap: 20 };
  const done = { skill: ultimate, category: '回復', full: true };
  const rows = [base, done, { ...base, ap: 10, equipped: true }, { ...base, warning: '盾', ap: 5 }, { ...base, reason: 'AP', ap: 100 }];
  assert.deepEqual(filterLearning(rows, { category: '攻撃', usable: true, ready: true, order: 'low' }), [rows[2], base]);
  assert.deepEqual(filterLearning(rows, { equipped: true }), [rows[2]]);
  assert.deepEqual(filterLearning(rows, { order: 'low' }), [rows[3], rows[2], base, rows[4], done]);
  assert.deepEqual(filterLearning(rows, { order: 'high' }), [rows[4], base, rows[2], rows[3], done]);
  assert.deepEqual(filterLearning(rows, { category: '回復' }), [done]);
  assert.equal(rows[0], base);
});

test('習得・強化可能のみは新規習得と次の強化を合算し、AP不足と奥義の前提未達を除く', () => {
  const m = fresh().party[0];
  m.ap = 20;
  m.learned = [slash.id];
  const ids = [slash.id, 'V2-warrior-A02', 'V2-warrior-A03', ultimate.id];
  const ready = () => filterLearning(ids.map(id => learningEntry(data, m, data.skills.get(id))),
    { ready: true }).map(e => e.skill.id);
  assert.deepEqual(ready(), [slash.id, 'V2-warrior-A03']);
  m.ap = 1000;
  assert.deepEqual(ready(), ids.slice(0, 3));
});

test('盾を外すと盾打ちの発動条件だけを警告し、習得はできる', () => {
  const m = fresh().party[1];
  m.ap = 999;
  m.equip.offhand = null;
  const entry = learningEntry(data, m, data.skills.get('V2-knight-A03'));
  assert.match(entry.warning, /盾/);
  assert.equal(entry.reason, '');
  assert.deepEqual(filterLearning([entry], { usable: true }), []);
});

test('奥義の進捗は同じ職の習得と強化APだけを集計し、両種類を要求する', () => {
  const m = fresh().party[0];
  m.ap = 9999;
  const trained = () => refreshUltimateTraining(data, m, ultimate);
  m.learned = [slash.id, 'V2-knight-A02'];
  m.skillLevels = { [slash.id]: 2 };
  assert.equal(trained().invested, slash.apToLearn + slash.effect.levels[0].ap);
  assert.equal(trained().count, 1);
  m.learned.push('V2-warrior-A02', 'V2-warrior-A03');
  assert.equal(trained().hasPassive, false);
  assert.ok(learnBlock(data, m, ultimate));
  m.learned.push('V2-warrior-P01');
  assert.ok(trained().met);
  assert.equal(learnBlock(data, m, ultimate), '');
});

test('習得→連続強化のAPと装備順を再開後も維持し、同じ段階の二重決済を拒否する', () => {
  const game = fresh(), m = game.party[0], storage = new MemoryStorage();
  m.ap = 1000;
  const session = new GameSession({ storage });
  assert.ok(session.startNew(game));
  const train = level => trainSkill(data, session, 0, m.id, slash, level);
  train(0);
  train(1);
  assert.throws(() => train(1), /習得状況/);
  train(2);
  const restored = new GameSession({ storage }).game.party[0];
  assert.equal(restored.ap, 1000 - slash.apToLearn - slash.effect.levels[0].ap - slash.effect.levels[1].ap);
  assert.equal(restored.skillLevels[slash.id], 3);
  assert.deepEqual(restored.loadout.actions, [slash.id]);
});

test('遠征中・保存失敗・仲間不一致では習得、AP、セットを変更しない', () => {
  const session = new GameSession({ storage: new MemoryStorage() });
  assert.ok(session.startNew(fresh()));
  const before = structuredClone(session.game.party[0]);
  const train = () => trainSkill(data, session, 0, before.id, slash, 0);
  assert.throws(() => trainSkill(data, session, 0, 'other', slash, 0), /習得状況/);
  session.state.run = {};
  assert.throws(train, /遠征中/);
  session.state.run = null;
  session.store.write = () => false;
  assert.throws(train, /保存/);
  assert.deepEqual(session.game.party[0], before);
});
