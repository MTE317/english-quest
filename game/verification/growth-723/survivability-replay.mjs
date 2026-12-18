// Replay identical earned inventory, skills and equipment for each candidate.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {formations} from '../star-winrate/measure.mjs';
import {standalone} from '../difficulty-step5/replay.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {arms,survivabilityData} from './survivability.mjs';

const data=await loadLiveData(), pin={};
pinEnemyStatPreview(data,pin);
const stock=encounterStatsForRun(data,pin);
const variants=Object.fromEntries(arms.map(a=>[a,survivabilityData(stock,a)]));
const inputs=process.argv.slice(2);
assert(inputs.length,'supply control-branch campaign JSON files');
const STAR=[3,5,7];
const siteFor=(star,role,salt)=>{
 const chosen=stock.worldRoutes.nodes.filter(x=>x.rank===star&&!x.pending);
 for(const node of chosen){
  if(role==='boss'&&!node.bossId)continue;
  const list=formations(stock,node,2,salt)[role];
  if(list.length) return {node,list:list.slice(0,2)};
 }
};
for(const path of inputs){
 const j=JSON.parse(readFileSync(path,'utf8'));
 for(const [profile,p] of Object.entries(j.results))for(const r of p.runs){
  assert.equal(r.eq683.survivability,'control');
  for(const star of STAR){
   for(const [stage,saved] of Object.entries(r.starEntrySnapshots[star]??{})){
    if(stage==='updated'&&saved.battleNumber===r.starEntrySnapshots[star].entry?.battleNumber) continue;
    const snapshot={...saved,stage,profile,partySeed:r.seedIndex};
    for(const role of ['normal','boss']){
     const found=siteFor(star,role,seedFor('formation',r.seedIndex,star,role));
     if(!found)continue;
     for(const [i,formation] of found.list.entries()){
      const seed=seedFor('earned-survivability',r.seedIndex,star,role,stage,i);
      const result=Object.fromEntries(arms.map(arm=>{
       const o=standalone(variants[arm],snapshot,found.node,formation,role,seed,p.rate*100);
       return [arm,Object.fromEntries(['outcome','questions','rounds','hpSpent','mpSpent','knockouts','initialDamagePct','guards','enemyActions'].map(k=>[k,o[k]]))];
      }));
      console.log(JSON.stringify({profile,partySeed:r.seedIndex,accuracy:p.rate,star,stage,role,seed,result}));
     }
    }
   }
  }
 }
}
