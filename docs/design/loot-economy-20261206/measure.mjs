import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { data,nodes,proposal,rarities,sum,mean,stats,put,csv,sample,resources,directMaterials,sale,shards,enhancement,enhanceCost,enchantCost,attemptExpectation,workshopStages,rngFor } from './model.mjs';
import { parseAmounts } from '../../../game/js/csv.js';
import { stackSellPrice } from '../../../game/js/shop-selling.js';
import { runProfiles } from './profiles.mjs';
import { runReach } from './reach.mjs';
import { monsterLootSummary } from '../../../game/js/monster-rewards.js';

const samples=Number(process.env.EQ_SAMPLES??proposal.simulation.samplesPerSeasonDungeon);
assert.ok(Number.isInteger(samples)&&samples>0);
const sourceFiles=[];
function walk(path){for(const d of readdirSync(new URL('../../../'+path,import.meta.url),{withFileTypes:true})){const p=path+'/'+d.name;if(d.isDirectory())walk(p);else if(/\.(js|json|csv|mjs)$/.test(p))sourceFiles.push(p);}}
walk('data');walk('game/js');sourceFiles.push('sim/balance.mjs','sim/party-fixtures.mjs');
put('source-manifest.json',{baseCommit:proposal.baseCommit,node:process.version,seed:proposal.simulation.seed,samplesPerSeasonDungeon:samples,files:Object.fromEntries(sourceFiles.sort().map(p=>[p,createHash('sha256').update(readFileSync(new URL('../../../'+p,import.meta.url))).digest('hex')]))});
put('current-snapshot.json',{
  currency:data.balance.gold_economy,rarities:data.rarityTable,economy:[...data.economy.values()],enhance:data.enhanceRates,facilities:workshopStages(),enchantGrades:data.enchantGrades,ranks:data.ranks,
  bountyChance:data.worldRoutes.bountyChance,elites:data.monsterElites,battleGoldMultiplier:data.balance.loot.battle_gold_multiplier,expeditionFeeRate:data.balance.dungeon.expedition_fee_rate,
  newGameGold:data.balance.new_game.gold,bank:data.balance.bank,items:[...data.items.values()],bountyProfiles:Object.entries(data.rewardProfiles).filter(([,r])=>r.role==='bounty'),
  facilitiesDefinitions:data.facilities,alchemy:data.alchemyRecipes,
});
csv('material-prices.csv',[...data.materials.values()].map(m=>({id:m.id,name:m.name,kind:m.kind,star:m.rank,currentG:stackSellPrice(data,'material',m.id),recommendedG:m.kind==='workshop'?m.id.includes('fragment')||m.id==='enchant_powder'?1:3:stackSellPrice(data,'material',m.id)})));
const available=new Set();
for(const node of nodes)for(const id of node.habitat.map(x=>x.id)){
  const m=data.monsters.get(id);
  for(const x of monsterLootSummary(data,m).materials)available.add(x.id);
}
for(const [source,target] of Object.entries(data.essences.conversions))if(available.has(source))available.add(target);
csv('dedicated-recipes.csv',data.recipes.map(r=>{const d=data.equipment.get(r.id),missing=parseAmounts(r.materials).filter(x=>!available.has(x.id));return {id:r.id,name:d?.name,star:d?.star,workshop:r.workshop_rank,gold:r.gold,materials:r.materials,missingPublicSource:missing.map(x=>x.id),classification:'dedicated_recipe',sourceCheck:'static_union_possible_sources_not_joint_craftability'};}));
csv('dungeon-inputs.csv',nodes.map(n=>({key:n.key,id:n.id,name:n.name,map:n.region??1,star:data.dungeons.get(n.id).rank,battles:n.battles,enemyLevels:n.habitat.map(h=>data.monsters.get(h.id).fixedStats?.level).filter(Number.isFinite),fixed:n.fixedBattles,bounties:n.bounties,sections:n.sections,feeRate:data.balance.dungeon.expedition_fee_rate,habitatG:data.balance.guild_habitat.fees[n.id],drop:data.dropTables.get(n.id)})));
const saleRows=[],enhanceRows=[],stageRows=[];
for(let star=1;star<=12;star++){
  const def=[...data.equipment.values()].find(d=>d.star===star&&!d.unique&&!d.recipeId);
  for(let ri=0;ri<8;ri++)saleRows.push({star,rarity:rarities[ri],gold:sale(star,ri)});
  for(const version of ['current','recommended'])for(const target of [3,5,7,10])for(const loadout of ['one_weapon','twohand_party','shield_party','dual_party']){
    const weapon=enhancement(star,target,true,version),armor=enhancement(star,target,false,version);
    const w=loadout==='one_weapon'?1:loadout==='dual_party'?12:6,a=loadout==='one_weapon'?0:loadout==='shield_party'?42:36;
    const stones=weapon.stones.map(x=>x*(w+a));
    enhanceRows.push({star,version,target,loadout,pieces:w+a,expectedGold:weapon.gold*w+armor.gold*a,...Object.fromEntries(stones.map((x,i)=>['stone'+(i+1),x]))});
  }
  for(let from=0;from<10;from++)for(const version of ['current','recommended'])stageRows.push({star,version,from,to:from+1,stone:data.enhanceRates[from].stone_id,count:version==='current'?+data.enhanceRates[from].stone_count:proposal.enhance.stoneCounts[from],success:version==='current'?+data.enhanceRates[from].success_rate:proposal.enhance.successRates[from],expectedAttempts:attemptExpectation(version==='current'?+data.enhanceRates[from].success_rate:proposal.enhance.successRates[from]),weaponG:enhanceCost(star,from,true,version),otherG:enhanceCost(star,from,false,version)});
}
csv('recommended-sale.csv',saleRows);csv('enhancement-targets.csv',enhanceRows);csv('enhancement-steps.csv',stageRows);
csv('recommended-enchant.csv',Array.from({length:12},(_,i)=>({star:i+1,currentFullG:enchantCost(i+1,'full','current'),currentValueG:enchantCost(i+1,'value','current'),fullG:enchantCost(i+1),valueG:enchantCost(i+1,'value'),fullPowder:10,valuePowder:5})));

