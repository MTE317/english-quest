// Conditional full-clear Monte Carlo; actual A drop functions, authored enemy
// formations, one optional bounty replacement. Does not assert combat victory.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {chooseAuthoredFormation} from '../../js/encounter-shared.js';
import {currentMonsterRole,currentEncounterRole} from '../../js/enemy-placement-role.js';
import {makeRare,RARE_RATE} from '../../js/rare-species.js';
import {worldBattleGoldBudget} from '../../js/world-economy.js';
import {rollBattleMaterialA,rollClearMaterialA,MATERIAL_A_CONFIG as C} from '../../js/material-economy-a.js';
const d=await loadLiveData(),samples=Number(process.env.SAMPLES??500);
const rngFor=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const sites=d.worldRoutes.nodes.filter(n=>!n.pending);
const totals=Array.from({length:12},()=>({routes:0,battles:0,e:0,i:0,j:0,l:0,gold:0,zero:0,renewals:0}));
for(const [index,n] of sites.entries()){
 const rows=d.dungeonFloors.filter(r=>r.dungeonId===n.id),rare=makeRare(n.id),a=totals[n.rank-1],rng=rngFor(index+317);
 for(let trial=0;trial<samples;trial++){
  const out={};let gold=0,battles=0;
  const add=m=>{for(const [id,c] of Object.entries(m))out[id]=(out[id]??0)+c;};
  const slots=rows.flatMap(row=>Array.from({length:row.battles},()=>row));
  const possible=slots.flatMap((row,i)=>n.bounties?.some(b=>b.floors.includes(row.floor))&&!row.worldFixedEncounter?[i]:[]);
  const bounty=possible.length&&rng()<d.worldRoutes.bountyChance?possible[Math.floor(rng()*possible.length)]:-1;
  for(const [k,row] of slots.entries()){
   const ids=row.worldFixedEncounter?.enemies??chooseAuthoredFormation(row.worldEncounter.formation,rng,d).enemies;
   let enemies=ids.map(monsterId=>({monsterId,role:currentMonsterRole(d,monsterId)}));
   if(k===bounty){const b=n.bounties.find(b=>b.floors.includes(row.floor));enemies=[{monsterId:b.id,role:'bounty',bounty:true},...enemies.slice(0,2)];gold+=b.rewardGold;}
   const met=rare&&enemies.every(e=>e.role==='normal')&&rng()<RARE_RATE?rare:null;
   add(rollBattleMaterialA(n.id,n.rank,enemies,rng,{rare:met?.rare,rareType:met?.types[0]}));
   gold+=worldBattleGoldBudget(d,n.rank,enemies);battles++;
  }
  add(rollClearMaterialA(n.id,n.rank,false,rng));
  const count=pre=>Object.entries(out).filter(([id])=>id.startsWith(pre)).reduce((s,[,v])=>s+v,0);
  a.routes++;a.battles+=battles;a.renewals+=Math.ceil(battles/3);a.e+=count('equipment_stone_');a.i+=count('imprint_stone_');a.j+=count('adventure_jewel_');a.l+=count('star_luck_');a.gold+=gold;a.zero+=Number(!count('adventure_jewel_'));
 }
}
for(const [i,a] of totals.entries()){
 const avg=k=>a[k]/a.routes;
 console.log(JSON.stringify({star:i+1,samples:a.routes,battles:avg('battles'),equip:avg('e'),imprint:avg('i'),jewels:avg('j'),luck:avg('l'),gold:avg('gold'),zeroJewelRate:avg('zero'),conditions:[0,1,2,3].map(slots=>({slots,jewelCost:slots*C.jewelCosts[i]*avg('renewals'),jewelNet:avg('j')-slots*C.jewelCosts[i]*avg('renewals'),goldNet:avg('gold')-slots*C.jewelFeeByStar[i]*avg('renewals')}))}));
}
