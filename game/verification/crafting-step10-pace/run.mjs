// STEP10 crafting pace and material competition. Verification only.
// Inputs: actual successful-return loot streams from the companion supply runner.
// Regional route counters are conditional on all supplied runs completing; not a
// combat difficulty / legal natural-level campaign claim.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {gearDef,canEquip,equipFromStorage} from '../../js/character.js?v=collection-xp-d-1';
import {equipmentWeight} from '../../js/equipment-weight.js?v=gear12-1';
import {FIXED_EQUIPMENT_SCHEMA} from '../../js/fixed-equipment.js?v=fixed-equipment-v1';
import {equipmentRecipe,quoteEquipmentCraft,executeEquipmentCraft} from '../../js/crafting-recipes-v1.js';
import {magicStoneCatalog,magicStoneCapacity} from '../../js/magic-stone-catalog.js';
import {magicStoneContext} from '../../js/magic-stone-town.js';
import {magicStoneRecipeUnlockStar} from '../../js/magic-stone-unlocks.js';
import {quoteMagicStoneCraft,planMagicStoneCommand} from '../../js/magic-stone-transactions.js';
import {MAGIC_CORE_IDS,planMagicCorePayment} from '../../js/magic-stone-core-payment.js?v=magic-stone-economy-2';
import {CRAFT_DROP_ROWS,CRAFT_RARE_ROWS} from '../../js/crafting-loot-v1-data.js';
import {catalystSources} from '../../js/fixed-equipment-economy.js?v=loot-search-1';
import {BOSS_GEAR,LEGEND_DROPS} from '../../js/boss-crafting-v1-data.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../../js/magic-stone-unique-data.js';
const args=process.argv.slice(2),arg=(name,def)=>{let i=args.indexOf(name);return i<0?def:args[i+1];};
const out=arg('--out','verification/crafting-step10-pace/results'),input=arg('--supply',null);
const salt=Number(arg('--seed',20270102)),bossTrials=Number(arg('--boss-trials',2000)),maxBoss=Number(arg('--boss-cap',1000));
const maxRegion=Number(arg('--region-cap',200)),regionTrials=Number(arg('--region-trials',6)),selectedStars=(arg('--stars','1,2,3,4,5,6,7,8,9,10,11,12').split(',').map(Number)),baseChecks=[1,3,5,10,20],extraChecks=[50,100,200].filter(x=>x<=maxRegion),checkpoints=[...baseChecks,...extraChecks];
assert.ok(Number.isInteger(bossTrials)&&bossTrials>0&&maxBoss>=20&&maxRegion>=20&&Number.isInteger(regionTrials)&&regionTrials>0&&selectedStars.every(x=>Number.isInteger(x)&&x>=1&&x<=12)&&new Set(selectedStars).size===selectedStars.length);
fs.mkdirSync(out,{recursive:true});
const d=await loadLiveData({fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true,craftingNoQualityV1:true});
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const mk=(star,stock={},gold=0,lv=star*10)=>{const g=createNewGame(d,defaultPartySpecs(d));g.magicStoneRecipeProgress={star,pendingFrom:null};g.gold=gold;g.storage.materials={...stock};g.discoveredMaterials={...Object.fromEntries(Object.entries(stock).filter(([,n])=>n>0).map(([id])=>[id,true]))};for(const m of g.party)m.lv=Math.min(120,lv);return g;};
const hash=(...ss)=>ss.join('|').split('').reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261);
const random=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
const quantile=(sorted,q)=>sorted.length?sorted[Math.max(0,Math.ceil(sorted.length*q)-1)]:null;
const stats=values=>{const a=[...values].filter(Number.isFinite).sort((x,y)=>x-y);return {n:a.length,mean:a.length?a.reduce((x,y)=>x+y,0)/a.length:null,p10:quantile(a,.1),median:a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null,p90:quantile(a,.9),p95:quantile(a,.95),min:a[0]??null,max:a.at(-1)??null};};
const outcomeStats=(values,cap)=>{const hits=values.filter(Number.isFinite);return {trials:values.length,complete:hits.length,censored:values.length-hits.length,cap,successfulOnly:stats(hits),restrictedMean:stats(values.map(x=>x??cap)).mean,medianUnconditional:quantile([...values].map(x=>x??Infinity).sort((a,b)=>a-b),.5)===Infinity?null:quantile([...values].map(x=>x??Infinity).sort((a,b)=>a-b),.5),p90Unconditional:quantile([...values].map(x=>x??Infinity).sort((a,b)=>a-b),.9)===Infinity?null:quantile([...values].map(x=>x??Infinity).sort((a,b)=>a-b),.9),byTrip:Object.fromEntries([...baseChecks,50,100,200].filter(n=>n<=cap).map(n=>[n,values.filter(x=>x!=null&&x<=n).length/values.length]))};};
const routes=d.fixedEquipmentCatalog.models.flatMap(m=>equipmentRecipe(m.id).routes.map(r=>({model:m,itemId:m.id,...r})));
const ordinary=routes.filter(r=>r.type!=='boss'),boss=routes.filter(r=>r.type==='boss');
const stones=magicStoneCatalog.listItems().map(m=>{const r=d.magicStoneRecipesV1.get(m.itemId);return {item:m,recipe:r,star:magicStoneRecipeUnlockStar(r)};});
assert.equal(d.fixedEquipmentCatalog.size,1499);assert.equal(ordinary.length,1651);assert.equal(boss.length,42);assert.equal(stones.length,738);assert.equal(ordinary.filter(r=>r.type==='advance').length,194);
const perStar=new Map(Array.from({length:12},(_,i)=>[i+1,ordinary.filter(r=>r.sourceStar===i+1)]));
const stonesByStar=new Map(Array.from({length:12},(_,i)=>[i+1,stones.filter(r=>r.star===i+1)]));
const usable=(stock,ingredients)=>ingredients.every(m=>MAGIC_CORE_IDS.includes(m.id)?planMagicCorePayment(stock,m.id,m.qty).payments.every(x=>x.missing===0):(stock[m.id]??0)>=m.qty);
const firstOption=(r,gold,stock,star)=>r.gold<=gold&&(r.requiredProgressStar==null||star>=r.requiredProgressStar)?r.options.find(o=>usable(stock,o.ingredients)):undefined;
const firstStone=(s,gold,stock,star)=>s.star<=star&&s.recipe.gold<=gold?s.recipe.options.findIndex(o=>usable(stock,o)):-1;
const add=(a,b,sign=1)=>{for(const [id,n] of Object.entries(b??{})){a[id]=(a[id]??0)+sign*n;if(a[id]<0)throw Error('negative earned stock: '+id);if(a[id]===0)delete a[id];}};
const counts=(rs,ss,gold,stock,star)=>({gear:Object.fromEntries(['normal','special','advance'].map(t=>[t,{targets:rs.filter(r=>r.type===t).length,affordable:rs.filter(r=>r.type===t&&firstOption(r,gold,stock,star)).length}])),stones:{targets:ss.length,affordable:ss.filter(s=>firstStone(s,gold,stock,star)>=0).length},stonesUnlocked:{targets:stones.filter(s=>s.star<=star).length,affordable:stones.filter(s=>s.star<=star&&firstStone(s,gold,stock,star)>=0).length}});
// Full authored recipe quote coverage; funded synthetic fixture only. Actual
// engine calls check exact cost, route/option ID and material debits.
const allIds=[...d.materials.keys()],fund=Object.fromEntries(allIds.map(id=>[id,1000]));
let quoteChecks=0,stoneQuoteChecks=0;
const audit=mk(12,fund,1000000000);
for(const r of routes)for(const o of r.options){
 const c={itemId:r.itemId,routeId:r.id,optionId:o.id,qty:1},q=quoteEquipmentCraft(d,audit,c);
 assert.equal(q.affordable,Boolean(firstOption({...r,options:[o]},audit.gold,audit.storage.materials,12)));
 assert.equal(q.gold,r.gold);assert.deepEqual(q.payments,Object.fromEntries(o.ingredients.map(m=>[m.id,m.qty])));quoteChecks++;
}
const mctx=magicStoneContext(d,audit);
for(const s of stones)for(let i=0;i<s.recipe.options.length;i++){
 const q=quoteMagicStoneCraft(audit,mctx,{itemId:s.item.itemId,recipeIndex:i,qty:1});assert.equal(q.affordable,usable(audit.storage.materials,s.recipe.options[i]));assert.equal(q.gold,s.recipe.gold);stoneQuoteChecks++;
}
const stoneIngredientIds=new Set(stones.flatMap(s=>s.recipe.options.flatMap(o=>o.map(i=>i.id))));
const gearIngredientIds=new Set(routes.flatMap(r=>r.options.flatMap(o=>o.ingredients.map(i=>i.id))));
const sharedIds=new Set([...gearIngredientIds].filter(id=>stoneIngredientIds.has(id)));
const sharedOptions=r=>r.options.map(o=>o.ingredients.some(i=>sharedIds.has(i.id)));
const competitionTopology={sharedMaterials:sharedIds.size,ordinaryRoutesAnyShared:ordinary.filter(r=>sharedOptions(r).some(Boolean)).length,ordinaryRoutesAllOptionsShared:ordinary.filter(r=>sharedOptions(r).every(Boolean)).length,bossRoutesAnyShared:boss.filter(r=>sharedOptions(r).some(Boolean)).length,stoneItemsAnyShared:stones.filter(s=>s.recipe.options.some(o=>o.some(i=>sharedIds.has(i.id)))).length,stoneItemsAllOptionsShared:stones.filter(s=>s.recipe.options.every(o=>o.some(i=>sharedIds.has(i.id)))).length,byStar:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{ordinaryRoutes:perStar.get(i+1).length,allOptionsShared:perStar.get(i+1).filter(r=>sharedOptions(r).every(Boolean)).length,magicUnlocks:stonesByStar.get(i+1).length,sharedMagicUnlocks:stonesByStar.get(i+1).filter(s=>s.recipe.options.some(o=>o.some(p=>sharedIds.has(p.id)))).length}]))};
const materialMin=new Map();
const sourceAt=(id,star)=>materialMin.set(id,Math.min(materialMin.get(id)??Infinity,star));
for(const [id,star,common,rare] of CRAFT_DROP_ROWS){
 sourceAt(common,star);sourceAt(rare,star);
 for(const mid of catalystSources(d.monsters.get(id)?.types??[]))sourceAt(mid,star);
}
for(const [site,star,species,type,p] of CRAFT_RARE_ROWS){if(type==='equipment')for(const id of [p[0],...p[1]])sourceAt(id,star);}
let unavailableIngredients=0,wrongStarIngredients=0;
for(const r of ordinary)for(const o of r.options)for(const m of o.ingredients){
 if(!materialMin.has(m.id))unavailableIngredients++;
 else if(materialMin.get(m.id)>r.sourceStar)wrongStarIngredients++;
}
assert.equal(unavailableIngredients,0);assert.equal(wrongStarIngredients,0);
const sourceTopology={unavailableIngredients,wrongStarIngredients,distinctOrdinaryIngredients:new Set(ordinary.flatMap(r=>r.options.flatMap(o=>o.ingredients.map(i=>i.id)))).size};
const auditSummary={catalog:1499,ordinary:1457,ordinaryRoutes:1651,advanceRoutes:194,unique:42,stones:738,equipmentOptions:quoteChecks,magicOptions:stoneQuoteChecks,competitionTopology,sourceTopology};
// Targeted boss-unique model. Every required unique enemy has a fixed spawn
// in at least one advertised site. Count only fixed placements, not lucky
// ordinary encounters. Material and legend lotteries are independent.
const uniqueById=new Map(MAGIC_STONE_UNIQUE_MATERIALS.map(r=>[r.id,r])),legendById=new Map(LEGEND_DROPS.map(r=>[r.id,r]));
const dropByEnemyStar=new Map(CRAFT_DROP_ROWS.map(r=>[r[0]+':'+r[1],r]));
const nodeById=new Map(d.worldRoutes.nodes.filter(n=>!n.pending).map(n=>[n.id,n]));
function opportunities(id){
 const u=uniqueById.get(id),l=legendById.get(id);assert.ok(u||l,id);const m=new Map();
 for(const site of (u??l).sites){const node=nodeById.get(site);if(!node)continue;
  const floors=d.dungeonFloors.filter(f=>f.dungeonId===site&&(!l||f.floor===l.fixed_floor)&&f.worldFixedEncounter);
  const enemyId=u?.enemyId??l.source_enemy_id;
  let n=floors.reduce((sum,f)=>sum+(f.worldFixedEncounter?.enemies??[]).filter(e=>e===enemyId).length,0);
  if(!n)continue;
  const row=u?dropByEnemyStar.get(enemyId+':'+node.rank):null;
  if(u&&(!row||row[3]!==id))continue;
  if(l&&!l.source_stars.includes(node.rank))continue;
  m.set(site,{n,rate:u?row[5]:l.drop_rate,legend:!!l});
 }
 assert.ok(m.size,'no fixed source '+id);return m;
}
const sourceCache=new Map();for(const r of boss)for(const i of r.options[0].ingredients)if(!sourceCache.has(i.id))sourceCache.set(i.id,opportunities(i.id));
const bossResults=[];
for(const r of boss){
 const req=r.options[0].ingredients,sites=[...new Set(req.flatMap(m=>[...sourceCache.get(m.id).keys()]))].sort();
 const inputs=sites.map(site=>({site,attempts:req.flatMap((m,i)=>{const o=sourceCache.get(m.id).get(site);return o?[{i,...o}]:[];})}));
 const n=req.map(m=>m.qty),raw={};
 for(const search of [false,true]){
  const values=[];
  const siteRows=inputs.map(s=>({...s,attempts:s.attempts.map(a=>({...a,p:search&&!a.legend?Math.min(.9,2*a.rate):a.rate}))}));
  // Pair by per-episode RNG seed. Each visit spends its own draws (site policy may diverge).
  for(let k=0;k<bossTrials;k++){
   const rng=random(hash(salt,r.itemId,k,'boss')),held=n.map(()=>0);let result=null;
   for(let trip=1;trip<=maxBoss;trip++){
    let best=null,score=-1;
    for(const a of siteRows){const z=a.attempts.reduce((sum,x)=>sum+Math.min(n[x.i]-held[x.i],x.n*x.p)/n[x.i],0);if(z>score){score=z;best=a;}}
    assert.ok(best&&score>0);
    for(const a of best.attempts)for(let j=0;j<a.n;j++)if(rng()<a.p&&held[a.i]<n[a.i])held[a.i]++;
    if(held.every((x,i)=>x>=n[i])){result=trip;break;}
   }
   values.push(result);
  }
  raw[search?'alwaysSearchNoCostUpperBound':'base']=values;
 }
 bossResults.push({id:r.itemId,star:r.model.star,gold:r.gold,sites:sites.length,ingredients:req,sourceInputs:inputs,base:outcomeStats(raw.base,maxBoss),alwaysSearchNoCostUpperBound:outcomeStats(raw.alwaysSearchNoCostUpperBound,maxBoss),draws:raw});
}
fs.writeFileSync(path.join(out,'boss-targeted.json.gz'),zlib.gzipSync(JSON.stringify({sha,salt,bossTrials,maxBoss,auditSummary,rows:bossResults})));
const bossAgg={};for(let star=1;star<=12;star++){
 const rs=bossResults.filter(x=>x.star===star);
 if(rs.length)bossAgg[star]={n:rs.length,baseMeans:stats(rs.map(x=>x.base.restrictedMean)),baseP90:stats(rs.map(x=>x.base.p90Unconditional)),recipeGold:stats(rs.map(x=>x.gold)),searchMeans:stats(rs.map(x=>x.alwaysSearchNoCostUpperBound.restrictedMean)),censored:rs.reduce((a,x)=>a+x.base.censored,0)};
}
console.log('boss targeted',JSON.stringify({auditSummary,sourceMaterials:sourceCache.size,overall:stats(bossResults.map(x=>x.base.restrictedMean)),overallP90:stats(bossResults.map(x=>x.base.p90Unconditional)),byStar:bossAgg}));
if(!input){fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify({sha,salt,auditSummary,boss:{trialPerItem:bossTrials,cap:maxBoss,conditional:'fixed-source successful expeditions, zero starting material, no G limit; search variant cost excluded',overall:stats(bossResults.map(x=>x.base.restrictedMean)),overallP90:stats(bossResults.map(x=>x.base.p90Unconditional)),byStar:bossAgg}},null,2));process.exit(0);}
// Supply rows are per actual successful settlement. They retain only materials
// truly banked. Do not use synthetic initial supplies to pay crafts.
const buf=fs.readFileSync(input),text=input.endsWith('.gz')?zlib.gunzipSync(buf).toString():buf.toString();
const records=text.trim().split('\n').map(JSON.parse),sourceMeta=records.filter(r=>r.kind==='meta'),sourceSha256=createHash('sha256').update(buf).digest('hex');
const sourceRows=records.filter(r=>r.kind==='trip'&&selectedStars.includes(r.star));
assert.ok(sourceRows.length);
const series=new Map();
for(const r of sourceRows){
 const key=[r.star,r.site,r.trial,r.arm].join('|');
 if(!series.has(key))series.set(key,[]);series.get(key).push(r);
}
for(const arr of series.values()){arr.sort((a,b)=>a.trip-b.trip);assert.deepEqual(arr.map(r=>r.trip),Array.from({length:20},(_,i)=>i+1),'incomplete or duplicate supply stream '+arr[0].site);}
const siteRows=[];
for(const arr of series.values()){
 const r0=arr[0],rs=perStar.get(r0.star),ss=stonesByStar.get(r0.star);assert.ok(rs&&ss);
 let stock={},gold=0;
 for(const r of arr){
  assert.ok(Number.isFinite(r.gold)&&Number.isFinite(r.goldCost));
  add(stock,r.materials);add(stock,r.costs,-1);gold+=r.gold-r.goldCost;
  if(!baseChecks.includes(r.trip))continue;
  // Search streams use their recorded net bank stock; any consumed starter
  // inputs are accounted in costs. Direct affordability starts with no G.
  siteRows.push({site:r.site,star:r.star,trial:r.trial,seed:r.seed,arm:r.arm,trip:r.trip,gold,...counts(rs,ss,Math.max(0,gold),stock,r.star)});
 }
}
const essential=['weapon','head','body','arm','cloak','accessory1','accessory2'];
// Greedy legal fixture: target-star only, same starter weapon subtype, no forced
// change of job or overlevelled equipment. Slot allocation checks the actual
// weight/hand/series gate and commits actual craft/equip transactions.
const byModel=new Map();for(const r of ordinary){if(!byModel.has(r.itemId))byModel.set(r.itemId,[]);byModel.get(r.itemId).push(r);}
const slotKind=s=>s.startsWith('accessory')?'accessory':s;
const modelsByStarSlot=new Map();for(const m of d.fixedEquipmentCatalog.models.filter(m=>!m.bossUnique)){const k=m.star+':'+m.slot;if(!modelsByStarSlot.has(k))modelsByStarSlot.set(k,[]);modelsByStarSlot.get(k).push(m);}
const compareChoice=(a,b)=>Number(a.r.type!=='normal')-Number(b.r.type!=='normal')||a.shared-b.shared||a.r.gold-b.r.gold||a.q-b.q||a.r.id.localeCompare(b.r.id);
function legalAlloc(star,stock,gold,first){
 let game=mk(star,stock,Math.max(0,gold)),gearSpend=0,stoneSpend=0,gearMade=0,stoneMade=0,gearUsed={},stoneUsed={},receipt=0;
 function gear(){
  for(const slot of essential)for(const m of game.party){
   if(m.equip[slot]&&d.fixedEquipmentCatalog.get(m.equip[slot].id)?.star===star)continue; // owned at target
   let mods=modelsByStarSlot.get(star+':'+slotKind(slot))??[];
   if(slot==='weapon'){const subtype=gearDef(d,m.equip.weapon)?.kind;mods=mods.filter(x=>x.subtype===subtype);}
   const candidates=[];
   for(const mod of mods){
    const synthetic={id:mod.id,uid:game.nextUid,quality:0,equipmentSchema:FIXED_EQUIPMENT_SCHEMA};
    if(!canEquip(d,m,slot,synthetic).ok)continue;
    for(const r of byModel.get(mod.id)){
     if(r.gold>game.gold||r.requiredProgressStar>star)continue;
     for(const o of r.options)if(usable(game.storage.materials,o.ingredients))candidates.push({r,o,shared:o.ingredients.filter(i=>sharedIds.has(i.id)).reduce((s,x)=>s+x.qty,0),q:o.ingredients.reduce((s,x)=>s+x.qty,0)});
    }
   }
   if(!candidates.length)continue;
   const {r,o}=candidates.sort(compareChoice)[0];
   const c={itemId:r.itemId,routeId:r.id,optionId:o.id,qty:1},q=quoteEquipmentCraft(d,game,c);
   assert.ok(q.affordable);const {gear:made}=executeEquipmentCraft(d,game,c,q.token);
   equipFromStorage(d,game,m,slot,made[0].uid);gearSpend+=q.gold;gearMade++;add(gearUsed,q.payments);
  }
 }
 function magic(){
  for(const memberId of game.party.map(m=>m.id)){
   const m=game.party.find(x=>x.id===memberId),group=magicStoneCatalog.weaponGroup(gearDef(d,m.equip.weapon).kind),capacity=magicStoneCapacity(m.lv);
   const candidates=stones.filter(s=>s.star<=star&&s.item.cost<=capacity&&[group,'all'].includes(s.item.group)).map(s=>({s,i:firstStone(s,game.gold,game.storage.materials,star)})).filter(x=>x.i>=0).sort((a,b)=>b.s.star-a.s.star||b.s.item.cost-a.s.item.cost||a.s.recipe.gold-b.s.recipe.gold||a.s.item.itemId.localeCompare(b.s.item.itemId));
   if(!candidates.length)continue;
   const {s,i}=candidates[0],ctx=magicStoneContext(d,game),c={itemId:s.item.itemId,recipeIndex:i,qty:1},q=quoteMagicStoneCraft(game,ctx,c);
   assert.ok(q.affordable);let p=planMagicStoneCommand(game,ctx,{type:'craft',requestId:'step10-pace-craft-'+(++receipt),expectedRevision:game.magicStoneV1.revision,...c,quoteToken:q.quoteToken});game=p.nextGame;
   const uid=p.result.uids[0];const ctx2=magicStoneContext(d,game);
   p=planMagicStoneCommand(game,ctx2,{type:'equip',requestId:'step10-pace-equip-'+(++receipt),expectedRevision:game.magicStoneV1.revision,uid,memberId,slotIndex:0});game=p.nextGame;
   stoneSpend+=q.gold;stoneMade++;add(stoneUsed,Object.fromEntries(q.payments.map(p=>[p.id,p.qty])));
  }
 }
 if(first==='stone'){magic();gear();}else{gear();magic();}
 const filled=game.party.reduce((sum,m)=>sum+essential.filter(s=>m.equip[s]&&d.fixedEquipmentCatalog.get(m.equip[s].id)?.star===star).length,0);
 assert.equal(game.gold,Math.max(0,gold)-gearSpend-stoneSpend);assert.ok(Object.values(game.storage.materials).every(n=>n>=0));
 assert.ok(game.party.every(m=>equipmentWeight(d,m).ok));
 return {policy:first,slots:42,filled,gearMade,stoneMade,gearSpend,stoneSpend,remainingGold:game.gold,sharedGear:Object.entries(gearUsed).filter(([id])=>sharedIds.has(id)).reduce((s,[,v])=>s+v,0),sharedStone:Object.entries(stoneUsed).filter(([id])=>sharedIds.has(id)).reduce((s,[,v])=>s+v,0),sharedIds:[...new Set([...Object.keys(gearUsed),...Object.keys(stoneUsed)].filter(id=>sharedIds.has(id)))].length};
}
// One balanced region/floor rotation per independent supply trial. For long
// tails beyond 20 visits to the same site, resample only repeat-return rows
// (never the first-clear reward); checkpoint values beyond supplied samples
// are empirical bootstrap estimates, not newly executed game battles.
const regionRows=[],routeTimes=[],stoneTimes=[];
function sensitivity(rs,gold,stock,star){
 const out={};
 for(const type of ['normal','special','advance']){
  const rr=rs.filter(r=>r.type===type),n=rr.length;
  const a={targets:n,base:0,oneLessCommon:0,oneLessRare:0,gold75pct:0,materialOnly:0,goldOnly:0,both:0,commonBlock:0,rareBlock:0,mixedBlock:0};
  for(const r of rr){
   const p=r.gold<=gold,ok=r.options.some(o=>usable(stock,o.ingredients));
   if(p&&ok)a.base++;
   else if(p)a.materialOnly++;
   else if(ok)a.goldOnly++;
   else a.both++;
   if(!ok){
    // Classify the best option by normalized missing material units.
    const best=r.options.map(o=>{let c=0,f=0;for(const i of o.ingredients){const q=Math.max(0,i.qty-(stock[i.id]??0))/i.qty;if(i.id.startsWith('craft_common_'))c+=q;else f+=q;}return {c,f};}).sort((x,y)=>x.c+x.f-y.c-y.f||x.f-y.f)[0];
    if(best.c&&best.f)a.mixedBlock++;else if(best.c)a.commonBlock++;else a.rareBlock++;
   }
   // Candidate stress tests use exactly the same earned stock. This does
   // not modify a recipe, unlock gate, drop rate or actual price.
   const unlocked=o=>!o.unlockMaterialId||(stock[o.unlockMaterialId]??0)>0;
   if(p&&r.options.some(o=>unlocked(o)&&usable(stock,o.ingredients.map(i=>({...i,qty:i.id.startsWith('craft_common_')?Math.max(1,i.qty-1):i.qty})))))a.oneLessCommon++;
   if(p&&r.options.some(o=>unlocked(o)&&usable(stock,o.ingredients.map(i=>({...i,qty:!i.id.startsWith('craft_common_')?Math.max(1,i.qty-1):i.qty})))))a.oneLessRare++;
   if(Math.ceil(r.gold*.75)<=gold&&ok)a.gold75pct++;
  }
  out[type]=a;
 }
 // A stone is independently craftable (not one more stone after allocation).
 // Block counts by ingredient category may overlap.
 const ms=stones.filter(s=>s.star<=star);
 const stone={targets:ms.length,base:0,materialOnly:0,goldOnly:0,both:0,coreBlock:0,uniqueBlock:0,imprintBlock:0,catalystBlock:0,oneLessUnique:0,oneLessCore:0,gold75pct:0};
 for(const s of ms){
  const r=s.recipe,p=r.gold<=gold,ok=r.options.some(o=>usable(stock,o));
  if(p&&ok)stone.base++;else if(p)stone.materialOnly++;else if(ok)stone.goldOnly++;else stone.both++;
  if(!ok){
   const best=r.options.map(o=>({o,missing:o.filter(i=>!usable(stock,[i]))})).sort((a,b)=>a.missing.length-b.missing.length)[0].missing;
   if(best.some(i=>i.id.startsWith('ms_core_')))stone.coreBlock++;
   if(best.some(i=>i.id.startsWith('ms_unique_')))stone.uniqueBlock++;
   if(best.some(i=>i.id.startsWith('ms_imprint_')))stone.imprintBlock++;
   if(best.some(i=>i.id.startsWith('ms_catalyst_')))stone.catalystBlock++;
  }
  if(p&&r.options.some(o=>usable(stock,o.map(i=>({...i,qty:i.id.startsWith('ms_unique_')?Math.max(1,i.qty-1):i.qty})))))stone.oneLessUnique++;
  if(p&&r.options.some(o=>usable(stock,o.map(i=>({...i,qty:i.id.startsWith('ms_core_')?Math.max(1,i.qty-1):i.qty})))))stone.oneLessCore++;
  if(Math.ceil(r.gold*.75)<=gold&&ok)stone.gold75pct++;
 }
 out.stones=stone;
 return out;
}
let measuredQuoteChecks=0,measuredStoneChecks=0;
for(const star of selectedStars){
 const noSearch=[...series.values()].filter(a=>a[0].star===star&&a[0].arm==='none');
 const observedTrials=[...new Set(noSearch.map(a=>a[0].trial))].sort((a,b)=>a-b);
 const trials=Array.from({length:Math.max(regionTrials,observedTrials.length)},(_,i)=>i);
 const sites=[...new Set(noSearch.map(a=>a[0].site))].sort();
 const rs=perStar.get(star),ss=stonesByStar.get(star);
 for(const trial of trials){
  const rng=random(hash(salt,star,trial,'regional'));
  const lists=trial<observedTrials.length?noSearch.filter(a=>a[0].trial===observedTrials[trial]).sort((a,b)=>String(a[0].site).localeCompare(String(b[0].site))):sites.map(site=>{const candidates=noSearch.filter(a=>a[0].site===site);return candidates[Math.floor(rng()*candidates.length)];});
  assert.equal(lists.length,[...nodeById.values()].filter(n=>n.rank===star).length,'missing site streams for star '+star);
  for(let i=lists.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[lists[i],lists[j]]=[lists[j],lists[i]];}
  const rt=new Map(),st=new Map();let stock={},gold=0,boot=0;
  for(let trip=1;trip<=maxRegion;trip++){
   const pos=(trip-1)%lists.length,visit=Math.floor((trip-1)/lists.length),list=lists[pos];
   const row=visit<list.length?list[visit]:list[1+Math.floor(rng()*(list.length-1))];assert.ok(row);
   if(visit>=list.length)boot++;add(stock,row.materials);add(stock,row.costs,-1);gold+=row.gold-row.goldCost;
   for(const r of rs)if(!rt.has(r.id)&&firstOption(r,Math.max(0,gold),stock,star))rt.set(r.id,trip);
   for(const s of ss)if(!st.has(s.item.itemId)&&firstStone(s,Math.max(0,gold),stock,star)>=0)st.set(s.item.itemId,trip);
   if(checkpoints.includes(trip)){
    const c=counts(rs,ss,Math.max(0,gold),stock,star);
    // Cross-check both successful and unaffordable actual quotes at an earned
    // checkpoint, not merely a funded catalog fixture.
    if(trial===0&&trip===20){
     const auditEarned=mk(star,stock,Math.max(0,gold));
     for(const r of rs)for(const o of r.options){
      if(o.unlockMaterialId&&!(stock[o.unlockMaterialId]>0)){assert.equal(usable(stock,o.ingredients),false);continue;}
      const q=quoteEquipmentCraft(d,auditEarned,{itemId:r.itemId,routeId:r.id,optionId:o.id,qty:1});
      assert.equal(q.affordable,r.gold<=auditEarned.gold&&usable(stock,o.ingredients));measuredQuoteChecks++;
     }
     const ctx=magicStoneContext(d,auditEarned);
     for(const s of stones.filter(s=>s.star<=star))for(let i=0;i<s.recipe.options.length;i++){
      const q=quoteMagicStoneCraft(auditEarned,ctx,{itemId:s.item.itemId,recipeIndex:i,qty:1});
      assert.equal(q.affordable,s.recipe.gold<=auditEarned.gold&&usable(stock,s.recipe.options[i]));measuredStoneChecks++;
     }
    }
    const legal=baseChecks.includes(trip)?['gear','stone'].map(p=>legalAlloc(star,stock,gold,p)):undefined;
    const whatIf=[5,10,20].includes(trip)?sensitivity(rs,Math.max(0,gold),stock,star):undefined;
    regionRows.push({star,trial,trialMode:trial<observedTrials.length?'source-trial':'resampled-source-trials',trip,bootstrapped:boot,gold,materialQty:Object.values(stock).reduce((a,b)=>a+b,0),...c,legal,whatIf});
   }
  }
  routeTimes.push(...rs.map(r=>({star,trial,id:r.id,type:r.type,itemId:r.itemId,trip:rt.get(r.id)??null})));
  stoneTimes.push(...ss.map(s=>({star,trial,id:s.item.itemId,trip:st.get(s.item.itemId)??null})));
 }
}
const siteAgg=Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,Object.fromEntries(baseChecks.map(trip=>[trip,Object.fromEntries(['none','search'].map(arm=>{
 const rr=siteRows.filter(r=>r.star===i+1&&r.trip===trip&&r.arm===arm);
 const keyAgg={n:rr.length};for(const k of ['normal','special','advance'])keyAgg[k]=stats(rr.filter(r=>r.gear[k].targets>0).map(r=>r.gear[k].affordable/r.gear[k].targets));keyAgg.stones=stats(rr.filter(r=>r.stones.targets>0).map(r=>r.stones.affordable/r.stones.targets));keyAgg.stonesUnlocked=stats(rr.filter(r=>r.stonesUnlocked.targets>0).map(r=>r.stonesUnlocked.affordable/r.stonesUnlocked.targets));return [arm,keyAgg];
}))]))]));
const regionAgg=Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,Object.fromEntries(checkpoints.map(trip=>{
 const rr=regionRows.filter(r=>r.star===i+1&&r.trip===trip),s={n:rr.length,gold:stats(rr.map(r=>r.gold))};for(const k of ['normal','special','advance'])s[k]=stats(rr.filter(r=>r.gear[k].targets>0).map(r=>r.gear[k].affordable/r.gear[k].targets));s.stones=stats(rr.filter(r=>r.stones.targets>0).map(r=>r.stones.affordable/r.stones.targets));s.stonesUnlocked=stats(rr.filter(r=>r.stonesUnlocked.targets>0).map(r=>r.stonesUnlocked.affordable/r.stonesUnlocked.targets));if(baseChecks.includes(trip))s.legal=Object.fromEntries(['gear','stone'].map(p=>{const ll=rr.map(r=>r.legal.find(x=>x.policy===p));return [p,Object.fromEntries(['filled','gearMade','stoneMade','gearSpend','stoneSpend','remainingGold','sharedGear','sharedStone'].map(k=>[k,stats(ll.map(x=>x[k]))]))];}));return [trip,s];
}))]));
function aggregateTimes(rows,types){return Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,Object.fromEntries(types.map(type=>{const values=rows.filter(r=>r.star===i+1&&(!type||r.type===type)).map(r=>r.trip);return [type??'stones',values.length?outcomeStats(values,maxRegion):null];}))]));}
const regionalTimes={equipment:aggregateTimes(routeTimes,['normal','special','advance']),stones:aggregateTimes(stoneTimes,[null])};
const sensitivityAgg=Object.fromEntries(selectedStars.map(star=>[star,Object.fromEntries([5,10,20].map(trip=>[trip,Object.fromEntries(['normal','special','advance'].map(type=>{const rr=regionRows.filter(r=>r.star===star&&r.trip===trip&&r.whatIf[type].targets>0).map(r=>r.whatIf[type]);return [type,Object.fromEntries(['base','oneLessCommon','oneLessRare','gold75pct','materialOnly','goldOnly','both','commonBlock','rareBlock','mixedBlock'].map(k=>[k,stats(rr.map(r=>r[k]/r.targets))]))];}))]))]));
const stoneSensitivityAgg=Object.fromEntries(selectedStars.map(star=>[star,Object.fromEntries([5,10,20].map(trip=>{const rr=regionRows.filter(r=>r.star===star&&r.trip===trip&&r.whatIf?.stones.targets>0).map(r=>r.whatIf.stones);return [trip,Object.fromEntries(['base','oneLessUnique','oneLessCore','gold75pct','materialOnly','goldOnly','both','coreBlock','uniqueBlock','imprintBlock','catalystBlock'].map(k=>[k,stats(rr.map(r=>r[k]/r.targets))]))];}))]));
const summary={sha,salt,auditSummary,input:{sourceSha256,sourceMeta:sourceMeta.map(r=>({sha:r.sha,mode:r.mode,options:r.options,sites:r.sites})),rows:sourceRows.length,siteSeries:series.size,checkpoints,maxRegion,regionTrials,selectedStars,measuredQuoteChecks,measuredStoneChecks},boss:{trialPerItem:bossTrials,cap:maxBoss,conditional:'fixed-source successful expeditions, zero starting material, no G limit; search variant cost excluded',overall:stats(bossResults.map(x=>x.base.restrictedMean)),overallP90:stats(bossResults.map(x=>x.base.p90Unconditional)),byStar:bossAgg},siteAgg,regionAgg,regionalTimes,sensitivityAgg,stoneSensitivityAgg};
fs.writeFileSync(path.join(out,'pace-raw.json.gz'),zlib.gzipSync(JSON.stringify({sha,salt,siteRows,regionRows,routeTimes,stoneTimes})));
fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(summary,null,2));
console.log('supply series',series.size,'site checkpoint rows',siteRows.length,'regional checkpoint rows',regionRows.length,'route/stone first affordable',routeTimes.length,stoneTimes.length);
