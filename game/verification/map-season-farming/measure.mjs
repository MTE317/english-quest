import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadData, rngFor } from '../../../sim/balance.mjs';
import { makeEncounter, makeWorldBountyOffer, planWorldBounty } from '../../js/encounter.js';
import { rollBattleLoot, materialsForEnemy } from '../../js/loot.js';
import { matchesNeed, parseMaterialNeed } from '../../js/town.js';
import { snapshotRewardProfile, activeRewardProfile } from '../../js/monster-rewards.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { essenceConversionTarget } from '../../js/essences.js';
import { craftAccess } from '../../js/workshop.js';
import { effectiveAlchemyRecipe, individualDefinition } from '../../js/individual-equipment.js';

const data=loadData({worldLayout:'map5'});
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
assert.equal(nodes.length,45);
const seasons=data.seasons.map(s=>s.id);
const samples=Number(process.env.EQ_FARM_SAMPLES??256);
assert.ok(Number.isInteger(samples)&&samples>0);
const game=createNewGame(data,defaultPartySpecs(data));
const affixGeneration=game.affixRulesGeneration;
assert.equal(affixGeneration,data.equipmentRules.activeAffixGeneration);
// Use a fresh save's rule generations without a party benefit/charm/affix/lure bonus.
game.party=[];
const count=(m,k,n=1)=>m.set(k,(m.get(k)??0)+n);
const sum=iter=>[...iter].reduce((a,b)=>a+b,0);
const sx=(xs)=>[...new Set(xs)].sort();
const round=n=>Number(n.toFixed(4));
const csv=(basename,rows)=>{
  const keys=Object.keys(rows[0]); const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  writeFileSync(new URL(basename,import.meta.url),keys.join(',')+'\n'+rows.map(x=>keys.map(k=>cell(x[k])).join(',')).join('\n')+'\n');
};
const pairs=[], sources=new Map(), structural=[], conversionSources=new Map();
const pools=new Map();
for(const node of nodes){
  const route=data.dungeonFloors.filter(r=>r.dungeonId===node.id);
  const opt=(node.bounties??[]);
  assert.equal(sum(route.map(r=>r.battles)),node.battles,node.id);
  const options=seasons.map(season=>{
    const memberships=new Map();
    const add=(id,role)=>{
      const roles=memberships.get(id)??new Set();
      roles.add(role);
      memberships.set(id,roles);
    };
    // Inspect the actual floor route (which incorporates fixed escorts). Chance-zero variants must not count.
    for(const row of route){
      if(row.worldFixedEncounter){
        for(const id of row.worldFixedEncounter.enemies)add(id,id===row.worldFixedEncounter.boss?'boss':'escort');
        continue;
      }
      if(row.lastBattleIsBoss&&node.bossId)add(node.bossId,'boss');
      if(row.battles===Number(row.lastBattleIsBoss))continue;
      const p=row.worldEncounter??node;
      if(p.formation) {
        for(const f of p.formation.patterns.filter(x=>x.weight>0&&p.formation.counts[x.count]>0)){
          const v=f.seasonal_variants?.[season];
          for(const [slot,id] of f.enemies.entries()) {
            if(!(v?.slot===slot&&v.chance===1))add(id,'normal');
          }
          if(v?.chance>0)add(v.to,'normal');
        }
      }else{
        for(const id of p.pool){
          const m=data.monsters.get(id);
          if(!['all',season].includes(m.season))continue;
          if(p.maxCountLevel!=null&&p.counts[0]===p.counts[1]&&m.fixedStats?.level>p.maxCountLevel)continue;
          add(id,'normal');
        }
      }
    }
    for(const b of opt)add(b.id,'bounty');
    return memberships;
  });
  for(const [s,season] of seasons.entries()){
    const setup=options[s];
    const possible=new Set();
    const sampleIds=new Set();
    for(const [id,roles] of setup)for(const role of roles){
      const m=data.monsters.get(id);
      structural.push({map:node.region??1,node:node.key,dungeon:node.name,season,id,enemy:m.name,role,types:m.types.join('|'),
        availableSeasons:seasons.filter((_,index)=>options[index].has(id)).join('|')});
      for(const m of materialsForEnemy(data,node.id,{monsterId:id,boss:role==='boss',bounty:role==='bounty',rewardProfile:snapshotRewardProfile(data,id)},()=>0))possible.add(m.id);
    }
    pools.set(node.key+':'+season,new Set([...setup].filter(([,roles])=>roles.has('normal')).map(([id])=>id)));
    let gold=0,bountyGold=0,gear=0,unique=0,high=0,bounties=0;
    const materialTotals=new Map(),materialHits=new Map(),uniqueGear=new Map(),equipTiers=new Map(),resourcePairCounts=new Map();
    for(let k=0;k<samples;k++){
      const rng=rngFor(414091+Number(node.key)*99109+k*7919+s*52897);
      const bounty=planWorldBounty(data,game,node,rng);
      let elites=0;
      const lap=new Map();
      game.nextUid=1;
      for(const row of route)for(let battle=0;battle<row.battles;battle++){
        const isBounty=bounty?.floor===row.floor&&bounty.battle===battle;
        const boss=row.lastBattleIsBoss&&battle===row.battles-1;
        const enemies=isBounty?makeWorldBountyOffer(data,node.id,row,bounty,season,rng).enemies:makeEncounter(data,node.id,row.floor,rng,{boss,season,elites:true,
          maxElites:Math.max(0,(data.monsterElites?.maxPerExpedition??Infinity)-elites),rowOverride:row});
        if(!isBounty)elites+=enemies.filter(e=>e.eliteId).length;
        for(const e of enemies)sampleIds.add(e.monsterId);
        for(const e of enemies)assert.ok(setup.has(e.monsterId)||isBounty&&row.worldEncounter?.pool.includes(e.monsterId),`${node.id}/${season} ${e.monsterId}`);
        const loot=rollBattleLoot(data,game,node.id,row.floor,enemies,rng,{route,affixGeneration});
        gold+=loot.gold;
        if(isBounty){
          bounties++;
          bountyGold+=activeRewardProfile(enemies.find(x=>x.bounty))?.gold??bounty.rewardGold;
        }
        gear+=loot.gear.length;
        for(const item of loot.gear){
          count(equipTiers,individualDefinition(data,item.id,affixGeneration)?.star??'?');
          if(item.rarity==='unique'){unique++;count(uniqueGear,item.id);}
          if(['origin','artifact','legendary','unique'].includes(item.rarity))high++;
        }
        for(const row of loot.materials)count(lap,row.id,row.count);
      }
      for(const [id,n] of lap){
        count(materialTotals,id,n);count(materialHits,id);
        const target=essenceConversionTarget(data,id);
        if(target)count(resourcePairCounts,target,n);
      }
    }
    for(const id of sx([...possible,...materialTotals.keys()])){
      const results=sources.get(id)??[];
      const hit=materialHits.get(id)??0;
      results.push({node:node.key,season,dungeon:node.name,battles:node.battles,
        perLap:round((materialTotals.get(id)??0)/samples),hit:round(hit/samples),
        battlesFirst:hit?round(node.battles*samples/hit):null});
      sources.set(id,results);
    }
    const avg=x=>round(x/samples);
    for(const [target,n] of resourcePairCounts){
      const found=conversionSources.get(target)??[];
      found.push({node:node.key,season,battles:node.battles,perLap:n/samples/data.essences.conversionCount});
      conversionSources.set(target,found);
    }
    const sumMats=(re)=>sum([...materialTotals].filter(([id])=>re.test(id)).map(([,q])=>q));
    const drops=[...equipTiers].sort((a,b)=>Number(a[0])-Number(b[0])).map(([id,n])=>`${id}:${avg(n)}`).join('|');
    pairs.push({map:node.region??1,node:node.key,dungeon:node.name,season,battles:node.battles,entrySeasonAllowed:!(node.seasons?.length)||node.seasons.includes(season),
      normalPool:pools.get(node.key+':'+season).size,observedEnemyIDs:sampleIds.size,grossGPerLap:avg(gold+bountyGold),
      gearPerLap:avg(gear),gearPerBattle:avg(gear/node.battles),legendaryOrBetterPerLap:avg(high),uniquePerLap:avg(unique),
      gearTierCountsPerLap:drops,uniqueIDs:[...uniqueGear].sort().map(([id,n])=>`${id}:${avg(n)}`).join('|'),
      matsPerLap:avg(sum(materialTotals.values())),stonesPerLap:avg(sumMats(/^enhancement_stone_[1-5]$/)),
      powderPerLap:avg(materialTotals.get('enchant_powder')??0),bountyShare:avg(bounties),
      essenceRawPerLap:[...resourcePairCounts].sort().map(([id,n])=>`${id}:${avg(n)}`).join('|')});
  }
}
const matRows=[...sources].sort().flatMap(([id,rows])=>rows.map(row=>({material:id,name:data.materials.get(id)?.name,...row,
  entrySeasonAllowed:pairs.find(p=>p.node===row.node&&p.season===row.season).entrySeasonAllowed})));
