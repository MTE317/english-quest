import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {data,nodes,csv,put,write,rngFor,stats,mean,OUT} from './common.mjs';
import {makeEncounter,planWorldBounty,makeWorldBountyOffer} from '../../../game/js/encounter.js';
import {rollBattleLoot} from '../../../game/js/loot.js';
import {monsterLootSummary} from '../../../game/js/monster-rewards.js';
import {parseAmounts,parseCsv} from '../../../game/js/csv.js';
const N=Number(process.env.EQ_SUPPLY_N??256), records=[],sources=new Map(),available=new Set(),missingCommon=[];
for(const n of nodes)for(const h of n.habitat){const m=data.monsters.get(h.id);for(const reward of monsterLootSummary(data,m).materials){available.add(reward.id);const mat=data.materials.get(reward.id);if(mat.kind!=='common')continue;const s=sources.get(mat.id)??{id:mat.id,name:mat.name,rank:mat.rank,kind:mat.kind,origins:[],maps:[],dungeons:[],seasons:[],old:data.essences.conversions[mat.id]??null};s.origins.push({id:m.id,name:m.name,types:m.types,element:m.element??m.attackElement??'',role:m.role});s.maps.push(n.region??1);s.dungeons.push(n.key);s.seasons.push(m.season);sources.set(mat.id,s);}if(!m.materialCommon)missingCommon.push({monster:m.id,role:m.role,dungeon:n.key});}
for(const s of sources.values()){s.origins=[...new Map(s.origins.map(x=>[x.id,x])).values()];for(const k of ['maps','dungeons','seasons'])s[k]=[...new Set(s[k])];assert(s.old,s.id);}
for(const node of nodes)for(const [si,season]of data.seasons.entries())for(let i=0;i<N;i++){
 const seed=20261206+Number(node.key)*100003+si*2000003+i*9176,rng=rngFor(seed),lootRng=rngFor(seed^0x65789432),game={party:[],storage:{gear:[],materials:{}},nextGearUid:1},route=data.dungeonFloors.filter(r=>r.dungeonId===node.id),bounty=planWorldBounty(data,game,node,rng);
 const record={dungeon:node.key,map:node.region??1,season:season.id,battles:0,enemies:0,bounties:0,materials:{}};let elites=0;
 for(const row of route)for(let bi=0;bi<row.battles;bi++){
  const isBounty=bounty?.floor===row.floor&&bounty.battle===bi;
  const enemies=isBounty?makeWorldBountyOffer(data,node.id,row,bounty,season.id,rng).enemies:makeEncounter(data,node.id,row.floor,rng,{boss:row.lastBattleIsBoss&&bi===row.battles-1,season:season.id,elites:true,maxElites:Math.max(0,data.monsterElites.maxPerExpedition-elites),rowOverride:row});
  elites+=enemies.filter(e=>e.eliteId).length;record.battles++;record.enemies+=enemies.length;record.bounties+=Number(isBounty);
  const loot=rollBattleLoot(data,game,node.id,row.floor,enemies,lootRng,{route});for(const r of loot.materials)record.materials[r.id]=(record.materials[r.id]??0)+r.count;
 }records.push(record);
}
const averages=new Map();for(const s of sources.values()){const by=nodes.map(n=>({key:n.key,map:n.region??1,rate:mean(records.filter(r=>r.dungeon===n.key).map(r=>r.materials[s.id]??0))}));averages.set(s.id,by);s.equalDungeonMean=mean(by.map(r=>r.rate));s.bestDungeon=by.sort((a,b)=>b.rate-a.rate)[0];}
// Changes are explicit and minimal, from measured surplus. Keep all other mappings.
const mapping={...data.essences.conversions};const changes=[];
function shift(from,to,stage,choose=null){const donors=[...sources.values()].filter(s=>s.old===`essence_${from}_${stage}`&&s.seasons.includes('all')&&!changes.some(c=>c.id===s.id)).sort((a,b)=>b.equalDungeonMean-a.equalDungeonMean);const remaining=donors.length;if(remaining<2)return;const selected=(choose?donors.find(s=>s.id===choose):donors.find(s=>!s.origins.some(o=>o.role==='bounty')))??donors[0];mapping[selected.id]=`essence_${to}_${stage}`;changes.push({id:selected.id,from:selected.old,to:mapping[selected.id],reason:`第${stage}段階の${from}集中を緩和し${to}の通年周回先を追加（素材★・敵性能不変）`});}
shift('wind','spirit',1,'wind_spirit_mat');shift('machine','ice',2,'map5_alloy_jargo_mat');shift('machine','water',2,'map4_melt_kryot_mat');shift('machine','spirit',2,'map5_core_zenith_mat');shift('wind','fire',1,'m03_001_mat');shift('machine','wind',2,'map5_trans_mill_mat');shift('machine','light',2,'map4_obsid_sord_mat');
const proposal=Object.fromEntries([...sources.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(s=>[s.id,mapping[s.id]]));write('material-conversions.json',{schemaVersion:1,scope:'public MAP1-5 obtainable common materials only; overlay, not full replacement',conversionCount:5,conversions:proposal});
csv('material-conversions.csv',[...sources.values()].map(s=>({...s,new:mapping[s.id],reason:changes.find(c=>c.id===s.id)?.reason??'維持',expectedEssencePerEqualDungeon:s.equalDungeonMean/5})));csv('conversion-changes.csv',changes);
csv('no-common-material.csv',missingCommon);
const detailed=[],summary=[];for(const version of ['current','proposed'])for(const n of nodes)for(const season of data.seasons){const sample=records.filter(r=>r.dungeon===n.key&&r.season===season.id);for(const e of data.essenceDefs.values()){
 const ids=[...sources.values()].filter(s=>(version==='current'?s.old:mapping[s.id])===e.id).map(s=>s.id);
 const amounts=sample.map(r=>ids.reduce((v,id)=>v+(r.materials[id]??0),0));const a=stats(amounts),battleCount=mean(sample.map(r=>r.battles));
 detailed.push({version,dungeon:n.key,name:n.name,map:n.region??1,season:season.id,essence:e.id,stage:e.essenceStage,sourceCount:ids.filter(id=>sources.get(id).dungeons.includes(n.key)).length,materialsMean:a.mean,materialsPerBattle:a.mean/battleCount,longRunEssencePerRun:a.mean/5,emptyInventoryWholeEssenceMean:mean(amounts.map(x=>Math.floor(x/5))),battlesPerEssence:a.mean>0?5*battleCount/a.mean:null,p05:a.p05,p50:a.p50,p95:a.p95,se:a.se});
}}
for(const version of ['current','proposed'])for(let map=1;map<=5;map++)for(const e of data.essenceDefs.values()){
 const rs=detailed.filter(r=>r.version===version&&r.map===map&&r.essence===e.id);summary.push({version,map,essence:e.id,stage:e.essenceStage,equalDungeonSeasonMean:mean(rs.map(r=>r.longRunEssencePerRun)),bestDungeonSeason:rs.sort((a,b)=>b.longRunEssencePerRun-a.longRunEssencePerRun)[0]?.dungeon,bestRate:Math.max(...rs.map(r=>r.longRunEssencePerRun))});
}
csv('supply-dungeon-season.csv',detailed);csv('supply-map.csv',summary);
const coverage=[];for(const e of data.essenceDefs.values())for(const version of ['current','proposed']){const src=[...sources.values()].filter(s=>(version==='current'?s.old:mapping[s.id])===e.id),rates=nodes.map(n=>({dungeon:n.key,rate:mean(detailed.filter(r=>r.version===version&&r.dungeon===n.key&&r.essence===e.id).map(r=>r.longRunEssencePerRun))}));coverage.push({version,essence:e.id,stage:e.essenceStage,sources:src.length,yearRoundSources:src.filter(s=>s.seasons.includes('all')).length,equalDungeonRate:mean(rates.map(r=>r.rate)),best:rates.sort((a,b)=>b.rate-a.rate)[0]});}csv('supply-coverage.csv',coverage);
const recipeRows=[];for(const [kind,recipes]of [['craft',data.recipes],['alchemy',data.alchemyRecipes]])for(const r of recipes){const needs=parseAmounts(r.materials??'');for(const need of needs){const e=data.essenceDefs.get(need.id);if(!e)continue;for(const version of ['current','proposed']){const best=coverage.find(c=>c.essence===e.id&&c.version===version),otherMissing=needs.filter(x=>!data.essenceDefs.has(x.id)&&!available.has(x.id)&&!data.items.has(x.id));recipeRows.push({kind,recipe:r.id,name:r.name??data.equipment.get(r.id)?.name,star:data.equipment.get(r.id)?.star??Number(r.workshop_rank),essence:need.id,count:need.count,version,sources:best.sources,yearRound:best.yearRoundSources,expectedRunsLongRun:best.best.rate>0?need.count/best.best.rate:null,otherMissing:otherMissing.map(x=>x.id),feasibleEssence:best.yearRoundSources>0});}}}csv('recipe-demand.csv',recipeRows);
const demand=[];for(const c of coverage.filter(c=>c.version==='proposed'))for(const reserve of [0,.25,.5])for(const attempts of [1,5,10]){const demandCount=attempts+1+2;demand.push({essence:c.essence,reserve,rerolls:attempts,craft:1,alchemy:2,totalEssences:demandCount,bestRuns:c.best.rate>0?demandCount/(c.best.rate*(1-reserve)):null,assumption:'one dedicated recipe (1) + alchemy (2) + targeted rerolls; reserve common material for other uses'});}csv('demand-sensitivity.csv',demand);
const targetCost=[];
for(const c of coverage.filter(c=>c.version==='proposed')){
 const familyId=data.essenceDefs.get(c.essence).essenceFamily;
 const probs=readFileSync(OUT+'/roll-probabilities.csv','utf8');
 // CSV parsing through the same parser as production.
 const rows=parseCsv(probs).rows.filter(r=>r.slot==='weapon'&&r.rarity==='rare'&&r.essence===familyId&&r.boost==='4');
 if(rows.length){const r=rows[0],p=Number(r.pExact);targetCost.push({essence:c.essence,target:r.target,pExact:p,expectedRerolls:p?1/p:null,bestDungeon:c.best.dungeon,essencePerRun:c.best.rate,expectedRuns:p&&c.best.rate?1/p/c.best.rate:null,interpretation:'repeated full rerolls of rare weapon; cost-free values not assumed; powder/gold excluded; use dropped matching items + value reroll when expensive'});}
}
csv('target-farming.csv',targetCost);
put('supply-counts.json',{samplesPerDungeonSeason:N,expeditions:records.length,monsters:new Set(nodes.flatMap(n=>n.pool)).size,commonMaterials:sources.size,changes:changes.length,seed:20261206,allVictoryAssumption:true,actualEncounterAndLoot:true,allYearTier1And2:coverage.filter(c=>c.version==='proposed'&&c.stage<=2).every(c=>c.yearRoundSources>0),missingTier3:coverage.filter(c=>c.version==='proposed'&&c.stage===3&&c.sources===0).map(c=>c.essence)});
console.log('supply complete',records.length,changes);
