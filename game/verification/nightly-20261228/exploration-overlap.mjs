// Exact per-expedition encounter opportunity from authored counts & patterns.
// This is conditional on full route reached, no flee/re-roll, no player combat.
import fs from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {rareHabitatId,RARE_RATE} from '../../js/rare-species.js';
import {currentMonsterRole} from '../../js/enemy-placement-role.js';
import {bountyProbability} from '../../js/encounter.js';
const d=await loadLiveData(),out=process.argv[2]??'/tmp/exploration-overlap.json';
const all=[];
for(const n of d.worldRoutes.nodes.filter(n=>rareHabitatId(d,n.id)&&n.bounties.length)){
 const normal=d.dungeonFloors.filter(r=>r.dungeonId===n.id&&!r.worldFixedEncounter);
 const perFloor=Object.fromEntries(normal.map(row=>{const f=row.worldEncounter.formation;let eligible=0;for(const [c,w] of Object.entries(f.counts)){
  const ps=f.patterns.filter(p=>p.count===+c&&p.weight>0),total=ps.reduce((s,p)=>s+p.weight,0);
  if(w>0)eligible+=w/100*ps.filter(p=>p.enemies.every(id=>currentMonsterRole(d,id)==='normal')).reduce((s,p)=>s+p.weight,0)/total;
 }return [row.floor,eligible*RARE_RATE];}));
 const chance=skip=>1-Object.entries(perFloor).filter(([floor])=>+floor!==skip).reduce((v,[,p])=>v*(1-p),1);
 const noBounty=chance(0),whenBounty=n.bounties.reduce((s,b)=>s+b.floors.reduce((r,fl)=>r+chance(fl),0)/b.floors.length,0)/n.bounties.length;
 const arms=[0,70].map(lure=>{const bounty=bountyProbability(d,{party:[]},n.id,false,lure,d.worldRoutes.bountyChance);return{lure,bountyProbability:bounty,rareProbability:noBounty*(1-bounty)+whenBounty*bounty};});
 all.push({site:n.key,star:n.rank,noBounty,whenBounty,arms,rareDeltaPoints:100*(arms[1].rareProbability-arms[0].rareProbability)});
}
fs.writeFileSync(out,JSON.stringify(all,null,2));console.log(all.length,Math.min(...all.map(x=>x.rareDeltaPoints)),Math.max(...all.map(x=>x.rareDeltaPoints)),all.reduce((s,x)=>s+x.rareDeltaPoints,0)/all.length);
