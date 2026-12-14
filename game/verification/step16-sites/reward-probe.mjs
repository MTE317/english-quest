// Published native reward sampling, conditional on clearing each authored floor.
// This is not expected banked wealth, natural progression, or a boss success rate.
import assert from 'node:assert/strict';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { makeEncounter } from '../../js/encounter.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { battleRewards } from '../../js/battle.js';
import { rollBattleLoot } from '../../js/loot.js';
import { pinEnemyStatPreview, encounterStatsForRun } from '../../js/encounter-stat-preview.js';
import { rngFor } from '../../../sim/balance.mjs';

const trials=Number(process.argv[2]??64);
assert(Number.isInteger(trials)&&trials>0&&trials%4===0);
const live=await loadLiveData(), pin={};
pinEnemyStatPreview(live,pin);
const data=encounterStatsForRun(live,pin), g=createNewGame(data,defaultPartySpecs(data));
const nodes=data.worldRoutes.nodes;
assert.equal(nodes.length,45);
const seasons=['spring','summer','autumn','winter'];
const out=[];
for(const node of nodes){
  const floors=data.dungeonFloors.filter(r=>r.dungeonId===node.id);
  assert(floors.length,node.id);
  const byFloor=[];
  for(const row of floors){
    const totals={gold:0,xpPerCharacter:0,gear:0,materialUnits:0};
    for(let i=0;i<trials;i++){
      const seed=200147+Number(node.key)*9733+row.floor*271+123457*i;
      const rng=rngFor(seed);
      const enemies=makeEncounter(data,node.id,row.floor,rng,{boss:Boolean(row.worldFixedEncounter),season:seasons[i%4],elites:true});
      // Fixed reference level permits like-for-like modeled EXP; no leveling,
      // gear/learning multiplier, or resource gain is credited to this fixture.
      g.party.forEach(m=>{m.lv=1+10*(node.rank-1);m.equip={};});
      const reward=rollBattleLoot(data,g,node.id,row.floor,enemies,rng,{ruleSnapshot:g});
      const b={enemies,allies:g.party.map(()=>({statuses:{}}))};
      const {xp}=battleRewards(data,g,b,{dungeonId:node.id});
      totals.gold+=reward.gold;
      totals.xpPerCharacter+=xp.reduce((n,x)=>n+x,0)/xp.length;
      totals.gear+=reward.gear.length;
      totals.materialUnits+=reward.materials.reduce((n,m)=>n+m.count,0);
    }
    byFloor.push({floor:row.floor,battles:row.battles,boss:Boolean(row.worldFixedEncounter),
      ...Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,v/trials]))});
  }
  const whole=Object.fromEntries(['gold','xpPerCharacter','gear','materialUnits'].map(k=>[
    k,byFloor.reduce((n,row)=>n+row[k]*row.battles,0),
  ]));
  out.push({site:node.id,name:node.name,star:node.rank,floors:floors.length,
    prescribedFights:floors.reduce((n,f)=>n+f.battles,0),fixedFights:byFloor.filter(f=>f.boss).length,
    referenceLevel:g.party[0].lv,fee:data.worldRoutes.expeditionFee,trialsPerFloor:trials,whole,byFloor});
}
console.log(JSON.stringify({sites:out,itemPrices:Object.fromEntries([...data.items.values()]
  .filter(i=>Number.isFinite(i.price)&&i.price>0&&!i.alchemyV2).map(i=>[i.id,i.price]))}));
