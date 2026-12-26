// Design-only generator: does not edit runtime data or activate new encounters.
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {pinEnemyStatPreview,encounterStatsForRun,levelBand} from '../../js/encounter-stat-preview.js';
import {currentMonsterRole} from '../../js/enemy-placement-role.js';
import {makeEnemy} from '../../js/battle.js';
import {rareSpecies,makeRare,RARE_RATE} from '../../js/rare-species.js';
import {rareRewards} from '../../js/rare-rewards.js';
import {fieldEnemyHpRate} from '../../js/encounter.js';
import {dropRefreshMaterialCandidates} from '../../js/drop-refresh-materials.js';
const b=await loadLiveData(),p={};pinEnemyStatPreview(b,p);const d=encounterStatsForRun(b,p);
const sites=d.worldRoutes.nodes;
const rareChoice={
  6:{glacier_trail:'hare',crystal_mine:'jewel'},
  7:{spore_woods:'hare',insect_nest:'bee',mycelium_maze:'jewel'},
  8:{salt_plain:'jewel',salt_crypt:'chest'},
  9:{drift_beach:'dolphin',pirate_haven:'hermit',dragon_reef:'pearl'},
  10:{frozen_lake:'pearl',fairy_grove:'hare',sword_palace:'chest'},
  11:{pulsing_shell:'pearl',tidal_tunnel:'dolphin',genesis_chamber:'core'},
  12:{lightning_pass:'goat',dragon_peak:'eagle'},
  13:{lost_ruins:'scrap',twin_clocktower:'bee'},
  14:{silent_shelves:'chest',radiant_gallery:'jewel',forbidden_vault:'core'},
  15:{earth_forge:'scrap',crimson_kiln:'ruby'},
  16:{inverted_mesa:'eagle',shadow_depths:'hare'},
  17:{wild_plains:'goat',frost_field:'hare'},
  18:{dead_wastes:'scrap',demon_keep:'ruby'},
  19:{immortal_camp:'scrap'},
  20:{stardust_drift:'core',dragon_expanses:'ruby'},
};
const keys=['hp','str','mag','def','res','spd','lv'];
const round=x=>+x.toFixed(4);
const median=xs=>{const a=[...xs].sort((x,y)=>x-y),m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2;};
const ids=n=>[...new Set(n.sections.flatMap(s=>s.pool))];
const normal=n=>ids(n).filter(id=>currentMonsterRole(d,id)==='normal');
const stats=(n,id)=>{const e=makeEnemy(d,id,{dungeonId:n.id});return Object.fromEntries(keys.map(k=>[k,k==='hp'?Math.round(e.hp*fieldEnemyHpRate(d,n.rank)):e[k]]));};
const med=n=>Object.fromEntries(keys.map(k=>[k,median(normal(n).map(id=>stats(n,id)[k]))]));
const rows=n=>d.dungeonFloors.filter(r=>r.dungeonId===n.id&&r.worldEncounter?.formation);
function distribution(n){
 return rows(n).flatMap(r=>{
   const f=r.worldEncounter.formation,total=Object.values(f.counts).reduce((a,b)=>a+b,0);
   return Object.entries(f.counts).flatMap(([count,w])=>{
     const ps=f.patterns.filter(p=>p.count===+count&&p.weight>0),sum=ps.reduce((a,p)=>a+p.weight,0);
     return ps.map(p=>({floor:r.floor,ids:p.enemies,weight:w/total*p.weight/sum}));
   });
 });
}
// Calibrate initial rare stat ratios against actual MAP1–5 sites at ★4–7.
// Clamp only when no comparable source exists; preserve escape mechanics.
const samples=sites.filter(n=>n.region<=5&&n.rank>=4&&makeRare(n.id)).map(n=>({n,r:makeRare(n.id),m:med(n)}));
const rare=[];
for(const [region,choice] of Object.entries(rareChoice))for(const [suffix,kind] of Object.entries(choice)){
 const n=sites.find(n=>n.id==='map'+region+'_'+suffix),species=rareSpecies.find(s=>s.id==='rare_'+kind);
 assert(n?.sections.length&&species&&!makeRare(n.id));
 const m=med(n);const same=samples.filter(x=>x.r.rare.reward===species.reward);
 const ratios=Object.fromEntries(keys.filter(k=>k!=='lv').map(k=>[k,median(same.map(x=>x.r[k]/x.m[k]))]));
 const stats=Object.fromEntries(keys.map(k=>[k,k==='lv'?Math.round(m[k]):Math.max(1,Math.round(m[k]*ratios[k]))]));
 const [min,max]=levelBand(n.rank,'normal');stats.lv=Math.min(max,Math.max(min,stats.lv));
 const eligible=distribution(n).filter(p=>p.ids.every(id=>currentMonsterRole(d,id)==='normal')).reduce((a,p)=>a+p.weight,0);
 const encounters=eligible*RARE_RATE;
 const reward=rareRewards(n.rank);
 rare.push({region:+region,site:n.id,star:n.rank,species:species.id,reward:species.reward,stats,
  eligibleFightsPerClear:round(eligible),expectedRarePerClear:round(encounters),
  expectedBonusApPerClearAt50PctKill:species.reward==='ap'?round(encounters*.5*reward.ap):0,
  expectedEpicPlusGearPerClearAt50PctKill:species.reward==='equipment'?round(encounters*.5*3):0,
  expectedCrystalRollsPerClearAt50PctKill:species.reward==='crystal'?round(encounters*.5*2):0});
}
assert.equal(rare.length,34);
// No global role changes to reused enemies, rare sites, fixed escorts or bounties.
// Choose one candidate at one ordinary site in each of the 12 uncovered regions.
// Only promote IDs currently appearing once per eligible pattern.
const strong=[];
for(let region=6;region<=20;region++){
 const ns=sites.filter(n=>n.region===region&&n.sections.length);
 if(ns.some(n=>ids(n).some(id=>currentMonsterRole(d,id)==='strong')))continue;
 const choices=[];
 for(const n of ns.filter(n=>!rare.some(r=>r.site===n.id))){
  const patterns=distribution(n),floors=rows(n).length;
  for(const id of normal(n)){
   if(sites.filter(x=>x.habitat.some(h=>h.id===id)).length!==1)continue;
   if(Object.values(n.fixedBattles??{}).some(f=>f.enemies.includes(id)))continue;
   if(Object.entries(d.worldEnemyRedesign.bountyEscorts).some(([key,v])=>key.startsWith(n.key+'|')&&v.some(([enemies])=>enemies.includes(id))))continue;
   const hits=patterns.filter(x=>x.ids.includes(id));
   if(!hits.length||hits.some(x=>x.ids.filter(x=>x===id).length!==1))continue;
   const rate=hits.reduce((a,p)=>a+p.weight,0)/floors;
   if(rate<.15||rate>.25)continue;
   const prev=stats(n,id),m=med(n);
   // Prefer already sturdy candidates; avoid broadening multi-action or speed.
   choices.push({n,id,rate,prev,score:Math.abs(rate-.2)+Math.abs(prev.hp/m.hp-1.15)*.05});
  }
 }
 choices.sort((a,b)=>a.score-b.score||a.n.id.localeCompare(b.n.id)||a.id.localeCompare(b.id));
 let c=choices[0];
 if(!c){
   // If no existing ID meets the single-entry constraint, use a *new* local
   // variant based on a unique normal ID. Replace exactly one entry in a
   // subset of patterns (do not add an enemy, action or extra floor).
   const candidates=ns.filter(n=>!rare.some(r=>r.site===n.id)).flatMap(n=>normal(n).map(id=>({n,id,prev:stats(n,id),rate:.2,
      score:Math.abs(stats(n,id).hp/med(n).hp-1.15),variant:true}))).sort((a,b)=>a.score-b.score||a.n.id.localeCompare(b.n.id)||a.id.localeCompare(b.id));
   c=candidates[0];assert(c);
   const f=distribution(c.n),present=f.filter(x=>x.ids.includes(c.id)).reduce((a,p)=>a+p.weight,0)/rows(c.n).length;
   c.rate=Math.min(.2,present);
   // A new variant is only a proposal; use weighted split of existing rows
   // to hit the target. For low presence the candidate must be revised.
   if(c.rate<.15){
    c=candidates.find(x=>distribution(x.n).filter(p=>p.ids.includes(x.id)).reduce((a,p)=>a+p.weight,0)/rows(x.n).length>=.2);
    assert(c);c.rate=.2;
   }
 }
 const {n,id,prev,rate,variant}=c;
 const proposed={...prev,hp:Math.round(prev.hp*1.15),str:Math.round(prev.str*1.08),mag:Math.round(prev.mag*1.08),def:Math.round(prev.def*1.05),res:Math.round(prev.res*1.05),lv:n.rank*10-2};
 const e=makeEnemy(d,id,{dungeonId:n.id});
 const levelRatio=(10+2*proposed.lv)*1.5/(10+2*prev.lv);
 const material=(role)=>dropRefreshMaterialCandidates(d,id,n.rank,role);
 const mana=role=>{const row=material(role).find(x=>x.id.startsWith('mana_star_'));return row.chance*row.min;};
 strong.push({region,site:n.id,star:n.rank,source:id,proposedId:variant?id+'_strong_local':id,mode:variant?'new-local-variant':'promote-existing-local',
  current:prev,proposed,actionCount:e.actionCount,expectedStrongRatePerOrdinaryFight:round(rate),
  expectedExtraApPerOrdinaryFight:round(rate*6),expectedExtraPowderPerOrdinaryFight:round(rate),
  expectedExtraManaPerOrdinaryFight:round(rate*(mana('strong')-mana('normal'))),
  expectedExtraEssencePerOrdinaryFight:round(rate*.2),enemyXpRatio:round(levelRatio)});
}
assert.equal(strong.length,12);
console.log(JSON.stringify({designOnly:true,rare,strong},null,2));
