// Theoretical reward requirements, not recorded campaign wins or a gameplay patch.
import {loadLiveData} from './live-data.mjs';
import {xpToNext} from '../../js/character.js';
import {publicMonsterReward} from '../../js/monster-rewards.js';
const data=await loadLiveData();
const bands=[];
for(let star=1;star<=7;star++){
 const low=star*10-9,high=star*10;
 const xp=Array.from({length:high-low},(_,i)=>xpToNext(data,low+i)).reduce((a,b)=>a+b,0);
 const nodes=data.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star);
 const distinct=[...new Set(nodes.flatMap(n=>(n.habitat??[]).map(e=>e.id)))];
 const ordinary=distinct.filter(id=>['normal','seasonal'].includes(data.monsterMaterialDrops?.drops.get(id)?.role));
 const vals=ordinary.map(id=>publicMonsterReward(data,data.monsters.get(id))).filter(Boolean);
 const median=a=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length/2)-1];
 for(const N of [15,20,30,40,50]) bands.push({star,low,high,normalSpecies:vals.length,
  levelEntryXp:xpToNext(data,low),netXpGoal:xp,battles:N,xpPerWinExact:Math.ceil(xp/N),
  baseExpPerSpeciesMedian:median(vals.map(x=>x.exp)),baseApPerSpeciesMedian:median(vals.map(x=>x.ap)),
  hypothetical3EnemyWinsExp:median(vals.map(x=>x.exp))*3,
 });
}
console.log(Object.keys(bands[0]).join(','));
for(const row of bands) console.log(Object.values(row).join(','));
