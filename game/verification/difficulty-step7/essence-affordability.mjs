// Grade-IV shortages on real S2/S3 benchmark snapshots, one recipe independently,
// not a simultaneous shopping basket. Native exchange and canBrew determine eligibility.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=pathToFileURL(resolve(process.env.EQ7_REPO??'.')+'/');
const load=rel=>import(new URL(rel,root));
const {loadLiveData}=await load('game/verification/difficulty-design/live-data.mjs');
const {readSnapshots}=await load('game/verification/difficulty-step5/replay.mjs');
const workshop=await load('game/js/workshop.js');
const {canBrew,brew}=workshop.canBrew?workshop:await load('game/verification/legacy-adventure-v3/workshop.js');
const {exchangeEssences,exchangeMixedEssences}=await load('game/verification/legacy-town/essence-exchange.js');
const data=await loadLiveData();
const all=readSnapshots(process.argv[2]).filter(s=>s.star===7&&['S2','S3'].includes(s.stage)&&!s.diary&&s.composition==='balanced');
const grouped=new Map();
for(const s of all){
 for(const r of data.alchemyRecipes.filter(r=>/^attack_single_.+_7$/.test(r.result))){
  const g=structuredClone(s.game);
  g.gold=s.goldSpendable??g.gold;
  const [[mana,qty],[ess]]=r.materials.split('|').map(p=>p.split(':'));
  const target=data.essenceDefs.get(ess),keys=Object.keys(g.storage.materials);
  const key=[s.profile,target.essenceFamily].join(',');
  const count=grouped.get(key)??{n:0,direct:0,upgrade:0,mixed:0,essenceShort:0,manaOrGoldShort:0,other:0};grouped.set(key,count);
  count.n++;
  if(canBrew(data,g,r)){count.direct++;continue;}
  if(g.gold<r.gold||(g.storage.materials[mana]??0)<Number(qty)){count.manaOrGoldShort++;continue;}
  if((g.items[r.result]??0)+Number(r.qty)>10){count.other++;continue;}
  const lower=keys.find(id=>{
   const e=data.essenceDefs.get(id);
   return e?.essenceGradeVersion===2&&e.essenceStage===3&&e.essenceFamily===target.essenceFamily&&g.storage.materials[id]>=3;
  });
  if(lower){exchangeEssences(data,g,{sourceId:lower,targetId:ess,count:1});assert(canBrew(data,g,r));brew(data,g,r);count.upgrade++;continue;}
  let needed=3;const sources=[];
  for(const id of keys){
   const e=data.essenceDefs.get(id);
   if(e?.essenceGradeVersion!==2||e.essenceStage!==4||id===ess)continue;
   const take=Math.min(g.storage.materials[id],needed);
   if(take)sources.push({id,count:take});
   needed-=take;if(!needed)break;
  }
  if(needed){count.essenceShort++;continue;}
  exchangeMixedEssences(data,g,{sources,targetId:ess});
  assert(canBrew(data,g,r));brew(data,g,r);count.mixed++;
 }
}
const columns=Object.keys(grouped.values().next().value);
writeFileSync(process.argv[3],['profile,family,'+columns.join(','),...[...grouped].map(([key,row])=>key+','+Object.values(row).join(','))].join('\n')+'\n');
console.log(grouped.size,'groups');
