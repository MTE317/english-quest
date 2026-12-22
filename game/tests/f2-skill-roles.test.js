import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { createBattle, makeEnemy, nextTurn, setPending, resolvePending, skillMp } from '../js/battle.js';
import { effectiveSkill, equipSkill } from '../js/growth.js';
import { maxHp } from '../js/character.js';
import { skillDetails } from '../js/ui/skill-details.js';
import { applyGardenSkill } from '../js/garden-skill-refresh.js';

const d = await loadLiveData();
const skill = name => [...d.skills.values()].find(s => s.f2Plan && s.name === name);
function setup(...names) {
  const g = createNewGame(d, defaultPartySpecs(d)), m = g.party[0];
  const skills = names.map(skill);
  Object.assign(m, {lv:70, mp:999, job:skills[0].job, visitedJobs:skills.map(s=>s.job),
    learned:skills.map(s=>s.id), loadout:{actions:[],passives:[],ultimate:[]},
    skillLevels:Object.fromEntries(skills.map(s=>[s.id, 1 + s.effect.levels.length]))});
  for (const s of skills) equipSkill(d,m,s.id);
  m.hp = maxHp(d,m);
  const enemy = {...makeEnemy(d,'slime'), hp:50000, maxHp:50000, evasion:0};
  const b = createBattle(d,g,{enemies:[enemy],seed:1221}), a = b.allies[0];
  const cost = name => skillMp(d,m,skill(name),{battle:b,actor:0});
  function cast(name, extra={}) {
    b.queue = [{side:'ally',i:0}];
    nextTurn(d,g,b);
    const mp = m.mp, estimate = cost(name);
    setPending(b,{type:'skill', skillId:skill(name).id, target:0,...extra},{answerIndex:0});
    const result = resolvePending(d,g,b,true);
    assert.ok(!result.blocked,result.blocked);
    assert.equal(mp-m.mp,estimate,name);
    return estimate;
  }
  return {g,m,b,a,cast,cost};
}

test('省力の指揮は初回の指揮だけに加算し、他の行動やMP表示で消費しない',()=>{
  const {cast,cost} = setup('全軍鼓舞','省力の指揮','氷槍');
  const first = cost('全軍鼓舞');
  cast('氷槍');
  assert.equal(cost('全軍鼓舞'),first);
  assert.equal(cast('全軍鼓舞'),first);
  assert.ok(cost('全軍鼓舞')>first);
  const stacked = setup('全軍鼓舞','省力の指揮','祈りの節度');
  assert.equal(stacked.cast('全軍鼓舞'),stacked.cost('全軍鼓舞'));
});

test('祈りの息は2行動以内の武器技に1回だけ効き、魔法には消費されない',()=>{
  const {m,cast,cost} = setup('祈りの息','光槍','氷槍');
  const full = cost('光槍'), ice = cost('氷槍');
  m.hp = 10;
  cast('祈りの息');
  assert.equal(cast('氷槍'),ice);
  assert.ok(cast('光槍')<full);
  assert.equal(cost('光槍'),full);
  m.hp = 10;
  cast('祈りの息');
  cast('氷槍');
  cast('氷槍');
  assert.equal(cost('光槍'),full);
});

test('防護幕は人形を一度だけ修復し、全員に障壁を張る',()=>{
  for (const hp of [10,96]) {
    const {b,a,cast} = setup('防護幕');
    a.puppet={hp,maxHp:100,remaining:4,stagecraft:true,stance:'guard'};
    cast('防護幕');
    assert.equal(a.puppet.hp,Math.min(100,hp+15));
    assert.ok(b.allies.every(x=>x.masterEffects[skill('防護幕').id].shield>0));
  }
});

test('属性結界は指定属性限定で守護の光より厚い',()=>{
  function barrier(n){
    const {a,cast,m} = setup('属性結界','守護の光');
    cast(n,n==='属性結界'?{element:'ice'}:{});
    return {effect:a.masterEffects[skill(n).id], cap:Math.floor(maxHp(d,m)*.5)};
  }
  const {effect:scoped,cap} = barrier('属性結界'), {effect:normal} = barrier('守護の光');
  assert.equal(scoped.shieldScope.element,'ice');
  assert.ok(scoped.shield > normal.shield);
  assert.equal(scoped.shield,cap);
  assert.equal(effectiveSkill(d,setup('属性結界').m,skill('属性結界')).effect.rules.support_refresh.barrier.m,1.72125);
});

