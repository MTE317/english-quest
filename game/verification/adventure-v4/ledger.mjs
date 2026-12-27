// Stock-constrained replay of actual generated victory-conditioned rewards.
// Uses actual quote/payment and job-material costs. Does not grant jobs or
// simulate their combat unlock, XP, shop/upgrade costs, or losses.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {installAdventureRewardsV4} from '../../js/adventure-rewards-v4.js';
import {adventureContextV4,quoteAdventureEffectsV4,payAdventureEffectsV4,starLuckCrystalId} from '../../js/adventure-effects-v4.js';
import {JOB_ARENA_TIERS} from '../../js/arena-jobs.js';
import {jobMaterials} from '../../js/job-materials.js';
import {ADVENTURE_DESIGN_V4} from '../../js/adventure-design-v4-data.js';
import {essenceGrade,essenceGradeId} from '../../js/essence-grades.js';
const d=await loadLiveData({adventureV4:false});d.balance.loot_refresh.adventureV4={enabled:true};installAdventureRewardsV4(d);
const sample=new Map();
for(const path of process.argv.slice(2))for(const line of (await readFile(path,'utf8')).trim().split('\n')){
 const row=JSON.parse(line);sample.set([row.site,row.mode,row.i].join('/'),row);
}
const precise={key:'precise',target:{category:'weapon',kind:'sword'}},enchant={key:'enchant',target:'STR'},rarity={key:'rarity'};
const modes={free:[],focus:[precise,enchant],full:[precise,enchant,rarity]};
for(const policy of ['no_effects','hunt','job_first']){
 let game=createNewGame(d,defaultPartySpecs(d)), attempted=new Set(), totalJob=0;
 const pending=[];
 for(let star=1;star<=12;star++){
  // Assumed job trial availability at its star, not a measured unlock rate.
  const tier=JOB_ARENA_TIERS.find(t=>t.rank===star);
  if(tier)for(let i=0;i<6;i++)pending.push({rank:star,i,id:tier.jobs[i]});
  const tryJobs=()=>{
   for(const target of pending){
    const key=target.i+':'+target.id;if(attempted.has(key))continue;
    const cost=jobMaterials(d,game,game.party[target.i],target.id);
    if(!cost?.ready)continue;
    for(const {id,need} of cost.costs){assert(game.storage.materials[id]>=need);game.storage.materials[id]-=need;}
    totalJob++;attempted.add(key);
   }
  };
  const nodes=d.worldRoutes.nodes.filter(n=>!n.pending&&n.rank===star).sort((a,b)=>a.id.localeCompare(b.id));
  const count={free:0,focus:0,full:0},start=game.gold,materialsStart={...game.storage.materials};
  let success=0,legend=0,spent=0,earned=0,jobStart=totalJob;
  for(let i=0;i<24;i++){
   if(policy==='job_first'||policy==='no_effects')tryJobs();
   const node=nodes[i%nodes.length],ctx=adventureContextV4(d,game,node.id);
   let mode='free',q=quoteAdventureEffectsV4(game,ctx,[]);
   if(policy!=='no_effects')for(const candidate of ['full','focus']){
    try{
     const reserve={};
     if(policy==='job_first')for(const t of pending){
      if(attempted.has(t.i+':'+t.id))continue;
      const c=jobMaterials(d,game,game.party[t.i],t.id);
      for(const {id,need} of c?.essences??[])reserve[id]=Math.max(reserve[id]??0,need);
     }
     const offer=quoteAdventureEffectsV4(game,ctx,modes[candidate],{reserve});
     if(game.gold<offer.gold+d.worldRoutes.expeditionFee||offer.warnings.length)continue;
     game=payAdventureEffectsV4(game,ctx,modes[candidate],offer,{reserve}).game;q=offer;mode=candidate;break;
    }catch(error){if(!/不足|踏破済み/.test(error.message))throw error;}
   }
   if(policy==='no_effects'||mode==='free')assert.equal(q.gold,0);
   count[mode]++;spent+=q.gold;game.gold-=d.worldRoutes.expeditionFee;
   const r=sample.get([node.id,mode,i].join('/'));assert(r,'missing '+node.id+'/'+mode+'/'+i);
   earned+=r.gold;game.gold+=r.gold;
   for(const [id,n] of Object.entries(r.materials))game.storage.materials[id]=(game.storage.materials[id]??0)+n;
   game.cleared??={};game.cleared[node.id]=(game.cleared[node.id]??0)+1;
   success+=Number(r.yes);legend+=Number(r.legend);
  }
  tryJobs();
  const crystal=starLuckCrystalId(star),essences=ADVENTURE_DESIGN_V4.targets.STR.essences.map(f=>essenceGradeId(f,essenceGrade(star)));
  console.log(JSON.stringify({policy,star,clears:24,count,success,legend,earned,spent,goldDelta:game.gold-start,gold:game.gold,
    crystal:game.storage.materials[crystal]??0,crystalStart:materialsStart[crystal]??0,
    targetEssences:essences.map(id=>game.storage.materials[id]??0),jobs:totalJob-jobStart,totalJob}));
 }
}
