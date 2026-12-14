// Native replay: legal restocking and changing decisions are separate from
// hypothetical HP/MP-only diagnostic twins. No data/master or save is changed.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {readSnapshots,expedition,legalRoute} from '../difficulty-step5/replay.mjs';
import {paidRestock,PRIORITY_SITES} from '../difficulty-step6/priority.mjs';
import {runBattle,seedFor} from '../difficulty-step5/replay-combat.mjs';
import {maxHp,maxMp} from '../../js/character.js';

const [file,out,starArg='7',saltArg='15051',nArg='4',qArg='2']=process.argv.slice(2);
const star=Number(starArg), salt=Number(saltArg), count=Number(nArg), repeats=Number(qArg);
assert(file&&out&&PRIORITY_SITES[star]&&[salt,count,repeats].every(n=>Number.isSafeInteger(n)&&n>0));
const data=await loadLiveData(), config=PRIORITY_SITES[star], node=data.worldRoutes.nodes.find(s=>s.id===config.site);
const candidates=readSnapshots(file).filter(s=>s.star===star&&['S1','S2','S3'].includes(s.stage)
  &&s.source?.kind==='natural-town'&&!s.source?.synthetic&&!s.diary&&s.composition==='balanced'
  &&['standard','expert'].includes(s.profile)).sort((a,b)=>b.stage.localeCompare(a.stage)||a.seedIndex-b.seedIndex);
const lineages=[...new Map(candidates.reverse().map(s=>[s.partySeed,s])).values()]
  .filter(s=>legalRoute(data,s.game,node)&&(s.goldSpendable??s.game.gold)>=data.worldRoutes.expeditionFee)
  .sort((a,b)=>a.seedIndex-b.seedIndex);
const snapshots=['standard','expert'].flatMap((profile)=>lineages.filter(s=>s.profile===profile).slice(0,count));
assert(snapshots.length,'No legal native departure snapshots');
const rows=[], twins=[];
const battleView=r=>Object.fromEntries(['outcome','questions','rounds','hpSpent','mpSpent','itemsUsed','knockouts',
 'incapacitations','hpAfter','mpAfter','guards','weaknessHits','resistedHits'].map(k=>[k,r[k]]));
for(const s of snapshots)for(let i=0;i<repeats;i++){
 const seed=seedFor('eq15-retry',salt,star,s.partySeed,i);
 for(const arm of ['observed','paid-restock','guard-opening','boss-first']){
  const paid=[], probes=[];
  const result=expedition(data,s,node,seed,80,{diagnostic:{
   prepareTown(g,fee){if(arm==='paid-restock')paid.push(...paidRestock(data,g,fee));},
   before(c){
     if(!c.here||!config.targets[c.role])return;
     if(arm==='observed')probes.push({role:c.role,g:structuredClone(c.game),b:structuredClone(c.battle),
       data:c.data,answer:c.battleAnswerSeed});
     return {priorityDiagnostic:{guardOpening:arm==='guard-opening',prioritizeBoss:arm==='boss-first'}};
   },
   after(c,obs){
     if(c.here&&config.targets[c.role]&&arm==='observed'){
       assert.equal(probes.at(-1).role,c.role); probes.at(-1).obs=obs;
     }
   },
  }});
  const meta={salt,star,site:node.id,profile:s.profile,stage:s.stage,partySeed:s.partySeed,seed,arm,paid};
  rows.push({...meta,...result});
  for(const p of probes){
    const asIs=runBattle(p.data,structuredClone(p.g),structuredClone(p.b),p.answer,.8,s.profile);
    assert.deepEqual(battleView(asIs),battleView(p.obs),'copied observed battle does not replay exactly');
    const paired={};
    for(const recovery of ['HP-only','MP-only','HP-and-MP']){
      const g=structuredClone(p.g);
      for(const m of g.party)if(m.hp>0){
        if(recovery!=='MP-only')m.hp=maxHp(p.data,m);
        if(recovery!=='HP-only')m.mp=maxMp(p.data,m);
      }
      paired[recovery]=battleView(runBattle(p.data,g,structuredClone(p.b),p.answer,.8,s.profile));
    }
    twins.push({...meta,role:p.role,control:battleView(p.obs),paired,preParty:p.g.party.map(m=>[m.job,m.lv,m.hp,m.mp])});
  }
 }
}
assert.equal(rows.length,snapshots.length*repeats*4);
writeFileSync(out,JSON.stringify({scope:'owned natural snapshots, paired legal route policy; restored HP/MP twins are non-playable counterfactual diagnostics',rows,twins},null,2)+'\n');
console.log({snapshots:snapshots.length,routes:rows.length,arrivalTwins:twins.length});
