// Current-main audit of public discovery and authored encounters. Models assume
// successful full clear/kill; they do NOT simulate combat, affordability, or quizzes.
// node game/verification/nightly-20261228/exploration.mjs <outdir> [routeSeeds] [draws]
import fs from 'node:fs';
import path from 'node:path';
import {execSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {discoverAfterClear,discoveryCandidates,hasDiscoveryBoost} from '../../js/world-discovery.js';
import {chooseAuthoredFormation} from '../../js/encounter-shared.js';
import {planWorldBounty,bountyProbability} from '../../js/encounter.js';
import {addRareEncounter,rareHabitatId,RARE_RATE} from '../../js/rare-species.js';
import {currentMonsterRole} from '../../js/enemy-placement-role.js';
import {EXPLORATION_FEES,explorationPatternWeight} from '../../js/exploration-effects.js';
import {jewelPayment} from '../../js/material-economy-a.js';
import {catalogMonsters} from '../../js/monster-catalog.js';
import {CHAMPION_TIERS} from '../../js/arena-champions.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
import {seededRng} from '../../tests/helpers.js';
const out=process.argv[2]??'/tmp/exploration-audit',routeSeeds=+(process.argv[3]??300),draws=+(process.argv[4]??10000);
fs.mkdirSync(out,{recursive:true});
const save=(name,data)=>fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(data,null,2));
const d=await loadLiveData(),nodes=d.worldRoutes.nodes.filter(n=>!n.pending),byKey=new Map(nodes.map(n=>[n.key,n]));
const byId=new Map(nodes.map(n=>[n.id,n]));const stones=d.worldRoutes.stones,origin=stones.find(x=>x.id===d.worldRoutes.startStone);
const kind=n=>d.worldDiscovery.kindByKey[n.key];
const floorRows=new Map(nodes.map(n=>[n.id,d.dungeonFloors.filter(row=>row.dungeonId===n.id)]));
const roleCache=new Map([...d.monsters.keys()].map(id=>[id,currentMonsterRole(d,id)]));
const role=id=>roleCache.get(id)??'normal';
const mix=x=>{x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);return(x^(x>>>15))>>>0;};
const runSeed=(seed,key,attempt=0,phase=0)=>mix(seed^Math.imul(Number(key)||1,0x9e3779b1)^Math.imul(attempt,0x85ebca6b)^phase);
const rng=(seed,key,attempt,phase)=>seededRng(runSeed(seed,key,attempt,phase));
const summary=xs=>{if(!xs.length)return {n:0};const s=[...xs].sort((a,b)=>a-b),at=p=>s[Math.floor((s.length-1)*p)];return {n:s.length,mean:s.reduce((a,b)=>a+b,0)/s.length,min:s[0],p10:at(.1),p50:at(.5),p90:at(.9),p95:at(.95),max:s.at(-1)};};
const wilson=(w,n)=>{const z=1.95996398454,p=w/n,c=(p+z*z/(2*n))/(1+z*z/n),h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/(1+z*z/n);return [c-h,c+h];};
const fresh=()=>({cleared:{},worldJourney:{stones:[origin.id],seen:[...origin.entries],exits:[],paths:[],visited:[],discoveryVersion:1}});
const valid=[...nodes].sort((a,b)=>a.rank-b.rank||a.battles-b.battles||a.key.localeCompare(b.key));
const gateFor=new Map(stones.map(s=>[s.region,s.id]));
const available=(g,n)=>g.worldJourney.seen.includes(n.key)&&g.worldJourney.stones.includes(gateFor.get(n.region??1));
const clear=(g,n,random,boost)=>{g.cleared[n.id]=(g.cleared[n.id]??0)+1;const r={dungeonId:n.id,worldDiscoveryVersion:1,cleared:true,state:'cleared',bossDefeated:true,...(boost?{affixDesignVersion:4,adventureSiteV4:n.id,adventureEffectsV4:[{key:'discovery'}]}:{})};discoverAfterClear(d,g,r,random);return r.worldDiscoveries;};
const edges=nodes.flatMap(n=>n.exits.map(e=>({source:n.key,target:e.to,sourceRank:n.rank,targetRank:byKey.get(e.to)?.rank??null,kind:byKey.has(e.to)?kind(byKey.get(e.to)):'region',requiresFinalBoss:!!e.requiresFinalBoss})));
const catalogSet=new Set(catalogMonsters(d).map(x=>x.id));
const activeIds=new Set(),allSite=[];let mismatch=0,rareEligibleSites=0;
for(const n of nodes){
 const rows=floorRows.get(n.id),actual=new Set(),listed=new Set(n.habitat.map(e=>e.id));let expectedRare=0,noneRare=1,patternInstances=0;
 for(const row of rows){
  if(row.worldFixedEncounter){for(const id of row.worldFixedEncounter.enemies)actual.add(id);continue;}
  const f=row.worldEncounter.formation;patternInstances+=f.patterns.length;
  let eligible=0;
  for(const [c,w] of Object.entries(f.counts)){
   if(!w)continue;const ps=f.patterns.filter(p=>p.count===+c&&p.weight>0),total=ps.reduce((s,p)=>s+p.weight,0);
   for(const p of ps)for(const id of p.enemies)actual.add(id);
   eligible+=w/100*ps.filter(p=>p.enemies.every(id=>role(id)==='normal')).reduce((s,p)=>s+p.weight,0)/total;
  }
  expectedRare+=eligible*RARE_RATE;noneRare*=1-eligible*RARE_RATE;
 }
 for(const b of n.bounties){actual.add(b.id);for(const fl of b.floors)for(const [sz,p] of Object.entries(b.escortCounts))if(p>0){
  const escorts=d.worldEnemyRedesign.bountyEscorts[[n.key,b.id,fl,'all',sz].join('|')];
  if(!escorts?.length)throw Error(`missing bounty escort ${n.key}/${fl}/${sz}`);
  for(const [ids,w] of escorts)if(w>0)ids.forEach(id=>actual.add(id));
 }}
 const missing=[...actual].filter(id=>!listed.has(id)),unreachable=[...listed].filter(id=>!actual.has(id));mismatch+=missing.length+unreachable.length;
 for(const x of actual)activeIds.add(x);
 const rare=rareHabitatId(d,n.id);if(rare){activeIds.add(rare);if(expectedRare>0)rareEligibleSites++;}else expectedRare=0,noneRare=1;
 allSite.push({site:n.key,id:n.id,star:n.rank,region:n.region??1,kind:kind(n),battles:n.battles,normalFloors:rows.filter(r=>!r.worldFixedEncounter).length,patternInstances,listed:listed.size,active:actual.size,rare:!!rare,bounty:n.bounties.length,rareExpected:expectedRare,rareAtLeastOne:1-noneRare,missing,unreachable});
}
for(const x of [...CHAMPION_TIERS,...JOB_ARENA_TIERS])activeIds.add(x.enemyId);
save('structure',{baseSha:execSync('git rev-parse HEAD').toString().trim(),sites:nodes.length,worlds:stones.length,edges:edges.length,layouts:d.worldRoutes.layout,kindCounts:Object.fromEntries(['main','sub','hidden'].map(k=>[k,nodes.filter(n=>kind(n)===k).length])),mainRates:d.worldDiscovery.mainByRegion,subRate:d.worldDiscovery.sub,hiddenRate:d.worldDiscovery.hidden,rescue:d.worldDiscovery.mainMissBonus,explorationBonus:d.worldDiscovery.explorationBonus,normalRows:allSite.reduce((s,n)=>s+n.normalFloors,0),fixedRows:allSite.reduce((s,n)=>s+n.battles-n.normalFloors,0),patternInstances:allSite.reduce((s,n)=>s+n.patternInstances,0),bountySites:allSite.filter(n=>n.bounty).length,bountySpecies:new Set(nodes.flatMap(n=>n.bounties.map(b=>b.id))).size,rareSites:allSite.filter(n=>n.rare).length,rareEligibleSites,missingCatalog:[...activeIds].filter(id=>!catalogSet.has(id)),unreachableCatalog:[...catalogSet].filter(id=>!activeIds.has(id)),mismatch,edgesDetail:edges,sitesDetail:allSite});
console.error('structure complete');
// Same site/attempt gets the same RNG stream in both arms. Different discoveries
// may change the order/number of draws within that stream; route pairing is approximate.
function route(seed,paid){
 const g=fresh();let attempts=0,battles=0,fees=0,boosted=0,mainFinish=null,allWorlds=null,unreachable=false;const routes=[];
 while(Object.keys(g.cleared).length<nodes.length&&attempts<1000){
  const avail=valid.filter(n=>available(g,n));
  const mainRemain=nodes.some(n=>kind(n)==='main'&&!g.cleared[n.id]);
  const core=(n)=>discoveryCandidates(d,g,n,{bossDefeated:true}).some(c=>c.conditions&&['main','region'].includes(c.kind));
  const any=(n)=>discoveryCandidates(d,g,n,{bossDefeated:true}).some(c=>c.conditions);
  const n=(mainRemain&&(avail.find(n=>kind(n)==='main'&&!g.cleared[n.id])??avail.filter(core).sort((a,b)=>a.battles-b.battles||a.rank-b.rank)[0]))||avail.find(n=>!g.cleared[n.id])||avail.filter(any).sort((a,b)=>a.battles-b.battles||a.rank-b.rank)[0];
  if(!n){unreachable=true;break;}
  const boost=!!paid&&(paid!=='retry'||(g.cleared[n.id]??0)>0)&&hasDiscoveryBoost(d,g,n);if(boost){fees+=EXPLORATION_FEES.discovery[n.rank-1];boosted++;}
  const a=(g.cleared[n.id]??0)+1,found=clear(g,n,rng(seed,n.key,a,0xa1d84921),boost);
  attempts++;battles+=n.battles;
  routes.push({key:n.key,star:n.rank,a,boost,discoveries:found.length,fees:boost?EXPLORATION_FEES.discovery[n.rank-1]:0});
  if(!mainFinish&&nodes.every(n=>kind(n)!=='main'||g.cleared[n.id]))mainFinish={attempts,battles,fees,boosted};
  if(!allWorlds&&g.worldJourney.stones.length===stones.length)allWorlds={attempts,battles,fees,boosted};
 }
 return {seed,paid,attempts,battles,fees,boosted,mainFinish,allWorlds,sitesCleared:Object.keys(g.cleared).length,discovered:g.worldJourney.seen.length,worlds:g.worldJourney.stones.length,unreachable,maxRevisits:Math.max(0,...Object.values(g.cleared)),routes};
}
if(process.argv.includes('--retry-only')){
 const rs=[];for(let i=1;i<=routeSeeds;i++){rs.push(route(i,'retry'));if(i%20===0){save('routes-retry-raw',rs);console.error('retry routes',i);}}
 save('routes-retry-raw',rs);
 save('routes-retry-summary',{n:rs.length,complete:rs.filter(x=>x.sitesCleared===nodes.length).length,unreachable:rs.filter(x=>x.unreachable).length,...Object.fromEntries(['attempts','battles','fees','boosted','maxRevisits'].map(k=>[k,summary(rs.map(x=>x[k]))])),mainFinish:Object.fromEntries(['attempts','battles','fees','boosted'].map(k=>[k,summary(rs.flatMap(x=>x.mainFinish?[x.mainFinish[k]]:[]))])),worldFinish:Object.fromEntries(['attempts','battles','fees','boosted'].map(k=>[k,summary(rs.flatMap(x=>x.allWorlds?[x.allWorlds[k]]:[]))]))});
 process.exit(0);
}
const routeData=[];
for(let i=1;i<=routeSeeds;i++){
 routeData.push(route(i,false),route(i,true));
 if(i%20===0){save('routes-raw',routeData);console.error('routes',i);}
}
save('routes-raw',routeData);
const routeSummary={seedRange:[1,routeSeeds],arms:{}};
for(const paid of [false,true]){
 const rs=routeData.filter(x=>x.paid===paid);routeSummary.arms[paid?'paid':'base']={n:rs.length,complete:rs.filter(x=>x.sitesCleared===nodes.length).length,unreachable:rs.filter(x=>x.unreachable).length,allWorlds:rs.filter(x=>x.worlds===stones.length).length,
  ...Object.fromEntries(['attempts','battles','fees','boosted','maxRevisits'].map(k=>[k,summary(rs.map(x=>x[k]))])),mainFinish:Object.fromEntries(['attempts','battles','fees','boosted'].map(k=>[k,summary(rs.flatMap(x=>x.mainFinish?[x.mainFinish[k]]:[]))])),worldFinish:Object.fromEntries(['attempts','battles','fees','boosted'].map(k=>[k,summary(rs.flatMap(x=>x.allWorlds?[x.allWorlds[k]]:[]))]))};
}
for(const k of ['attempts','battles','fees'])routeSummary['pairedBaseMinusPaid_'+k]=summary(Array.from({length:routeSeeds},(_,i)=>routeData[2*i][k]-routeData[2*i+1][k]));
save('routes-summary',routeSummary);
if(process.argv.includes('--routes-only')) process.exit(0);
// Isolate one legitimate current edge of each initial rate. Every attempt is a
// successful clear; main rescue history is retained, others aren't rescued.
const reps=new Map();for(const e of edges){const source=byKey.get(e.source),target=byKey.get(e.target);if(!target||e.kind==='region'||(e.kind!=='main'&&target.rank-source.rank>=2))continue;const k=e.kind==='main'?`${e.kind}-${d.worldDiscovery.mainByRegion[(source.region??1)-1]}`:e.kind;if(!reps.has(k))reps.set(k,e);}
const edgeData=[];
for(const [label,e] of reps){const src=byKey.get(e.source),target=byKey.get(e.target);const counts=[];
 for(const paid of [false,true]){
  const attempts=[],fees=[];let capped=0;
  for(let i=1;i<=draws;i++){
   const g=fresh();g.worldJourney.seen=nodes.filter(n=>n.key!==target.key).map(n=>n.key);g.worldJourney.stones=stones.map(n=>n.id);
   let c=0;const random=rng(i,src.key,0,0x31f17bc2);
   while(!g.worldJourney.seen.includes(target.key)&&c<100){c++;clear(g,src,random,paid);}
   if(c===100)capped++;attempts.push(c);fees.push(paid?c*EXPLORATION_FEES.discovery[src.rank-1]:0);
  }
  counts.push({paid,capped,attempts:summary(attempts),battles:summary(attempts.map(n=>n*src.battles)),fees:summary(fees),hist:Array.from({length:Math.max(...attempts)},(_,i)=>[i+1,attempts.filter(a=>a===i+1).length])});
 }
 edgeData.push({label,source:e.source,target:e.target,star:src.rank,sourceBattles:src.battles,counts});
}
save('edge-histories',edgeData);console.error('edge histories complete');
// Probability draws for every bounty site. A challenge/loot is not guaranteed.
const bounty=[];
for(const n of nodes.filter(n=>n.bounties.length)){
 const counts=[];const game={party:[]};
 for(const boost of [0,70]){
  let wins=0;const byMonster={},f={};
  for(let i=1;i<=draws;i++){
   const result=planWorldBounty(d,game,n,rng(i,n.key,0,0x227ada2c),{lure:boost});
   if(result){wins++;byMonster[result.monsterId]=(byMonster[result.monsterId]??0)+1;f[result.floor]=(f[result.floor]??0)+1;}
  }
  counts.push({boost,draws,offers:wins,rate:wins/draws,ci95:wilson(wins,draws),theoretical:bountyProbability(d,game,n.id,false,boost,d.worldRoutes.bountyChance),byMonster,floor:f});
 }
 bounty.push({site:n.key,star:n.rank,price:jewelPayment(n.rank,'bounty'),counts});
}
save('bounty-draws',bounty);console.error('bounty complete');
// Actual normal formation draw plus rare injection on every normal floor (no bounty,
// no defeats mixed into trial, no player combat). Rare RNG stream independent.
const rare=[];
for(const n of nodes.filter(n=>rareHabitatId(d,n.id))){
 const normal=floorRows.get(n.id).filter(r=>!r.worldFixedEncounter),theory=allSite.find(x=>x.site===n.key);let seen=0,total=0,opportunities=0;
 for(let i=1;i<=draws;i++){
  let found=0;const r=rng(i,n.key,0,0x1430f27e),rr=rng(i,n.key,0,0xc3ba1d51),run={rareVersion:1,dungeonId:n.id,worldVisit:1,battleIndex:0};
  for(const row of normal){const p=chooseAuthoredFormation(row.worldEncounter.formation,r,d,null);const e=p.enemies.map(monsterId=>({monsterId}));run.floor=row.floor;if(e.every(x=>role(x.monsterId)==='normal'))opportunities++;
   addRareEncounter(run,e,x=>role(x.monsterId),rr);if(e.some(x=>x.rare))found++;
  }
  if(found)seen++;total+=found;
 }
 rare.push({site:n.key,star:n.rank,draws,encounteredExpeditions:seen,totalRare:total,eligibleBattles:opportunities,conditional:total/opportunities,rate:seen/draws,ci95:wilson(seen,draws),theoretical:theory.rareAtLeastOne});
}
save('rare-draws',rare);console.error('rare complete');
// Lure paid every trip until the accessible normal/strong species are all
// observed and killed five times (catalog unlock threshold). Keep per-run catalog
// across visits, ignore all combat/loot cost; compare known population and 5-kills.
const lure=[];const lureSeeds=Math.min(draws,300);
for(const n of nodes){
 const rows=floorRows.get(n.id).filter(r=>!r.worldFixedEncounter);
 const targets=[...new Set(rows.flatMap(r=>r.worldEncounter.formation.patterns.filter(p=>p.weight>0&&r.worldEncounter.formation.counts[p.count]>0).flatMap(p=>p.enemies))).values()].filter(id=>['normal','strong'].includes(role(id)));
 if(!targets.length)continue;const records=[];
 for(const paid of [false,true]){
  let cutoff=0;const obs=[],kill=[],cost=[],battles=[];
  for(let i=1;i<=lureSeeds;i++){
   const game={catalog:{monsters:[],defeats:{}}};let observed=null,complete=null,committed=0,clears=0;
   while(clears<300&&complete==null){const use=paid&&rows.some(r=>r.worldEncounter.formation.patterns.some(p=>explorationPatternWeight(d,game,p)>1));if(use)committed+=EXPLORATION_FEES.monster[n.rank-1];const r=rng(i,n.key,++clears,0x192abfab);
    for(const row of rows){const pat=chooseAuthoredFormation(row.worldEncounter.formation,r,d,use?game:null);for(const id of pat.enemies){if(!game.catalog.monsters.includes(id))game.catalog.monsters.push(id);game.catalog.defeats[id]=(game.catalog.defeats[id]??0)+1;}}
    if(observed==null&&targets.every(x=>game.catalog.defeats[x]>0))observed=clears;
    if(targets.every(x=>game.catalog.defeats[x]>=5))complete=clears;
   }
   if(complete===null)cutoff++;obs.push(observed??301);kill.push(complete??301);cost.push(committed);battles.push(clears*n.battles);
  }
  records.push({paid,seeds:lureSeeds,cutoff,observe:summary(obs),complete5:summary(kill),fee:summary(cost),battles:summary(battles)});
 }
 lure.push({site:n.key,star:n.rank,targets:targets.length,records});
 if(lure.length%10===0){save('monster-lure',lure);console.error('lure',lure.length);}
}
save('monster-lure',lure);console.error('done');
