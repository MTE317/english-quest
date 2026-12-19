import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { baseStat, maxMp } from '../../js/character.js';
import { battleStats, makeEnemy, nextTurn } from '../../js/battle.js';
import { capacity, effectiveSkill, createStage7, startStage7Battle, purchaseStage7,
  equipStage7, stage7Options, stage7Resolve, ultimateGate, STAGE7_PUBLIC_ENABLED } from './runtime.mjs';

const data=await loadLiveData({legacySkillFixtures:true});
const live=createNewGame(data,defaultPartySpecs(data));
const sources=process.env.EQ_STAGE7_MASTER ? JSON.parse(readFileSync(process.env.EQ_STAGE7_MASTER,'utf8')) : undefined;
const stage=(opts={})=>createStage7(data,live,{verification:true,sources,...opts});

test('default OFF, old expedition isolated even with explicit verification',()=>{
  assert.equal(STAGE7_PUBLIC_ENABLED,false);
  const snapshot=structuredClone(live);
  for(const options of [{},{verification:true,run:{snapshot}}]) {
    const c=createStage7(data,live,options);
    assert.equal(c.generation,0);
    assert.equal(c.data,data);
    assert.notEqual(c.game,live);
    assert.deepEqual(c.game,snapshot);
    const battle=startStage7Battle(c,{enemies:[makeEnemy(data,'m01_001',{lv:1})],seed:10});
    assert.equal(battle.combatFormula,undefined);
  }
  assert.deepEqual(live,snapshot);
});

test('job growth uses correct per-job grades and proposed MP at real stat entry point',()=>{
  const s=stage();
  assert.equal(s.data.combatRulebook.jobGrades.size,50);
  const member=s.game.party.find(m=>m.job==='knight');
  member.lv=30;
  assert.equal(baseStat(s.data,member,'str'),8+3*6+29*3*1.6);
  assert.equal(Math.round(baseStat(s.data,member,'mp')),76);
  assert.deepEqual(capacity(s.data,{...member,common:['cap1','cap2']}),{actions:15,passives:15});
  assert.equal(data.balance.equipment_weight.enabled,false);
  assert.equal(data.skills.get('warrior_A01').mp!==undefined,true);
  assert.equal(s.skills.has('warrior_A01'),true);
  assert(s.unresolved.length>0);
});

test('B skills debit shared AP through growth, level purchase resolves V3 candidate',()=>{
  const s=stage(), m=s.game.party.find(x=>x.job==='warrior');
  assert.equal(m.ap,20);
  assert.equal(purchaseStage7(s,m,'warrior_A01'),10);
  equipStage7(s,m,'warrior_A01');
  assert.equal(purchaseStage7(s,m,'warrior_A01',{upgrade:true}),10);
  assert.equal(m.ap,0);
  assert.equal(effectiveSkill(s.data,m,s.data.skills.get('warrior_A01')).effect.m,1.32);
  assert.throws(()=>purchaseStage7(s,m,'warrior_A01',{upgrade:true}),/AP/);
  assert.equal(m.stage7.paid.warrior_A01,20);
  assert.equal(ultimateGate(s,m,'warrior').invested,20);
  assert.throws(()=>purchaseStage7(s,m,'black_mage_A01'),/転職/);
  assert.equal(live.party.find(x=>x.job==='warrior').ap,20);
});

test('three inherited slots spend one shared EX via actual battle resolution',()=>{
  const s=stage();
  const m=s.game.party.find(x=>x.job==='warrior'), index=s.game.party.indexOf(m);
  // This starts with established unlocks only to isolate battle execution.
  const ids=['warrior_U01','knight_U01','white_mage_U01'];
  m.learned=[...ids,'black_mage_U01']; m.visitedJobs=['warrior','knight','white_mage','black_mage'];
  m.ultimateGauge=100;
  for(const id of ids) equipStage7(s,m,id);
  assert.throws(()=>equipStage7(s,m,'black_mage_U01'),/full/);
  const b=startStage7Battle(s,{enemies:[makeEnemy(s.data,'m01_001',{lv:8})],seed:1});
  assert.equal(b.combatFormula.equipmentElements,'C50');
  for(let checked=0;b.turn?.i!==index&&checked<20;checked++){
    const turn=nextTurn(s.data,s.game,b);
    if(turn?.side==='ally'&&turn.i!==index) stage7Resolve(s,b,{type:'redesignGuard'},null,true);
  }
  assert.equal(b.turn?.i,index);
  const opts=stage7Options(s,b,index);
  assert.deepEqual(opts.ultimates.map(o=>o.skill.id),ids);
  assert.equal(opts.ultimates.find(x=>x.skill.id==='warrior_U01').reason,'');
  assert.throws(()=>stage7Resolve(s,b,{type:'skill',skillId:'black_mage_U01',target:0},null,true),/equipped/);
  const before=m.mp;
  stage7Resolve(s,b,{type:'skill',skillId:'warrior_U01',target:0},null,true);
  assert.equal(m.ultimateGauge,0);
  assert.equal(m.mp,before);
  assert(logged(b,'天裂き'));
  assert(stage7Options(s,b,index).ultimates.every(opt=>opt.reason));
  assert.equal(live.party[index].ultimateGauge,0);
  assert(Number.isInteger(maxMp(s.data,m)));
});
const logged=(battle,text)=>battle.log.some(line=>line.includes(text));

