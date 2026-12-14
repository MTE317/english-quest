// Usage: node attack-summary.mjs attack-results.json > attack-summary.json
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {coverage,cases,multipliers}=JSON.parse(readFileSync(process.argv[2],'utf8'));
const groupBy=(xs,f)=>xs.reduce((g,x)=>{const k=f(x);(g[k]??=[]).push(x);return g;},{});
function quantile(vals,q=.5){
 const a=vals.filter(Number.isFinite).sort((x,y)=>x-y);
 if(!a.length)return null;
 const p=(a.length-1)*q,i=Math.floor(p),j=Math.ceil(p);
 return Math.round(1000*(a[i]+(a[j]-a[i])*(p-i)))/1000;
}
const key=x=>[x.star,x.stage,x.role,x.scope,x.affinity].join('/');
const complete=Object.entries(groupBy(cases,key)).map(([group,rows])=>{
  const [star,stage,role,scope,affinity]=group.split('/');
  const sameScope=scope==='enemy'?'single':'area';
  return {star:+star,stage,role,scope,affinity,cases:rows.length,ids:new Set(rows.map(x=>x.id)).size,
    correctRows:rows.filter(x=>x.correct).length, enemiesP50:quantile(rows.map(x=>x.enemies.length)),
    candidate:multipliers.map((multiplier,i)=>{
      const amt=rows.map(r=>r.arms[i]);assert(amt.every(x=>multiplier===x.multiplier));
      return {multiplier,actualDamageP50:quantile(amt.map(x=>x.actual)),actualDamageP90:quantile(amt.map(x=>x.actual),.9),
        theoreticalBeforeOverkillP50:quantile(amt.map(x=>x.dealt)),
        shareNormalP50:quantile(rows.map((r,j)=>r.refs.attack.typical>0?amt[j].actual/r.refs.attack.typical:null)),
        shareTypicalSkillP50:quantile(rows.map((r,j)=>r.refs[sameScope].typical>0?amt[j].actual/r.refs[sameScope].typical:null)),
        shareBestSkillP50:quantile(rows.map((r,j)=>r.refs[sameScope].strongest>0?amt[j].actual/r.refs[sameScope].strongest:null)),
        referenceRows:rows.filter(r=>r.refs[sameScope].strongest>0).length,
        anyKO:amt.filter(x=>x.casualties>0).length, fullClear:amt.filter((x,j)=>x.casualties===rows[j].enemies.length).length};
    })};
});
const coverageSummary=Object.entries(groupBy(coverage,x=>[x.star,x.stage].join('/'))).map(([key,rows])=>{
  const [star,stage]=key.split('/');
  return {star:+star,stage,ids:rows.length,paidIds:rows.filter(x=>x.affordable>0).length,unmeasured:rows.filter(x=>x.measured===0).map(x=>x.id)};
});
console.log(JSON.stringify({coverageSummary,complete,totals:{itemIds:new Set(coverage.map(r=>r.id)).size,
  itemIdsMeasured:new Set(cases.map(r=>r.id)).size,pairedCases:cases.length,potencyApplications:cases.length*multipliers.length}},null,2));
