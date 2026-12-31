import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { effectiveSkill, skillMaxLevel } from '../js/growth.js';
import { skillLoadoutKind } from '../js/ui/skill-presentation.js';
import { skillEffectCategory, skillEffectCategories, sortSkillLearning } from '../js/skill-display-order.js';
import { learningCatalog, learningEntry, filterLearning } from '../js/skill-learning.js';

const data = await loadPublicGameData();
const approved = JSON.parse(readFileSync(new URL('./fixtures/skill-display-order-20261231.json', import.meta.url), 'utf8'));
const fresh = () => createNewGame(data, defaultPartySpecs(data)).party[0];

test('公開版50職895技能の習得標準順・効果分類が承認済みの150職別タブ一覧に一致する', () => {
  const member = fresh();
  member.visitedJobs = data.jobs.map(job => job.id);
  const catalog = learningCatalog(data, member, '*');
  assert.equal(catalog.jobs.length, 50);
  assert.equal(catalog.skills.length, 895);
  assert.equal(new Set(catalog.skills.map(s => s.id)).size, 895);
  const actual = {};
  for (const s of catalog.skills) {
    const kind = skillLoadoutKind(s);
    ((actual[s.job] ??= {})[kind] ??= []).push([s.id.split('-').at(-1), skillEffectCategory(data, s)]);
  }
  assert.deepEqual(actual, approved);
  for (const job of catalog.jobs) {
    assert.deepEqual(learningCatalog(data, member, job).skills.map(s => s.id),
      catalog.skills.filter(s => s.job === job).map(s => s.id), job);
  }
});

test('全ジョブは現職・経験職順を維持し、フィルターの分類順は職や習得順によらない', () => {
  const member = fresh();
  member.job = 'knight';
  member.visitedJobs = ['black_mage', 'warrior', 'knight', 'black_mage', 'unknown'];
  const { jobs, skills } = learningCatalog(data, member, '*');
  assert.deepEqual(jobs, ['knight', 'black_mage', 'warrior']);
  const actions = skills.filter(s => skillLoadoutKind(s) === 'actions');
  assert.deepEqual([...new Set(actions.map(s => s.job))], jobs);
  // 同じ属性内の順序は単体→複数→全体。同順位では初回習得AP→stage→ID。
  const mage = actions.filter(s => s.job === 'black_mage');
  assert.deepEqual(mage.map(s => s.name), ['炎弾', '灼熱火球', '焔の渦', '氷槍', '凍てつく枷', '吹雪',
    '雷鳴', '轟雷', '雷の追い打ち', '天雷の針', '雷雲', '魔力解放']);
  assert.deepEqual(skillEffectCategories(['妨害・調査', '防御・支援', '攻撃', '回復・治療', '攻撃']),
    ['攻撃', '回復・治療', '防御・支援', '妨害・調査']);
  assert.deepEqual(skillEffectCategories(['回復・MP', '攻撃強化', '能力強化', '特殊・探索', '防御・耐性']),
    ['能力強化', '攻撃強化', '防御・耐性', '回復・MP', '特殊・探索']);
});

test('効果分類補正は習得フィルターとセット・詳細の共通分類で一致し、強化後も不変', () => {
  const member = fresh();
  member.visitedJobs = ['warrior', 'white_mage', 'merchant', 'astrologer', 'dragoon'];
  const examples = {
    'V2-warrior-P03': '攻撃強化', // 敵DEF低下時の与ダメージを防御に分類しない
    'V2-warrior-P04': '攻撃強化',
    'V2-white_mage-A05': '回復・治療', // 継続回復
    'V2-merchant-A01': '回復・治療', // MP回復
    'V2-astrologer-A09': '攻撃', // 遅延する全体攻撃
    'V2-dragoon-U01': '攻撃', // 跳躍奥義
  };
  const entries = Object.entries(examples).map(([id, category]) => {
    const skill = data.skills.get(id);
    const entry = learningEntry(data, member, skill);
    assert.equal(entry.category, category, id);
    assert.equal(skillEffectCategory(data, effectiveSkill(data, member, skill, { level: skillMaxLevel(skill) })), category, id);
    return entry;
  });
  assert.deepEqual(filterLearning(entries, { category: '回復・治療' }).map(e => e.skill.id),
    ['V2-white_mage-A05', 'V2-merchant-A01']);
  assert.deepEqual(filterLearning(entries, { category: '攻撃強化' }).map(e => e.skill.id),
    ['V2-warrior-P03', 'V2-warrior-P04']);
});

test('習得・強化・装備・APが変化しても標準順は固定され、明示的AP順は従来どおり', () => {
  const member = fresh();
  const before = learningCatalog(data, member, 'warrior').skills;
  const ids = before.map(s => s.id);
  const authored = structuredClone(before);
  member.learned = before.map(s => s.id);
  member.skillLevels = Object.fromEntries(before.map(s => [s.id, skillMaxLevel(s)]));
  member.loadout.actions = ['V2-warrior-A02'];
  member.ap = 10000;
  const entries = learningCatalog(data, member, 'warrior').skills.map(s => learningEntry(data, member, s));
  assert.deepEqual(filterLearning(entries, { order: 'std' }).map(e => e.skill.id), ids);
  assert.deepEqual(sortSkillLearning(data, [...before].reverse(), ['warrior']).map(s => s.id), ids);
  assert.deepEqual(before, authored); // 表示順・分類はマスターを変更しない
  const one = { skill: before[0], ap: 70 }, two = { skill: before[1], ap: 10 };
  assert.deepEqual(filterLearning([one, two], { order: 'low' }), [two, one]);
});

test('追加された技能でも初回AP・属性・対象範囲で整列する（固定位置リストに依存しない）', () => {
  const base = data.skills.get('V2-black_mage-A01');
  const custom = { ...base, id: 'test-new-fire', f2Plan: false, elements: ['fire'], apToLearn: 5,
    effect: { ...base.effect, element: 'fire', tgt: 'single' } };
  const existing = ['V2-black_mage-A04', 'V2-black_mage-A01', 'V2-black_mage-A07'].map(id => data.skills.get(id));
  // targetKindの参照先にも仮の技能を登録（本番マスターは変更しない）。
  const fixture = { ...data, skills: new Map([...data.skills, [custom.id, custom]]) };
  assert.deepEqual(sortSkillLearning(fixture, [...existing, custom], ['black_mage']).map(s => s.id),
    [custom.id, 'V2-black_mage-A01', 'V2-black_mage-A07', 'V2-black_mage-A04']);
});
