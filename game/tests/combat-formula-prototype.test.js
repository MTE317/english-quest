import test from 'node:test';
import assert from 'node:assert/strict';
import { attackReference, affinityAverage, defenseFactor, normalizeAttackElements, readCombatFormula, splitAffinityLabel, splitDamage, weaponSkillElements } from '../js/combat-formula.js';
import { attackProfile, battleStats, collectBattleHits, createBattle, makeEnemy, nextTurn, resolvePending, setPending, skillAffinityTargets } from '../js/battle.js';
import { commonWeaponSupport, makeGear, maxHp, maxMp } from '../js/character.js';
import { learnMonsterElements } from '../js/monster-knowledge.js';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { defaultPartySpecs } from '../js/game-state.js';
import { equippedGame } from './combat-fixtures.js';

const live = await loadLiveData();
const mode = (equipmentElements = 'A', extra) => ({mode:'split', equipmentElements, ...extra});
function scene(job = 'warrior') {
  const data = {...live, balance: structuredClone(live.balance)};
  data.balance.battle_formulas.crit_cap = 0;
  data.balance.battle_formulas.ally_rand = [1, 1];
  data.balance.battle_formulas.enemy_rand = [1, 1];
  const specs = defaultPartySpecs(data); specs[0].job = job;
  const game = equippedGame(data, specs);
  for(const m of game.party) { m.lv = 20; m.hp = maxHp(data,m); m.mp = maxMp(data,m); }
  const enemy = Object.assign(makeEnemy(data,'goblin',{lv:3}),{
    hp:99999,maxHp:99999,evasion:0,def:200,res:50,weak:[],strongWeak:['thunder'],resist:[],immune:['fire'],
    magicRate:0,skillProfile:null,sureHit:true,str:150,attackElement:'slash|thunder',
  });
  const b = createBattle(data,game,{enemies:[enemy],seed:5});
  return {data,game,b,member:game.party[0],enemy:b.enemies[0]};
}
function hit({data,game,b}, action) {
  b.round=1; b.turn={side:'ally',i:0,bleedProcessed:true}; b.queue=[];
  setPending(b,action,{wordId:'sample'});
  return collectBattleHits(b,()=>resolvePending(data,game,b,true));
}

test('均等配分・別々の防御・重複除去・無属性と境界値',()=>{
  assert.deepEqual(normalizeAttackElements(['none','slash','slash','thunder']),['slash','thunder']);
  assert.deepEqual(normalizeAttackElements(['none','none']),['none']);
  const rate = e => ({slash:1,thunder:2,fire:0})[e];
  const ids = ['slash','thunder','none','slash'];
  assert.equal(affinityAverage(ids,rate),1.5);
  assert.equal(affinityAverage(['slash','fire'],rate),0.5);
  assert.ok(Math.abs(splitDamage(300,ids,(e,p)=>rate(e)*defenseFactor(p?200:50))-250)<1e-9);
  assert.deepEqual([2,1.5,1.499,0.501,0.5,0.01,0].map(splitAffinityLabel),['strongWeak','weak','normal','normal','resist','resist','immune']);
  assert.deepEqual(['A','B','C'].map(m=>weaponSkillElements(m,['fire'],['thunder'],['slash'])),[['fire'],['fire','thunder'],['fire','thunder','slash']]);
});

test('能力依存は100%を検査し、防御系に武器補助を足さない',()=>{
  const s = {str:90,mag:50,def:110,weaponAbility:80};
  const extra = {weapon:60,common:40,spell:20};
  assert.equal(attackReference({weights:{str:1}},s,extra),120);
  assert.equal(attackReference({weights:{def:1}},s,extra),110);
  assert.equal(attackReference({weights:{weaponAbility:.5,mag:.5},equipment:['weapon',1]},s,extra),125);
  assert.throws(()=>attackReference({weights:{str:1,mag:.35}},s,extra));
  assert.throws(()=>attackReference({weights:{str:NaN}},s,extra));
  assert.equal(readCombatFormula({combatFormula:{mode:'split',equipmentElements:'unapproved'}}),null);
});

test('通常攻撃の2属性は判定を増やさず、既知属性だけの時は予告を出さない',()=>{
  const c=scene();
  c.b.combatFormula=mode();
  c.b.allies[0].imbue='thunder';
  assert.deepEqual(attackProfile(c.data,c.member,c.b.allies[0],c.enemy,null,false,undefined,mode()).elements,['slash','thunder']);
  learnMonsterElements(c.game,c.enemy,['thunder']);
  const action={type:'attack',target:0};
  assert.equal(skillAffinityTargets(c.data,c.game,c.b,0,action,[0]).size,0);
  learnMonsterElements(c.game,c.enemy,['slash']);
  assert.equal(skillAffinityTargets(c.data,c.game,c.b,0,action,[0]).get(0),'weak');
  const hits=hit(c,action);
  assert.equal(hits.length,1);
  assert.equal(hits[0].effectiveness,'weak');
  assert.equal(hits[0].damage,99999-c.enemy.hp);
  assert.match(c.b.log.join(' '),/弱点！/);
});

test('無効はダメージ発生なし、図鑑には実際に当てた属性を記録する',()=>{
  const c=scene('black_mage');
  c.b.combatFormula=mode();
  const id='black_mage_A01';
  c.member.learned.push(id);c.member.loadout.actions.push(id);
  const action={type:'skill',skillId:id,target:0};
  const hits=hit(c,action);
  assert.equal(c.enemy.hp,99999);
  assert.equal(hits.length,1);
  assert.equal(hits[0].effectiveness,'immune');
  assert.equal(hits[0].damage,0);
  assert.equal(skillAffinityTargets(c.data,c.game,c.b,0,action,[0]).get(0),'immune');
});

