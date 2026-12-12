import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const [prepFile,referenceFile]=process.argv.slice(2);assert(prepFile&&referenceFile);
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const candidates=[prepFile,referenceFile].map(file=>JSON.parse(readFileSync(file,'utf8')));
const [alt,ref]=candidates;
assert.equal(alt.seedStart,ref.seedStart);assert.equal(alt.limit,110);assert(ref.limit>=alt.limit);
const caseName='finalAffinityMain';
function reduce(raw,policy){
  const cfg=raw.results[caseName];assert.equal(cfg.rate,.8);assert.equal(cfg.hours,0);
  const r=cfg.runs[0];assert.equal(r.stage7.mode,'three');
  const window=r.stage7.sustain.filter(b=>b.battle<=alt.limit);
  const appointments=Object.values(r.milestones).filter(x=>x.battle<=alt.limit).map(x=>({site:x.node,battle:x.battle}));
  const g=window.filter(b=>b.site==='map2_forest_king_gate');
  const spending=r.stage7.gatePrep??[];
  assert.equal(Boolean(spending.length),policy==='rolePrep');
  return {policy,seed:raw.seedStart,rate:cfg.rate,windowBattles:window.length,questions:sum(window.map(b=>b.questions)),
    losses:window.filter(b=>b.outcome==='lose').length,reachedMaps:[...new Set(window.map(b=>b.site.split('_')[0]))],
    bossClears:appointments,gateAttempts:g.filter(b=>b.foes.includes('map2_gate_sylvan')).length,
    gateWipes:g.filter(b=>b.outcome==='lose').length,gateSkillMpPaid:sum(g.map(b=>b.skillPaid)),
    gateHealShortage:sum(g.map(b=>b.healShortage)),
    addedAp:sum(spending.map(x=>x.cost)),addedEquipped:spending.filter(x=>x.kind==='equip').map(x=>({member:x.member,id:x.id,battle:x.battle}))};
}
console.log(JSON.stringify({note:'Matched MP4.5, single seed; only add AP purchases after Grondel, which can then alter equip recommendation and decisions.',
  outcomes:[reduce(ref,'starterPolicy'),reduce(alt,'rolePrep')]},null,2));
