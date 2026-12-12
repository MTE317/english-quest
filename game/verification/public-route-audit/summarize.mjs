import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const paths=process.argv.slice(2);
assert.ok(paths.length,'provide one or more campaign-play JSON outputs');
const runs=paths.flatMap(path=>{
  const input=JSON.parse(readFileSync(path,'utf8'));
  assert.equal(input.publicAudit,true,path);
  return Object.entries(input.results).flatMap(([scenario,group])=>group.runs.map((r,i)=>({
    route:input.branchAudit?'branches':'referenceBosses',
    scenario,seedIndex:input.seedStart+i,limit:input.limit,
    played:r.battles,questions:r.asked,wins:r.wins,defeats:r.wipes,retreats:r.retreats,
    halt:r.halt,firstUpdate:r.publicAudit.firstUpdate,firstUpdateByStar:r.publicAudit.firstUpdateByStar,
    firstMap:Object.fromEntries(Object.entries(r.firstByMap??{}).map(([map,x])=>[map,{site:x.site,battle:x.battle,questions:x.questions}])),
    bossAttempts:r.publicAudit.bosses.map(({party,...x})=>({...x,
      hp:party.reduce((a,b)=>a+b.hp,0),mp:party.reduce((a,b)=>a+b.mp,0),
      living:party.filter(b=>b.hp>0).length})),
    milestones:Object.values(r.milestones).map(({node,battle,trips})=>({node,battle,trips})),
    wipeLocations:r.route.filter(t=>t.result==='wipe').map(({trip,failed})=>({trip,site:failed})),
    reloads:r.publicAudit.reloads.map(({site,floor,battle,charges})=>({site,floor,battle,charges:charges.map(x=>({skill:x.skill.id,round:x.round,targets:x.targets}))})),
  })));
});
console.log(JSON.stringify(runs,null,2));
