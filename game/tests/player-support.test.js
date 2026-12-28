import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {equippedGame} from './combat-fixtures.js';
import {maxHp,maxMp} from '../js/character.js';
import {createBattle,makeEnemy,nextTurn,setPending,resolvePending,battleStats,allyStatusChance} from '../js/battle.js';
import {grantMasterEffect,finishMasterOpportunity} from '../js/job-combat.js';
import {putMasterDebuff,activeCommandGuard,roundDurationLabel} from '../js/player-support-rules.js';
import {putAlchemyEffect,tickAlchemyEffects} from '../js/alchemy-v2.js';
import {allyEffectEntries,battleConditionLabels} from '../js/ui/battle-view.js';
import {describeSkillForUI} from '../js/skill-effects.js';

const data=await loadLiveData();
const ally=i=>({side:'ally',i}), enemy=i=>({side:'enemy',i});
const attack={id:'test',name:'試験技',kind:'attack',basic:true,element:'blunt',magic:false,power:1,weight:10,targets:1,mp:0,cooldown:0};
function fixture(job='bard',count=4){
  const game=equippedGame(data,[job,'warrior','warrior','warrior','warrior','warrior'].map((job,i)=>({job,name:'味方'+i,icon:'x'})));
  for(const m of game.party){
    m.lv=35;m.hp=maxHp(data,m);m.mp=maxMp(data,m);
    m.loadout={actions:[],passives:[],ultimate:null};
  }
  const foe={...makeEnemy(data,'slime'),hp:999999,maxHp:999999,str:8,mag:8,spd:0.01,mp:999,maxMp:999,
    actionCount:count,skillProfile:{version:2,skills:[attack]},sureHit:true,buffs:{},debuffs:{},statuses:{},weak:[],resist:[],immune:[]};
  const b=createBattle(data,game,{enemies:[foe],seed:41});b.round=1;
  assert.equal(b.playerSupportRules.version,1);
  return {game,b,foe};
}
function action(f,actor,cmd,correct=true){
  f.b.turn=null;f.b.queue=[ally(actor)];f.game.party[actor].mp=maxMp(data,f.game.party[actor]);
  assert.equal(nextTurn(data,f.game,f.b)?.i,actor);
  setPending(f.b,cmd,{answerIndex:0});
  assert.equal(resolvePending(data,f.game,f.b,correct).blocked,undefined);
}
function cast(f,id,target=0,extra={}){
  const m=f.game.party[0],s=data.skills.get(id);
  if(!m.learned.includes(id))m.learned.push(id);
  if(s.isFinal){m.loadout.ultimate=id;m.ultimateGauge=100;}
  else if(!m.loadout.actions.includes(id))m.loadout.actions.push(id);
  action(f,0,{type:'skill',skillId:id,target,...extra});
}
function round(f){
  f.b.turn=null;f.b.queue=[];f.b.pending=null;
  const before=f.b.round;
  nextTurn(data,f.game,f.b);
  assert.equal(f.b.round,before+1);
}
function enemyDamage(correct,magic=false){
  const f=fixture('warrior');
  for(const m of f.game.party.slice(1))m.hp=0;
  f.foe.skillProfile.skills=[{...attack,magic,element:magic?'fire':'blunt'}];
  if(correct!==null)action(f,0,{type:'redesignGuard'},correct);
  f.b.rng=731;f.b.turn=null;f.b.queue=[enemy(0),enemy(0),enemy(0),enemy(0),ally(0)];
  const before=f.game.party[0].hp;
  nextTurn(data,f.game,f.b);
  return before-f.game.party[0].hp;
}
for(const correct of [true,false])test(`defend answer ${correct} has fixed reduction, no MP cost, normal EX and multiplicative status resistance`,()=>{
  const f=fixture('warrior'), m=f.game.party[0];
  const chance=allyStatusChance(data,f.game,f.b,0,'poison',.6);
  const down=allyStatusChance(data,f.game,f.b,0,'statdown',.6);
  action(f,0,{type:'redesignGuard'},correct);
  const guard=activeCommandGuard(f.b,0);
  assert.deepEqual(guard,{through:2,cut:correct?.6:.3,statusCut:correct?.5:.25});
  assert.equal(m.mp,maxMp(data,m));assert.equal(m.ultimateGauge,correct?20:0);
  assert.ok(Math.abs(allyStatusChance(data,f.game,f.b,0,'poison',.6)-chance*(1-guard.statusCut))<1e-10);
  assert.ok(Math.abs(allyStatusChance(data,f.game,f.b,0,'statdown',.6)-down*(1-guard.statusCut))<1e-10);
  assert.ok(allyEffectEntries(data,f.game,f.b,0).flatMap(x=>x[1]).some(x=>x.label.includes('防御')));
  round(f);assert.ok(activeCommandGuard(f.b,0));round(f);assert.equal(activeCommandGuard(f.b,0),null);
});
for(const magic of [false,true])test(`all four incoming ${magic?'magic':'physical'} enemy actions receive the guard reduction`,()=>{
  const unguarded=enemyDamage(null,magic);
  assert.ok(unguarded>0);
  // Each attack rounds individually. Deterministic roll streams are reset after selection.
  assert.ok(Math.abs(enemyDamage(true,magic)-unguarded*.4)<=4);
  assert.ok(Math.abs(enemyDamage(false,magic)-unguarded*.7)<=4);
});
test('party ability buff survives all target opportunities and exactly four subsequent full rounds, even after JSON reload',()=>{
  const f=fixture('bard'),skill='V2-bard-A01';
  const before=battleStats(data,f.game,f.b,1).def;
  cast(f,skill);const initial=f.b.allies[1].masterEffects[skill];
  assert.equal(initial.roundThrough,5);assert.equal(initial.remaining,5);
  assert.ok(battleStats(data,f.game,f.b,1).def>before);
  for(let n=0;n<3;n++)action(f,1,{type:'redesignGuard'});
  assert.equal(f.b.allies[1].masterEffects[skill].remaining,5);
  f.b=JSON.parse(JSON.stringify(f.b));f.foe=f.b.enemies[0];
  for(let n=2;n<=5;n++){
    round(f);assert.equal(f.b.round,n);assert.ok(f.b.allies[1].masterEffects[skill]);
  }
  round(f);assert.equal(f.b.allies[1].masterEffects[skill],undefined);
  assert.equal(battleStats(data,f.game,f.b,1).def,before);
});
test('self damage cut has three subsequent full rounds, never shortened by earlier enemy actions',()=>{
  const f=fixture('knight'),skill='V2-knight-A05';
  cast(f,skill);
  const effect=f.b.allies[0].masterEffects[skill];
  assert.equal(effect.roundThrough,4);
  for(let n=0;n<4;n++)action(f,0,{type:'redesignGuard'});
  assert.equal(effect.remaining,4);
  for(let n=0;n<3;n++)round(f);
  assert.ok(f.b.allies[0].masterEffects[skill]);round(f);
  assert.equal(f.b.allies[0].masterEffects[skill],undefined);
});
test('weak reapplication cannot extend strong effects; same-strength refresh extends them',()=>{
  const f=fixture(),key='V2-bard-A02';
  const buff=values=>grantMasterEffect(f.b,0,key,{values,remaining:3,skillId:key,source:0});
  buff({str:.2});f.b.round=2;
  buff({str:.1});assert.equal(f.b.allies[0].masterEffects[key].roundThrough,5);
  buff({str:.2});assert.equal(f.b.allies[0].masterEffects[key].roundThrough,6);
  const id='V2-hexer-A03';
  putMasterDebuff(f.b,f.foe,id,id,'str',.2,3);f.b.round=3;
  putMasterDebuff(f.b,f.foe,id,id,'str',.1,3);assert.equal(f.foe.masterDebuffs[id].roundThrough,6);
  putMasterDebuff(f.b,f.foe,id,id,'str',.2,3);assert.equal(f.foe.masterDebuffs[id].roundThrough,7);
});
test('native hexer debuff does not expire on four enemy actions or a speed-order change',()=>{
  const f=fixture('hexer'),id='V2-hexer-A03',key=id+':str';
  for(let i=0;i<10&&!f.foe.masterDebuffs?.[key];i++)cast(f,id);
  assert.ok(f.foe.masterDebuffs?.[key]);assert.equal(f.foe.masterDebuffs[key].roundThrough,5);
  for(let n=1;n<=2;n++){
    f.b.turn=null;f.b.queue=[enemy(0),enemy(0),enemy(0),enemy(0),ally(0)];
    nextTurn(data,f.game,f.b);assert.equal(f.foe.masterDebuffs[key].turns,5);
  }
  for(let n=2;n<=5;n++){round(f);assert.ok(f.foe.masterDebuffs[key]);}
  round(f);assert.equal(f.foe.masterDebuffs[key],undefined);
});
test('retired alchemy items cannot be used in current combat; existing v5 effects retain full-round expiry',()=>{
  const f=fixture();f.game.items.buff_str_1=1;f.game.items.debuff_def_1=1;
  assert(!data.items.has('buff_str_1'));assert(!data.items.has('debuff_def_1'));
  f.b.turn={...ally(0),bleedProcessed:true};
  for(const id of ['buff_str_1','debuff_def_1']){
    const before=structuredClone({game:f.game,battle:f.b});
    setPending(f.b,{type:'item',itemId:id,target:0},{answerIndex:0}); // already pending before the update
    assert.equal(resolvePending(data,f.game,f.b,true).blocked,'この道具は使えません');
    assert.deepEqual({game:f.game,battle:f.b},before);
  }
  assert(!f.b.allies[0].alchemyEffects?.str);
  assert(!f.foe.alchemyEffects?.def);
  putAlchemyEffect(f.b.allies[0],'str',.1,4,false,f.b);
  putAlchemyEffect(f.foe,'def',.1,4,false,f.b);
  tickAlchemyEffects(f.b.allies[0]);tickAlchemyEffects(f.foe);
  assert.equal(f.b.allies[0].alchemyEffects.str.roundThrough,5);
  assert.equal(f.foe.alchemyEffects.def.roundThrough,5);
  for(let n=2;n<=5;n++){round(f);assert.ok(f.foe.alchemyEffects.def);assert.ok(f.b.allies[0].alchemyEffects.str);}
  round(f);assert.equal(f.foe.alchemyEffects.def,undefined);assert.equal(f.b.allies[0].alchemyEffects.str,undefined);
});
test('ultimate resistance separates from finite regeneration and retains the old recovery count',()=>{
  const f=fixture('shrine_maiden'),id='V2-shrine_maiden-U01';
  cast(f,id);const a=f.b.allies[0];
  assert.equal(a.masterEffects[id].remaining,3);
  assert.equal(a.masterEffects[id].roundThrough,undefined);
  assert.ok(a.masterEffects[id].regen);
  assert.equal(a.masterEffects[id+':resist'].roundThrough,6);
  assert.ok(a.masterEffects[id+':resist'].statusResist);
  for(let i=0;i<3;i++)action(f,0,{type:'redesignGuard'});
  assert.equal(a.masterEffects[id],undefined);assert.ok(a.masterEffects[id+':resist']);
});
test('finite shield, active cover, passive, device, next-hit and cooking effects keep the legacy action and charge clocks',()=>{
  const f=fixture('knight'),id='V2-knight-U01';
  cast(f,id,1);assert.equal(f.b.allies[0].masterEffects[id].roundThrough,5);
  assert.equal(f.b.allies[0].masterUltimateCover.remaining,3);
  for(const [key,effect] of [['V2-knight-A05',{shield:100,remaining:3}],['V2-warrior-P04',{values:{def:.2},remaining:1}],['V2-knight-A05:next',{nextDamage:{rate:.2},remaining:3}],['V2-cook-A03',{values:{str:.2},gardenMeal:{cap:10},remaining:5}] ]){
    const state=grantMasterEffect(f.b,2,key,effect);assert.equal(state.roundThrough,undefined,key);
  }
});
test('old saved battle retains the old guard, countdowns and UI descriptions',()=>{
  const f=fixture('bard'),id='V2-bard-A02';
  delete f.b.playerSupportRules;
  action(f,0,{type:'redesignGuard'});assert.deepEqual(f.b.allies[0].redesignGuard,{through:2,cut:.4});
  cast(f,id);
  assert.equal(f.b.allies[1].masterEffects[id].remaining,3);
  assert.equal(f.b.allies[1].masterEffects[id].roundThrough,undefined);
  action(f,1,{type:'redesignGuard'});assert.equal(f.b.allies[1].masterEffects[id].remaining,2);
  assert.match(describeSkillForUI(data,data.skills.get(id),1,f.b),/3行動/);
  assert.match(describeSkillForUI(data,data.skills.get(id)),/発動した巡とその後の4巡/);
});
test('all explicitly selected skill policies reference live active/ultimate skills, not passive or enemy IDs',()=>{
  const cfg=data.basicJobRules.player_support;
  assert.ok(Object.keys(cfg.skills).length>80);
  for(const [id,row] of Object.entries(cfg.skills)){
    const s=data.skills.get(id);assert.ok(s,id);assert.notEqual(s.kind,'passive',id);
    for(const kind of Object.values(row))assert.ok(Object.hasOwn(cfg.full_round_bonus,kind),id);
  }
  assert.equal(roundDurationLabel(5,5),'今巡終了まで');
});

