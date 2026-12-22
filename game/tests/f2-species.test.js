import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { attackProfile, createBattle, makeEnemy } from '../js/battle.js';
import { effectiveSkill, equipSkill } from '../js/growth.js';
import { masterDamageBonus } from '../js/job-combat.js';
import { skillDetails } from '../js/ui/skill-details.js';

const data = await loadLiveData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));
const byKey = key => data.skills.get('V2-' + key);

test('全18種族に2〜3技を用意し、各強化段階で対象種族と詳細表示が一致する', () => {
  const m = fresh().party[0];
  const attacks = new Set();
  const jobs = new Map([...data.monsterTypes.keys()].map(type => [type, []]));
  for (const s of data.skills.values()) {
    if (!s.f2Plan || s.isFinal || s.kind !== 'attack') continue;
    const raceRules = level => (effectiveSkill(data, m, s, {level}).effect.rules?.condition_damage ?? [])
      .filter(rule => rule.when === 'target_type');
    const rules = raceRules(1);
    if (!rules.length) continue;
    attacks.add(s.id);
    // 狩猟撃と退魔の光は従来通り、対象を変えず特効の倍率も伸びる。
    const scaled = ['V2-hunter-A08', 'V2-white_mage-A08'].includes(s.id);
    for (let level = 1; level <= 5; level++) {
      const expected = scaled ? [{...rules[0], rate:[.30,.33,.36,.39,.45][level-1]}] : rules;
      assert.deepEqual(raceRules(level), expected, s.id);
      const member = {...m, learned:[s.id], skillLevels:{[s.id]:level}};
      const {rows, description} = skillDetails(data, member, s);
      for (const {types, rate} of expected) for (const type of types) {
        const name = data.monsterTypes.get(type).name;
        assert.ok(description.includes(name), s.name);
        assert.ok(rows.some(r => r.label.includes(name) && r.value === '+' + Math.round(rate * 100) + '%'), s.name);
      }
    }
    for (const {types} of rules) for (const type of types) jobs.get(type).push(s.job);
  }
  assert.equal(attacks.size, 41);
  assert.equal(jobs.size, 18);
  for (const [type, list] of jobs) assert.ok([2, 3].includes(list.length), type);
  assert.deepEqual(jobs.get('dragon').sort(), ['black_mage','dragoon','gunner']);
});

test('雷角のザイグに対する特効の上限はパッシブだけに適用し、技の条件は別途判定する', () => {
  const g = fresh(), m = g.party[0];
  const b = createBattle(data, g, {enemies:[makeEnemy(data, 'map4_ridge_zaig')], seed:95});
  const passives = ['dragoon-P06','executioner-P07','archaeologist-P02'].map(byKey);
  Object.assign(m, {visitedJobs:passives.map(s => s.job), learned:passives.map(s => s.id),
    skillLevels:{}, loadout:{actions:[], passives:[], ultimate:[]}});
  const bonus = key => masterDamageBonus(data, g, b, 0, 0, key && effectiveSkill(data, m, byKey(key)));
  for (const [i, p] of passives.entries()) {
    equipSkill(data, m, p.id);
    m.skillLevels[p.id] = 5;
    assert.equal(bonus(), [.375,.75,.75][i]);
    assert.ok(skillDetails(data, m, p).rows.some(r => r.label.includes('合計上限') && r.value.includes('75%')));
  }
  assert.equal(bonus('dragoon-A05'), 1.05);
  assert.equal(bonus('gunner-A05'), .85);
  assert.equal(bonus('black_mage-A08'), .75 + .25);
  b.enemies[0].types = ['dragon'];
  assert.equal(bonus('gunner-A05'), .475);
  b.enemies[0].types = ['beast','bird'];
  assert.equal(bonus('gunner-A05'), 0);
  assert.equal(bonus('hunter-A08'), .30);
  b.enemies[0].lastOpportunityRound = b.round;
  assert.equal(bonus('dragoon-A08'), 0);
  b.enemies[0].lastOpportunityRound--;
  assert.equal(bonus('dragoon-A08'), .15);
});

test('属性変更7技は強化後も指定の属性で戦う', () => {
  const g = fresh(), m = g.party[0];
  const b = createBattle(data, g, {enemies:[makeEnemy(data, 'slime')], seed:21});
  const spells = {
    'ninja-A05':['water'], 'shrine_maiden-A08':['wind'], 'astrologer-A05':['ice'],
    'necromancer-A03':['dark','ice'], 'necromancer-A04':['dark','fire'], 'jester-A08':['dark','thunder']
  };
  for (let level = 1; level <= 5; level++) {
    const profile = key => attackProfile(data, m, b.allies[0], b.enemies[0], effectiveSkill(data, m, byKey(key), {level}));
    for (const [key, elements] of Object.entries(spells)) assert.deepEqual(profile(key).elements, elements, key);
    assert.equal(new Map(profile('warrior_monk-A09').elementShares).get('water'), .5);
  }
});
