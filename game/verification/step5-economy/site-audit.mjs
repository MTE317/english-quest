// All published sites, deterministic legal formations and real reward rolls.
// Conditional on victory, not a claim of combat wins.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {rollBattleLoot} from '../../js/loot.js';
import {makeEncounter} from '../../js/encounter.js';
import {dropRefreshRole} from '../../js/drop-refresh.js';
import {habitatPrice} from '../../js/guild-habitat.js';
import {habitatCompletionMultiplier} from '../../js/guild-habitat-rewards.js';
import {addRareEncounter} from '../../js/rare-species.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {sellPrice} from '../../js/town.js';
import {rngFor} from '../../../sim/balance.mjs';
const base=await loadLiveData(),pin={};pinEnemyStatPreview(base,pin);
const data=encounterStatsForRun(base,pin),g=createNewGame(data,defaultPartySpecs(data));
const trials=Number(process.env.TRIALS??20);
const r=x=>Math.round(x*100)/100;
const mean=(a,key)=>r(a.reduce((s,x)=>s+x[key],0)/a.length);
const sites=[];
for(const node of data.worldRoutes.nodes){
 const rows=data.dungeonFloors.filter(x=>x.dungeonId===node.id),samples=[];
 for(let seed=0;seed<trials;seed++){
  const rng=rngFor(8917+seed*8871),a={gold:0,sale:0,gear:0,mana:0,powder:0,essence:0};
  for(const row of rows){
   const es=makeEncounter(data,node.id,row.floor,rng);
   addRareEncounter({rareVersion:1,dungeonId:node.id,floor:row.floor,battleIndex:1,worldVisit:1},es,e=>dropRefreshRole(data,e),rng);
   for(const e of es){e.hp=0;if(e.rare)e.fled=true;}
   const loot=rollBattleLoot(data,g,node.id,row.floor,es,rng,{ruleSnapshot:g,route:rows});
   a.gold+=loot.gold;a.sale+=loot.gear.reduce((s,x)=>s+sellPrice(data,x),0);a.gear+=loot.gear.length;
   for(const m of loot.materials){if(m.id.startsWith('mana_star_'))a.mana+=m.count;if(m.id==='enchant_powder')a.powder+=m.count;if(data.essenceDefs.has(m.id))a.essence+=m.count;}
  }
  samples.push(a);
 }
 const gross=mean(samples,'gold'),fee=habitatPrice(data,node.id),shop=data.balance.equipment_economy;
 const sixGold=shop.workshopIncomeByStar[node.rank-1]*shop.enhance.goldIncomeRatios.slice(0,5).reduce((s,x)=>s+x,0)*6;
 sites.push({site:node.id,star:node.rank,region:node.region??1,battles:rows.length,gross,perBattle:r(gross/rows.length),
  sale:mean(samples,'sale'),mana:mean(samples,'mana'),gear:mean(samples,'gear'),essence:mean(samples,'essence'),powder:mean(samples,'powder'),
  fee,completion:fee*habitatCompletionMultiplier(node.rank),sixWeaponsGold:r(sixGold),sixWeaponsRuns:r(sixGold/gross),
  bountyRatios:(node.bounties??[]).map(b=>r((data.rewardProfiles[b.id]?.gold??b.rewardGold)/gross))});
}
const stars=[];
for(let star=1;star<=12;star++){
 const a=sites.filter(n=>n.star===star),range=key=>[Math.min(...a.map(x=>x[key])),Math.max(...a.map(x=>x[key]))];
 const bounty=a.flatMap(x=>x.bountyRatios);
 stars.push({star,sites:a.length,meanG:mean(a,'gross'),perBattle:range('perBattle'),variation:r(range('perBattle')[1]/range('perBattle')[0]),sixWeaponsRuns:mean(a,'sixWeaponsRuns'),
  meanMana:mean(a,'mana'),meanGear:mean(a,'gear'),meanEssence:mean(a,'essence'),meanPowder:mean(a,'powder'),
  bountyRatio:bounty.length?[Math.min(...bounty),Math.max(...bounty)]:[]});
}
console.log(JSON.stringify({version:base.worldEconomyVersion??0,trials,stars,sites},null,2));
