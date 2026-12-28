// Exact conditional jewel distribution and current reward/cost structure.
// Excludes battle failure, loss, route discovery and rare/bounty replacement
// unless explicitly labeled; not a natural progression simulation.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {materialASite,jewelPayment,rollBattleMaterialA,MATERIAL_A_CONFIG as C} from '../../js/material-economy-a.js';
import {STONE_V3 as S} from '../../js/adventure-stones-v3.js';
import {currentMonsterRole} from '../../js/enemy-placement-role.js';
import {dropRefreshNamed,rollDropRefreshGearSet} from '../../js/drop-refresh.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {gearDef} from '../../js/character.js';
import {dungeonProfileV4,dungeonGearWeightV4} from '../../js/affix-design-v4.js';
import {bountyProbability,planWorldBounty} from '../../js/encounter.js';
const d=await loadLiveData(),nodes=d.worldRoutes.nodes.filter(n=>!n.pending);
const N=+(process.env.N??10000),salt=+(process.env.SALT??28122026);
const seed=(...x)=>createHash('sha256').update(JSON.stringify([salt,...x])).digest().readUInt32LE(0);
const random=initial=>{let x=initial;return ()=>{x=(x+0x6D2B79F5)>>>0;let t=x;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;}};
const quant=(a,p)=>{const v=a.slice().sort((a,b)=>a-b);return v[Math.min(v.length-1,Math.ceil(p*v.length)-1)];};
const avg=a=>a.reduce((s,n)=>s+n,0)/a.length;
const stats=a=>({mean:avg(a),p50:quant(a,.5),p90:quant(a,.9),p95:quant(a,.95),min:Math.min(...a),max:Math.max(...a)});
const emit=(kind,row)=>console.log(JSON.stringify({kind,...row}));
const ci=(k,n)=>{const p=k/n,z=1.95996398454,q=1+z*z/n,c=(p+z*z/(2*n))/q,w=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/q;return [Math.max(0,c-w),Math.min(1,c+w)];};
const role=ids=>Math.max(...ids.map(id=>C.roleOrder.indexOf(currentMonsterRole(d,id))));
function rowJewelProb(row,site){
 const q=ids=>{const i=role(ids);return i===4&&materialASite(site).jewel==='bounty'?0:C.perBattle.jewel[i];};
 if(row.worldFixedEncounter)return q(row.worldFixedEncounter.enemies);
 const f=row.worldEncounter.formation,counts=Object.entries(f.counts);
 const totalCount=counts.reduce((s,[,w])=>s+w,0);
 return counts.reduce((sum,[count,w])=>{
    const patterns=f.patterns.filter(p=>p.count===+count),wSum=patterns.reduce((s,p)=>s+p.weight,0);
    return sum+(w/totalCount)*patterns.reduce((s,p)=>s+q(p.enemies)*p.weight/wSum,0);
 },0);
}
function route(n,multiplier=1){
 const pr=d.dungeonFloors.filter(r=>r.dungeonId===n.id).flatMap(r=>Array.from({length:r.battles},()=>rowJewelProb(r,n.id)));
 let pmf=[1];const probs=[...pr,C.clear.jewel].map(p=>p*multiplier);
 for(const p of probs){const next=Array.from({length:pmf.length+1},()=>0);for(const [i,w] of pmf.entries()){next[i]+=w*(1-p);next[i+1]+=w*p;}pmf=next;}
 return {battles:pr.length,mean:probs.reduce((s,x)=>s+x,0),zero:pmf[0],pmf};
}
function draw(weights,rng){let x=rng();for(const [i,w] of weights.entries()){x-=w;if(x<0)return i;}return weights.length-1;}
const game=createNewGame(d,defaultPartySpecs(d));
emit('meta',{sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),baseSha:'e0b3ab77a3144aa5bc10478431086e456a0f8592',N,salt,command:'node game/verification/night-audit-economy/deep-check.mjs',model:'exact convolution of independent authored formation/battle/clear jewel probabilities; optional encounters omitted'});
const byFamily={};
for(const n of nodes){const k=materialASite(n.id).jewel;(byFamily[k]??=[]).push({node:n,p:route(n)});}
for(const [family,sources] of Object.entries(byFamily)){
 const earliest=Math.min(...sources.map(x=>x.node.rank));
 const {node:n}=sources.filter(x=>x.node.rank===earliest).sort((a,b)=>b.p.mean/b.p.battles-a.p.mean/a.p.battles||a.node.id.localeCompare(b.node.id))[0];
 const [prefix,target]=family.split(':'),key={off:'offense',ward:'element_guard',status:'status_guard',bounty:'bounty'}[prefix];
 for(const [caseName,targetStar,multiplier] of [['at-source',earliest,1],['late-current',Math.min(12,earliest+5),.25],['late-alternative',Math.min(12,earliest+5),.5]]){
  const p=route(n,multiplier),cost=jewelPayment(targetStar,key,target),repeats=[],battles=[];let capped=0;
  for(let t=0;t<N;t++){const rng=random(seed('exact-route',family,t));let have=0,run=0;while(have<cost.count&&run<500){have+=draw(p.pmf,rng);run++;}
   capped+=Number(have<cost.count);repeats.push(run);battles.push(run*p.battles);
  }
  emit('access-exact',{family,site:n.id,sourceStar:n.rank,targetStar,caseName,multiplier,required:cost.count,goldCost:cost.gold,samples:N,meanPerClear:p.mean,zeroClear:p.zero,capped,clearCounts:stats(repeats),battleCounts:stats(battles)});
 }
}
// Actual bounty planning and minting. No combat/win inference: chance before
// any fights versus conditional reward on defeating a bounty.
const bountyPairs=new Map();
for(const n of nodes)for(const b of n.bounties)bountyPairs.set(b.id+':'+n.rank,{node:n,bounty:b});
const bad=[],namedIds=new Set();
for(const {node:n,bounty:b} of bountyPairs.values()){
 const choices=dropRefreshNamed(d,b.id,n.rank);
 if(!choices.length)bad.push({site:n.id,bounty:b.id,reason:'missing'});
 for(const c of choices)namedIds.add(c.def.id);
 const gs=rollDropRefreshGearSet(d,game,{monsterId:b.id,bounty:true},n.rank,()=>0,()=>1,true,true,{affixDesignVersion:4,introEquipmentTrial:true,cloakAccessoryTrial:true,lineupGeneration:d.dropRefreshRoleIdentityVersion,namedGeneration:3});
 if(gs.length!==2||!gearDef(d,gs[0]).unique||gearDef(d,gs[1]).unique||gs[0].rarity!=='rare')bad.push({site:n.id,bounty:b.id,reason:'guarantee or rarity',gear:gs.map(g=>[g.id,g.rarity])});
}
emit('bounty-coverage',{pairs:bountyPairs.size,distinctNamed:namedIds.size,errors:bad});
const pick=[...bountyPairs.values()].sort((a,b)=>a.node.rank-b.node.rank)[0];
for(const lure of [false,70]){let plans=0;for(let i=0;i<N;i++)plans+=Number(Boolean(planWorldBounty(d,game,pick.node,random(seed('bounty-plan',i)),{lure})));
 emit('bounty-plan',{site:pick.node.id,star:pick.node.rank,lure,samples:N,plans,rate:plans/N,ci95:ci(plans,N),expected:bountyProbability(d,game,pick.node.id,false,lure,d.worldRoutes.bountyChance)});
}
// Samples use one earned-slot draw for each bounty, actual routine and a cast
// high-grade star-luck flag: the named reward itself must be unaffected.
for(const rarityBoost of [false,2]){
 const counts={};let wrong=0;
 for(let i=0;i<N;i++){
  const gs=rollDropRefreshGearSet(d,game,{monsterId:pick.bounty.id,bounty:true},pick.node.rank,random(seed('bounty-gear',i)),()=>1,true,true,{affixDesignVersion:4,introEquipmentTrial:true,cloakAccessoryTrial:true,lineupGeneration:d.dropRefreshRoleIdentityVersion,namedGeneration:3,rarityBoost,dungeonProfileV4:dungeonProfileV4(pick.node.id)});
  if(gs.length!==2||!gearDef(d,gs[0]).unique||gearDef(d,gs[1]).unique){wrong++;continue}
  counts[gs[0].rarity]=(counts[gs[0].rarity]??0)+1;
 }
 const elite=(counts.epic??0)+(counts.legendary??0)+(counts.artifact??0)+(counts.origin??0);
 emit('bounty-slot',{site:pick.node.id,star:pick.node.rank,samples:N,rarityBoost,counts,wrong,epicPlus:elite/N,ci95:ci(elite,N)});
}