const reservoir=new Map(),seasonRows=[],dungeonRows=[],saleComparisons=[],dismantleComparisons=[],effectRows=[];
for(const node of nodes){
  const records=[];
  for(const [si,season] of data.seasons.entries()){
    const draws=[];
    for(let i=0;i<samples;i++)draws.push(sample(node,season.id,proposal.simulation.seed+Number(node.key)*100003+si*2000003+i*9176));
    records.push(...draws);
    for(const version of ['current','mass_only','recommended']){
      const metrics=draws.map(r=>metricsFor(r,version));
      for(const metric of Object.keys(metrics[0]))seasonRows.push({key:node.key,map:node.region??1,star:data.dungeons.get(node.id).rank,season:season.id,version,metric,...stats(metrics.map(r=>r[metric]))});
    }
  }
  // First 64 independent draws per season, reproducible bootstrap pool for profile ledgers.
  reservoir.set(node.key,records.filter((_,i)=>i%samples<Math.min(samples,64)));
  for(const version of ['current','mass_only','recommended']){
    const m=records.map(r=>metricsFor(r,version));
    for(const metric of Object.keys(m[0]))dungeonRows.push({key:node.key,map:node.region??1,star:data.dungeons.get(node.id).rank,version,metric,...stats(m.map(r=>r[metric]))});
  }
  for(const scheme of ['current','percent5','percent10','percent20','fixed','recommended']){
    const values=records.map(r=>sum(r.mass.map(g=>sale(g.star,g.ri,scheme,g.old))));
    saleComparisons.push({key:node.key,map:node.region??1,star:data.dungeons.get(node.id).rank,scheme,...stats(values),perBattle:mean(values)/node.battles,tenRunsMean:mean(values)*10,ratioToBattleGold:mean(values)/mean(records.map(r=>r.battleGold))});
  }
  for(const scheme of ['A','B','C','D','D2','E']){
    const f=[0,0,0,0,0];let powder=0,nothing=0;
    for(const r of records)for(const g of r.mass){const s=shards(g,scheme);f[s.stage-1]+=s.count;powder+=scheme==='E'?Math.max(1,g.powder):g.powder;if(s.count<1&&g.powder===0)nothing+=1-s.count;}
    dismantleComparisons.push({key:node.key,map:node.region??1,scheme,...Object.fromEntries(f.map((x,i)=>['fragments'+(i+1),x/records.length])),powder:powder/records.length,expectedEmpty:nothing/records.length,mode:'analytical_expected_count_over_actual_sampled_items'});
  }
  for(let ri=0;ri<8;ri++){
    const gears=records.flatMap(r=>r.mass.filter(g=>g.ri===ri));
    if(gears.length)effectRows.push({key:node.key,rarity:rarities[ri],n:gears.length,meanEffects:mean(gears.map(g=>g.effects)),effectPowder:mean(gears.map(g=>g.powder)),rarityPowder:[1,1,1,2,2,3,3,2][ri],combinedPowder:mean(gears.map(g=>Math.min(3,Math.max(g.powder,ri>=3?2:1)))),halfChancePowder:mean(gears.map(g=>g.powder))*.5});
  }
  console.log(`sampled ${node.key} MAP${node.region??1} ${records.length} expeditions`);
}
function metricsFor(r,version){
  const gears=version==='current'?r.current:r.mass, res=resources(gears,version==='recommended'?'recommended':'current'),direct=directMaterials(r.materials);
  return {battles:r.battles,enemies:r.enemies,strong:r.strong,bountyCount:r.bounties,gear:gears.length,gearPerBattle:gears.length/r.battles,battleGold:r.battleGold,bountyGold:r.bountyGold,allGearSale:res.sell,allMaterialSale:r.materialSale,fee:r.fee,allSellNet:r.battleGold+r.bountyGold+res.sell+r.materialSale-r.fee,powder:res.powder+direct.powder,
    ...Object.fromEntries(res.fragments.map((n,i)=>['fragments'+(i+1),n])),...Object.fromEntries(direct.stones.map((n,i)=>['directStone'+(i+1),n])),...Object.fromEntries(res.fragments.map((n,i)=>['stoneEquivalent'+(i+1),n/3+direct.stones[i]])),
    ...Object.fromEntries(rarities.map((n,i)=>[n,gears.filter(g=>g.ri===i).length]))};
}
csv('dungeon-results.csv',dungeonRows);csv('season-results.csv',seasonRows);csv('sale-comparison.csv',saleComparisons);csv('dismantle-comparison.csv',dismantleComparisons);csv('powder-comparison.csv',effectRows);
const mapRows=[];
for(let map=1;map<=5;map++)for(const version of ['current','mass_only','recommended']){
  const r=dungeonRows.filter(r=>r.map===map&&r.version===version);
  for(const metric of [...new Set(r.map(r=>r.metric))])mapRows.push({map,version,metric,equalDungeonMean:mean(r.filter(r=>r.metric===metric).map(r=>r.mean))});
}
csv('map-summary.csv',mapRows);
runProfiles(reservoir);
runReach(reservoir);
put('measurement-counts.json',{samplesPerSeasonDungeon:samples,expeditions:nodes.length*data.seasons.length*samples,versions:3,actualGameEncounterAndLoot:true,assumedVictories:true,bootstrapPerDungeon:Math.min(samples,64)*4});
