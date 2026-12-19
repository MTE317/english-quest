import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame, defaultPartySpecs} from '../../js/game-state.js';
import {maxHp, maxMp} from '../../js/character.js';
import {battleStats, makeEnemy, nextTurn, skillMp} from '../../js/battle.js';
import {equipStage7, purchaseStage7, stage7Options, startStage7Battle} from './runtime.mjs';
import {HEAL_LAB_ID} from './direct-healing-skill-lab.mjs';
import {createTimedSupportLab, FOCUS_ID, REGEN_ID, resolveTimedSupportLab} from './timed-support-skill-lab.mjs';
const master = JSON.parse(execFileSync('python3', [new URL('./master.py', import.meta.url).pathname],
  {encoding:'utf8',maxBuffer:16*1024*1024}));
const base = await loadLiveData({legacySkillFixtures:true});
const fresh = () => createNewGame(base,defaultPartySpecs(base));
const create = (game=fresh(),opt={})=>createTimedSupportLab(base,game,{verification:true,master,...opt});
function setup(id,level=1) {
  const ses=create(),{data,game}=ses,who=1,target=0,member=game.party[who],ally=game.party[target];
  member.job=data.skills.get(id).job;member.visitedJobs=[member.job];
  member.lv=30;member.equip={};member.ap=120;member.hp=maxHp(data,member);member.mp=maxMp(data,member);
  ally.lv=70;ally.hp=1;
  const paid=[purchaseStage7(ses,member,id)];
  for(let i=1;i<level;i++)paid.push(purchaseStage7(ses,member,id,{upgrade:true}));
  equipStage7(ses,member,id);
  const b=startStage7Battle(ses,{seed:170,enemies:[makeEnemy(data,'m01_001',{lv:5})]});
  return {ses,b,data,game,who,target,member,ally,paid,id};
}
function turn(f,i) {
  assert.equal(f.b.turn,null);
  const slot={side:'ally',i};f.b.queue=[slot];
  assert.deepEqual(nextTurn(f.data,f.game,f.b),slot);
}
function cast(f,target,correct=true) {
  const {ses,b,who,member,id,data}=f;
  turn(f,who);
  const opt=stage7Options(ses,b,who).skills.find(x=>x.skill.id===id);
  assert.equal(opt.reason,'');
  const mp=member.mp,cost=skillMp(data,member,opt.skill,{battle:b,actor:who});
  resolveTimedSupportLab(ses,b,{type:'skill',skillId:id,target},null,correct);
  assert.equal(mp-member.mp,cost);
  return cost;
}
function guard(f,i) {
  turn(f,i);resolveTimedSupportLab(f.ses,f.b,{type:'redesignGuard'},null,true);
}
const fx=(f,i)=>f.b.allies[i].masterEffects?.[f.id];

test('composes with #530 without altering live/old campaigns',()=>{
  const game=fresh(),before=structuredClone(game),active=create(game);
  const old=create(game,{run:{dungeonId:'old'}}),off=create(game,{verification:false});
  for(const id of [FOCUS_ID,REGEN_ID,HEAL_LAB_ID]) {
    assert(active.data.skills.has(id));
    assert(!base.skills.has(id)&&!off.data.skills.has(id)&&!old.data.skills.has(id));
  }
  assert.equal(active.data.skills.get('druid_A06').name,base.skills.get('druid_A06').name);
  assert.notEqual(active.data.skills.get('druid_A06').name,active.data.skills.get(REGEN_ID).name);
  assert.deepEqual(game,before);
});

test('MAG focus costs AP/actual MP and affects only self for three subsequent opportunities',()=>{
  const f=setup(FOCUS_ID,5),mag=i=>battleStats(f.data,f.game,f.b,i).mag;
  const clean=mag(f.who),other=mag(f.target);
  assert.deepEqual(f.paid,[15,10,15,25,35]);
  assert.equal(f.data.skills.get(FOCUS_ID).cost,2);
  assert.equal(cast(f,f.target),11);
  assert.equal(fx(f,f.who).values.mag,.45);
  assert.equal(fx(f,f.who).remaining,3);
  assert.equal(fx(f,f.target),undefined);
  assert.equal(mag(f.target),other);
  assert(mag(f.who)>clean);
  guard(f,f.target);assert.equal(fx(f,f.who).remaining,3);
  for(const k of [2,1]){guard(f,f.who);assert.equal(fx(f,f.who).remaining,k);}
  guard(f,f.who);assert(!fx(f,f.who));assert.equal(mag(f.who),clean);
  const wrong=setup(FOCUS_ID);cast(wrong,wrong.who,false);
  assert(fx(wrong,wrong.who).values.mag<.30&&fx(wrong,wrong.who).values.mag>0);
});

test('MND regeneration snapshots power and ticks the selected ally exactly three times',()=>{
  const f=setup(REGEN_ID,5),orig=f.ally.hp;
  assert.deepEqual(f.paid,[15,10,15,25,35]);
  assert.equal(f.data.skills.get(REGEN_ID).cost,2);
  assert.equal(cast(f,f.target),9);assert.equal(f.ally.hp,orig);
  const amount=fx(f,f.target).regen.amount;
  assert(amount>0);
  const l1=setup(REGEN_ID);cast(l1,l1.target);
  assert(Math.abs(amount/fx(l1,l1.target).regen.amount-1.5)<1e-9);
  const buffed=setup(REGEN_ID);buffed.b.allies[buffed.who].buffs.mnd=[.5,3];cast(buffed,buffed.target);
  assert(fx(buffed,buffed.target).regen.amount>fx(l1,l1.target).regen.amount);
  f.b.allies[f.who].buffs.mnd=[.5,3];guard(f,f.who);assert.equal(f.ally.hp,orig);
  for(let i=1;i<=3;i++){guard(f,f.target);assert.equal(f.ally.hp,orig+i*Math.round(amount));}
  assert(!fx(f,f.target));guard(f,f.target);assert.equal(f.ally.hp,orig+3*Math.round(amount));
});

test('recast does not double regeneration, curse blocks it and invalid target does not spend MP',()=>{
  const f=setup(REGEN_ID);cast(f,f.target);guard(f,f.target);assert.equal(fx(f,f.target).remaining,2);
  cast(f,f.target);assert.equal(fx(f,f.target).remaining,3);
  assert.equal(Object.keys(f.b.allies[f.target].masterEffects).filter(id=>id===REGEN_ID).length,1);
  const hp=f.ally.hp;f.b.allies[f.target].statuses.curse=5;guard(f,f.target);
  assert.equal(f.ally.hp,hp);assert.equal(fx(f,f.target).remaining,2);
  f.ally.hp=0;turn(f,f.who);const mp=f.member.mp;
  assert.throws(()=>resolveTimedSupportLab(f.ses,f.b,{type:'skill',skillId:REGEN_ID,target:f.target},null,true),/living/);
  assert.equal(f.member.mp,mp);assert(!f.b.pending);
});
