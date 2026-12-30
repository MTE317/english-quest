import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { attackProfile, battleRewards, createBattle, makeEnemy, nextTurn, resolvePending, setPending } from '../js/battle.js';
import { makeGear, maxHp } from '../js/character.js';
import { effectiveSkill, equipSkill, learnBlock, learnSkill, skillMaxLevel, upgradeSkill, upgradeSkillBlock, normalizeSkillLevels } from '../js/growth.js';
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
  assert.equal(skills.length, 895);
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

test('足止めの矢は連携印を付けず、眠り矢だけ成功時に一度の印を付ける', () => {
  const outcomes = new Set();
  for (let seed=1; seed<=20; seed++) {
    const bound = shot('A03',seed*491);
    assert.equal(bound.f2Arrow,undefined);
    const asleep = shot('A04',seed*491);
    assert.equal(Boolean(asleep.f2Arrow),Boolean(asleep.statuses.sleep));
    if(asleep.f2Arrow)assert.equal(asleep.f2Arrow.all,true);
    outcomes.add(Boolean(asleep.f2Arrow));
  }
  assert.equal(outcomes.size,2);
  const base = 30000-shot('A01',1221).hp;
  assert.ok(base>0);
  assert.equal(30000-shot('A01',1221,'bind').hp,base);
  const boosted=shot('A01',1221,'sleep');
  assert.ok(Math.abs(30000-boosted.hp-base*1.3)<2);
  assert.ok(!boosted.f2Arrow);
});

test('全50職の奥義は修練条件を満たした後に150APで習得する', () => {
  const skills = [...data.skills.values()];
  const ultimates = skills.filter(s => s.isFinal);
  assert.equal(ultimates.length, 50);
  assert.equal(data.skillRefresh.ultimate.minimumAp, 80);
  assert.equal(data.skillRefresh.ultimate.minimumSkills, 3);
  assert.equal(new Set(ultimates.map(s => s.job)).size, 50);
  for (const skill of ultimates) {
    const member = { ...fresh().party[0], job: skill.job, ap: 150 };
    assert.ok(learnBlock(data, member, skill), skill.id);
    member.learned = skills.filter(s => s.job === skill.job && !s.isFinal).map(s => s.id);
    member.ap = 149;
    assert.throws(() => learnSkill(data, member, skill.id), /149 \/ 150/);
    assert.equal(member.ap, 149);
    member.ap = 150;
    learnSkill(data, member, skill.id);
    assert.equal(member.ap, 0);
    assert.ok(member.learned.includes(skill.id));
  }
});

const mpReductionPassives = [
  'V2-warrior-P01',
  'V2-monk-P04',
  'V2-white_mage-P05',
  'V2-dancer-P05',
  'V2-warrior_monk-P04',
  'V2-dragoon-P04',
  'V2-onmyoji-P04',
  'V2-summoner-P03',
  'V2-apothecary-P04',
  'V2-gunner-P03',
  'V2-strategist-P04',
  'V2-spellblade-P04',
  'V2-merchant-P03',
  'V2-merchant-P04',
  'V2-machinist-P03',
];
const cheapFirstStage = [
  'V2-white_mage-A03',
  'V2-white_mage-A11',
  'V2-shrine_maiden-A06',
  'V2-ninja-A01',
  'V2-apothecary-A03',
];

