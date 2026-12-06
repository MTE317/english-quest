import assert from 'node:assert/strict';
import { loadData, rngFor } from '../../../sim/balance.mjs';
import { makeEncounter } from '../../js/encounter.js';
import { rollBattleLoot } from '../../js/loot.js';
import { sellPrice } from '../../js/town.js';
import { stackSellPrice } from '../../js/shop-selling.js';
import { bulkDismantleYield } from '../../js/workshop.js';
import { STONE_STAGES, stoneFragmentId } from '../../js/workshop-materials.js';

const data=loadData({worldLayout:'map5'}), legacy=structuredClone(data);
delete legacy.balance.equipment_economy;
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
assert.equal(nodes.length,45);
const trials=16, stats=new Map();
const sum=(a)=>a.reduce((x,y)=>x+y,0);
function quote(d, gear) {
  const yieldRow=bulkDismantleYield(d,gear);
  return { sell:sum(gear.map(g=>sellPrice(d,g))),
    salvage:yieldRow.powder*stackSellPrice(d,'material','enchant_powder')+
      sum(STONE_STAGES.map((s,i)=>(yieldRow.fragments[s.name]??0)*stackSellPrice(d,'material',stoneFragmentId(i+1)))),
    highFragments:yieldRow.fragments[STONE_STAGES[4].name]??0 };
}
for (const node of nodes) {
  const region=node.region??1;
  const floors=data.dungeonFloors.filter(r=>r.dungeonId===node.id);
  for (const [j, season] of data.seasons.entries()) for(let i=0;i<trials;i++){
    const rng=rngFor(57223+379*Number(node.key)+2917*j+9199*i), game={party:[],nextUid:1};
    const gear=[];let gold=0;
    for (const row of floors) for(let b=0;b<row.battles;b++){
      const enemies=makeEncounter(data,node.id,row.floor,rng,{boss:row.lastBattleIsBoss&&b===row.battles-1,season:season.id,elites:false});
      const loot=rollBattleLoot(data,game,node.id,row.floor,enemies,rng,{route:floors});
      gear.push(...loot.gear);gold+=loot.gold;
    }
    const left=quote(legacy,gear), right=quote(data,gear);
    const totals=stats.get(region)??{n:0,gear:0,gold:0,sellBefore:0,sellAfter:0,salvageBefore:0,salvageAfter:0,fragmentVAfter:0};
    totals.n++;totals.gear+=gear.length;totals.gold+=gold;
    totals.sellBefore+=left.sell;totals.sellAfter+=right.sell;
    totals.salvageBefore+=left.salvage;totals.salvageAfter+=right.salvage;totals.fragmentVAfter+=right.highFragments;
    stats.set(region,totals);
  }
}
console.log('map,trials,gear,combatGold,allSaleBefore,allSaleAfter,allSalvageResaleBefore,allSalvageResaleAfter,fragmentVAfter');
for (const [map,m] of stats) console.log([map,m.n,...['gear','gold','sellBefore','sellAfter','salvageBefore','salvageAfter','fragmentVAfter'].map(k=>(m[k]/m.n).toFixed(2))].join(','));
