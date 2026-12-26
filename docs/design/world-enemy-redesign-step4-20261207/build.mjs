import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const repo=path.resolve(here,'../../..');
const read=p=>fs.readFileSync(path.join(repo,p),'utf8').replace(/^\uFEFF/,'');
const build=function build(worlds,masterFiles,dropCsv,balance,essences,plan,sha){
 const M=Object.assign({},...masterFiles.map(x=>x.monsters)),seasons=["spring","summer","autumn","winter"],nodes=worlds.flatMap((w,i)=>w.nodes.map(n=>({...n,map:i+1}))),nodeBy=Object.fromEntries(nodes.map(n=>[n.key,n]));
 const rows=plan.split(/\r?\n/).filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|")),P=Object.fromEntries(rows.filter(r=>r[0].length===3).map(([id,ex,pt,note])=>[id,{extras:ex?ex.split(","):[],tokens:pt.split(" "),note}])),T=Object.fromEntries(rows.filter(r=>r[0].length===2).map(([id,types,els])=>[id,{types:types.split(" "),elements:els.split(" ")}]));
 const drop=Object.fromEntries(dropCsv.trim().split(/\r?\n/).slice(1).map(l=>{let x=l.split(",");return [x[0],+x[2]]}));
 const ctl=new Set(["sleep","freeze","stun","petrify","paralysis","confusion","charm","fear","silence","seal"]);
 const round=(n,d=4)=>Math.round(n*10**d)/10**d,sum=a=>a.reduce((s,x)=>s+x,0),add=(o,k,n)=>o[k]=(o[k]??0)+n;
 const tags=Object.fromEntries(Object.values(M).map(m=>{const a=[m.basic,...m.skills],ail=[...new Set(a.flatMap(x=>(x.ailments??[]).map(z=>z.id)))];return [m.id,{heal:a.some(x=>x.kind==="heal"),guard:a.some(x=>x.kind==="cover"),control:ail.some(x=>ctl.has(x)),status:ail.length>0,strong:m.grade==="strong",sniper:m.role==="sniper",area:a.some(x=>x.kind==="attack"&&(x.targets==="all"||x.targets===3)),charge:a.some(x=>x.kind==="charge"),grade:m.grade,season:m.season}]}));
 const errors=[],warnings=[],diagnostics=[],sections={},outNodes=[],appear={},speciesGlobal={},essenceByNode=[],metrics=[],bountyDetails=[],sourceRows=[],seasonChecks=[];
 function assess(ids,low,allowStrong=true,bountyMain=null){const all=bountyMain?[bountyMain,...ids]:ids;const t=all.map(id=>tags[id]);if(t.some(x=>!x))return ["unknown"];const reasons=[];for(const [k,lim] of Object.entries({heal:1,guard:1,control:1,status:2,strong:allowStrong?1:0,sniper:2}))if(t.filter(x=>x[k]).length>lim)reasons.push(k);if(all.length>=4&&ids.filter(id=>low.has(id)).length<2)reasons.push("lowSupport");if(all.length>8)reasons.push("size");return reasons;}
 function atkProxy(id){const m=M[id];return Math.max(m.stats.str,m.stats.mag)}
 function hpProxy(ids,mode,n){return sum(ids.map(id=>mode==="old"?(M[id].statsBasis.currentFixed?.hp??M[id].stats.hp)*(balance.world_combat?.ordinary?.[n.map]?.hp??1):M[id].stats.hp))}
 function actionProxy(ids,mode,n){return sum(ids.map(id=>{let m=M[id];if(mode==="old"){let s=m.statsBasis.currentFixed??m.stats;return Math.max(s.str,s.mag)*(balance.world_combat?.ordinary?.[n.map]?.power??1)}return Math.max(m.stats.str,m.stats.mag)}))}
 function materialExpectation(m,n,old=false){let rate=drop[n.source];if(!Number.isFinite(rate)){errors.push("no drop rate "+n.source);return 0}const pr=Object.values(m.material.existingRewardProfiles??{}).filter(x=>x.role==="normal").at(-1)?.rare;return rate+(pr?.type==="common"?pr.chance*(pr.min+pr.max)/2:0);}
 function variants(p,season){let v=p.seasonal_variants[season];if(!v)return [{ids:p.enemies,p:p.probability}];let ids=[...p.enemies];ids[v.slot]=v.to;return [{ids:p.enemies,p:p.probability*(1-v.chance)},{ids,p:p.probability*v.chance}]}
 function oldDist(s,season){if(s.formation?.patterns?.length){let f=s.formation;return f.patterns.flatMap(p=>{let den=sum(f.patterns.filter(v=>v.count===p.count).map(v=>v.weight));let q=(f.counts[p.count]??0)/100*p.weight/den;return variants({...p,probability:q,seasonal_variants:p.seasonal_variants??{}},season)})}let eligible=s.pool.filter(id=>M[id]?.season==="all"||M[id]?.season===season);let vals=eligible.map(id=>({id,w:M[id].season===season?3:1}));let total=sum(vals.map(x=>x.w));let out=[];let lo=s.counts[0],hi=s.counts[1];for(let k=lo;k<=hi;k++){// Approximation only: identical marginal weights, not live repeat-weight/eligibility logic.
 let combinations=[];function collect(a,p){if(a.length===k){combinations.push({ids:a,p:p/(hi-lo+1)});return;}for(const v of vals)collect([...a,v.id],p*v.w/total)}collect([],1);out.push(...combinations)}return out}
 for(const n of nodes){
  const theme=T[n.key];if(!theme){errors.push("no theme "+n.key);continue}
  const proposed={key:n.key,id:n.id,name:n.key==="13"?"羽音の野原":n.name,previousName:n.name,region:n.map,rank:n.rank,level:n.level,plannedLevels:n.plannedLevels,battles:n.battles,exits:n.exits,fixedBattles:n.fixedBattles??{},bounties:n.bounties??[],...(n.bossId?{bossId:n.bossId,bossKind:n.bossKind}:{}),theme,sections:[]};
  const floors=new Set(Object.keys(n.fixedBattles??{}).map(Number));const nodeAppears=new Set();
  for(const s of n.sections){
   let x=P[s.id];if(!x){errors.push("missing section "+s.id);continue}
   const initial=[...s.pool,...x.extras];if(new Set(initial).size!==initial.length)errors.push(s.id+": duplicate pool IDs");
   if(initial.some(id=>!M[id]))errors.push(s.id+": unknown "+initial.filter(id=>!M[id]).join(","));
   const byLetter=Object.fromEntries(initial.map((id,i)=>[String.fromCharCode(65+i),id]));
   const ps=[];let weights=0;const seen=new Set();const used=new Set();
   for(const token of x.tokens){let a=token.match(/^([A-Z]+)(\d+)$/);if(!a){errors.push(s.id+": bad token "+token);continue}const ids=[...a[1]].map(k=>byLetter[k]),w=+a[2];if(ids.some(id=>!id)||w<=0){errors.push(s.id+": invalid "+token);continue}if(ids.some(id=>M[id].season!=="all"))errors.push(s.id+": direct seasonal "+token);let key=ids.slice().sort().join("|");if(seen.has(key))errors.push(s.id+": duplicate pattern "+token);seen.add(key);weights+=w;for(const id of ids)used.add(id);ps.push({id:`${s.id}-${ids.length}${String.fromCharCode(65+ps.filter(p=>p.count===ids.length).length)}`,count:ids.length,weight:w,probability:w/100,enemies:ids,seasonal_variants:{},type:ids.length===1?"単独":new Set(ids).size===1?"同種の群れ":"混成",sourceToken:token});}
   if(weights!==100)errors.push(s.id+": weights="+weights);
   const seasonIds=initial.filter(id=>M[id].season!=="all");const allPool=initial.filter(id=>used.has(id)||seasonIds.includes(id));
   for(const id of s.pool)if(!allPool.includes(id))errors.push(s.id+": existing pool omitted "+id);
   for(const id of x.extras)if(!allPool.includes(id))warnings.push(s.id+": unused extra "+id);
   const med=allPool.map(id=>M[id].stats.hp).sort((a,b)=>a-b)[Math.floor(allPool.length/2)];
   const low=new Set(allPool.filter(id=>{let m=M[id],t=tags[id];return !t.strong&&!t.heal&&!t.guard&&!t.control&&(["swarm","standard"].includes(m.role)||m.stats.hp<=med&&m.role!=="heavy"&&m.role!=="special")}));
   // For large authored groups, at least two lesser threats; only add low designation if genuinely low relative to section.
   const strong=allPool.filter(id=>tags[id].strong);
   for(const p of ps){
    let issues=assess(p.enemies,low);
    if(issues.length)errors.push(`${s.id} ${p.sourceToken}: ${issues.join(",")}`);
    for(const season of seasons){
     let candidates=seasonIds.filter(id=>M[id].season===season);
     if(!candidates.length)continue;
     // Prefer replacing a similar role/light slot, preserve main species if possible. Keep one replacement per seasonal pattern.
     let candidate=candidates[0];let opts=p.enemies.map((id,slot)=>{let ids=[...p.enemies];ids[slot]=candidate;return {id,slot,issues:assess(ids,low),cost:(tags[id].strong?10:0)+(tags[id].heal?2:0)+(tags[id].guard?2:0)+(tags[id].control?1:0)+Math.abs(M[id].level-M[candidate].level)*.15+(M[id].types.some(t=>theme.types.includes(t))&&!M[candidate].types.some(t=>theme.types.includes(t))?.5:0)}});
     opts=opts.filter(v=>!v.issues.length).sort((a,b)=>a.cost-b.cost||a.slot-b.slot);
     if(opts.length){let o=opts[0];p.seasonal_variants[season]={slot:o.slot,from:o.id,to:candidate,chance:.5};nodeAppears.add(candidate);used.add(candidate);}
    }
    // These are proxies for STEP5, not win rates. Group range is recorded.
    p.pressure={hp:hpProxy(p.enemies,"new",n),attackStatSum:actionProxy(p.enemies,"new",n),healers:p.enemies.filter(id=>tags[id].heal).length,guards:p.enemies.filter(id=>tags[id].guard).length,control:p.enemies.filter(id=>tags[id].control).length,status:p.enemies.filter(id=>tags[id].status).length,charge:p.enemies.filter(id=>tags[id].charge).length,area:p.enemies.filter(id=>tags[id].area).length,lowSupport:p.enemies.filter(id=>low.has(id)).length};
   }
   const counts={};for(const p of ps)add(counts,p.count,p.weight);
   const dist=Object.fromEntries(seasons.map(season=>[season,ps.flatMap(p=>variants(p,season))]));
   for(const [season,d] of Object.entries(dist)){
    if(Math.abs(sum(d.map(x=>x.p))-1)>1e-8)errors.push(s.id+": season probability "+season);
    for(const p of d){if(p.p<=0)continue;let a=assess(p.ids,low);if(a.length)errors.push(s.id+": "+season+" "+p.ids.join("/")+" "+a.join(","));for(const id of p.ids){if(M[id].season!=="all"&&M[id].season!==season)errors.push(s.id+": wrong season "+id);nodeAppears.add(id);}}
    for(const id of seasonIds.filter(id=>M[id].season===season))if(!d.some(x=>x.p>0&&x.ids.includes(id)))errors.push(s.id+": seasonal missing "+id);
    seasonChecks.push({section:s.id,season,probability:round(sum(d.map(x=>x.p))),patterns:d.length});
   }
   for(const f of s.floorNumbers){if(floors.has(f))errors.push(s.id+": duplicated floor "+f);floors.add(f);}
   const ss={id:s.id,battles:s.battles,floorNumbers:s.floorNumbers,pool:allPool,counts:[Math.min(...Object.keys(counts).map(Number)),Math.max(...Object.keys(counts).map(Number))],formation:{counts,patterns:ps,lowSupport:[...low],strong},themeNote:x.note,sourcePool:s.pool,addedPool:allPool.filter(id=>!s.pool.includes(id))};
   proposed.sections.push(ss);sections[s.id]={ss,n,s,dist,low};
   for(const season of seasons){let d=dist[season],old=oldDist(s,season);const expect=(a,fn)=>sum(a.map(p=>p.p*fn(p.ids)));
    metrics.push({map:n.map,node:n.key,rank:n.rank,section:s.id,season,battles:s.battles,oldApprox:!s.formation,newCount:round(expect(d,ids=>ids.length)),oldCount:round(expect(old,ids=>ids.length)),newHP:round(expect(d,ids=>hpProxy(ids,"new",n)),2),oldHP:round(expect(old,ids=>hpProxy(ids,"old",n)),2),newAttackStat:round(expect(d,ids=>actionProxy(ids,"new",n)),2),oldAttackStat:round(expect(old,ids=>actionProxy(ids,"old",n)),2)});
   }
  }
  if(floors.size!==n.battles||Array.from({length:n.battles},(_,i)=>i+1).some(f=>!floors.has(f)))errors.push(n.key+": floor coverage");
  const bySeason={};
  for(const season of seasons){
   let types={},main=0,total=0,basicEls={},allAttackEls={},ess={},mat={},idCounts={},perSection=[];
   for(const s of proposed.sections){let d=sections[s.id].dist[season];for(const p of d)for(const id of p.ids){let m=M[id],v=p.p*s.battles;total+=v;add(idCounts,id,v);if(m.types.some(t=>theme.types.includes(t)))main+=v;for(const t of m.types)add(types,t,v);add(basicEls,m.basic.element,v);const a=[m.basic,...m.skills].filter(a=>["attack","charge"].includes(a.kind)),tw=sum(a.map(a=>a.weight));for(const ac of a)add(allAttackEls,ac.element,v*ac.weight/tw);
    let family=m.material.proposedEssence,material=m.material.commonId;if(family&&material){let amount=v*materialExpectation(m,n);add(ess,family,amount);add(mat,material,amount);}
   }}
   const roundObj=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,round(v)]));
   bySeason[season]={expectedNormalEnemyCount:round(total),primarySpeciesShare:round(main/total),speciesTags:roundObj(types),basicAttributes:roundObj(basicEls),attackAttributeWeightProxy:roundObj(allAttackEls),expectedCommonMaterialsByEssence:roundObj(ess),expectedCommonMaterialsById:roundObj(mat),expectedEnemyOccurrences:roundObj(idCounts)};
   for(const [id,c] of Object.entries(idCounts)){appear[id]??={};appear[id][n.key]??={};appear[id][n.key][season]=round(c);for(const t of M[id].types)add(speciesGlobal,t,c/4);}
   for(const [family,v] of Object.entries(ess))essenceByNode.push({map:n.map,node:n.key,rank:n.rank,season,family,expectedMaterials:round(v),essenceEquivalent:round(v/essences.conversionCount),longRunClearsPerEssence:round(essences.conversionCount/v,2)});
  }
  for(const b of proposed.bounties)for(const f of b.floors){
   let sec=proposed.sections.find(s=>s.floorNumbers.includes(f));if(!sec){errors.push(n.key+" bounty floor "+f);continue}
   const low=new Set(sec.formation.lowSupport),own=tags[b.id];if(!own){errors.push("missing bounty "+b.id);continue}
   for(const season of seasons)for(const [ct,weight] of Object.entries(b.escortCounts)){let count=+ct;if(!weight)continue;let eligible=sec.pool.filter(id=>!tags[id].strong&&(M[id].season==="all"||M[id].season===season));let choices=[];
    function collect(start,ids){if(ids.length===count){let reasons=assess(ids,low,false,b.id);if(count>=3&&ids.filter(id=>low.has(id)).length<2&&!reasons.includes("lowSupport"))reasons.push("lowSupport");if(!reasons.length){let w=ids.reduce((v,id)=>v*(M[id].season===season?3:1),1); // Count permutations for compatibility with old ordered draws.
      let factorial=n=>n<2?1:n*factorial(n-1),freq={};for(const id of ids)add(freq,id,1);w*=factorial(ids.length)/Object.values(freq).reduce((a,n)=>a*factorial(n),1);
      choices.push({escorts:ids,weight:w});}return}
     for(let i=start;i<eligible.length;i++){let id=eligible[i];if(ids.filter(x=>x===id).length>=2)continue;let next=[...ids,id];if(assess(next,low,false,b.id).filter(r=>r!=="lowSupport").length)continue;collect(i,next);}
    }
    collect(0,[]);if(!choices.length)errors.push(`${n.key}:${b.id}:${f}:${season}:${ct} no escort candidate`);
    bountyDetails.push({node:n.key,bountyId:b.id,floor:f,sectionId:sec.id,season,escortCount:count,countWeight:weight,candidates:choices});
   }
  }
  for(const s of n.sections)for(const id of s.pool){if(!nodeAppears.has(id))errors.push(n.key+": missing old enemy "+id);}
  const meanMain=sum(Object.values(bySeason).map(v=>v.primarySpeciesShare))/4,avgCount=sum(Object.values(bySeason).map(v=>v.expectedNormalEnemyCount))/4;
  const mainAttr=sum(Object.values(bySeason).map(v=>sum(theme.elements.map(el=>v.attackAttributeWeightProxy[el]??0))/v.expectedNormalEnemyCount))/4;
  if(meanMain<.5)warnings.push(n.key+": primary species expected share "+round(meanMain));
  if(mainAttr<.40)warnings.push(n.key+": characteristic attack weighted proxy "+round(mainAttr));
  proposed.audit={seasons:bySeason,meanPrimarySpeciesShare:round(meanMain),meanCharacteristicAttributeProxy:round(mainAttr),meanNormalEnemiesPerFullClear:round(avgCount)};
  outNodes.push(proposed);
 }
 const currentAll=new Set();for(const n of nodes){for(const s of n.sections)for(const id of s.pool)currentAll.add(id);for(const f of Object.values(n.fixedBattles??{}))for(const id of f.enemies)currentAll.add(id);for(const b of n.bounties??[])currentAll.add(b.id);}
 const newIds=Object.values(M).filter(m=>m.change==="new-candidate").map(m=>m.id);
 const allAppeared=new Set(Object.keys(appear));for(const n of outNodes){for(const f of Object.values(n.fixedBattles))for(const id of f.enemies)allAppeared.add(id);for(const b of n.bounties)allAppeared.add(b.id);}
 for(const id of Object.keys(M))if(!allAppeared.has(id))errors.push("global missing "+id);
 for(const id of newIds){const m=M[id];for(const n of m.candidateLocations)if(!appear[id]?.[n]||seasons.some(s=>!(appear[id][n][s]>0)))errors.push("new not year-round "+id+" "+n);}
 const famSummary={};for(const fam of essences.families){for(let stage=1;stage<=3;stage++){let k=fam.id+"_"+stage,rs=essenceByNode.filter(x=>x.family===k),map={};for(const r of rs){map[r.node]??={};map[r.node][r.season]=r.expectedMaterials}let best=Object.entries(map).map(([node,s])=>({node,mean:round(sum(seasons.map(x=>s[x]??0))/4),minimum:round(Math.min(...seasons.map(x=>s[x]??0)))})).sort((a,b)=>b.mean-a.mean);
   let sources=Object.values(M).filter(m=>m.material.proposedEssence===k&&m.material.commonId&&appear[m.id]);let mats=[...new Set(sources.map(m=>m.material.commonId))],year=[...new Set(sources.filter(m=>m.season==="all"&&Object.values(appear[m.id]).some(s=>seasons.every(x=>s[x]>0))).map(m=>m.material.commonId))];famSummary[k]={family:fam.name,stage,materialIds:mats,yearRoundMaterialIds:year,bestNodes:best.slice(0,5),allSeasonNodes:best.filter(x=>x.minimum>0).map(x=>x.node),longRunClearsAtBest:best[0]?.mean?round(essences.conversionCount/best[0].mean,2):null};if(stage<=2&&year.length<2)errors.push("essence below 2 year-round "+k);}
 }
 for(const f of ["beast_dragon","spirit","machine","soul","wing_bug","humanoid_demon","life","dark","light"])if(!famSummary[f+"_3"].yearRoundMaterialIds.length)errors.push("missing required stage 3 "+f);
 const normalPatternCount=Object.values(sections).reduce((s,x)=>s+x.ss.formation.patterns.length,0),seasonVariantCount=Object.values(sections).reduce((s,x)=>s+x.ss.formation.patterns.reduce((n,p)=>n+Object.keys(p.seasonal_variants).length,0),0);
 const baseNormalFights=sum(nodes.flatMap(n=>n.sections.map(s=>s.battles)));const oldAvg=sum(metrics.map(m=>m.oldCount*m.battles))/4/baseNormalFights,newAvg=sum(metrics.map(m=>m.newCount*m.battles))/4/baseNormalFights;
 const totalsByMap=Array.from({length:5},(_,i)=>{let n=outNodes.filter(n=>n.region===i+1),ss=Object.values(sections).filter(x=>x.n.map===i+1),met=metrics.filter(x=>x.map===i+1),f=sum(ss.map(x=>x.ss.battles));return {map:i+1,nodes:n.length,sections:ss.length,patterns:sum(ss.map(x=>x.ss.formation.patterns.length)),normalBattles:f,oldMeanCount:round(sum(met.map(x=>x.oldCount*x.battles))/4/f,2),newMeanCount:round(sum(met.map(x=>x.newCount*x.battles))/4/f,2),mainSpeciesMean:round(sum(n.map(x=>x.audit.meanPrimarySpeciesShare))/n.length,3)}});
 const summary={sourceCommit:sha,designOnly:true,nodes:outNodes.length,sections:Object.keys(sections).length,normalBattles:baseNormalFights,fixedBattles:sum(outNodes.map(n=>Object.keys(n.fixedBattles).length)),patterns:normalPatternCount,seasonVariants:seasonVariantCount,seasonChecks:seasonChecks.length,bountyConditions:bountyDetails.length,bountyEscortCandidateSets:sum(bountyDetails.map(b=>b.candidates.length)),existingIDs:currentAll.size,newIDs:newIds.length,coveredIDs:allAppeared.size,oldMeanNormalEnemyCount:round(oldAvg,3),newMeanNormalEnemyCount:round(newAvg,3),maxEnemies:Math.max(...Object.values(sections).flatMap(x=>x.ss.formation.patterns.map(p=>p.count))),byMap:totalsByMap,errors,warnings,limits:"固定戦・賞金首・エリート・盗み・道具補正・敗退は通常素材期待値に含まない。旧未定義編成は均等/季節重み近似。攻撃属性は技重みだけの代理指標。"};
 return {outNodes,summary,metrics,bountyDetails,essenceByNode,famSummary,appear,speciesGlobal,seasonChecks};
};
const worlds=Array.from({length:5},(_,i)=>JSON.parse(read('data/world_map'+(i+1)+'.json')));
const masters=Array.from({length:5},(_,i)=>JSON.parse(read('docs/design/world-enemy-redesign-step3-20261207/enemy-master-map'+(i+1)+'.json')));
const plan=fs.readFileSync(path.join(here,'section-plan.txt'),'utf8');
const result=build(worlds,masters,read('data/legacy/drop_tables.csv'),JSON.parse(read('data/balance.json')),JSON.parse(read('data/essences.json')),plan,'b82c0f3dedcf1347a52c4eae426dc54efe788542');
console.log(JSON.stringify(result.summary,null,2));
if(result.summary.errors.length)process.exitCode=1;
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
