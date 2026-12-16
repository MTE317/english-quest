import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { attackPowerWord, describeRefreshedSkill } from '../js/skill-rpg-copy.js';
import { describeSkillForUI, describeSkillEffect } from '../js/skill-effects.js';

// Exercise the live refresh masters at every level without importing the battle
// engine. This is a display-only feature and must not mutate the combat master.
const dataDir = new URL('../../data/', import.meta.url);
const json = name => JSON.parse(readFileSync(new URL(name, dataDir), 'utf8'));
function csvMap(name, fields) {
  const lines = readFileSync(new URL(name, dataDir), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  return new Map(lines.slice(1).map(line => {
    const columns = line.split(',');
    return [columns[0], Object.fromEntries(fields.map(([key, index]) => [key, columns[index]]))];
  }));
}
const data = {
  elements: csvMap('elements.csv', [['id',0],['name',1]]),
  statusEffects: csvMap('status_effects.csv', [['id',0],['name',1],['cure',7]]),
  basicJobRules: json('basic_job_rules.json'),
};
const raw = readdirSync(dataDir).filter(name => name.endsWith('_skill_refresh.json')).flatMap(name => json(name).skills);
const master = new Map(raw.map(({description,levels,...skill}) => [skill.id,{
  ...skill, skillRefreshVersion:1, isFinal: /-U\d+$/.test(skill.id),
  effect:{master:true, ...(skill.kind === 'attack' ? {base:'weapon'} : {}), description, ...skill.effect, levels},
}]));
function resolved(id, level = 1) {
  const skill = master.get(id);
  const patch = skill.effect.levels[level - 2]?.effect;
  return patch ? {...skill, level, effect:{...skill.effect,...patch}} : skill;
}
const ui = (id, level = 1, battle = null) => describeSkillForUI(data, resolved(id, level), level, battle);

test('4段階の威力は対象範囲別の基準・連撃合計で判定する', () => {
  assert.equal(attackPowerWord({m:1}), '');
  assert.equal(attackPowerWord({m:1.2}), '中');
  assert.equal(attackPowerWord({m:1.6}), '大');
  assert.equal(attackPowerWord({m:2.2}), '極大');
  assert.equal(attackPowerWord({m:1.45,tgt:'all'}), '大');
  assert.equal(attackPowerWord({m:1.45,tgt:'all',target_limit:4}), '中');
  assert.equal(attackPowerWord({m:1.15,tgt:'all',target_limit:2}), '中');
  assert.equal(attackPowerWord({m:1.2,hits:[0.5,0.5]}), '中');
  assert.equal(attackPowerWord({m:0.8,hits:[1,1,1,1]}), '極大');
  assert.equal(attackPowerWord({rules:{jump:{m:2.4}}}), '極大');
});
test('攻撃は対象・属性・現在Lvの威力を自然な文で表示する', () => {
  assert.equal(ui('V2-warrior-A01'), '敵1体に中威力の物理攻撃（武器属性）。');
  assert.equal(ui('V2-warrior-A01',5), '敵1体に大威力の物理攻撃（武器属性）。');
  assert.equal(ui('V2-black_mage-A01'), '敵1体に中威力の炎属性魔法。');
  assert.match(ui('V2-warrior-A02'), /敵4体までに中威力の物理攻撃/);
  assert.match(ui('V2-warrior-A07'), /武器・打撃属性.*防御力の一部を無視/);
  assert.match(ui('V2-black_mage-U01'), /炎・氷・雷から属性を選び、敵全体に極大威力の魔法/);
  assert.match(ui('V2-ninja-U01'), /極大威力.*4連撃.*分身を2回分/);
  assert.match(ui('V2-dragoon-U01'), /跳躍し、次の行動機会に敵1体に極大威力/);
  assert.match(ui('V2-witch-A03'), /闇属性魔法。さらに暗闇を狙う/);
  assert.match(ui('V2-demon_lord-A05'), /HPを回復/);
  assert.match(ui('V2-summoner-U01'), /炎なら敵全体に極大魔法、土なら味方全員.*水なら味方全員/);
  assert.equal(describeRefreshedSkill(data, master.get('V2-warrior-A01'), 5), ui('V2-warrior-A01',5));
});
test('治療・回復・蘇生・専用条件は有効な対象と回数を保つ', () => {
  assert.match(ui('V2-white_mage-A01'), /味方1人のHPを回復する/);
  assert.match(ui('V2-white_mage-A09'), /HPを大幅に回復/);
  assert.match(ui('V2-white_mage-A04'), /戦闘不能の味方1人をHP35%で蘇生/);
  assert.match(ui('V2-saint-A09',5), /戦闘不能の味方全員をHP60%で蘇生/);
  assert.match(ui('V2-apothecary-A03',3), /2種類治す.*治療対象：睡眠・麻痺・凍結・スタン/);
  assert.match(ui('V2-shrine_maiden-A06',3), /それぞれ2種類治す/);
  assert.match(ui('V2-shrine_maiden-A10'), /2回まで防ぐ/);
  assert.match(ui('V2-ninja-A01',3), /分身を2回分付与/);
  assert.match(ui('V2-merchant-P02'), /最大MPが25%上がる/);
  assert.match(ui('V2-merchant-A01',5), /最大MPの20%回復/);
  assert.match(ui('V2-assassin-P04'), /毒・出血中の敵/);
  assert.match(ui('V2-knight-A01'), /敵1行動につき1回/);
});
test('残量条件とLv別の節約率、料理の延長段階を明示する', () => {
  assert.match(ui('V2-dark_knight-P04'), /HPが最大値の30%以下/);
  assert.match(ui('V2-merchant-P04'), /MPが最大値の30%以下.*奥義以外の消費MPが20%減る/);
  assert.match(ui('V2-merchant-P04', 5), /奥義以外の消費MPが25%減る/);
  assert.match(ui('V2-cook-P06', 4), /単独で2行動.*合算後に端数を切り捨てる/);
  assert.match(ui('V2-cook-P06', 5), /単独で3行動/);
});
test('持続時間は現行の巡制と旧戦闘の行動制を区別する', () => {
  assert.match(ui('V2-warrior-U01'), /防御力を発動した巡とその後の5巡の間下げる/);
  assert.match(ui('V2-warrior-U01',1,{}), /防御力を3行動の間下げる/);
  assert.match(ui('V2-bard-A02'), /発動した巡とその後の4巡/);
});
test('全刷新ジョブ・全Lvの表示に内部用の係数・計算記号・欠落がなく、効果データを変更しない', () => {
  assert.equal(new Set(raw.map(s => s.id.split('-')[1])).size, 50);
  assert.ok(master.size >= 849);
  let levels = 0;
  for (const skill of master.values()) {
    for (let level=1; level<=1+skill.effect.levels.length; level++) {
      const current = resolved(skill.id, level), original = structuredClone(current);
      const copy = describeSkillForUI(data,current,level);
      assert.ok(copy.length > 0, skill.id);
      assert.doesNotMatch(copy,/係数|倍率|\d+(?:\.\d+)?倍|\b(?:STR|DEX|MAG|MND|DEF|RES|SPD|LUK)\b|[WHMB]×|\+\d|\d+pt|EX\s*100|undefined|NaN|試遊|説明はありません|状態状態異常/u,skill.id+' Lv'+level+' '+copy);
      assert.deepEqual(current, original, skill.id);
      assert.equal(describeSkillEffect(data,current),current.effect.description,skill.id);
      levels++;
    }
  }
  assert.ok(levels >= 3697);
});
test('旧世代の承認済み簡素説明は維持する', () => {
  const skill = {id:'warrior_A01',kind:'attack',effect:{m:1.25,description:'1.25倍の武器攻撃。'}};
  assert.equal(describeRefreshedSkill(data,skill,1),null);
  assert.equal(describeSkillForUI(data,skill),'敵1体に強力な武器攻撃。');
  assert.equal(describeSkillEffect(data,skill),'1.25倍の武器攻撃。');
});
