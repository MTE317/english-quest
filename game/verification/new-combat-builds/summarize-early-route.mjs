import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const results=process.argv.slice(2).flatMap(file=>{
  const data=JSON.parse(readFileSync(file,'utf8'));
  return Object.entries(data.results).flatMap(([profile,{rate,hours,runs}])=>runs.map((row,i)=>{
    const stage=row.stage7;
    assert(stage?.mode,'wrong campaign generation/log schema');
    const purchase=stage.purchases.filter(x=>x.member===0);
    const observed=stage.mode!=='live';
    const equips=purchase.filter(x=>x.kind==='equip');
    return {profile,seed:data.seedStart+i,rate,hours,mode:stage.mode,battleLimit:data.limit,
      battles:row.battles,trips:row.trips,questions:row.asked,wins:row.wins,wipes:row.wipes,
      retreats:row.retreats,halt:row.halt,firstStar2:row.firstStar2,finalLevel:row.final.level,
      finalGold:row.final.gold,firstBossClears:Object.entries(row.milestones).map(([chapter,m])=>({chapter:Number(chapter),battle:m.battle,node:m.node})),
      leadSkillAp:observed?purchase.filter(x=>x.kind==='learn'||x.kind==='upgrade').reduce((s,x)=>s+x.cost,0):null,
      leadJobFee:observed?purchase.filter(x=>x.kind==='visit').reduce((s,x)=>s+x.cost,0):null,
      leadPurchases:purchase,ultimateEquip:equips,ultimateAvailable:stage.availability,
      firstCast:Object.fromEntries([...new Set(stage.casts.map(x=>x.id))].map(id=>[id,stage.casts.find(x=>x.id===id)])),
      casts:stage.casts,stockSpending:row.economy.buyItems??null,enhancementSpending:row.economy.enhance??null};
  }));
});
console.log(JSON.stringify({scope:'natural early campaign, partial bridge; separate policy per mode; not a causal combat-only comparison',results},null,2));
