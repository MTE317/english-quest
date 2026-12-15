import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { equippedGame } from './combat-fixtures.js';
import { maxHp,maxMp } from '../js/character.js';
import { createBattle,makeEnemy,nextTurn,setPending,resolvePending,actionOptions } from '../js/battle.js';
import { allyEffectEntries } from '../js/ui/battle-view.js';
import { describeSkillForUI } from '../js/skill-effects.js';
import { absorbMasterShields,resolveBrokenBlessings } from '../js/job-combat.js';
import { supportPrevented } from '../js/support-skill-refresh.js';
import { canPlayerCover,canPlayerCounter,recordPlayerCover,recordPlayerCounter } from '../js/player-reaction-rules.js';

const data=await loadLiveData();
const hit={id:'test-hit',name:'試験攻撃',kind:'attack',basic:true,element:'blunt',magic:false,power:.2,weight:10,targets:1,mp:0,cooldown:0};
const ally=i=>({side:'ally',i}), foe=i=>({side:'enemy',i});
const id=(job,key)=>`V2-${job}-${key}`;
function fixture(jobs=['knight','warrior'],{budget=false,count=4}={}) {
  const all=[...jobs,...Array.from({length:6-jobs.length},()=> 'warrior')];
  const game=equippedGame(data,all.map((job,i)=>({name:'味方'+i,job,icon:'x'})));
  for(const m of game.party) {
    m.lv=35;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
    m.loadout={actions:[],passives:[],ultimate:null};
  }
  const enemy={...makeEnemy(data,'slime'),hp:999999,maxHp:999999,str:5,mag:5,mp:999,maxMp:999,
    actionCount:count,skillProfile:{version:2,skills:[hit]},sureHit:true,buffs:{},debuffs:{},statuses:{},weak:[],resist:[],immune:[]};
  const battle=createBattle(data,game,{enemies:[enemy],seed:41,...(budget?{horizonMpBudget:{closed:false}}:{})});
  assert.equal(battle.playerReactionRules.version,1);
  battle.round=1;
  return {game,battle,enemy};
}
function equip(f,i,key,job=f.game.party[i].job){
  const m=f.game.party[i],skill=id(job,key),s=data.skills.get(skill);
  assert.ok(s,skill);
  if(!m.learned.includes(skill))m.learned.push(skill);
  if(s.isFinal){m.loadout.ultimate=skill;m.ultimateGauge=100;}
  else m.loadout[s.kind==='passive'?'passives':'actions'].push(skill);
  return skill;
}
function cast(f,i,skill,target=i){
  const {game,battle}=f;
  game.party[i].mp=maxMp(data,game.party[i]);
  battle.turn=null;battle.queue=[ally(i)];
  assert.equal(nextTurn(data,game,battle)?.i,i);
  const s=data.skills.get(skill),opts=actionOptions(data,game,battle,i);
  const option=s.isFinal?opts.ultimate:opts.skills.find(x=>x.skill.id===skill);
  assert.ok(option,skill);
  assert.equal(option.reason,'',skill);
  setPending(battle,{type:'skill',skillId:skill,target},{answerIndex:0});
  const out=resolvePending(data,game,battle,true);
  assert.equal(out.blocked,undefined);
}
function enemyHit(f,target=1,profile=hit){
  const {battle,game,enemy}=f;
  enemy.skillProfile={version:2,skills:[profile]};
  enemy.statuses.taunt={actor:target,turns:99};
  battle.turn=null;battle.queue=[foe(0),ally(5)];
  nextTurn(data,game,battle);
}
function repeat(f,n,target=1,profile=hit){
  for(let k=0;k<n;k++)enemyHit(f,target,profile);
}
const logs=(f,fragment)=>f.battle.log.filter(x=>x.includes(fragment)).length;
function targetActions(f,target,n){
  for(let k=0;k<n;k++){
    f.battle.turn=null;f.battle.queue=[ally(target)];
    assert.equal(nextTurn(data,f.game,f.battle)?.i,target);
    setPending(f.battle,{type:'defend'},{answerIndex:0});
    resolvePending(data,f.game,f.battle,true);
  }
}

