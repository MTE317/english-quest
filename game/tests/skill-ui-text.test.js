import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SKILL_UI_TEXT, skillUIMessage } from '../js/skill-ui-text.js';
import { describeSkillForUI, describeSkillEffect } from '../js/skill-effects.js';
import { skillWeaponText } from '../js/ui/skill-presentation.js';
import { describeCommonSkillForUI } from '../js/skill-ui-copy.js';
import { effectiveSkill, skillMaxLevel } from '../js/growth.js';
import { buildGameData, GAME_FILES } from '../js/gamedata.js';
import { readCsv, readRankJobRulesJson, realGameData } from './helpers.js';

const readSpec = name => JSON.parse(readFileSync(new URL('../../docs/specs/' + name, import.meta.url), 'utf8'));
const basic = readSpec('basic-job-skill-ui-text-v1.json');
const advanced = readSpec('additional-jobs-01-03-redesign-v2.json');

test('基本8職と追加3職の承認済み簡素説明を全レベルで表示する', () => {
  let count = 0;
  for (const job of basic.jobs) for (const skill of job.skills) {
    count++;
    for (let level = 1; level <= skill.max_level; level++)
      assert.equal(skillUIMessage({ id: skill.id }, level),
        skill.level_overrides?.[level] ?? skill.description, skill.id + ' Lv' + level);
  }
  for (const job of advanced.jobs) for (const skill of job.skills) {
    count++;
    skill.simpleDescriptions.forEach((text, i) =>
      assert.equal(skillUIMessage({ id: skill.id }, i + 1), text, skill.id + ' Lv' + (i + 1)));
  }
  assert.equal(count, 165);
  assert.equal(Object.keys(SKILL_UI_TEXT).length, count);
});

test('剛断ちは簡素説明を表示し、詳細説明と戦闘効果は保持する', () => {
  const skill = { id: 'warrior_A01', kind: 'attack',
    effect: { description: '敵単体にSTRと装備武器威力を参照する1.25倍の武器攻撃。', base: 'weapon', m: 1.25 } };
  const original = structuredClone(skill);
  assert.equal(describeSkillForUI({}, skill), '敵1体に強力な武器攻撃。');
  assert.equal(describeSkillEffect({}, skill), original.effect.description);
  assert.deepEqual(skill, original);
});

test('習得レベルと強化後のレベルで対象や条件を正しく切り替える', () => {
  const data = realGameData(), base = data.skills.get('warrior_A02');
  const member = { learned: [base.id], skillLevels: { [base.id]: 2 } };
  const current = effectiveSkill(data, member, base);
  assert.equal(describeSkillForUI(data, current), '敵3体までに武器攻撃。');
  const next = { ...base, effect: { ...base.effect, ...base.effect.levels[1].effect } };
  assert.equal(describeSkillForUI(data, next, 3), '敵全体に武器攻撃。');
  assert.equal(describeSkillForUI(data, base, 0), '敵2体までに武器攻撃。');
  assert.equal(describeSkillForUI(data, { id: 'black_mage_P04' }, 2),
    'MPが半分以上ある間、攻撃で受ける魔法ダメージが減る。');
});

test('文面のない共通技能などは既存説明を表示する', () => {
  const skill = { id: 'common_test', kind: 'passive', effect: { description: '自分の最大MPが上がる。' } };
  assert.equal(skillUIMessage(skill), null);
  assert.equal(describeSkillForUI({}, skill), describeSkillEffect({}, skill));
});

test('前回調整した追加・伝説職は全Lvで短い文を表示し、旧世代の説明は維持する', async () => {
  const { loadAuditData } = await import('../verification/advanced-skill-audit/audit-data.mjs');
  const data = loadAuditData();
  const ids = [...data.skillRulebook].filter(([, rule]) => rule.additional).map(([id]) => id);
  let skillsWithCopy = 0;
  for (const id of ids) {
    const base = data.skills.get(id);
    const ranks = [];
    for (let level = 1; level <= 1 + (base.effect.levels?.length ?? 0); level++) {
      const member = { learned: [id], skillLevels: { [id]: level } };
      const current = effectiveSkill(data, member, base, { generation: 1 });
      const legacy = effectiveSkill(data, member, base, { generation: 0 });
      ranks.push(Boolean(current.effect.ui_description));
      if (!current.effect.ui_description) continue; // future balance-only changes need not set copy
      assert.equal(describeSkillForUI(data, current, level).split(' 治療対象：')[0], current.effect.ui_description);
      assert.ok(current.effect.ui_description.length <= 80, id + ' Lv' + level);
      assert.equal(legacy.effect.ui_description, undefined);
      assert.equal(describeSkillEffect(data, current), current.effect.description);
    }
    if (ranks.some(Boolean)) {
      assert.ok(ranks.every(Boolean), id);
      skillsWithCopy++;
    }
  }
  assert.ok(skillsWithCopy >= 61);
});

