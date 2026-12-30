import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear, maxHp, maxMp } from '../js/character.js';
import { effectiveSkill, skillMaxLevel } from '../js/growth.js';
import { createBattle, makeEnemy, actionOptions, setPending, resolvePending, skillMp } from '../js/battle.js';
import { autoRecover, recoverySkills } from '../js/auto-recovery.js';
import { skillCuresPetrify, currentPureCure, skillCureStatuses } from '../js/skill-cure-targets.js';

const data = await loadLiveData();
const fresh = () => {
  const game = createNewGame(data, defaultPartySpecs(data));
  for (const m of game.party) {
    m.learned = []; m.skillLevels = {}; m.loadout = {actions:[], passives:[], ultimate:[]};
    m.hp = maxHp(data,m); m.mp = maxMp(data,m);
  }
  game.items = {};
  return game;
};
function teach(game, index, id, level = 1) {
  const s = data.skills.get(id), m = game.party[index];
  m.job = s.job; m.lv = 100; m.visitedJobs = [s.job];
  m.learned.push(id); m.skillLevels[id] = level;
  m.loadout[s.isFinal ? 'ultimate' : s.kind === 'passive' ? 'passives' : 'actions'].push(id);
  m.hp = maxHp(data,m); m.mp = maxMp(data,m); m.ultimateGauge = 100;
  return m;
}
function afflicted(game, index, id) {
  game.party[index].persist = [id]; game.party[index].persistState = {[id]: {turns:99}};
}
function battle(game) {
  const b = createBattle(data, game, { enemies:[{...makeEnemy(data,'slime'), hp:999999, maxHp:999999, evasion:0}], seed:23 });
  b.turn = {side:'ally', i:0, bleedProcessed:true};
  return b;
}
function cast(game,b,id,target=null,correct=true) {
  b.turn = {side:'ally', i:0, bleedProcessed:true};
  setPending(b, {type:'skill', skillId:id, target}, {answerIndex:0});
  return resolvePending(data,game,b,correct);
}
const entry = (game,b,id) => {
  const opts = actionOptions(data,game,b,0);
  return [...opts.skills,...opts.ultimates].find(e=>e.skill.id === id);
};

test('全★の魔法用武器で通常攻撃時のMP追加回復を武器種から判定する（通常・調合・固有）', () => {
  const id='V2-sage-P07', rate=effectiveSkill(data,fresh().party[0],data.skills.get(id),{level:5}).effect.rules.sovereign_passive.magicWeaponMp;
  const magic = [...data.equipment.values()].filter(e=>data.weaponTypes.get(e.kind)?.attackStat==='mag' && e.slot==='weapon');
  assert.ok(magic.length>=222);
  assert.deepEqual(new Set(magic.map(e=>e.star)), new Set(Array.from({length:12},(_,i)=>i+1)));
  assert.ok(magic.some(e=>e.id==='staff_t1') && magic.some(e=>e.id==='cr1_staff') && magic.some(e=>e.id==='craft_staff_s6'));
  function attack(def, enabled, correct=true, shield=false) {
    const game=fresh(), m=teach(game,0,id,5);
    if (!enabled) m.loadout.passives=[];
    m.equip.weapon=makeGear(game,def.id);
    const initial=10; m.mp=initial;
    const b=battle(game);
    if(shield)b.enemies[0].buffs.barrier=[999999,2];
    setPending(b,{type:'attack',target:0},{answerIndex:0});
    resolvePending(data,game,b,correct);
    return {delta:m.mp-initial, expected:Math.floor(maxMp(data,m)*rate), damage:999999-b.enemies[0].hp};
  }
  for(const def of magic){
    const before=attack(def,false), after=attack(def,true);
    assert.ok(after.damage>0,def.id);
    assert.equal(after.damage,before.damage,def.id);
    assert.equal(after.delta-before.delta,after.expected,def.id);
  }
  for(const def of [...data.equipment.values()].filter(e=>e.slot==='weapon'&&e.star===1&&data.weaponTypes.get(e.kind)?.attackStat==='phys')){
    assert.equal(attack(def,true).delta,attack(def,false).delta,def.id);
  }
  const crafted=data.equipment.get('cr1_staff');
  assert.equal(attack(crafted,true,false).delta,attack(crafted,false,false).delta);
  assert.equal(attack(crafted,true,true,true).delta,attack(crafted,false,true,true).delta);
});