for(const [job,key] of [['knight','A01'],['hero','A02'],['knight','U01']])test(`${job} ${key}: 4 enemy actions each protected, no round cap even in expedition`,()=>{
  const f=fixture([job,'warrior'],{budget:true});
  const skill=equip(f,0,key);
  cast(f,0,skill,1);
  const before=f.game.party[1].hp;
  repeat(f,4,1);
  assert.equal(logs(f,'をかばった！'),4);
  assert.equal(f.game.party[1].hp,before);
  assert.equal(f.battle.round,1);
  assert.equal(f.battle.allies[0].playerPassiveCoverCount,0);
  assert.ok(f.game.party[0].hp>0);
});
test('passive cover has two uses per round; round reset and no same-action stacking',()=>{
  const f=fixture();equip(f,0,'P01');
  f.game.party[1].hp=Math.floor(maxHp(data,f.game.party[1])*.25);
  repeat(f,4);
  assert.equal(logs(f,'をかばった！'),2);
  assert.equal(f.battle.allies[0].playerPassiveCoverCount,2);
  f.battle.round++;
  enemyHit(f);assert.equal(logs(f,'をかばった！'),3);
  assert.equal(canPlayerCover(f.battle,0,false),false);
});
test('paid cover survives enemy actions, expires on target opportunities; AOE cannot be covered',()=>{
  const f=fixture(),skill=equip(f,0,'A01');
  cast(f,0,skill,1);
  enemyHit(f,1,{...hit,targets:'all'});
  assert.equal(logs(f,'をかばった！'),0);
  repeat(f,3);assert.equal(f.battle.allies[0].masterCover.remaining,3);
  targetActions(f,1,2);
  assert.equal(f.battle.allies[0].masterCover.remaining,1);
  targetActions(f,1,1);assert.equal(f.battle.allies[0].masterCover,undefined);
  enemyHit(f);assert.equal(logs(f,'をかばった！'),3);
});
test('old saved battle without reaction snapshot keeps the old cap',()=>{
  const f=fixture();delete f.battle.playerReactionRules;
  const skill=equip(f,0,'A01');cast(f,0,skill,1);
  repeat(f,4);
  assert.equal(logs(f,'をかばった！'),1);
});
for(const [job,key,unit] of [['beastmaster','A05','companion'],['machinist','A03','machine'],['puppeteer','A04','puppet']])test(`${job} guard: repeated attacks consume durability, not guard duration`,()=>{
  const f=fixture([job,'warrior']);
  const summon=equip(f,0,'A01'),guard=equip(f,0,key);
  cast(f,0,summon,0);cast(f,0,guard,1);
  const device=f.battle.allies[0][unit], g=unit==='puppet'?device.stagecraftGuard:device.guard;
  assert.ok(g);
  // The tested duration is independent of the device's finite HP/lifetime.
  device.hp=device.maxHp=10000;
  repeat(f,4);
  assert.equal(logs(f,'引き受けた'),4);
  assert.ok(device.hp<10000);
  assert.equal(g.remaining,3);
  targetActions(f,1,3);
  assert.equal(unit==='puppet'?device.stagecraftGuard:device.guard,undefined);
});
test('automatic puppet saves low HP allies only twice, then active guard still works',()=>{
  const f=fixture(['puppeteer','warrior']);
  equip(f,0,'P06');
  const summon=equip(f,0,'A01'),guard=equip(f,0,'A04');
  cast(f,0,summon,0);
  f.battle.allies[0].puppet.hp=f.battle.allies[0].puppet.maxHp=10000;
  f.game.party[1].hp=Math.floor(maxHp(data,f.game.party[1])*.25);
  repeat(f,3);
  assert.equal(logs(f,'引き受けた'),2);
  cast(f,0,guard,1);enemyHit(f);
  assert.equal(logs(f,'引き受けた'),3);
});
test('machine guard does not suppress a distinct knight cover later in the same round',()=>{
  const f=fixture(['machinist','warrior','knight','warrior']);
  const summon=equip(f,0,'A01'),guard=equip(f,0,'A03'),cover=equip(f,2,'A01');
  cast(f,0,summon,0);cast(f,0,guard,1);cast(f,2,cover,3);
  f.battle.allies[0].machine.hp=10000;
  enemyHit(f,1);enemyHit(f,3);enemyHit(f,1);enemyHit(f,3);
  assert.equal(logs(f,'引き受けた'),2);
  assert.equal(logs(f,'をかばった！'),2);
});
test('active counter can react four times; no extra equipment counter for the same hit',()=>{
  const f=fixture();const stance=equip(f,0,'A04');cast(f,0,stance,0);
  // Maximal test-only affix chance ensures a second reaction would be detected.
  const old=data.balance.battle_formulas.counter_affix_cap;
  try {
    data.balance.battle_formulas.counter_affix_cap=1;
    f.game.party[0].equip.weapon.affixes.COUNTER=100;
    repeat(f,4,0);
  } finally {data.balance.battle_formulas.counter_affix_cap=old;}
  assert.equal(f.battle.allies[0].counterCount,4);
  assert.equal(f.battle.allies[0].playerPassiveCounterCount,0);
});
test('automatic (equipment-path) counters are capped at three, with next-round reset',()=>{
  const f=fixture();
  const old=data.balance.battle_formulas.counter_affix_cap;
  try {
    data.balance.battle_formulas.counter_affix_cap=1;
    f.game.party[0].equip.weapon.affixes.COUNTER=100;
    repeat(f,4,0);
    assert.equal(f.battle.allies[0].counterCount,3);
    assert.equal(f.battle.allies[0].playerPassiveCounterCount,3);
    f.battle.round++;enemyHit(f,0);
    assert.equal(f.battle.allies[0].counterCount,1);
  } finally {data.balance.battle_formulas.counter_affix_cap=old;}
});
test('samurai guard is repeatable; single prepared sword saint counter remains one use',()=>{
  const f=fixture(['samurai','sword_saint']);
  const stance=equip(f,0,'A02'),single=equip(f,1,'A02');
  cast(f,0,stance,0);cast(f,1,single,1);
  repeat(f,4,0);assert.equal(f.battle.allies[0].counterCount,4);
  repeat(f,3,1);assert.equal(f.battle.allies[1].counterCount,1);
  assert.equal(f.battle.allies[1].masterCounter,undefined);
});
test('one action never consumes multiple reaction slots and active actions do not spend automatic limits',()=>{
  const {battle}=fixture();
  battle.enemyActionClock=1;
  assert.ok(canPlayerCounter(battle,0,true));recordPlayerCounter(battle,0,true);
  assert.equal(canPlayerCounter(battle,0,false),false);
  assert.ok(canPlayerCover(battle,0,true));recordPlayerCover(battle,0,true);
  assert.equal(canPlayerCover(battle,1,false),false);
  battle.enemyActionClock=2;
  recordPlayerCounter(battle,0,false);recordPlayerCover(battle,0,false);
  assert.equal(battle.allies[0].playerPassiveCounterCount,1);
  assert.equal(battle.allies[0].playerPassiveCoverCount,1);
  // JSON restore has the same action stamps and remaining round budgets.
  const resumed=JSON.parse(JSON.stringify(battle));
  assert.equal(canPlayerCounter(resumed,0,true),false);
  assert.equal(canPlayerCover(resumed,1,true),false);
  resumed.enemyActionClock++;
  assert.ok(canPlayerCounter(resumed,0,true));
  assert.ok(canPlayerCover(resumed,0,true));
});
test('all broken blessings heal even within one enemy action; only one counter for their common caster',()=>{
  const f=fixture(['paladin','warrior','warrior']);
  const {game,battle}=f;
  const heal=[],counter=[];
  for(const target of [1,2]){
    battle.allies[target].masterEffects.blessing={blessing:true,shield:1,remaining:3,source:0,breakHeal:.15,healLimit:1,counter:{m:.4}};
    absorbMasterShields(battle,target,2,{side:'enemy',i:0,direct:true},()=>{});
  }
  battle.enemyActionClock=1;
  const ctx={heal:(i,n)=>heal.push([i,n]),canReact:()=>true,react:(i,j)=>counter.push([i,j])};
  resolveBrokenBlessings(data,game,battle,ctx);
  assert.deepEqual(heal,[[1,Math.floor(maxHp(data,game.party[1])*.15)],[2,Math.floor(maxHp(data,game.party[2])*.15)]]);
  assert.deepEqual(counter,[[0,0]]);
  resolveBrokenBlessings(data,game,battle,ctx);
  assert.equal(heal.length,2);
  battle.enemyActionClock++;
  battle.allies[1].masterEffects.blessing={blessing:true,shield:1,remaining:3,source:0,breakHeal:.15,healLimit:1,counter:{m:.4}};
  absorbMasterShields(battle,1,2,{side:'enemy',i:0,direct:true},()=>{});
  resolveBrokenBlessings(data,game,battle,ctx);
  assert.equal(heal.length,3);assert.equal(counter.length,2);
});
test('shrine maiden prevents two actual ailments, heals twice, and remaining charges display',()=>{
  const f=fixture(['shrine_maiden','warrior']);
  equip(f,0,'P06');
  const key=equip(f,0,'A10');cast(f,0,key,1);
  const {game,battle}=f;
  assert.equal(battle.allies[1].masterEffects[key].supportPrevention.charges,2);
  assert.match(describeSkillForUI(data,data.skills.get(key)),/2回/);
  const labels=()=>allyEffectEntries(data,game,battle,1).flatMap(([,rows])=>rows.map(r=>r.label)).join(' ');
  assert.match(labels(),/残り2回/);
  const heal=[];
  const prevent=()=>supportPrevented(data,game,battle,1,'poison',(j,r)=>heal.push([j,r]),()=>{});
  assert.equal(prevent(),true);assert.match(labels(),/残り1回/);
  assert.equal(prevent(),true);assert.equal(prevent(),false);
  assert.deepEqual(heal,[[1,.05],[1,.05]]);
  assert.equal(battle.allies[1].masterEffects[key],undefined);
});

