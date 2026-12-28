import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from './live-data.mjs';
import {effectiveAlchemyRecipe} from '../../js/individual-equipment.js';
import {readJson,seededRng} from '../../tests/helpers.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeEncounter} from '../../js/encounter.js';
import {battleRewards} from '../../js/battle.js';
import {fixedBattleRewards} from '../../js/monster-rewards.js';
import {xpToNext,makeGear} from '../../js/character.js';
import {rollBattleLoot} from '../../js/loot.js';
import {bulkDismantleYield,enhanceQuote,availableAlchemyRecipes} from '../legacy-adventure-v3/workshop.js';
import {enchantCost} from '../../js/enchantment-roll.js';
import {enchantPowderCost,starStoneId} from '../../js/workshop-materials.js';
import {sellPrice,reviveCost} from '../../js/town.js';
import { feeTier } from '../legacy-town/legacy-town.mjs';
import {workshopEnhanceCap} from '../../js/facilities.js';
import {habitatPrice} from '../../js/guild-habitat.js';
import {goldJobUnlockFee,goldJobCandidates} from '../../js/temple.js';
import {jobChangeFee,jobSkills,learnSkill,upgradeSkill,skillPrerequisite,skillMaxLevel} from '../../js/growth.js';

const data=await loadLiveData();
assert(data.balance.loot_refresh.active && data.balance.equipment_economy.starStones.enabled);
const study=readJson('study_rewards.json');
const game=()=>createNewGame(data,defaultPartySpecs(data));
const versions=['current','level-only','calibrated-exp','calibrated-xp-curve'];
const ladder=[15,20,30,40,50], series=40, seasons=['spring','summer','autumn','winter'];
const ranks=['E','E+','D','D+','C','C+','B','B+','A','A+','S'];
const fmt=x=>typeof x==='number'?Number(x.toFixed(4)):x;
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const q=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.max(0,Math.ceil(xs.length*p)-1)];
const write=(name,rows)=>{const ks=Object.keys(rows[0]);writeFileSync(new URL(name,import.meta.url),ks.join(',')+'\n'+rows.map(row=>ks.map(k=>'"'+String(fmt(row[k]??'')).replaceAll('"','""')+'"').join(',')).join('\n')+'\n')};