test('B gate at 145 AP really requires investment and all three skills including passive',()=>{
  const s=stage(),m=s.game.party.find(x=>x.job==='warrior');
  m.ap=145;
  purchaseStage7(s,m,'warrior_A01');
  purchaseStage7(s,m,'warrior_A02');
  for(let times=0;times<3;times++) purchaseStage7(s,m,'warrior_A01',{upgrade:true});
  assert.deepEqual(ultimateGate(s,m,'warrior'),{invested:75,count:2,ok:false});
  assert.throws(()=>purchaseStage7(s,m,'warrior_U01'),/investment/);
  purchaseStage7(s,m,'warrior_P01');
  assert.deepEqual(ultimateGate(s,m,'warrior'),{invested:85,count:3,ok:true});
  assert.equal(purchaseStage7(s,m,'warrior_U01'),60);
  assert.equal(m.ap,0);
  equipStage7(s,m,'warrior_U01');
  assert.equal(live.party.find(x=>x.job==='warrior').learned.includes('warrior_U01'),false);
});

test('prototype JSON roundtrip retains its explicit state; untagged expedition remains old',()=>{
  const s=stage(),m=s.game.party.find(x=>x.job==='warrior');
  purchaseStage7(s,m,'warrior_A01');
  const persisted=JSON.parse(JSON.stringify(s.game));
  const resumed=createStage7(data,persisted,{verification:true,sources,run:{stage7Generation:s.generation}});
  assert.equal(resumed.generation,s.generation);
  assert.equal(resumed.game.party.find(x=>x.job==='warrior').stage7.paid.warrior_A01,10);
  const old=createStage7(data,live,{verification:true,sources,run:{dungeonId:'mossy_cave'}});
  assert.equal(old.generation,0);
  assert.deepEqual(old.game,live);
});

test('Stage 7 incoming split has a matched real enemy action while the old game stays untagged',()=>{
  const run=(mode,enemySplit)=>{
    const s=mode==='legacy'?stage({run:{snapshot:live}}):stage();
    // Only one active target, one deterministic non-profile physical/thunder attack.
    const m=s.game.party[1];
    for (const ally of s.game.party) if(ally!==m) ally.hp=0;
    const fixture={...s.data,balance:{...s.data.balance,battle_formulas:{...s.data.balance.battle_formulas,enemy_rand:[1,1]}}};
    s.data=fixture;
    const enemy=Object.assign(makeEnemy(s.data,'goblin',{lv:3}),{
      skillProfile:null,sureHit:true,str:35,magicRate:0,attackElement:'slash|thunder',
    });
    const b=startStage7Battle(s,{enemies:[enemy],seed:5},enemySplit===undefined?undefined:{enemySplit});
    const hp=m.hp, stats=battleStats(s.data,s.game,b,1);
    assert.notEqual(stats.def,stats.res);
    b.round=1;b.turn=null;b.queue=[{side:'enemy',i:0},{side:'ally',i:1}];
    nextTurn(s.data,s.game,b);
    return {lost:hp-m.hp,rng:b.rng,formula:b.combatFormula,stats};
  };
  const baseline=run('isolated'), control=run('isolated',false), alternative=run('isolated',true);
  assert.deepEqual(baseline,control);
  assert.equal(alternative.formula.equipmentElements,'C50');
  assert.equal(alternative.formula.enemySplit,true);
  assert.equal(control.rng,alternative.rng);
  assert.notEqual(control.lost,alternative.lost);
  assert.deepEqual(run('legacy',false),run('legacy',true));
  assert.equal(run('legacy',true).formula,undefined);
  assert.throws(()=>startStage7Battle(stage(),{enemies:[],seed:1},{enemySplit:'true'}),TypeError);
});

test('explicit equipment-element comparison is isolated from default and pre-Stage 7 battles',()=>{
  for(const s of [stage(),stage({run:{snapshot:live}})]) {
    const options={enemies:[makeEnemy(s.data,'m01_001',{lv:1})],seed:10};
    const normal=startStage7Battle(s,options);
    const lab=startStage7Battle(s,options,{equipmentElementGroup:true});
    assert.equal(normal.combatFormula?.outgoingElementGroup,undefined);
    assert.equal(lab.combatFormula?.outgoingElementGroup,s.generation?'equipment-v1':undefined);
  }
});

test('retirement refunds only the exact historical Stage 7 paid receipt, once; public data stays unchanged',()=>{
  const old=structuredClone(live);
  const id='common_mana_afterglow', member=old.party[0], unproven=old.party[1];
  member.ap=20;member.learned.push(id);
  member.stage7={paid:{[id]:15,warrior_A01:10}};
  unproven.ap=20;unproven.learned.push(id);
  const noVerification=createStage7(data,old);
  assert.equal(noVerification.game.party[0].ap,20);
  const migrated=createStage7(data,old,{verification:true,sources});
  assert.equal(migrated.game.party[0].ap,35);
  assert.deepEqual(migrated.game.party[0].stage7.manaAfterglowRefund,{id,ap:15});
  assert.deepEqual(migrated.game.party[0].stage7.paid,{warrior_A01:10});
  assert.deepEqual(migrated.game.party[0].retiredManaAfterglow,{learned:true,commonTree:false});
  assert.equal(migrated.game.party[1].ap,20);
  assert.equal(migrated.game.party[1].stage7.manaAfterglowRefund,undefined);
  assert(!migrated.skills.has(id));
  const resumed=createStage7(data,JSON.parse(JSON.stringify(migrated.game)),{verification:true,sources});
  assert.equal(resumed.game.party[0].ap,35);
  assert.equal(old.party[0].ap,20);
});
