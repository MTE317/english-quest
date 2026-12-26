import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { attackProfile, battleRewards, createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../js/battle.js';
import { makeGear, maxHp } from '../js/character.js';
import { effectiveSkill, equipSkill, learnBlock, learnSkill } from '../js/growth.js';
import { readCombatFormula } from '../js/combat-formula.js';
import { weaponHands } from '../js/dual-wield.js';
import { catalog } from '../js/f2-data.js';
import { design, equippedProficiency } from '../js/f2.js';
import { currentMonsterRole } from '../js/enemy-placement-role.js';

const data = await loadLiveData();
const fresh = () => createNewGame(data, defaultPartySpecs(data));

test('全50職の習得・強化APとスキル段階が一致する', () => {
  const skills = [...data.skills.values()].filter(s => s.id.startsWith('V2-'));
  assert.equal(new Set(skills.map(s => s.job)).size, 50);
  assert.equal(skills.length, 850);
  assert.equal(Object.keys(catalog).length, skills.length);
  for (const s of skills) {
    const plan = design(s);
    assert.ok(plan, s.id);
    assert.equal(s.apToLearn, plan.ap);
    assert.deepEqual(s.effect.levels.map(row => row.ap), plan.up, s.id);
    assert.equal(plan.mp.length, plan.up.length + 1, s.id);
    if (plan.power) assert.equal(plan.power.length, plan.mp.length, s.id);
  }
  const monk = data.skills.get('V2-monk-A07');
  assert.equal(effectiveSkill(data, fresh().party[0], monk).effect.m, 1.10);
});

test('★1〜7のAPは混成戦の最高区分で1回だけ付与し、戦闘不能者は対象外', () => {
  const game = fresh();
  game.party[0].hp = 0;
  for (let rank = 1; rank <= 7; rank++) {
    const dungeonId = data.worldRoutes.nodes.find(node => node.rank === rank && data.dungeons.has(node.id)).id;
    const enemy = role => {
      const id = data.worldRoutes.nodes.flatMap(n=>n.habitat).find(({id})=>currentMonsterRole(data,id)===role)?.id;
      assert(id, role);
      return makeEnemy(data,id);
    };
    for (const [role,ap] of Object.entries({normal:12,strong:18,midboss:24,boss:36,bounty:36})) {
      const enemies = [enemy('normal'), enemy(role), enemy(role)];
      const b = createBattle(data, game, {enemies, seed:9});
      assert.deepEqual(battleRewards(data, game, b, {dungeonId}).ap, [0,ap,ap,ap,ap,ap], dungeonId+' '+role);
    }
  }
});

test('雷武器の通常攻撃・物理固定・魔法属性武器技・純魔法と同属性の重複', () => {
  const game = fresh(), m = game.party[0];
  const b = createBattle(data, game, {enemies:[makeEnemy(data,'slime')], seed:23});
  const shares = id => {
    const skill = id && effectiveSkill(data,m,data.skills.get(id));
    const p = attackProfile(data,m,b.allies[0],b.enemies[0],skill,false,undefined,readCombatFormula(b));
    return Object.fromEntries(p.elementShares ?? p.elements.map(k => [k,1/p.elements.length]));
  };
  const handsSeen = new Set();
  for (const id of ['craft_hammer_s6','craft_whip_s4','w2_dagger_spark','w2_bow_thunder']) {
    const hands = weaponHands(data,data.equipment.get(id),m.equipmentRulesGeneration);
    handsSeen.add(hands);
    const extra = hands === 2 ? .12 : .08;
    m.equip.weapon = makeGear(game,id,{affixes:{'ELEMENT:dark':1}});
    assert.equal(shares(null).dark, extra);
    assert.equal(shares(null).thunder,.5);
    assert.deepEqual(shares('V2-hunter-A03'), {pierce:.8,thunder:.2,dark:extra});
    assert.equal(shares('V2-gunner-A03').thunder,.75);
    assert.deepEqual(shares('V2-black_mage-A02'),{ice:1});
    m.equip.weapon = makeGear(game,id,{affixes:{'ELEMENT:thunder':1}});
    assert.equal(shares('V2-gunner-A03').thunder,.75+extra);
  }
  assert.deepEqual(handsSeen,new Set([1,2]));
});

test('得意武器以外でも発動でき、威力は90%になる', () => {
  const game = fresh(), m = game.party[0], skill = data.skills.get('V2-hunter-A03');
  for (const [id,rate] of [['w2_bow_thunder',1],['w2_dagger_spark',.9]]) {
    m.equip.weapon = makeGear(game,id);
    assert.equal(equippedProficiency(data,m,skill),rate);
  }
});

function shot(suffix,seed,link) {
  const game = fresh(), m = game.party[0], id = 'V2-hunter-'+suffix;
  Object.assign(m,{job:'hunter',lv:70,mp:800,learned:[id],loadout:{actions:[],passives:[],ultimate:[]}});
  m.equip.weapon = makeGear(game,'bow_t1');
  equipSkill(data,m,id);
  m.hp = maxHp(data,m);
  const target = {...makeEnemy(data,'slime'), hp:30000, maxHp:30000, evasion:0};
  const b = createBattle(data,game,{enemies:[target],seed});
  b.queue = [{side:'ally',i:0}];
  nextTurn(data,game,b);
  if (link) b.enemies[0].f2Arrow = {until:b.round+1,all:link==='sleep'};
  setPending(b,{type:'skill',skillId:id,target:0},{answerIndex:0});
  const result = resolvePending(data,game,b,true);
  assert.ok(!result.blocked);
  return b.enemies[0];
}

test('足止めの矢と眠り矢は付与に成功した時だけ印を付け、次の刺突に一度だけ適用する', () => {
  for (const [suffix,status] of [['A03','bind'],['A04','sleep']]) {
    const outcomes = new Set();
    for (let seed=1; seed<=20; seed++) {
      const enemy = shot(suffix,seed*491);
      assert.equal(Boolean(enemy.f2Arrow), Boolean(enemy.statuses[status]));
      if (enemy.f2Arrow) assert.equal(enemy.f2Arrow.all, status==='sleep');
      outcomes.add(Boolean(enemy.f2Arrow));
    }
    assert.equal(outcomes.size,2);
    const base = 30000-shot('A01',1221).hp;
    const boosted = shot('A01',1221,status);
    assert.ok(base>0 && Math.abs(30000-boosted.hp-base*1.3)<2);
    assert.ok(!boosted.f2Arrow);
  }
});

test('全50職の奥義は修練条件を満たした後に300APで習得する', () => {
  const skills = [...data.skills.values()];
  const ultimates = skills.filter(s => s.isFinal);
  assert.equal(ultimates.length, 50);
  assert.equal(data.skillRefresh.ultimate.minimumAp, 80);
  assert.equal(data.skillRefresh.ultimate.minimumSkills, 3);
  assert.equal(new Set(ultimates.map(s => s.job)).size, 50);
  for (const skill of ultimates) {
    const member = { ...fresh().party[0], job: skill.job, ap: 300 };
    assert.ok(learnBlock(data, member, skill), skill.id);
    member.learned = skills.filter(s => s.job === skill.job && !s.isFinal).map(s => s.id);
    member.ap = 299;
    assert.throws(() => learnSkill(data, member, skill.id), /299 \/ 300/);
    assert.equal(member.ap, 299);
    member.ap = 300;
    learnSkill(data, member, skill.id);
    assert.equal(member.ap, 0);
    assert.ok(member.learned.includes(skill.id));
  }
});
