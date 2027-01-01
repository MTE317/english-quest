import assert from 'node:assert/strict';
import {readFileSync,appendFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {expedition} from '../nightly-20261231/expeditions.mjs';
import {counterFixture,TARGETS,ARMS} from './counter-build.mjs';
assert(globalThis.__championObservationHook);
const d=await loadPublicGameData();
const gear=JSON.parse(readFileSync(new URL('./step3-gear.json',import.meta.url)));
const arms=(process.env.ARMS??'upper,weak,status,stones,combined').split(',');assert(arms.every(a=>ARMS.includes(a)));
const trials=(process.env.TRIALS??'0,1,2').split(',').map(Number);
const sites=(process.env.SITES??Object.keys(TARGETS).join(',')).split(',');
const shard=(process.env.SHARD??'0/1').split('/').map(Number);
const out=process.env.OUT;assert(out&&!existsSync(out));
const root=new URL('../../../',import.meta.url);
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
assert.equal(git('status','--porcelain','--','data','game/js'),'');
const provenance={commit:git('rev-parse','HEAD'),data:git('rev-parse','HEAD:data'),engine:git('rev-parse','HEAD:game/js'),seed:791233,accuracy:.8,recovery:'native',hashes:Object.fromEntries(['step4-screen.mjs','counter-build.mjs','step3-gear.json','../nightly-20261231/expeditions.mjs','../step2-simulation/replay-combat.mjs'].map(p=>[p,createHash('sha256').update(readFileSync(new URL(p,import.meta.url))).digest('hex')]))};
const cases=sites.flatMap(site=>trials.flatMap(trial=>arms.map(arm=>({site,arm,trial})))).filter((_,i)=>i%shard[1]===shard[0]);
const fixtures=new Map();
for(const {site,arm,trial} of cases){
 const node=d.worldRoutes.nodes.find(x=>x.id===site);assert(node);
 const key=site+'/'+arm;
 if(!fixtures.has(key)){const f=counterFixture(d,node,arm,gear);fixtures.set(key,f);console.log(JSON.stringify({type:'fixture',site,arm,changes:f.changes,stones:f.stones,primary:f.primary,kitKey:f.fixture.kitKey}));}
 const {fixture,cfg,changes,stones,primary}=fixtures.get(key);
 const result=expedition(d,node,fixture,cfg,trial);
 appendFileSync(out,JSON.stringify({...result,arm,changes,stones,primary,kit:fixture.kit,provenance})+'\n');
 console.log(JSON.stringify({type:'row',site,arm,trial,outcome:result.outcome,questions:result.questions,remaining:result.carry.remainingTotal}));
}
console.log(JSON.stringify({type:'done',cases:cases.length}));
