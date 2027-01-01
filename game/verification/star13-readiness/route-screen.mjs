// Matched native-expedition screen: total-only 20-item preview contract.
import assert from 'node:assert/strict';
import {readFileSync,appendFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {prepareFixture,supplyPlan,expedition} from '../nightly-20261231/expeditions.mjs';
import {CARRY_PROFILES} from './carry-profiles.mjs';
import {CARRY_TOTAL,CARRY_CATEGORIES,validateCarrySelection} from '../../js/item-carry.js';
const d=await loadPublicGameData();
assert.equal(CARRY_TOTAL,20);assert(CARRY_CATEGORIES.every(c=>!Object.hasOwn(c,'max')),'total-only preview required');
const gear=JSON.parse(readFileSync(new URL('./step3-gear.json',import.meta.url)));
const profileNames=(process.env.PROFILES??Object.keys(CARRY_PROFILES).join(',')).split(',');
assert(profileNames.length&&profileNames.every(s=>Object.hasOwn(CARRY_PROFILES,s))&&new Set(profileNames).size===profileNames.length);
const stars=(process.env.STARS??'1,2,3').split(',').map(Number);assert(stars.every(s=>[1,2,3].includes(s)));
const out=process.env.OUT;assert(out);
const seed=Number(process.env.SEED??791233),levelOffset=Number(process.env.LEVEL_OFFSET??0),quality=Number(process.env.QUALITY??0),accuracy=Number(process.env.ACCURACY??.8),stones=process.env.STONES??'none',withdraw=process.env.WITHDRAW==='1',memo=process.env.MEMO!=='0';
const runs=Number(process.env.RUNS??1);assert(Number.isSafeInteger(runs)&&runs>0);
const shard=(process.env.SHARD??'0/1').split('/').map(Number);assert(shard.length===2&&shard.every(Number.isSafeInteger)&&shard[0]>=0&&shard[0]<shard[1]);
assert(Number.isSafeInteger(seed)&&seed>=0&&seed<2**32);assert(accuracy>0&&accuracy<=1);assert([-5,0].includes(levelOffset));assert([0,1].includes(quality));assert(['none','standard','sparse'].includes(stones));
const siteFilter=process.env.SITES?new Set(process.env.SITES.split(',')):null;
const sites=d.worldRoutes.nodes.filter(n=>!n.pending&&stars.includes(n.rank)&&(!siteFilter||siteFilter.has(n.id))).sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id));assert(sites.length);
const root=new URL('../../../',import.meta.url);const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
assert.equal(git('status','--porcelain','--','data','game/js'),'','production files modified');
const provenance={commit:git('rev-parse','HEAD'),data:git('rev-parse','HEAD:data'),engine:git('rev-parse','HEAD:game/js'),hashes:Object.fromEntries(['route-screen.mjs','carry-profiles.mjs','step3-gear.json','../nightly-20261231/expeditions.mjs'].map(p=>[p,createHash('sha256').update(readFileSync(new URL(p,import.meta.url))).digest('hex')])),seed,levelOffset,quality,accuracy,stones,withdraw,memo};
const cfg={seed,levelOffset,quality,accuracy,stones,withdraw,memo,bounty:process.env.BOUNTY??'skip',recovery:process.env.RECOVERY??'native',profile:'standard',maxQuestions:300,carryProfile:'standard'};assert(['skip','challenge'].includes(cfg.bounty));assert(['native','threshold','economy'].includes(cfg.recovery));provenance.bounty=cfg.bounty;provenance.recovery=cfg.recovery;
const allCases=sites.flatMap(node=>profileNames.flatMap(profile=>Array.from({length:runs},(_,trial)=>({node,profile,trial}))));
const selected=allCases.filter((_,i)=>i%shard[1]===shard[0]);
const seen=new Set();if(existsSync(out)){assert(process.env.RESUME==='1');for(const l of readFileSync(out,'utf8').split('\n').filter(Boolean)){const r=JSON.parse(l);assert.deepEqual(r.provenance,provenance);const k=[r.site,r.profile,r.trial].join('/');assert(!seen.has(k));seen.add(k);}}
console.log(JSON.stringify({type:'start',cases:selected.length,all:allCases.length,stars,profiles:profileNames,provenance}));
const fixtures=new Map();
for(const {node,profile,trial} of selected){
 const k=[node.id,profile,trial].join('/');if(seen.has(k))continue;
 if(!fixtures.has(node.rank)){
  const fixture=prepareFixture(d,node.rank,{...cfg,fixedGear:gear[node.rank]});
  fixtures.set(node.rank,fixture);console.log(JSON.stringify({type:'fixture',star:node.rank,kitKey:fixture.kitKey,lv:fixture.game.party[0].lv}));
 }
 const source=fixtures.get(node.rank),game=structuredClone(source.game),supplies=supplyPlan(d,game,node.rank,{...cfg,carryProfile:profile});
 assert.deepEqual(validateCarrySelection(d,game.items,supplies.items),supplies.items);
 const result=expedition(d,node,{...source,game,supplies},cfg,trial);
 appendFileSync(out,JSON.stringify({...result,profile,supplies,kit:source.kit,provenance})+'\n');
 console.log(JSON.stringify({type:'row',site:node.id,profile,trial,outcome:result.outcome,battles:result.routeBattles,remaining:result.carry.remainingTotal,questions:result.questions}));
}
console.log(JSON.stringify({type:'done',expected:selected.length}));