const atten=(p,e)=>Math.max(0,1-.25*Math.max(0,p-e-1));
const needed=Array.from({length:100},(_,lv)=>lv?xpToNext(data,lv):0);
const progression=[], supply=[], levelCosts=[], fees=[], studyRows=[], apPlans=[];
for(let lv=1,xp=0;lv<=70;lv++){levelCosts.push({level:lv,xp_total_at_level:xp,xp_to_next:needed[lv]});xp+=needed[lv]}
for(let star=1;star<=7;star++){
 const lo=(star-1)*10+1,hi=star*10,expPerLevelWeight=needed.slice(lo,hi).reduce((a,b)=>a+b,0)/9;
 const nodes=data.worldRoutes.nodes.filter(n=>n.rank===star);
 const formations=[], g=game();
 assert(nodes.length);
 const pool=data.dungeonFloors.filter(f=>nodes.some(n=>n.id===f.dungeonId));
 const siteFloorCount=Object.fromEntries(nodes.map(n=>[n.id,pool.filter(f=>f.dungeonId===n.id).length]));
 for(let s=0;s<series;s++){
  const rng=seededRng(0x17360521+star*71+s*41011),lootRng=seededRng(0x2620964+star*71+s*41011);
  const samples=[];
  for(let w=0;w<50;w++){
   const floor=pool[Math.floor(rng()*pool.length)], season=seasons[s%4];
   const enemies=makeEncounter(data,floor.dungeonId,floor.floor,rng,{season,elites:false,boss:Boolean(floor.worldFixedEncounter?.boss)});
   const rewards=fixedBattleRewards(data,enemies,floor.dungeonId);
   assert(rewards.every(Boolean));
   const b={enemies,allies:g.party.map(()=>({statuses:{}})),round:1};
   const loot=rollBattleLoot(data,g,floor.dungeonId,floor.floor,enemies,lootRng);
   // Shared inventory does not imply a unit can both sell and dismantle the same UID.
   // Keep the first of each 3 pieces as a neutral retention proxy, alternate the others.
   const sell=loot.gear.filter((_,i)=>i%3===1);
   const salvage=loot.gear.filter((_,i)=>i%3===2);
   const allStone=bulkDismantleYield(data,loot.gear).stones?.[starStoneId(star)]??0;
   const netStone=bulkDismantleYield(data,salvage).stones?.[starStoneId(star)]??0;
   const num=(re)=>loot.materials.filter(m=>re.test(m.id)).reduce((z,m)=>z+m.count,0);
   const largest=siteFloorCount[floor.dungeonId];
   const depth=(floor.floor-1)/Math.max(1,largest-1);
   const snapshot=enemies.map((e,i)=>({lv:e.lv,trialLv:e.boss?(largest===1?hi-2:hi):lo+Math.max(0,Math.min(8,Math.round(1+depth*6+((e.lv%10)-4)*.35))),exp:rewards[i].exp,ap:rewards[i].ap}));
   if(w===0){
    // Exact cross-check of the deterministic XP model against the live reward call,
    // with starter gear (no bonus), all enemies ordinary fixed/public rewards.
    for(const m of g.party)m.lv=lo;
    assert.equal(battleRewards(data,g,b,{dungeonId:floor.dungeonId}).xp[0],Math.round(snapshot.reduce((sum,e)=>sum+e.exp*atten(lo,e.lv),0)));
   }
   samples.push({enemies:snapshot, gold:loot.gold, allSale:loot.gear.reduce((z,k)=>z+sellPrice(data,k),0), sale:sell.reduce((z,k)=>z+sellPrice(data,k),0), allStone,stone:netStone,gear:loot.gear.length,
    rare:loot.gear.filter(k=>['rare','epic','legendary','artifact','origin'].includes(k.rarity)).length,
    directStone:num(/^enhancement_stone_star_/),powder:num(/^enchant_powder$/),essence:num(/^essence_/),mana:num(/^mana_star_/)});
  }
  formations.push(samples);
 }
 const simulate=(samples,mode,x)=> {
  let lv=lo,xp=0,total=0,ap=0,reach=null;
  return samples.map((f,i)=>{
   const exp=Math.round(f.enemies.reduce((z,e)=>z+(mode==='calibrated-exp'?Math.round(Math.min(e.exp*x,expPerLevelWeight*1.5/f.enemies.length)):e.exp)*atten(lv,mode==='current'?e.lv:e.trialLv),0));
   xp+=exp; total+=exp;ap+=f.enemies.reduce((z,e)=>z+e.ap,0);
   const required=()=>mode==='calibrated-xp-curve'?Math.max(1,Math.round(needed[lv]/x)):needed[lv];
   while(lv<99&&xp>=required()){xp-=required();lv++; if(lv>=hi&&reach===null)reach=i+1;}
   return {lv,total,ap,reach};
  });
 };
 // Separate reward-only sensitivity: per-star EXP multipliers selected on the
 // first 20 of 40 samples, target a median upper-band arrival by fight 30.
 // Does not force a level, eliminate penalty, infer win rate, or change AP.
 const multipliers={};
 for(const mode of ['calibrated-exp','calibrated-xp-curve']){
  let low=1,high=128;
  for(let i=0;i<26;i++){
   const mid=(low+high)/2,fit=formations.slice(0,20).map(row=>simulate(row,mode,mid)[29].lv);
   if(q(fit,.5)>=hi)high=mid;else low=mid;
  }
  multipliers[mode]=Math.ceil(high*100)/100;
 }
 for(const mode of versions){
  const mult=multipliers[mode]??1;
  const evaluated=multipliers[mode]?formations.slice(20):formations;
  const rows=evaluated.map(f=>simulate(f,mode,mult));
  for(const n of ladder){
   const states=rows.map(row=>row[n-1]), full=states.filter(x=>x.reach!==null);
   progression.push({star,mode,battles:n,series:rows.length,start_level:lo,target_level:hi,median_level:q(states.map(x=>x.lv),.5),p10_level:q(states.map(x=>x.lv),.1),p90_level:q(states.map(x=>x.lv),.9),reached:full.length,median_arrival_all_censored:q(states.map(x=>x.reach??n+1),.5)>n?'not reached':q(states.map(x=>x.reach??n+1),.5),mean_exp:mean(states.map(x=>x.total)),mean_ap:mean(states.map(x=>x.ap)),trial_multiplier:mult});
  }
 }
 for(const n of ladder){
  const keys=Object.keys(formations[0][0]).filter(k=>k!=='enemies');
  const totals=Object.fromEntries(keys.map(key=>[key,mean(formations.map(row=>row.slice(0,n).reduce((z,f)=>z+f[key],0)))]));
  supply.push({star,battles:n,series,site_count:nodes.length,encounter_floors:pool.length,...totals,stone_p10:q(formations.map(row=>row.slice(0,n).reduce((z,f)=>z+f.stone,0)),.1),stone_p90:q(formations.map(row=>row.slice(0,n).reduce((z,f)=>z+f.stone,0)),.9),gold_p10:q(formations.map(row=>row.slice(0,n).reduce((z,f)=>z+f.gold,0)),.1)});
 }
 const w=[...data.equipment.values()].find(x=>x.star===star&&x.slot==='weapon'&&x.kind==='sword'&&!x.unique);
 assert(w);
 const item=makeGear(g,w.id,{rarity:'common'}); item.dropRefresh=true;
 const pay=[3,5].map(target=>{
  let gold=0,stone=0;
  for(let i=0;i<target;i++){item.enh=i;const quote=enhanceQuote(data,g,item);assert(quote?.stone);gold+=quote.price;stone+=quote.stone.count}
  return {gold,stone};
 });
 const unlocks=[3,5].map(t=>ranks.find(r=>workshopEnhanceCap(data,{...g,rank:r})>=t)??'not found');
 const suggestedEligibility=data.ranks.find(r=>r.facilityCap>=star)?.id;
 const atRank={...g,rank:unlocks[0],cleared:{[nodes[0].id]:true}};
 const guild=nodes.flatMap(n=>habitatPrice(data,n.id)??[]), jobFees=[...new Set(goldJobCandidates(data).map(j=>goldJobUnlockFee(data,j.id)))].sort((a,b)=>a-b);
 const alchemyId= 'return_feather';
 const alchemy=effectiveAlchemyRecipe(data,availableAlchemyRecipes(data,atRank).find(r=>r.result===alchemyId));
 fees.push({star,weapon_id:w.id,plus3_gold:pay[0].gold,plus3_stones:pay[0].stone,plus3_six_gold:pay[0].gold*6,plus3_six_stones:pay[0].stone*6,plus3_workshop_rank:unlocks[0],plus5_gold:pay[1].gold,plus5_stones:pay[1].stone,plus5_workshop_rank:unlocks[1],enchant_gold:enchantCost(data,w),enchant_powder:enchantPowderCost(data),reroll_gold:enchantCost(data,w,'value'),reroll_powder:enchantPowderCost(data,'value'),revive_at_upper_level:reviveCost(data,{lv:hi}),initial_gold:g.gold,suggested_journal_stone_rank:suggestedEligibility,inn_after_clearing_this_star:data.economy.get(feeTier(data,atRank))?.inn_cheap,guild_median_price:q(guild,.5),job_fees:jobFees.join('|'),first_change:jobChangeFee(data,g.party[0],'samurai'),feather_gold:alchemy?.gold,feather_mats:alchemy?.materials??alchemy?.materialCost});
}
for(const job of ['warrior','knight','thief','hunter','black_mage','white_mage']){
 const original=createNewGame(data,defaultPartySpecs(data).map((s,i)=>i? s:{...s,job})).party[0];
 const list=jobSkills(data,job).filter(s=>!s.isFinal);
 const k=code=>data.skills.get(job+'_'+code);
 for(const [plan,wants] of [
  ['one_main',[[k('A01'),1]]],
  ['core',[[k('A01'),2],[k('A02'),2],[k('P01'),1]]],
  ['broader',[[k('A01'),3],[k('A02'),3],[k('A03'),2],[k('P01'),1]]],
  ['full_non_ultimate',list.map(skill=>[skill,skillMaxLevel(skill)])],
 ]){
  const member=structuredClone(original);
  member.ap=100000; const acquired=[];
  const get=(skill,to)=>{
   if(!skill)return;
   for(const p of skill.effect?.prerequisites??(skillPrerequisite(data,skill)?[{id:skillPrerequisite(data,skill).id,level:1}]:[]))get(data.skills.get(p.id),p.level);
   if(!member.learned.includes(skill.id)){learnSkill(data,member,skill.id);acquired.push(skill.id)}
   for(let level=member.skillLevels?.[skill.id]??1;level<Math.min(to,skillMaxLevel(skill));level++)upgradeSkill(data,member,skill.id);
  };
  wants.forEach(([skill,level])=>get(skill,level));
  const minimum=100000-member.ap;
  apPlans.push({job,plan,ap_cost:minimum,initial_ap:original.ap,skills_acquired:acquired.join('|'),n_skills:acquired.length});
 }
}
for(const rank of ranks){
 const table=study.ranks[rank];
 const M=study.tiers.reduce((z,t)=>z+t.multiplier*t.weight,0)/study.tiers.reduce((z,t)=>z+t.weight,0);
 for(const hours of [0,1,2])for(let target=1;target<=7;target++){
  const ratio=data.balance.equipment_economy.starStones.lowerRatio;
  const sum=table.stoneWeights.reduce((z,x)=>z+x,0);
  const ev=table.stoneWeights.reduce((z,x,i)=>z+(i+1<=target?x/ratio**(target-i-1):0),0)*M*table.base.stone/sum;
  const chance=(table.stoneWeights[target-1]??0)/sum;
  studyRows.push({rank,hours,target_stone_star:target,current_same_star_draw_probability:chance,current_expected_exact_stones:hours*chance*M*table.base.stone,current_expected_equivalent_if_stock_pooled:hours*ev,option_if_trade_an_existing_stone_draw_for_target:table.stoneWeights.length<target&&[6,7].includes(target)&&data.ranks.find(r=>r.id===rank).facilityCap>=target?hours*M*table.base.stone:null,powder_if_all_draws_are_powder:hours*M*table.base.powder});
 }
}
write('economy-level-cost.csv',levelCosts);
write('economy-progression.csv',progression);
write('economy-supply.csv',supply);
write('economy-fees.csv',fees);
write('economy-journal.csv',studyRows);
write('economy-ap-build.csv',apPlans);
console.log({progression:progression.length,supply:supply.length,fees:fees.length,study:studyRows.length});
