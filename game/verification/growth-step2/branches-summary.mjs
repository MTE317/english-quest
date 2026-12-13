import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file=process.argv[2];
assert(file,'node branches-summary.mjs /tmp/replays.json');
const {repeat,accuracy,output}=JSON.parse(readFileSync(file,'utf8'));
const group=arr=>arr.reduce((s,a)=>s+a,0);
const mean=arr=>arr.length?+(group(arr)/arr.length).toFixed(2):null;
const sumBy=(rows,key)=>group(rows.map(r=>r[key]??0));
function grouped(arrivals) {
  const labels=['control','guard','alchemy','both'];
  const variants=Object.fromEntries(labels.map(key=>{
    const rows=arrivals.flatMap(r=>r.rows.map(s=>s.arms.find(a=>a.arm===key)));
    return [key,{n:rows.length,wins:rows.filter(r=>r.outcome==='win').length, censored:rows.filter(r=>r.outcome==='censored').length,
      questions:mean(rows.map(r=>r.questions)),rounds:mean(rows.map(r=>r.rounds)),hpDamage:mean(rows.map(r=>r.damage)),ko:mean(rows.map(r=>r.ko)),
      ...Object.fromEntries(['guardWindows','guarded','guardedDamageEvents','alchemyAttempts','alchemyUsed','alchemyApplied','noStockAttackWindows'].map(k=>[k,sumBy(rows,k)]))}];
  }));
  const paired=Object.fromEntries(labels.slice(1).map(key=>{
    const pairs=arrivals.flatMap(r=>r.rows.map(s=>[s.arms.find(a=>a.arm==='control'),s.arms.find(a=>a.arm===key)]));
    return [key,{
      salvaged:pairs.filter(([a,b])=>a.outcome==='lose'&&b.outcome==='win').length,
      regressed:pairs.filter(([a,b])=>a.outcome==='win'&&b.outcome==='lose').length,
      questionsDeltaOnBothWin:mean(pairs.filter(p=>p.every(a=>a.outcome==='win')).map(([a,b])=>b.questions-a.questions)),
    }];
  }));
  return {variants,paired};
}

const summary=output.map(({site,star,samples,horizon,runs})=>{
  const arrivals=runs.filter(r=>!r.notReached);
  const preparations=runs.flatMap(r=>r.preparation?.brews??[]);
  const bossGroups=Object.fromEntries([...new Set(arrivals.map(r=>r.boss))].map(id=>[id,grouped(arrivals.filter(r=>r.boss===id))]));
  return {site,star,samples,horizon,arrivals:arrivals.length,clears:runs.filter(r=>r.firstClear).length,
    preparations:{n:preparations.length,gold:sumBy(preparations,'gold'),hadUnaffordablePreparation:runs.filter(r=>r.preparation?.notAffordable).length,
      materialTotals:Object.fromEntries([...new Set(preparations.flatMap(p=>Object.keys(p.materials)))].sort().map(id=>[id,group(preparations.map(r=>r.materials[id]??0))]))},
    arrivalsDetail:arrivals.map(({seed,battleNumber,floor,level,boss,rows})=>{
      const {entryHp,entryMp,items}=rows[0].arms[0];
      return {seed,battleNumber,floor,level,boss,entryHp,entryMp,alchemyItemStock:Object.fromEntries(Object.entries(items).filter(([id])=>/^(debuff_mag|buff_def)_/.test(id)))};
    }),
    notReached:runs.filter(r=>r.notReached).map(({seed,battleHorizon,halt})=>({seed,battleHorizon,halt})),
    bossGroups};
});
process.stdout.write(JSON.stringify({repeat,accuracy,summary},null,2)+'\n');