test('共通装備補助は素手/低適性を排除し、適格品では強化で伸びる',()=>{
  const {data,game,member}=scene('monk');
  const fist=makeGear(game,'fist_t1'), gun=makeGear(game,'gun_t1');
  assert.equal(commonWeaponSupport(data,member,null),0);
  assert.equal(commonWeaponSupport(data,member,gun),0);
  const base=commonWeaponSupport(data,member,fist);
  assert.ok(base>0);
  assert.ok(commonWeaponSupport(data,member,{...fist,enh:5})>base);
});

test('敵攻撃の別スイッチは実際の敵行動の防御計算だけを切り替える',()=>{
  const run = enabled=>{
    const c=scene('knight');
    c.enemy.str=35;
    for(const m of c.game.party.slice(1)) m.hp=0;
    c.b.combatFormula=mode('A',{enemySplit:enabled});
    c.b.round=1;c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
    const st=battleStats(c.data,c.game,c.b,0), hp=c.member.hp;
    const hits=collectBattleHits(c.b,()=>nextTurn(c.data,c.game,c.b));
    const actual=hp-c.member.hp;
    const calc=35*1.62*(enabled?(defenseFactor(st.def)+defenseFactor(st.res))/2:defenseFactor(st.def));
    assert.ok(Math.abs(actual-calc)<=1,`${actual} vs ${calc}`);
    assert.equal(hits.filter(d=>d.target.side==='ally'&&d.damage>0).length,1);
    return actual;
  };
  assert.notEqual(run(false),run(true));
});

test('合成B/Cは実際の固定技だけに武器属性を借りる。適応技は選択した属性を優先',()=>{
  const c=scene('spellblade');
  const m=c.member;
  m.equip.weapon=makeGear(c.game,'sword_t1',{affixes:{'ELEMENT:thunder':1}});
  const ally=c.b.allies[0];
  ally.weaponEnchant={remaining:3,element:'fire'};
  const skill=c.data.skills.get('spellblade_A04');
  const elements=(method,s)=>attackProfile(c.data,m,ally,c.enemy,s,false,undefined,mode(method)).elements;
  assert.deepEqual(['A','B','C'].map(method=>elements(method,skill)),[['fire'],['fire','thunder'],['fire','thunder','slash']]);
  assert.deepEqual(['A','B','C'].map(method=>elements(method,c.data.skills.get('black_mage_A02'))),[['ice'],['ice'],['ice']]);
});

test('MND参照定義を実戦エンジンへ流しても、同じ術を持つ回復職の参照が優位',()=>{
  const run = job=>{
    const c=scene(job), skillId='black_mage_A01';
    c.member.equip.weapon=makeGear(c.game,'staff_t1');
    c.member.learned.push(skillId);c.member.loadout.actions.push(skillId);
    c.enemy.immune=[];
    c.b.combatFormula=mode('A',{referenceProfiles:{[skillId]:{weights:{mnd:1}}}});
    return hit(c,{type:'skill',skillId,target:0})[0].damage;
  };
  assert.ok(run('white_mage')>run('black_mage'));
});

test('両方の切替をlegacyにすると通常戦と同じ命中・ダメージ・乱数になる',()=>{
  const base=scene(), control=scene();
  const action={type:'attack',target:0};
  control.b.combatFormula=mode('B',{referenceMode:'legacy',affinityMode:'legacy',enemySplit:true});
  assert.deepEqual(hit(base,action),hit(control,action));
  assert.equal(base.b.rng,control.b.rng);
});

test('混合属性に初回の全体ガードを1回だけ消費し、両部分へ適用',()=>{
  const incoming = guard=>{
    const c=scene('knight');
    c.enemy.str=35;c.b.combatFormula=mode('A',{enemySplit:true});
    for(const m of c.game.party.slice(1))m.hp=0;
    if(guard)c.b.allies[0].swordGuard=.3;
    c.b.round=1;c.b.turn=null;c.b.queue=[{side:'enemy',i:0},{side:'ally',i:0}];
    const hp=c.member.hp;
    nextTurn(c.data,c.game,c.b);
    assert.equal(c.b.allies[0].swordGuard,undefined);
    return hp-c.member.hp;
  };
  assert.ok(Math.abs(incoming(true)-incoming(false)*.7)<1.5);
});

test('単属性から2属性にしても同一行動の乱数消費と状態異常追撃回数は増えない',()=>{
  const run = mixed=>{
    const c=scene();c.b.combatFormula=mode('B');
    c.enemy.weak=[];c.enemy.strongWeak=[];c.enemy.res=c.enemy.def;
    c.member.equip.weapon=makeGear(c.game,'sword_t1',{affixes:{
      'STATUS_ON_HIT:poison':30, ...(mixed?{'ELEMENT:thunder':1}:{}),
    }});
    const events=hit(c,{type:'attack',target:0});
    return {rng:c.b.rng, statuses:c.enemy.statuses, hits:events.length};
  };
  assert.deepEqual(run(false),run(true));
});

test('属性ダメージ装備は別属性の持分を増やさない',()=>{
  const run = bonus=>{
    const c=scene();c.b.combatFormula=mode('B');
    c.enemy.weak=[];c.enemy.strongWeak=[];c.enemy.res=c.enemy.def=0;
    c.member.equip.weapon=makeGear(c.game,'sword_t1',{affixes:{'ELEMENT:thunder':1, 'ELEM_DMG:thunder':bonus}});
    return hit(c,{type:'attack',target:0})[0].damage;
  };
  const plain=run(0), boosted=run(30);
  assert.ok(Math.abs(boosted-plain*1.15)<1.5,`${boosted} vs ${plain}`);
});
