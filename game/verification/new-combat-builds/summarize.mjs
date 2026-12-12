import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const total=(xs,f)=>xs.reduce((a,x)=>a+f(x),0);
const avg=(xs,f)=>Math.round(total(xs,f)/xs.length*1e3)/1e3;
const aggregate=(rows,groupBy)=>{
  const by=new Map();
  for(const row of rows){const k=groupBy(row);if(!by.has(k))by.set(k,[]);by.get(k).push(row);}
  return Array.from(by,([k,rs])=>[k,{
    attempts:rs.length, clear:rs.filter(r=>r.outcome==='clear').length, loss:rs.filter(r=>r.outcome==='lose').length,
    other:rs.filter(r=>!['clear','lose'].includes(r.outcome)).length,
    battles:total(rs,r=>r.battles.length), questionsMean:avg(rs,r=>total(r.battles,b=>b.questions)),
    roundsMean:avg(rs,r=>total(r.battles,b=>b.rounds)), damageMean:avg(rs,r=>total(r.battles,b=>b.damage)),
    takenMean:avg(rs,r=>total(r.battles,b=>b.damageTaken)), healedMean:avg(rs,r=>total(r.battles,b=>b.healed)),
    spendMpMean:avg(rs,r=>total(r.battles,b=>b.spentMpNet)), mpDeltaMean:avg(rs,r=>r.end.mp-r.start.mp),
    conditionTransitions:total(rs,r=>total(r.battles,b=>b.controlNew)),
    ultimateCasts:total(rs,r=>total(r.battles,b=>total(Object.values(b.ultimateCasts),v=>v))),
    netExGains:total(rs,r=>total(r.battles,b=>b.exNetGains)),
  }]);
};
const rows=[];
const compact=process.argv.includes('--compact');
for(const name of process.argv.slice(2).filter(x=>x!=='--compact')){
  const file=JSON.parse(readFileSync(name,'utf8'));
  for(const batch of file.both??[file]){
    assert(batch.rows.length);
    rows.push({
      input:file.inputs??null,mode:batch.generation,scope:batch.scope,
      scopeTotals:aggregate(batch.rows,r=>r.scope),
      ...(compact?{}:{starScopes:aggregate(batch.rows,r=>[r.star,r.scope].join(':')),
        accuracyScopes:aggregate(batch.rows,r=>[r.accuracy,r.scope].join(':')),}),
      missing:batch.missing??[],qualityExamples: batch.rows.filter((r,i,all)=>all.findIndex(x=>x.star===r.star)===i)
        .flatMap(r=>r.loadout?.gearRarities?[{star:r.star,trims:r.loadout.trims,rarities:r.loadout.gearRarities,
          enhancements:r.loadout.gearEnhancements}]:[]),
    });
  }
}
console.log(JSON.stringify(rows,null,2));
