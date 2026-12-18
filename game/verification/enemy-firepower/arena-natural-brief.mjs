// Postprocesses paired natural campaigns with EQ_ARENA_GEAR_TRACE=1.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const files=process.argv.slice(2);
assert.equal(files.length,2,'usage: arena-natural-brief.mjs <before.json> <after.json>');
function extract(file){
  const data=JSON.parse(readFileSync(file,'utf8'));
  return Object.values(data.results).flatMap(s=>s.runs.map(r=>{
    const fights=r.economyStep4.events.filter(e=>['battleResult','battleRewards'].includes(e.kind));
    const byTier=Object.fromEntries([1,2,3,4,5].map(tier=>{
      const attempts=r.eq683.arena.filter(a=>a.tier===tier);assert(attempts.every(a=>a.gear?.length===6));
      return [tier,attempts.map((a,i)=>{
        const gear=a.gear.flatMap(m=>Object.values(m));
        const gearStars=Object.fromEntries([...new Set(gear.map(x=>x.star))].sort((a,b)=>a-b)
          .map(star=>[star,gear.filter(x=>x.star===star).length]));
        return {attempt:i+1,win:a.outcome==='win',allDungeonFights:a.battle,
          normalDungeonFights:fights.filter(e=>e.role==='normal'&&e.battle<=a.battle).length,
          trips:a.trip,minLevel:a.lv,weaponStars:a.gear.map(x=>x.weapon?.star??null),gearStars,
          enhanced:gear.filter(x=>x.enh>0).length,questions:a.questions,newJobs:a.newJobs,attackStats:a.attackStats};
      })];
    }));
    return {profile:s.profile??r.name??null,seed:r.seedIndex,battleLimit:r.battles,byTier};
  }));
}
const before=extract(files[0]),after=extract(files[1]);
assert.deepEqual(before.map(x=>[x.profile,x.seed]),after.map(x=>[x.profile,x.seed]),'not a paired series');
console.log(JSON.stringify({before,after},null,2));