test('強化プレビューは対象数・引き継ぐ段階・戦闘中の使用上限を次のLvの表示に反映する', async () => {
  const { loadAuditData } = await import('../verification/advanced-skill-audit/audit-data.mjs');
  const data = loadAuditData();
  const render = (id, level) => describeSkillForUI(data,
    effectiveSkill(data, { learned: [id] }, data.skills.get(id), { level, generation: 1 }), level);
  assert.match(render('ninja_A06', 1), /2体まで/);
  assert.match(render('ninja_A06', 3), /8体まで/);
  assert.match(render('bounty_hunter_A06', 3), /3段階まで/);
  assert.match(render('machinist_P03', 2), /1戦に2回まで/);
  assert.match(render('merchant_A05', 3), /通常より多く回復.*最大HPの半分まで/);
  assert.match(render('thief_A01', 1), /強力な武器攻撃.*自分の最初の手番/);
  assert.match(render('hunter_A06', 1), /3連射/);
  assert.match(render('hunter_A06', 3), /4連射/);
  assert.match(render('hunter_A06', 5), /5連射/);
});

test('全職と共通パッシブは、現行・旧世代の全Lvで倍率や効果率のない簡素説明を表示する', async () => {
  const { loadAuditData } = await import('../verification/advanced-skill-audit/audit-data.mjs');
  const data = loadAuditData();
  const detailPattern = /\d\s*(?:倍|[%％]|ポイント)|(?:基礎|威力)倍率|\b(?:STR|DEX|DEF|RES|MAG|SPD|LUK)\b/u;
  const verify = (text, context, maxLength = 80) => {
    assert.ok(text.length > 0 && text.length <= maxLength, context + ' ' + text);
    assert.doesNotMatch(text, detailPattern, context);
  };
  for (const skill of data.skills.values()) for (const generation of [0, 1]) {
    for (let level = 1; level <= skillMaxLevel(skill); level++) {
      const current = effectiveSkill(data, { learned: [skill.id] }, skill, { generation, level });
      const text = describeSkillForUI(data, current, level);
      const maxLength = skill.kind === 'passive' ? 50 : skill.isFinal ? 55 : 80;
      verify(text.split(' 治療対象：')[0], skill.id + ' Lv' + level + ' gen' + generation, maxLength);
      assert.doesNotMatch(text, /装備(?:条件|中|時|すると|が必要)/u, skill.id);
    }
  }
  for (const node of data.commonTree) verify(describeCommonSkillForUI(node), node.id);
});

test('装備条件欄に武器・盾を表示し、説明には戦闘中の発動条件と効果を表示する', async () => {
  const { loadAuditData } = await import('../verification/advanced-skill-audit/audit-data.mjs');
  const data = loadAuditData();
  const rows = [
    ['thief_P07', '小盾', '自分の回避率が上がる。'],
    ['berserker_P05', '斧・大剣', '武器攻撃が強くなる。'],
    ['gunner_P05', '銃', '束縛中の敵への武器攻撃が強くなる。'],
    ['dragoon_P02', '槍', '自分の力と器用さが上がる。'],
  ];
  for (const [id, gear, description] of rows) {
    const current = effectiveSkill(data, { learned: [id] }, data.skills.get(id), { generation: 1 });
    assert.equal(skillWeaponText(data, current), gear, id);
    assert.equal(describeSkillForUI(data, current), description, id);
  }
  const song = data.skills.get('bard_P05');
  const upgraded = effectiveSkill(data, { learned: [song.id] }, song, { level: 3, generation: 1 });
  assert.equal(skillWeaponText(data, upgraded), '楽器');
  assert.equal(describeSkillForUI(data, upgraded), '支援の歌と光・水属性攻撃が強くなる。');
  const guard = data.skills.get('knight_A01');
  assert.equal(skillWeaponText(data, guard), '条件なし（盾・大盾装備で軽減効果が上がる）');
  assert.doesNotMatch(describeSkillForUI(data, guard), /盾|装備条件/);
});

test('刷新版の奥義はEX消費の前置きを省き、治療スキルは実際の対象と解除数を表示する', () => {
  const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([key, file]) =>
    [key, file.endsWith('.json') ? readRankJobRulesJson(file) : readCsv(file).rows]));
  raw.warriorSkillRefresh.enabled = raw.warriorSkillRefresh.publish;
  const data = buildGameData(raw);
  const describe = (id, level = 1) => describeSkillForUI(data,
    effectiveSkill(data, { learned: [id] }, data.skills.get(id), { level }));

  assert.equal(describe('V2-warrior-U01'), '敵全体に極大威力の物理攻撃（斬撃属性）。命中すると一定確率で対象の防御力を発動した巡とその後の5巡の間下げる。');
  for (const skill of data.skills.values()) {
    if (skill.isFinal) assert.doesNotMatch(describeSkillForUI(data, skill), /EX\s*100(?:を消費して|で)/, skill.id);
  }

  const general = '毒・猛毒・火傷・出血・睡眠・暗闇・麻痺・凍結・束縛・恐怖・混乱・沈黙・封印・スタン・魅了・挑発';
  assert.equal(describe('V2-white_mage-A03'), `味方1人の状態異常を1種類治す。 治療対象：${general}。`);
  assert.equal(describe('V2-white_mage-A11'), `味方全員の状態異常をそれぞれ1種類治す。 治療対象：${general}。`);
  assert.equal(describe('V2-white_mage-A13'), '味方1人の石化を解除する。');
  assert.doesNotMatch(describe('white_mage_A03', 1), /火傷|出血/);
  assert.match(describe('white_mage_A03', 2), /火傷・出血/);
  assert.doesNotMatch(describe('V2-shrine_maiden-A02'), /石化|死の宣告/);
  assert.match(describe('V2-shrine_maiden-U01').split('治療対象：')[1], /石化.*死の宣告/);
  assert.match(describe('V2-apothecary-A03'), /治療対象：睡眠・麻痺・凍結・スタン/);
});

