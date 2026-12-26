// One-action, same-seed comparison of every current active skill and ultimate.
// This is an effect/selection regression check, not a win-rate or real progression model.
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { skillMaxLevel } from '../../js/growth.js';
import { maxHp, maxMp } from '../../js/character.js';
import { createBattle, makeEnemy, actionOptions, targetKind, setPending, resolvePending, skillMp } from '../../js/battle.js';

const d=await loadLiveData();
for(const s of d.skills.values()){
  if(s.kind==='passive')continue;
  for(const scenario of ['no-ailment','ailments']){
    const g=createNewGame(d,defaultPartySpecs(d)), m=g.party[0];
    Object.assign(m,{job:s.job,lv:100,visitedJobs:[s.job],learned:[s.id],skillLevels:{[s.id]:skillMaxLevel(s)},
      loadout:{actions:s.isFinal?[]:[s.id],passives:[],ultimate:s.isFinal?[s.id]:[]},ultimateGauge:100});
    m.hp=maxHp(d,m);m.mp=maxMp(d,m);
    for(let k=1;k<g.party.length;k++){
      g.party[k].hp=k===5?0:Math.max(1,Math.floor(maxHp(d,g.party[k])/2));
      g.party[k].mp=0;
    }
    if(scenario==='ailments'){
      g.party[1].persist=['petrify'];g.party[2].persist=['poison'];g.party[3].persist=['fear'];g.party[0].persist=['poison'];
    }
    const enemies=Array.from({length:2},()=>({...makeEnemy(d,'slime'),hp:999999,maxHp:999999,evasion:0}));
    const b=createBattle(d,g,{enemies,seed:20});b.turn={side:'ally',i:0,bleedProcessed:true};
    const opts=actionOptions(d,g,b,0), e=[...opts.skills,...opts.ultimates].find(x=>x.skill.id===s.id);
    assert(e,s.id);
    const row={id:s.id,scenario,reason:e.reason};
    const emit=extra=>console.log(JSON.stringify({...row,...extra}));
    if(e.reason){emit({result:'gated'});continue;}
    if(e.natureChoices?.length||e.itemChoices?.length||e.civicItems?.length){emit({result:'requires-resource'});continue;}
    const a={type:'skill',skillId:s.id,element:e.elements[0]},k=targetKind(d,a,m,b);
    if(k==='ally')a.target=[2,3,4,0,1].find(i=>!e.allyTargetReasons?.[i]&&(scenario!=='ailments'||i!==1||s.effect.rules?.cure_statuses?.includes('petrify')||s.effect.rules?.sovereign?.cure));
    else if(k==='ko_ally')a.target=5;
    else if(k==='ko_allies'){a.target=5;a.targets=[5];}
    else if(k==='self')a.target=0;
    else if(k==='enemy'||k==='enemies'){a.target=[0,1].find(i=>!e.targetReasons?.[i]);if(e.skill.effect.select_targets)a.targets=[a.target];}
    else a.target=null;
    if(e.skill.effect.rules?.proxy_attack){a.sourceTarget=2;a.secondaryTarget=a.target;}
    if(a.target===undefined){emit({result:'no-target'});continue;}
    const expectedMp=skillMp(d,m,s,{battle:b,actor:0}), before=m.mp;
    setPending(b,a,{answerIndex:0});
    const r=resolvePending(d,g,b,true);
    assert(g.party.every(x=>Number.isFinite(x.hp)&&Number.isFinite(x.mp)),s.id);
    assert(b.enemies.every(x=>Number.isFinite(x.hp)),s.id);
    emit({result:r.blocked?'blocked':'acted',blocked:r.blocked??null,target:a.target,expectedMp,paid:before-m.mp,
      hp:g.party.map(x=>x.hp),mp:g.party.map(x=>x.mp),status:b.allies.map(x=>Object.keys(x.statuses).sort()),
      enemies:b.enemies.map(x=>[x.hp,x.mp,Object.keys(x.statuses).sort()]),log:b.log});
  }
}