for(const id of ['V2-saint-A04','V2-white_mage-A13']) {
  test(id+' は戦闘・おまかせ回復で石化を解除し、消費MP・対象判定も一致する',()=>{
    const game=fresh(), m=teach(game,0,id);
    afflicted(game,1,'petrify');
    const b=battle(game), e=entry(game,b,id);
    assert.equal(e.reason,''); assert.equal(e.allyTargetReasons[1],'');
    assert.notEqual(e.allyTargetReasons[2],'');
    const before=m.mp, cost=skillMp(data,m,data.skills.get(id),{battle:b,actor:0});
    assert.equal(cast(game,b,id,1).blocked,undefined);
    assert.equal(b.allies[1].statuses.petrify,undefined);
    assert.ok(!game.party[1].persist.includes('petrify'));
    assert.equal(m.mp,before-cost);
    assert.ok(entry(game,b,id).reason);
    const leftover=m.mp;
    assert.ok(cast(game,b,id,1).blocked);
    assert.equal(m.mp,leftover);
    assert.equal(b.turn.i,0);

    const field=fresh(), healer=teach(field,0,id);
    afflicted(field,1,'petrify');
    const mp=healer.mp;
    assert.ok(recoverySkills(data,field).some(e=>e.skill.id===id&&e.effects.cure));
    const report=autoRecover(data,field,{useItems:false});
    assert.equal(report.steps.filter(s=>s.phase==='cure').length,1);
    assert.deepEqual(field.party[1].persist,[]);
    assert.equal(field.party[1].persistState,undefined);
    assert.equal(healer.mp,mp-skillMp(data,healer,data.skills.get(id)));
    assert.deepEqual(field.items,{});
    assert.equal(autoRecover(data,field,{useItems:false}).steps.length,0);
  });
}

test('石化専用以外の通常治療・回復は石化に使えないが、対応した異常は引き続き治療できる',()=>{
  const id='V2-white_mage-A03', game=fresh(), m=teach(game,0,id);
  afflicted(game,1,'petrify');
  afflicted(game,2,'poison');
  const b=battle(game);
  assert.ok(entry(game,b,id).allyTargetReasons[1]);
  assert.equal(entry(game,b,id).allyTargetReasons[2],'');
  const before=m.mp;
  assert.ok(cast(game,b,id,1).blocked); assert.equal(m.mp,before);
  assert.equal(cast(game,b,id,2).blocked,undefined);
  assert.ok(b.allies[1].statuses.petrify);
  assert.ok(!b.allies[2].statuses.poison);
  const report=autoRecover(data,game,{useItems:false});
  assert.equal(report.steps.length,0);
  assert.deepEqual(game.party[1].persist,['petrify']);
});

test('現行の治療専用技能は対象の有無をメニューと発動で共有し、別効果を持つ技能は維持する',()=>{
  for(const s of data.skills.values()){
    const game=fresh(), m=teach(game,0,s.id);
    const skill=effectiveSkill(data,m,s);
    if(!currentPureCure(skill))continue;
    const b=battle(game), target=s.effect.tgt==='self'?0:s.kind==='cure_all'?null:1;
    const before=m.mp;
    assert.ok(entry(game,b,s.id).reason,s.id);
    assert.ok(cast(game,b,s.id,target).blocked,s.id);
    assert.equal(m.mp,before,s.id);
    const status=skillCureStatuses(data,skill)[0].id;
    const member=target??1;
    b.allies[member].statuses[status]={turns:99};
    if(s.id==='V2-shrine_maiden-A90')b.queue.push({side:'ally',i:member});
    assert.equal(entry(game,b,s.id).reason,'',s.id);
    if(s.id==='V2-shrine_maiden-A90'){
      setPending(b,{type:'skill',skillId:s.id,target,cure:status},{answerIndex:0});
      assert.equal(resolvePending(data,game,b,true)?.blocked,undefined,s.id);
    }else assert.equal(cast(game,b,s.id,target).blocked,undefined,s.id);
    assert.ok(!b.allies[member].statuses[status],s.id);
  }
  // 気合いの一喝は治療対象がなくても状態異常耐性を得られる。
  const monk=fresh(), id='V2-monk-A08';teach(monk,0,id);
  const b=battle(monk);
  assert.equal(entry(monk,b,id).reason,'');
  assert.equal(cast(monk,b,id,0).blocked,undefined);
  assert.ok(Object.values(b.allies[0].masterEffects).some(x=>x.statusResist?.statuses.includes('fear')));
  // 全体の治療＋予防を行う奥義にも独立した用途がある。
  const shrine=fresh(), ult='V2-shrine_maiden-U01';teach(shrine,0,ult);
  afflicted(shrine,1,'petrify');
  const ub=battle(shrine);
  assert.equal(entry(shrine,ub,ult).reason,'');
  assert.equal(cast(shrine,ub,ult).blocked,undefined);
  assert.ok(!ub.allies[1].statuses.petrify);
  assert.equal(skillCuresPetrify(data,effectiveSkill(data,shrine.party[0],data.skills.get(ult))),true);
});
