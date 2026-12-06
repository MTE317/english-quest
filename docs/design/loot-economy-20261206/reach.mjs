import {data,nodes,proposal,rngFor,directMaterials,enhanceCost,csv,stats} from './model.mjs';
import {disposal} from './profiles.mjs';
export function runReach(reservoir){
  const rows=[],players=Number(process.env.EQ_REACH_PLAYERS??128);
  for(const node of nodes)for(const version of ['current','mass_only','recommended'])for(const target of [3,5,7,10]){
    const records=reservoir.get(node.key),star=data.dungeons.get(node.id).rank,finished=[];let censored=0;
    for(let p=0;p<players;p++){
      const rng=rngFor(proposal.simulation.seed+p*104729+Number(node.key)),payRng=rngFor(p*39157+20261206);
      const fragments=[0,0,0,0,0];let gold=0,enh=0,fail=0,battles=0,runs=0;
      while(enh<target&&runs<2000){
        const r=records[Math.floor(rng()*records.length)],d=disposal(r,version,'dismantle'),direct=directMaterials(r.materials);
        gold+=Math.max(0,r.battleGold+r.bountyGold-r.fee-Math.round(data.economy.get(star).run_income*.12));runs++;battles+=r.battles;
        for(let i=0;i<5;i++)fragments[i]+=d.fragments[i]+direct.stones[i]*3;
        while(enh<target){
          const row=data.enhanceRates[enh],stage=+row.stone_id.at(-1)-1,count=version==='recommended'?proposal.enhance.stoneCounts[enh]:+row.stone_count,cost=enhanceCost(star,enh,true,version==='recommended'?'recommended':'current');
          if(gold<cost||fragments[stage]<3*count)break;
          gold-=cost;fragments[stage]-=count*3;const rate=version==='recommended'?proposal.enhance.successRates[enh]:+row.success_rate;
          if(payRng()<Math.min(1,rate+.05*fail)){enh++;fail=0;}else fail++;
        }
      }
      if(enh===target)finished.push({battles,runs});else censored++;
    }
    for(const metric of ['battles','runs'])rows.push({key:node.key,map:node.region??1,star,version,target,metric,players,censored,...stats(finished.map(x=>x[metric])),conditions:'one weapon; zero initial stock/G; facility already unlocked; 10% nonunique retained + all uniques; no competing spending; complete-run return; 2000-run censor'});
  }
  csv('upgrade-first-passage.csv',rows);
}