test('B案改良版：全895技能の習得価格分布・強化段階・例外価格と総AP', () => {
  const skills = [...data.skills.values()];
  assert.equal(skills.length,895);
  const priceCounts={}, levelCounts={};
  let sum=0;
  for(const s of skills) {
    const max=skillMaxLevel(s), ap=s.effect.levels.map(row=>row.ap);
    priceCounts[s.apToLearn]=(priceCounts[s.apToLearn]??0)+1;
    levelCounts[max]=(levelCounts[max]??0)+1;
    const expected=mpReductionPassives.includes(s.id)?[20,40]
      : cheapFirstStage.includes(s.id)?[20,60]
      : ({1:[],2:[40],3:[40,60],5:[20,30,40,60]})[max];
    assert.deepEqual(ap,expected,s.id);
    if(s.isFinal) assert.equal(s.apToLearn,150,s.id);
    else assert.notEqual(s.apToLearn,150,s.id);
    sum+=s.apToLearn+ap.reduce((a,b)=>a+b,0);
  }
  assert.deepEqual(priceCounts,{10:100,20:150,30:24,50:386,70:137,80:32,100:16,150:50});
  assert.deepEqual(levelCounts,{1:139,2:1,3:42,5:713});
  assert.equal(sum,155760);
});

test('22技能の効果・AP支出・MAX判定と旧Lvの正規化',()=>{
  const ids=[...mpReductionPassives,...cheapFirstStage,'V2-cook-P06','V2-merchant-P05'];
  assert.equal(new Set(ids).size,22);
  for(const id of ids) {
    const s=data.skills.get(id), m=fresh().party[0];
    const max=id==='V2-merchant-P05'?1:3;
    assert.equal(skillMaxLevel(s),max,id);
    const cost=s.apToLearn+s.effect.levels.reduce((n,l)=>n+l.ap,0);
    Object.assign(m,{job:s.job,visitedJobs:[s.job],learned:[],skillLevels:{},loadout:{actions:[],passives:[],ultimate:[]},ap:cost});
    learnSkill(data,m,id);
    const active=[];
    for(let level=1;level<=max;level++){
      active.push(effectiveSkill(data,m,s));
      if(level<max) {
        const fee=s.effect.levels[level-1].ap;
        const balance=m.ap;
        m.ap=fee-1;
        assert.throws(()=>upgradeSkill(data,m,id),/AP/);
        assert.equal(m.ap,fee-1);
        m.ap=balance;
        upgradeSkill(data,m,id);
        assert.equal(m.ap,balance-fee);
      }
    }
    assert.equal(m.ap,0,id);
    assert.match(upgradeSkillBlock(data,m,s),/これ以上/);
    if(mpReductionPassives.includes(id)){
      const expected=['V2-warrior-P01','V2-white_mage-P05'].includes(id)?[.15,.19,.25]:[.20,.22,.25];
      assert.deepEqual(active.map(a=>a.effect.rules.mp_save?.[0]?.rate??a.effect.rules.horizon_low_mp_save),expected,id);
      if(id==='V2-strategist-P04')assert.ok(active.every(a=>a.effect.rules.firstOrderSave===.15));
    }
    if(cheapFirstStage.includes(id)) {
      assert.deepEqual(active.map(a=>a.mp),[s.mp,s.mp-1,s.mp-1],id);
      const count=a=>a.effect.rules.cure_limit??a.effect.rules.support_refresh?.count??a.effect.rules.clones?.count??a.effect.rules.arcana_cure?.limit;
      assert.deepEqual(active.map(count),[1,1,2],id);
    }
    if(id==='V2-cook-P06') {
      assert.deepEqual(active.map(a=>a.effect.rules.garden_passive.mealTurns),[2,2,3]);
      assert.deepEqual(active.map(a=>a.effect.rules.garden_passive.openingSpeed),[-.30,-.24,-.21]);
    }
    if(id==='V2-merchant-P05')assert.equal(active[0].effect.rules.horizon_party_mp_save,.05);
    // 再設計以前のLv5保存値は上限に収め、習得・装着・残APは維持。
    m.ap=17;
    m.skillLevels[id]=5;
    m.loadout[s.kind==='passive'?'passives':'actions']=[id];
    const loadout=structuredClone(m.loadout);
    normalizeSkillLevels(data,m);
    assert.deepEqual(m.learned,[id]);
    assert.deepEqual(m.loadout,loadout);
    assert.equal(m.ap,17);
    assert.equal(m.skillLevels[id],max===1?undefined:3,id);
  }
});