for(const [job,key,expected] of [['gladiator','A03',4],['gladiator','P05',3],['ninja','P06',3],['knight',null,3]])test(`${job} ${key??'EVA_COUNTER'}: only a paid evasion stance bypasses the round cap`,()=>{
  const f=fixture([job,'warrior']);
  const old=data.balance.battle_formulas.evasion_cap,oldCounter=data.balance.battle_formulas.evade_counter_cap;
  try{
    data.balance.battle_formulas.evasion_cap=1;
    data.balance.battle_formulas.evade_counter_cap=1;
    f.enemy.sureHit=false;
    f.battle.allies[0].buffs.eva=[1,3];
    if(key){const skill=equip(f,0,key);if(key.startsWith('A'))cast(f,0,skill,0);}
    else f.game.party[0].equip.weapon.affixes.EVA_COUNTER=100;
    repeat(f,4,0);
    assert.equal(f.battle.allies[0].counterCount,expected);
  }finally{data.balance.battle_formulas.evasion_cap=old;data.balance.battle_formulas.evade_counter_cap=oldCounter;}
});
test('failed/disabled reaction cannot consume a counter or redirect damage',()=>{
  const f=fixture(),cover=equip(f,0,'A01'),stance=equip(f,0,'A04');
  cast(f,0,cover,1);cast(f,0,stance,0);
  f.battle.allies[0].statuses.sleep={turns:10,n:1};
  const before=f.game.party[1].hp;
  enemyHit(f,1);
  assert.ok(f.game.party[1].hp<before);
  assert.equal(logs(f,'をかばった！'),0);
  // A hit may wake sleep, so use a persistent reaction-blocking condition.
  f.battle.allies[0].statuses.paralysis={turns:10,n:1};
  f.game.party[0].hp=Math.floor(maxHp(data,f.game.party[0])*.5);
  const beforeDisabled=f.game.party[0].hp;
  enemyHit(f,0,{...hit,selector:'lowestHpRatio'});
  assert.ok(f.game.party[0].hp<beforeDisabled);
  assert.equal(f.battle.allies[0].counterCount,0);
});
test('distinct ordinary one-action enemies in the same round have separate reaction opportunities',()=>{
  const f=fixture(['knight','warrior'],{count:1}),cover=equip(f,0,'A01');
  cast(f,0,cover,1);
  const e2=structuredClone(f.enemy);
  f.battle.enemies.push(e2);
  f.enemy.statuses.taunt={actor:1,turns:9};
  e2.statuses.taunt={actor:1,turns:9};
  f.battle.turn=null;f.battle.queue=[foe(0),foe(1),ally(5)];
  nextTurn(data,f.game,f.battle);
  assert.equal(logs(f,'をかばった！'),2);
});
test('real enemy action with two ailments consumes exactly two prevention charges',()=>{
  const f=fixture(['shrine_maiden','warrior']),key=equip(f,0,'A10');
  cast(f,0,key,1);
  const profile={...hit,ailments:[{id:'poison',rate:100,turns:2},{id:'burn',rate:100,turns:2}]};
  const {battle}=f;
  // Choose a fixed seed for two successful resistance checks without bypassing the real engine.
  battle.rng=41;
  enemyHit(f,1,profile);
  assert.equal(logs(f,'状態異常を防いだ'),2);
  assert.equal(battle.allies[1].masterEffects[key],undefined);
  assert.equal(battle.allies[1].statuses.poison,undefined);
  assert.equal(battle.allies[1].statuses.burn,undefined);
});
