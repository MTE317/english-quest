import {data,nodes,proposal,rarities,sum,mean,stats,csv,resources,directMaterials,sale,shards,enhanceCost,enchantCost,rngFor} from './model.mjs';
import {parseAmounts} from '../../../game/js/csv.js';
import {guildPointBase} from '../../../game/verification/legacy-town/guild-points.js';
import {facilityUnlocks} from '../../../game/js/workshop.js';
import {stackSellPrice} from '../../../game/js/shop-selling.js';
import {convertMaterials} from '../../../game/js/essences.js';
const policies=['dismantle','sell','keep_epic','mixed','upgrade_first'];
const styles={main:{repeats:1},standard:{repeats:3},hunter:{repeats:8},bounty:{repeats:5},learning:{repeats:3,study:15},gold:{repeats:8,sellMaterials:.25}};
const versions=['current','mass_only','recommended'];
const cache=new WeakMap();
const optional=new Set(['15','18','27','36','45']);
export function disposal(record,version,policy){
  if(!cache.has(record))cache.set(record,new Map());const c=cache.get(record),key=version+policy;
  if(c.has(key))return c.get(key);
  const rng=rngFor(record.seed^0x294abc12),gears=version==='current'?record.current:record.mass;
  let sell=0,powder=0;const fragments=[0,0,0,0,0],keep=[];
  for(const g of gears){
    const keepRate=policy==='upgrade_first'?.25:.10;
    if(g.ri===7||(policy==='keep_epic'&&g.ri>=3)||rng()<keepRate){keep.push(g);continue;}
    if(policy==='sell'||(policy==='mixed'&&rng()<.2))sell+=sale(g.star,g.ri,version==='recommended'?'recommended':'current',g.old);
    else{const s=shards(g,version==='recommended'?proposal.dismantle.scheme:'A');fragments[s.stage-1]+=s.count;powder+=g.powder;}
  }
  const result={sell,powder,fragments,keep};c.set(key,result);return result;
}
const recipes=data.recipes.map(r=>({...r,needs:parseAmounts(r.materials),star:data.equipment.get(r.id).star})).sort((a,b)=>b.star-a.star||a.id.localeCompare(b.id));
export function recipePaymentStock(recipe,materials){
  // Reserve direct ingredients before converting five common materials per essence.
  const direct=recipe.needs.filter(n=>data.materials.get(n.id).kind!=='essence');
  if(!direct.every(n=>(materials[n.id]??0)>=n.count))return null;
  const stock={...materials};for(const n of direct)stock[n.id]-=n.count;
  for(const n of recipe.needs.filter(n=>data.materials.get(n.id).kind==='essence')){
    const missing=Math.max(0,n.count-(stock[n.id]??0));
    if(missing){try{convertMaterials(data,{storage:{materials:stock}},{essenceId:n.id,count:missing});}catch{return null;}}
    stock[n.id]-=n.count;
  }
  return stock;
}
const otherFacilities=['item_shop','alchemy','temple'];
const unlocks=new Map(data.facilities.map(f=>[f.id,new Set(data.facilityRanks.filter(r=>facilityUnlocks(data,f.id,+r.rank).length&&+r.rank<=f.maxRank).map(r=>+r.rank))]));
export function runProfiles(reservoir){
  const count=Number(process.env.EQ_PLAYERS??proposal.simulation.players),rows=[];
  for(const [style,rule] of Object.entries(styles))for(const policy of policies)for(const version of versions){
    const outcomes=[];
    for(let player=0;player<count;player++){
      const rng=rngFor(proposal.simulation.seed+player*104729),payRng=rngFor(proposal.simulation.seed+player*170003);
      let gold=data.balance.new_game.gold,powder=0,fame=0,visits=0,battles=0,retained=0,training=0,enhanced=0,full=0,value=0,crafted=0,income=0,outgoing=0,enhanceSpent=0,facilitySpent=0,enchantSpent=0,craftSpent=0,materialSold=0,gearSold=0,blocked=0,replacements=0,refunds=0;
      let fullRequests=0,valueRequests=0;
      const fragments=[0,0,0,0,0],materials={},fac={workshop:1,item_shop:1,alchemy:1,temple:1},craftedIds=new Set(),seen=new Set();
      // Affordability fixture: six weapons, eighteen head/body/arm, six cloaks, twelve accessories.
      // It is NOT an equip-legality or combat-power model.
      const kit=Array.from({length:42},(_,i)=>({weapon:i<6,slot:i<6?'weapon':i<12?'head':i<18?'body':i<24?'arm':i<30?'cloak':'accessory',star:1,enh:0,fail:0,paid:[0,0,0,0,0]}));
      const pay=(g)=>{if(gold<g)return false;gold-=g;outgoing+=g;return true;};
      for(let map=1;map<=5;map++){
        const all=nodes.filter(n=>(n.region??1)===map),pool=style==='main'?all.filter(n=>!optional.has(n.key)):all;
        const schedule=[];
        for(const n of pool)schedule.push(n);
        const repeatPool=style==='bounty'?pool.filter(n=>n.bounties.length||Object.keys(n.fixedBattles).length):pool;
        for(let repeat=1;repeat<rule.repeats;repeat++)schedule.push(...repeatPool);
        for(const node of schedule){
          const records=reservoir.get(node.key),r=records[Math.floor(rng()*records.length)],d=disposal(r,version,policy),direct=directMaterials(r.materials),first=!seen.has(node.key);
          const gross=r.battleGold+r.bountyGold+d.sell;income+=gross;gold+=gross;gearSold+=d.sell;visits++;battles+=r.battles;
          const provision=Math.round(data.economy.get(r.star).run_income*.12);
          // Costs booked after successful return; negative cash is disallowed. A block records missing liquidity.
          if(!pay(r.fee+provision)){blocked++;outgoing+=gold;gold=0;}
          powder+=d.powder+direct.powder;
          for(let i=0;i<5;i++)fragments[i]+=d.fragments[i]+direct.stones[i]*3;
          for(const [id,n]of Object.entries(r.materials))if(data.materials.get(id).kind!=='workshop')materials[id]=(materials[id]??0)+n;
          if(rule.sellMaterials)for(const [id,n]of Object.entries(materials)){
            const qty=Math.floor(n*rule.sellMaterials),g=qty*stackSellPrice(data,'material',id);materials[id]-=qty;gold+=g;income+=g;materialSold+=g;
          }
          fame+=r.bountyFame;
          if(first)fame+=guildPointBase(data,r.star)*(data.balance.guild_points.first_clear_multiplier??5);
          if(node.bossId)fame+=guildPointBase(data,r.star)*(first?(data.balance.guild_points.boss_first_multiplier??10):(data.balance.guild_points.boss_repeat_multiplier??2));
          const rank=[...data.ranks].reverse().find(x=>x.pointsRequired<=fame),cap=rank.facilityCap;
          if(rule.study){
            const stage=fragments.slice(0,Math.min(5,cap)).map((v,i)=>({i,v})).sort((a,b)=>a.v-b.v)[0].i;
            fragments[stage]+=rule.study/5*3;powder+=version==='recommended'?proposal.enchant.learningPowderProposalByCount[rule.study]:1;training+=rule.study;
          }
          if(first){const fee=data.balance.guild_habitat.fees[node.id];if(fee&&gold>fee+provision)pay(fee);}
          seen.add(node.key);retained+=d.keep.length;
          // One accepted drop per visit at most; old piece is dismantled. Identity/handedness balance stays out of scope.
          for(const g of [...d.keep].sort((a,b)=>b.star-a.star)){
            const index=kit.findIndex(k=>k.slot===g.slot&&k.star<g.star);
            if(index<0)continue;
            const old=kit[index];
            if(version==='recommended')for(let i=0;i<5;i++){const n=Math.floor(old.paid[i]*proposal.dismantle.refundFraction);fragments[i]+=n;refunds+=n;}
            // Conservative: old piece's base shard/powder not credited without a tracked rarity.
            kit[index]={...old,star:g.star,enh:0,fail:0,paid:[0,0,0,0,0]};replacements++;retained--;break;
          }
          for(const id of ['workshop',...(visits%5===0?otherFacilities:[])]){
            const next=fac[id]+1,row=data.facilityRanks.find(x=>+x.rank===next);
            if(next<=cap&&row&&unlocks.get(id)?.has(next)&&gold>row.invest_cost+provision*2&&pay(row.invest_cost)){fac[id]++;facilitySpent+=row.invest_cost;}
          }
          if(visits%10===0){
            let remaining;
            const recipe=recipes.find(x=>!craftedIds.has(x.id)&&x.star<=r.star&&+x.workshop_rank<=fac.workshop&&gold>x.gold+provision*2&&(remaining=recipePaymentStock(x,materials)));
            if(recipe&&pay(recipe.gold)){for(const id of Object.keys(materials))delete materials[id];Object.assign(materials,remaining);craftedIds.add(recipe.id);crafted++;craftSpent+=recipe.gold;retained++;}
          }
          const target=Math.min([3,5,7,7,10][map-1],+data.facilityRanks[fac.workshop-1].enhance_cap);
          // Round-robin: level the entire kit before pushing one piece far ahead; at most 84 attempts per visit.
          for(let a=0;a<84;a++){
            const options=kit.map((k,i)=>({k,i})).filter(({k})=>k.enh<target).sort((a,b)=>a.k.enh-b.k.enh);
            const choice=options.find(({k})=>{const row=data.enhanceRates[k.enh],stage=+row.stone_id.at(-1)-1,c=version==='recommended'?proposal.enhance.stoneCounts[k.enh]:+row.stone_count;return fragments[stage]>=3*c&&gold>=enhanceCost(k.star,k.enh,k.weapon,version==='recommended'?'recommended':'current')+provision;});
            if(!choice)break;const k=choice.k,from=k.enh,row=data.enhanceRates[from],stage=+row.stone_id.at(-1)-1,count=version==='recommended'?proposal.enhance.stoneCounts[from]:+row.stone_count,g=enhanceCost(k.star,from,k.weapon,version==='recommended'?'recommended':'current');
            pay(g);enhanceSpent+=g;fragments[stage]-=3*count;k.paid[stage]+=3*count;
            const rate=version==='recommended'?proposal.enhance.successRates[from]:+row.success_rate;
            if(payRng()<Math.min(1,rate+.05*k.fail)){k.enh++;k.fail=0;enhanced++;}else k.fail++;
          }
          for(const type of ['full','value'])for(let a=0;a<(style==='hunter'?4:1);a++){
            if(type==='full')fullRequests++;else valueRequests++;
            const cost=enchantCost(r.star,type,version==='recommended'?'recommended':'current'),p=version==='recommended'?proposal.enchant[type].powder:10;
            if(powder>=p&&gold>=cost+provision&&pay(cost)){powder-=p;enchantSpent+=cost;if(type==='full')full++;else value++;}
          }
        }
        const measures={gold,netGold:income-outgoing,powder,fame,workshop:fac.workshop,facilitySpent,enhanceSpent,enchantSpent,craftSpent,gearSold,materialSold,retained,training,battles,visits,enhanced,full,value,fullRequests,valueRequests,crafted,blocked,replacements,refundFragments:refunds,averagePlus:mean(kit.map(k=>k.enh)),plus3:kit.filter(k=>k.enh>=3).length,plus5:kit.filter(k=>k.enh>=5).length,plus7:kit.filter(k=>k.enh>=7).length,plus10:kit.filter(k=>k.enh>=10).length,...Object.fromEntries(fragments.map((x,i)=>['remainingFragment'+(i+1),x]))};
        outcomes.push({map,player,...measures});
      }
    }
    for(let map=1;map<=5;map++)for(const metric of Object.keys(outcomes[0]).filter(k=>!['map','player'].includes(k)))rows.push({style,policy,version,map,metric,...stats(outcomes.filter(r=>r.map===map).map(r=>r[metric]))});
    console.log(`profile ${style}/${policy}/${version}: ${count} players`);
  }
  csv('profile-results.csv',rows);
}
