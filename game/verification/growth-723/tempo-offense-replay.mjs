// Paired native expedition sensitivity. Only modifies freshly built enemies in memory.
import assert from 'node:assert/strict';
import {readSnapshots, expedition, legalRoute} from '../difficulty-step5/replay.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {dropRefreshRole} from '../../js/drop-refresh.js';

const [source,group='screen',rate='80',count='2',limit='0',offense='current']=process.argv.slice(2);
assert(source&&['screen','holdout'].includes(group));
const n=Number(count),accuracy=Number(rate),maxParties=Number(limit);
assert(Number.isInteger(n)&&n>0&&[65,80,95].includes(accuracy)&&Number.isInteger(maxParties)&&maxParties>=0);
const data=await loadLiveData();
assert(['current','pr753'].includes(offense));
const scope=new Set(['map1_grassland','map1_field','map1_well','map1_old_road']);
const targets=data.worldRoutes.nodes.filter(x=>x.rank===1&&scope.has(x.id)&&!x.pending&&data.dungeonFloors.some(d=>d.dungeonId===x.id));
const eligible=readSnapshots(source).filter(x=>x.star===1&&['S0','S1'].includes(x.stage)&&!x.diary);
const parties=eligible.filter((x,i)=>x.stage!=='S0'||eligible.findIndex(y=>y.stage==='S0'&&y.profile===x.profile&&y.composition===x.composition)===i);
let pairs=0;
for(const party of (maxParties?parties.slice(0,maxParties):parties))for(const target of targets) {
 const route=legalRoute(data,party.game,target);
 if(!route||(party.goldSpendable??party.game.gold)<data.worldRoutes.expeditionFee)continue;
 for(let i=0;i<n;i++){
  const seed=seedFor('offense-tempo-753',group,target.id,i);
  const variants={};
  for(const mul of [1,.88]){
   let eligibleBattles=0,changedEnemies=0;
   const diagnostic={before({data:runData,battle,run,role}){
    if(!scope.has(run.dungeonId)||role!=='normal')return;
    eligibleBattles++;
    for(const enemy of battle.enemies){
     if(dropRefreshRole(runData,enemy)!=='normal')continue;
     assert.equal(enemy.hp,enemy.maxHp,'fresh encounter expected');
     const hp=Math.max(1,Math.round(enemy.maxHp*mul));
     if(hp!==enemy.maxHp)changedEnemies++;
     enemy.hp=enemy.maxHp=hp;
    }
   }};
   const r=expedition(data,party,target,seed,accuracy,{route,diagnostic});
   assert(!r.unobserved);
   const {outcome,questions,rounds,endingKnockouts,knockouts,battles,mpSpent,hpSpent,bossReached,bossWon,midbossReached,midbossWon}=r;
   variants[mul]={outcome,questions,rounds,endingKnockouts,knockouts,battles,mpSpent,hpSpent,bossReached,bossWon,midbossReached,midbossWon,eligibleBattles,changedEnemies};
  }
  assert.equal(variants[1].changedEnemies,0);
  console.log(JSON.stringify({site:target.id,party:party.id,stage:party.stage,profile:party.profile,offense,accuracy,group,seed,variants}));
  pairs++;
 }
}
assert(pairs,'No legal paired expeditions');