test('根の恵みは種まきの初回の実回復だけ成長を加速し、上限を超えない',()=>{
  const {cast,a,m} = setup('種まき','根の恵み','氷槍');
  cast('種まき');
  const seed = a.masterEffects[skill('種まき').id].regen.seed;
  cast('氷槍');
  assert.equal(seed.count,0);
  m.hp=1;
  cast('氷槍');
  assert.equal(seed.count,2);
  m.hp=1;
  cast('氷槍');
  assert.equal(seed.count,seed.max);
});

test('複合の定理は新属性を合成した時だけ、傾倒は固定複合にも発動する',()=>{
  function dmg(name,history,...passives) {
    const {b,a,cast} = setup(name,...passives);
    a.sovereignLastMagic=history;
    cast(name,name==='複合詠唱'?{element:'ice'}:{});
    return 50000-b.enemies[0].hp;
  }
  for (const [n,history] of [['混合反応',['wind']],['冥火',[]],['複合詠唱',['fire','ice']]]) {
    const plain=dmg(n,history);
    assert.ok(plain>0);
    assert.equal(dmg(n,history,'複合の定理'),plain);
    assert.ok(dmg(n,history,'複合術への傾倒')>plain*1.49);
  }
  const five=['fire','wind','earth','water','thunder'];
  assert.equal(dmg('複合詠唱',five,'複合術への傾倒'),dmg('複合詠唱',five));
  const plain=dmg('複合詠唱',['fire']);
  assert.ok(dmg('複合詠唱',['fire'],'複合の定理')>plain*1.36);
  assert.ok(dmg('氷槍',[],'複合術への傾倒')<dmg('氷槍',[])*.71);
});

test('禁忌の呪法は自分の呪印が有効なときだけ基本85%',()=>{
  const {b,g,m}=setup('禁忌の呪法'), s=effectiveSkill(d,m,skill('禁忌の呪法'));
  for(const [owner,remaining,rate] of [[0,1,.85],[0,0,.5],[1,1,.5]]){
    b.enemies[0].gardenMarks={[owner]:{remaining}};
    let actual;
    applyGardenSkill(g,b,0,s,0,{},1,{passives:[],eligible:()=>true,enemyEligible:()=>true,
      status:(target,id,p)=>{actual=p;}});
    assert.equal(actual,rate);
  }
});

test('先陣の号令、配送、盾割りと治療・修復の適用対象を詳細に反映する',()=>{
  const {m,a,cast}=setup('先陣の号令');
  cast('先陣の号令');
  assert.equal(a.masterEffects[skill('先陣の号令').id].weaponDamage,.45);
  assert.equal(skill('無駄のない配送').cost,1);
  for(const [n,re] of [['盾割り',/打撃/],['祓いの心得',/水祓.*清めの舞.*命の祓い/],
    ['清めの心得',/解毒処方.*対象外/],['整備の心得',/人形修復.*仮面の補修/],
    ['熟練整備',/現地整備.*整備打撃/],['無駄のない配送',/魔力の手配.*魔力の融通.*一斉補給/]]){
    const {description,extra}=skillDetails(d,m,skill(n));
    assert.match([description,...extra].join(' '),re);
  }
});

test('治療後の回復は説明した経路だけで発動する',()=>{
  for (const [spell,trigger] of [['水祓','祓いの心得'],['清めの舞','祓いの心得'],['清めの光','清めの心得']]) {
    for (const p of ['祓いの心得','清めの心得']) {
      const {a,m,cast}=setup(spell,p);
      m.hp=10;
      a.statuses.blind={id:'blind',turns:3};
      cast(spell);
      assert.ok(!a.statuses.blind);
      assert.equal(m.hp>10,p===trigger,spell+' / '+p);
    }
  }
});
