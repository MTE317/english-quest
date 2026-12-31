import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {sum} from './model.mjs';
const read=files=>files.flatMap(file=>{const raw=readFileSync(file);return (file.endsWith('.gz')?gunzipSync(raw):raw).toString('utf8').trim().split('\n').filter(Boolean).map(JSON.parse);});
const files=process.argv.slice(2);assert(files.length,'JSONL / JSONL.GZ required');
const rows=read(files);assert(rows.length,'no rows');
const groups=new Map(),seen=new Set();
for(const r of rows){
  assert.equal(r.kind,'conditional-repeat');assert.match(r.baselineSHA,/^[a-f0-9]{40}$/);
  const key=[r.baselineSHA,r.mode,r.site,r.seed0,r.trip,r.bounty].join('/');
  assert(!seen.has(key),`duplicate ${key}`);seen.add(key);
  const group=[r.baselineSHA,r.star,r.trip,r.mode,r.bounty].join('/');
  if(!groups.has(group))groups.set(group,[]);groups.get(group).push(r);
}
const mean=(rs,f)=>rs.reduce((n,r)=>n+f(r),0)/rs.length;
const round=n=>Number(n.toFixed(4));
const ratio=(num,den)=>den?num/den:0;
const summarize=rs=>{
  const r=rs[0],gearCount=rs.reduce((n,x)=>n+x.gearDistribution.count,0);
  const countByStar=(fn)=>rs.reduce((n,x)=>n+Object.entries(x.gearDistribution.stars).filter(([star])=>fn(+star,x.star)).reduce((m,[,v])=>m+v,0),0);
  const countByQuality=q=>rs.reduce((n,x)=>n+(x.gearDistribution.qualities[q]??0),0);
  const row={baselineSHA:r.baselineSHA,star:r.star,trip:r.trip,mode:r.mode,bounty:r.bounty,
    series:rs.length,sites:new Set(rs.map(x=>x.site)).size,clears:rs.length*r.trip,battles:rs.reduce((n,x)=>n+x.battles,0),
    gearCount,meanGear:round(mean(rs,x=>x.gearDistribution.count)),
    belowStarRate:round(ratio(countByStar((g,s)=>g<s),gearCount)),sameStarRate:round(ratio(countByStar((g,s)=>g===s),gearCount)),above1Rate:round(ratio(countByStar((g,s)=>g===s+1),gearCount)),above2Rate:round(ratio(countByStar((g,s)=>g===s+2),gearCount)),
    quality0Rate:round(ratio(countByQuality(0),gearCount)),quality1Rate:round(ratio(countByQuality(1),gearCount)),quality2Rate:round(ratio(countByQuality(2),gearCount)),quality3Rate:round(ratio(countByQuality(3),gearCount)),
    lootSearchUses:rs.reduce((n,x)=>n+x.lootSearchUses,0),lootSearchUnavailable:rs.reduce((n,x)=>n+x.lootSearchUnavailable,0),
    meanMaterialsEarned:round(mean(rs,x=>x.materialsEarnedCount)),meanMaterialsSpent:round(mean(rs,x=>x.materialsSpentCount)),meanMaterialsBalance:round(mean(rs,x=>x.materialsBalanceCount)),
    meanNetGold:round(mean(rs,x=>x.netGold)),meanSaleQuote:round(mean(rs,x=>x.inventorySaleQuote)),meanXPPerMember:round(mean(rs,x=>x.experience/6)),meanAPPerMember:round(mean(rs,x=>x.ap/6)),
    meanFullRestockPrice:round(mean(rs,x=>x.restock.price)),restockChargesOfNetGold:round(mean(rs,x=>ratio(x.netGold,x.restock.price))),
    meanEndLevel:round(mean(rs,x=>sum(x.level)/6))};
  if(rs.every(x=>x.coverage&&x.craft&&x.skills))Object.assign(row,{
    meanCoverage:round(mean(rs,x=>x.coverage.rate)),meanAcquiredCoverage:round(mean(rs,x=>x.coverage.acquiredRate)),meanQuality1Coverage:round(mean(rs,x=>x.coverage.quality1Rate)),
    meanWeapons:round(mean(rs,x=>x.coverage.weapons)),meanBodies:round(mean(rs,x=>x.coverage.body)),meanShields:round(mean(rs,x=>x.coverage.shield)),
    meanCraftable:round(mean(rs,x=>x.craft.minted)),craftableSeries:rs.filter(x=>x.craft.minted>0).length,
    meanCraftGold:round(mean(rs,x=>x.craft.spent)),meanSkillsLearned:round(mean(rs,x=>sum(x.skills.map(m=>m.learned))/6)),meanSkillUpgrades:round(mean(rs,x=>sum(x.skills.map(m=>m.upgrades))/6)),meanAPSpent:round(mean(rs,x=>sum(x.skills.map(m=>m.spent))/6))});
  return row;
};
const list=[...groups.values()].map(summarize).sort((a,b)=>a.star-b.star||a.trip-b.trip||a.mode.localeCompare(b.mode)||a.baselineSHA.localeCompare(b.baselineSHA));
const keys=[...new Set(list.flatMap(Object.keys))];
console.log(keys.join(','));
for(const row of list)console.log(keys.map(k=>row[k]??'').join(','));
