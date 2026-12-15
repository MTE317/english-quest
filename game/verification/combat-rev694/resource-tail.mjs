// Native bounded stress test: defend-only equilibrium vs ordinary AI, no free consumables.
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { fixture, formations, prepareBenchmarkEnemies, profiles } from '../star-winrate/measure.mjs';
import { runBattle, remaining, seedFor } from '../difficulty-step5/replay-combat.mjs';
import { activeWorldEnemyCombatRules } from '../../js/dungeon.js';
import { createBattle, nextTurn, prepareQuizAction, resolvePending, setPending } from '../../js/battle.js';
import { horizonAllowance } from '../../js/horizon-skill-refresh.js';
import { assertExpeditionWeight } from '../../js/equipment-weight.js';
import { rngFor } from '../../../sim/balance.mjs';
const [starsArg='1,2,3,4,5,6,7',countArg='2',capArg='180']=process.argv.slice(2);
const stars=starsArg.split(',').map(Number),n=Number(countArg),cap=Number(capArg);
assert(stars.every(s=>s>=1&&s<=7)&&Number.isInteger(n)&&n>=1&&Number.isInteger(cap)&&cap>=24);
const d=await loadLiveData();
const rules=activeWorldEnemyCombatRules(d);
assert.equal(d.balance.enemy_concept_revision,1);
function defense(g,b,seed,accuracy){
  let enemyActions=0,questions=0,ticks=0,correct=0,blocked=0;
  const roll=rngFor(seed^0x5f3759df), tail=[];
  const hp=()=>remaining(d,g,b), fHp=()=>b.enemies.reduce((s,e)=>s+Math.max(0,e.hp),0);
  const start={...hp(),enemyHp:fHp()};
  while(!b.result&&questions<cap&&ticks++<cap*6+200){
    if(!nextTurn(d,g,b,{onEnemyAction(){enemyActions++;}}))break;
    if(!prepareQuizAction(d,g,b))continue;
    setPending(b,{type:'redesignGuard'},{wordId:'step9-verification-only'});
    const hit=roll()<accuracy;correct+=Number(hit);
    const result=resolvePending(d,g,b,hit);if(result?.blocked)blocked++;
    questions++;
    if(questions%12===0)tail.push({questions,enemyActions,...hp(),enemyHp:fHp()});
  }
  return {outcome:b.result==='win'?'win':b.result==='lose'?'loss':b.result==='fled'?'fled':'timeout',questions,
    enemyActions,rounds:b.round,correct,blocked,start,end:{...hp(),enemyHp:fHp()},tail:tail.slice(-6)};
}
for(const star of stars){
  const located=new Map();
  for(const node of d.worldRoutes.nodes.filter(s=>!s.pending&&s.rank===star)){
    const p=formations(d,node,1,6940901);
    for(const role of ['normal','strong','midboss','boss','bounty'])if(!located.has(role)&&p[role]?.[0])located.set(role,{node,f:p[role][0]});
  }
  for(const [role,{node,f}] of located){
    for(const stage of ['S2','S4']){
      const p=profiles.find(r=>r.star===star&&r.id===stage);
      const g0=fixture(d,p,{supplies:'starter'}).game;
      g0.items={}; // identical in both arms; expose sustainability without consumption or skill items.
      assertExpeditionWeight(d,g0,null);
      for(const accuracy of [.8,1])for(let i=0;i<n;i++){
        const seed=seedFor('defense-tail-694',star,role,stage,i);
        const make=()=>{
          const g=structuredClone(g0);
          const b=createBattle(d,g,{enemies:prepareBenchmarkEnemies(f.foes,{...rules,dungeonId:node.id,floor:f.floor}),
            seed,firstBattle:true,canFlee:false,horizonMpBudget:horizonAllowance(d,g)});
          assert.equal(b.playerSupportRules?.version,1);
          return [g,b];
        };
        const [ag,ab]=make(),[dg,db]=make();
        const ordinary=runBattle(d,ag,ab,seed,accuracy,'expert',{maxQuestions:cap});
        const guard=defense(dg,db,seed,accuracy);
        console.log(JSON.stringify({star,role,stage,accuracy,seed,fixture:true,cap,enemyCount:f.foes.length,ordinary,guard}));
      }
    }
  }
}
