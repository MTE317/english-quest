import { readFileSync } from 'node:fs';
const doc = JSON.parse(readFileSync(process.argv[2], 'utf8'));
function summarize(name) {
  const runs = doc.results[name].runs;
  const gates = runs.flatMap(r => r.gateBattles);
  const onramp = gates.filter(b => b.floor <= 2);
  const bulk = gates.filter(b => b.floor === 3);
  const wins = rows => rows.filter(b => b.outcome === 'win').length;
  return {
    trials: runs.length,
    opening: { wins:wins(onramp), battles:onramp.length,
      questionsMean: +(onramp.reduce((sum,b)=>sum+b.asked,0) / onramp.length).toFixed(2) },
    midboss: { wins:wins(bulk), battles:bulk.length },
    ultimate: runs.filter(r => r.milestones[3]).length,
    exhausted: runs.filter(r => r.censor === 'cant afford recovery').length,
  };
}
console.log(JSON.stringify(Object.fromEntries(['supplyOnly','gateLight'].map(n=>[n,summarize(n)])), null, 2));