const overlap=[];
for(const [i,a] of nodes.entries())for(const b of nodes.slice(i+1))for(const season of seasons){
 const x=pools.get(a.key+':'+season),y=pools.get(b.key+':'+season);
 const common=[...x].filter(id=>y.has(id));
 const j=common.length/new Set([...x,...y]).size;
 if(j>=.5)overlap.push({a:a.key,b:b.key,season,aName:a.name,bName:b.name,shared:common.length,totalDifferent:new Set([...x,...y]).size,jaccard:round(j),ids:common.sort().join('|')});
}
const maxLv=Math.max(...data.ranks.map(r=>r.facilityCap));
const gearRecipes=[...data.equipment.values()].map(def=>craftAccess(data,def,maxLv)).filter(a=>a?.unlocked&&a.recipe).map(a=>a.recipe);
const recipes=[...gearRecipes,...data.alchemyRecipes.map(r=>effectiveAlchemyRecipe(data,r)).filter(r=>Number(r.workshop_rank)<=maxLv)];
assert.equal(new Set(recipes.map(r=>r.id)).size,recipes.length,'duplicate workshop recipe IDs');
const needs=new Map(), classes=new Map();
for(const recipe of recipes)for(const n of parseMaterialNeed(data,recipe.materials)){
 const group=n.id?needs:classes;
 const key=n.id??JSON.stringify({...n,count:undefined});
 const usage=group.get(key)??[];
 usage.push([recipe.id,n.count,Number(recipe.workshop_rank)]);group.set(key,usage);
}
const recommended=[...needs].sort().map(([material,usage])=>{
 const rowList=matRows.filter(r=>r.material===material&&r.entrySeasonAllowed);
 const best=[...rowList].filter(r=>r.battlesFirst!==null).sort((a,b)=>a.battlesFirst-b.battlesFirst)[0];
 const converted=(conversionSources.get(material)??[]).filter(r=>pairs.find(p=>p.node===r.node&&p.season===r.season).entrySeasonAllowed)
   .sort((a,b)=>a.battles/a.perLap-b.battles/b.perLap)[0];
 return {material,name:data.materials.get(material)?.name,recipes:usage.length,minimumFacility:Math.min(...usage.map(([, ,lv])=>lv)),maxRequired:Math.max(...usage.map(([,n])=>n)),recipesUsing:usage.map(([id])=>id).join('|'),
  status:best?'sampled':converted?'conversion-only':rowList.length?'candidate/no-hit':'no direct source',bestNode:best?.node??converted?.node,bestSeason:best?.season??converted?.season,
  bestMeanPerLap:best?.perLap??(converted?round(converted.perLap):null),bestLapHit:best?.hit,bestExpectedBattlesFirst:best?.battlesFirst,
  conversionOnlyBattlesPerUnit:converted&&!best?round(converted.battles/converted.perLap):null};
});
const allSourceRows=[...pairs].filter(r=>r.entrySeasonAllowed).map(row=>({
  ...row,
  materials:new Map(matRows.filter(r=>r.node===row.node&&r.season===row.season).map(r=>[r.material,r.perLap]))
}));
const classSummary=[...classes].sort().map(([key,usage])=>{
  const need=JSON.parse(key);
  const candidate=[...data.materials.keys()].filter(id=>matchesNeed(data,id,need));
  const found=allSourceRows.map(row=>{
    const total=sum(candidate.map(id=>(row.materials.get(id)??0)+(conversionSources.get(id)?.find(r=>r.node===row.node&&r.season===row.season)?.perLap??0)));
    return {...row,total};
  }).filter(row=>row.total>0).sort((a,b)=>a.battles/a.total-b.battles/b.total)[0];
  return {condition:need.text,recipes:usage.length,minimumFacility:Math.min(...usage.map(([, ,lv])=>lv)),
    maxRequired:Math.max(...usage.map(([,n])=>n)),recipesUsing:usage.map(([id])=>id).join('|'),
    status:found?'sampled':'no qualifying source',bestNode:found?.node,bestSeason:found?.season,
    bestMeanPerLap:found?round(found.total):null,battlesPerUnit:found?round(found.battles/found.total):null};
});
csv('routes.csv',pairs);
csv('enemy-season-membership.csv',structural);
csv('materials.csv',matRows);
csv('recipe-materials.csv',recommended);
csv('recipe-material-classes.csv',classSummary);
if(overlap.length)csv('similar-normal-pools.csv',overlap);
console.log(JSON.stringify({nodeSeasons:pairs.length,samples,totalLaps:pairs.length*samples,monsters:sx(structural.map(x=>x.id)).length,similarPools:overlap.length,requirements:recommended.length},null,2));
