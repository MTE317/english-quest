import test from 'node:test';
import assert from 'node:assert/strict';
import { trainSkill } from '../js/skill-learning.js';
import { createNewGame } from '../js/game-state.js';
import { learnAndEquipSkill, jobSkills, capacity } from '../js/growth.js';
import { realGameData, MemoryStorage } from './helpers.js';
import { GameSession } from '../js/save.js';

const data = realGameData();
const fresh = () => createNewGame(data, ['warrior', 'knight', 'black_mage', 'white_mage', 'thief', 'bard']
  .map(job => ({ job, name: job, icon: 'x' })));

for (const [id, key] of [['warrior_A01', 'actions'], ['warrior_P02', 'passives'], ['warrior_U01', 'ultimate']]) {
  test(`${id}を習得すると対応する枠へ自動セットし、APを一度だけ消費する`, () => {
    const game = fresh(), member = game.party[0], skill = data.skills.get(id);
    member.ap = 10000;
    if (skill.isFinal) member.learned = jobSkills(data, 'warrior').filter(s => !s.isFinal).map(s => s.id);
    const peers = structuredClone(game.party.slice(1));
    const message = learnAndEquipSkill(data, member, id);
    assert.match(message, /自動でセットしました/);
    assert.ok(member.learned.includes(id));
    assert.equal(member.ap, 10000 - skill.apToLearn);
    assert.ok(member.loadout[key].includes(id));
    assert.deepEqual(game.party.slice(1), peers);
    const storage = new MemoryStorage();
    const session = new GameSession({ storage });
    session.startNew(game);
    const reloaded = new GameSession({ storage });
    // 保存されるゲームデータも、習得とセットの両方を保持する。
    assert.deepEqual(reloaded.game.party[0].loadout, member.loadout);
    assert.ok(reloaded.game.party[0].learned.includes(id));
    const before = structuredClone(member);
    assert.throws(() => learnAndEquipSkill(data, member, id), /覚えている/);
    assert.deepEqual(member, before);
  });
}

for (const [id, key] of [['warrior_A01', 'actions'], ['warrior_P02', 'passives']]) {
  test(`${key}容量不足は習得を維持し、既存セットを外さず理由を返す`, () => {
    const member = fresh().party[0], skill = data.skills.get(id);
    const existing = [...data.skills.values()].find(s => s.id !== id && !s.isFinal && (s.kind === 'passive') === (key === 'passives') && s.cost > 0);
    const fullData = { ...data, basicJobRules: { ...data.basicJobRules, capacity: { ...capacity(data, member), [key]: existing.cost } } };
    member.learned = [existing.id];
    member.loadout[key] = [existing.id];
    member.ap = 10000;
    const before = structuredClone(member.loadout);
    const message = learnAndEquipSkill(fullData, member, id);
    assert.match(message, /習得しました。自動セットできませんでした：枠が足りない/);
    assert.ok(member.learned.includes(id));
    assert.deepEqual(member.loadout, before);
    assert.equal(member.ap, 10000 - skill.apToLearn);
  });
}

test('奥義枠が埋まっている場合も習得し、既存奥義を維持して通知する', () => {
  const member = fresh().party[0];
  member.ap = 10000;
  const full = ['knight_U01', 'black_mage_U01', 'white_mage_U01'];
  member.learned = [...jobSkills(data, 'warrior').filter(s => !s.isFinal).map(s => s.id), ...full];
  member.loadout.ultimate = [...full];
  assert.match(learnAndEquipSkill(data, member, 'warrior_U01'), /自動セットできませんでした：奥義は3つまで/);
  assert.ok(member.learned.includes('warrior_U01'));
  assert.deepEqual(member.loadout.ultimate, full);
});

test('習得不可の場合はAP・習得・セットを変更しない', () => {
  const member = fresh().party[0];
  member.ap = 0;
  const before = structuredClone(member);
  assert.throws(() => learnAndEquipSkill(data, member, 'warrior_A01'), /AP/);
  assert.deepEqual(member, before);
});

test('習得処理の結果メッセージは保存後のセットの成否に一致する', () => {
  for (const full of [false, true]) {
    const session = new GameSession({ storage: new MemoryStorage() });
    const game = fresh(), member = game.party[0], skill = data.skills.get('warrior_A01');
    member.ap = 500;
    if (full) {
      const ids = [...data.skills.values()].filter(s => !s.isFinal && s.kind !== 'passive' && s.cost === 1 && s.id !== skill.id)
        .slice(0, capacity(data, member).actions).map(s => s.id);
      member.learned = [...ids];
      member.loadout.actions = ids;
    }
    assert.ok(session.startNew(game));
    const message = trainSkill(data, session, 0, member.id, skill, 0);
    assert.match(message, full ? /入れ替え/ : /自動セット/);
    assert.equal(session.game.party[0].loadout.actions.includes(skill.id), !full);
  }
});
