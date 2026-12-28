// Per-site, 30 seeded full clears of published battle formations.
// No bounty, gold bonuses, sales, healing costs or learning/guild income.
// Monster lure uses actual encounter and defeat records between fights.
import {loadLiveData} from './live-data.mjs';
import {makeEncounter} from '../../js/encounter.js';
import {goldForEnemy} from '../../js/loot.js';
import {EXPLORATION_FEES} from '../../js/exploration-effects.js';
import {seededRng} from '../../tests/helpers.js';
const d=await loadLiveData();
console.log('star,sites,monster_fee,discovery_fee,combined_fee,baseline_min_site_mean,baseline_mean,lure_min_site_mean,lure_mean,max_combined_fee_pct');
for(let s=1;s<=12;s++){
 const baseline=[],lure=[];
 for(const n of d.worldRoutes.nodes.filter(n=>n.rank===s&&!n.pending)){
  const rows=d.dungeonFloors.filter(x=>x.dungeonId===n.id);
  for(const [enabled,results] of [[false,baseline],[true,lure]]){
   const r=seededRng(42);let total=0;
   for(let i=0;i<30;i++){
    const game={catalog:{monsters:[],defeats:{}}};
    for(const row of rows){
     const enemies=makeEncounter(d,n.id,row.floor,r,{boss:row.lastBattleIsBoss,rowOverride:row,monsterLure:enabled?game:null});
     total+=enemies.reduce((sum,x)=>sum+goldForEnemy(d,n.id,x,r,rows,enemies),0);
     for(const e of enemies){if(!game.catalog.monsters.includes(e.monsterId))game.catalog.monsters.push(e.monsterId);game.catalog.defeats[e.monsterId]=(game.catalog.defeats[e.monsterId]??0)+1;}
    }
   }
   results.push(total/30);
  }
 }
 const a=EXPLORATION_FEES.monster[s-1],b=EXPLORATION_FEES.discovery[s-1];
 const stats=x=>[Math.round(Math.min(...x)),Math.round(x.reduce((u,v)=>u+v,0)/x.length)];
 const fraction=(a+b)/Math.min(...baseline,...lure)*100;
 if(fraction>11)throw Error('Exploration fee too high at star '+s);
 console.log([s,baseline.length,a,b,a+b,...stats(baseline),...stats(lure),fraction.toFixed(2)].join(','));
}
