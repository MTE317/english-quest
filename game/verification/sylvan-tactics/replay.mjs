import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {enemyIntent,nextTurn,prepareQuizAction} from '../../js/battle.js';
import {maxHp} from '../../js/character.js';
import {seededRng} from '../../tests/helpers.js';
import {chooseAction} from '../../../sim/balance.mjs';
import {createStage7,STAGE7_GENERATION,stage7Options,stage7Resolve} from '../combat-stage7/runtime.mjs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';

const [routePath,masterPath] = process.argv.slice(2);
const source = JSON.parse(readFileSync(routePath,'utf8'));
const master = JSON.parse(readFileSync(masterPath,'utf8'));
const cases=Object.values(source.results);
assert.equal(cases.length,1,'pass one case per route file');
const {rate,runs}=cases[0];
const base = await loadLiveData({legacySkillFixtures:true});
for (const id of ['late_boss_basic_scopes','orion_basic_scope','thundercrest_basic_scope','forest_gate_approach'])
  if (base.balance[id]) base.balance[id].enabled=true;
const bossId='map2_gate_sylvan';
const profile=process.env.EQ_SYLVAN_PROFILE??'current';
assert(['current','authored'].includes(profile));
const authored=profile==='authored'?await import('../combat-stage7/sylvan-authored-lab.mjs'):null;
const modes=authored?['baseline','combined']:['baseline','guard','earlyHeal','coverHealer','holdDefenseEX','combined'];
const results=[];
for (const [index,run] of runs.entries()) for (const state of run.bossStates.filter(x=>x.battle.enemies.some(e=>e.monsterId===bossId))) {
  const previous = run.stage7.sustain.slice(0,state.battleNumber-1).reduce((sum,x)=>sum+x.questions,0);
  const reference=run.stage7.sustain[state.battleNumber-1];
  assert.equal(reference.battle,state.battleNumber);
  const rows=[];
  for (const mode of modes) {
    const b=structuredClone(state.battle);
    const trial=createStage7(base,state.game,{verification:true,sources:master,run:{stage7Generation:STAGE7_GENERATION}});
    const {data,game}=trial;
    if(authored){
      assert.equal(b.round,0,'use a snapshot from the start of a battle');
      b.enemies=b.enemies.map(e=>e.monsterId===bossId?authored.authoredSylvanEnemy(data,e,{verification:true}):e);
    }
    const seed=Math.imul(source.seedStart+index,0x9e3779b1)>>>0;
    const answer=seededRng(seed^0x1e64c297);
    for(let n=0;n<previous;n++)answer();
    const enemies=new Map(), choices={}, release=[];
    const vitals=()=>game.party.map(m=>m.hp);
    const entry=vitals(),mpAtEntry=game.party.map(m=>m.mp);
    let questions=0,correctCount=0,ticks=0;
    while(!b.result&&questions<300&&ticks++<1500) {
      const enemyEvents=[];
      const before=vitals();
      if(!nextTurn(data,game,b,{onEnemyAction:(i,name)=>{enemies.set(name,(enemies.get(name)??0)+1); enemyEvents.push(name);}})) {
        if(enemyEvents.length)release.push({round:b.round,actions:enemyEvents,before,after:vitals()});
        break;
      }
      if(enemyEvents.length)release.push({round:b.round,actions:enemyEvents,before,after:vitals()});
      if(!prepareQuizAction(data,game,b))continue;
      const i=b.turn.i;
      const options=stage7Options(trial,b,i);
      let action=chooseAction(data,game,b,options);
      const foe=b.enemies.findIndex(e=>e.monsterId===bossId&&e.hp>0);
      const boss=b.enemies[foe];
      const warned=boss&&enemyIntent(data,boss,b.round).warning;
      const winding=boss?.redesignCharge?.round===b.round;
      const allies=game.party.map((m,j)=>({j,job:m.job,ratio:m.hp/maxHp(data,m)})).filter(m=>m.ratio>0).sort((a,z)=>a.ratio-z.ratio);
      const ready=options.ultimates.filter(o=>!o.reason);
      const available=id=>options.skills.some(o=>o.skill.id===id&&!o.reason);
      if(game.party[i].stage7Lead) {
        const defensive=mode==='holdDefenseEX'||mode==='combined';
        const preferred=warned&&defensive?'knight_U01':allies[0]?.ratio<.5?'white_mage_U01':'knight_U01';
        const pick=ready.find(o=>o.skill.id===preferred)??ready.find(o=>o.skill.id==='warrior_U01');
        if(pick&&foe>=0&&(!defensive||warned||allies[0]?.ratio<.5))
          action={type:'skill',skillId:pick.skill.id,target:foe};
      }
      const heal=options.skills.find(o=>!o.reason&&['heal','heal_all'].includes(o.skill.kind));
      if((mode==='earlyHeal'||mode==='combined')&&heal&&allies[0]?.ratio<.78)
        action={type:'skill',skillId:heal.skill.id,target:allies[0].j};
      else if((mode==='coverHealer'||mode==='combined')&&available('knight_A01')&&!warned) {
        const healer=allies.find(m=>m.job==='white_mage'&&m.j!==i&&m.ratio<.8);
        if(healer) action={type:'skill',skillId:'knight_A01',target:healer.j};
      }
      if((mode==='guard'||mode==='combined')&&winding&&
          !(data.skills.get(action.skillId)?.kind==='heal_all'||action.skillId==='knight_U01'||
            (mode==='combined'&&data.skills.get(action.skillId)?.kind==='heal')))
        action={type:'redesignGuard'};
      const id=action.skillId??action.itemId??action.type;
      choices[id]=(choices[id]??0)+1;
      const correct=answer()<rate;
      correctCount+=Number(correct);
      stage7Resolve(trial,b,action,{wordId:'synthetic-answer'},correct);
      questions++;
    }
    const row={mode,outcome:b.result,rounds:b.round,questions,correct:correctCount,entry,mpAtEntry,
      hp:vitals(),remainingEnemy:b.enemies.map(e=>e.hp),remainingMp:game.party.map(m=>m.mp),choices,
      enemyActions:Object.fromEntries(enemies),release};
    if(mode==='baseline'&&!authored) {
      assert.equal(row.questions,reference.questions,'campaign baseline question count');
      assert.equal(row.correct,reference.correct,'campaign baseline exact answer sequence');
      assert.equal(row.outcome,reference.outcome,'campaign baseline outcome');
      assert.equal(row.remainingMp.reduce((sum,v)=>sum+v,0),reference.endMpBeforeReward,'campaign baseline MP');
    }
    rows.push(row);
  }
  results.push({seed:source.seedStart+index,rate,battleNumber:state.battleNumber,previous,
    jobs:state.game.party.map(m=>m.job),startingItems:state.game.items,rows});
}
console.log(JSON.stringify(results,null,2));
