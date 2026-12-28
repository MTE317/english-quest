// Paired reward rolls, conditional on winning, from a real affordable state.
// No loot is credited and no outcomes are used as campaign progression.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { readSnapshots } from '../difficulty-step5/replay.mjs';
import { formations } from '../star-winrate/measure.mjs';
import { rollBattleLoot } from '../../js/loot.js';
const oldWorkshop = await import('../../js/workshop.js');
const { brew,canBrew } = oldWorkshop.brew ? oldWorkshop : await import('../legacy-adventure-v3/workshop.js');
import { applyAlchemyExpedition,selectAlchemyExpedition } from '../../js/alchemy-v2.js';
import { rngFor } from '../../../sim/balance.mjs';

const [input,out]=process.argv.slice(2);
assert(input&&out,'usage: expedition-reward-probe.mjs STEP5_REPLAY_JSONL_GZ OUT.csv');
const data=await loadLiveData(), saves=readSnapshots(input).filter(s=>!s.diary&&s.composition==='balanced');
const recipes=new Map(data.alchemyRecipes.map(r=>[r.result,r]));
const keyMap={mana:k=>k.startsWith('mana_star_'),essence:k=>k.startsWith('essence_v2_'),powder:k=>k==='enchant_powder'};
const result=[], trials=120, pools=new Map();
for(let star=1;star<=7;star++)for(const k of ['mana','essence','gold','powder']){
 const id='reward_'+k+'_'+star,r=recipes.get(id);
 const state=saves.find(s=>s.star===star&&s.profile==='standard'&&canBrew(data,s.game,r));
 if(!state){result.push({star,item:id,partySeed:null,stage:null,site:null,trials:0,manaCost:null,before:null,after:null,delta:null,winsToRecoverMana:null});continue;}
 const eligible=data.worldRoutes.nodes.filter(n=>n.rank===star&&!n.pending&&data.dungeonFloors.some(f=>f.dungeonId===n.id&&f.worldEncounter?.formation));
 const site=eligible.find(n=>n.id===state.site)??eligible[0];
 assert(site,'No ordinary site at ★'+star);
 if(!pools.has(site.id))pools.set(site.id,formations(data,site,trials).normal);
 const pool=pools.get(site.id);
 assert(pool.length,site.id+' missing ordinary formations');
 const baseline=structuredClone(state.game), prepared=structuredClone(state.game), mana='mana_star_'+star;
 const before=prepared.storage.materials[mana]??0,beforeOwned=prepared.items[id]??0;
 brew(data,prepared,r);
 assert.equal((prepared.items[id]??0)-beforeOwned,1);
 const manaCost=before-(prepared.storage.materials[mana]??0);
 const run={...prepared};
 applyAlchemyExpedition(prepared,run,selectAlchemyExpedition(data,prepared,{rewardId:id}));
 assert.equal(prepared.items[id]??0,beforeOwned);
 const sums=[0,0];
 for(let i=0;i<trials;i++){
  const row=pool[i%pool.length], enemies=row.foes;
  for(const [j,[g,s]] of [[baseline,baseline],[prepared,run]].entries()){
   const rewards=rollBattleLoot(data,g,site.id,row.floor,enemies,rngFor(601231*i+7+star),{ruleSnapshot:s});
   sums[j]+=k==='gold'?rewards.gold:rewards.materials.filter(m=>keyMap[k](m.id)).reduce((acc,m)=>acc+m.count,0);
  }
 }
 const delta=(sums[1]-sums[0])/trials;
 result.push({star,item:id,partySeed:state.partySeed,stage:state.stage,site:site.id,trials,manaCost,
  before:sums[0]/trials,after:sums[1]/trials,delta,winsToRecoverMana:k==='mana'&&delta>0?Math.ceil(manaCost/delta):null});
}
const keys=Object.keys(result[0]);
writeFileSync(out,keys.join(',')+'\n'+result.map(r=>keys.map(k=>r[k]??'').join(',')).join('\n')+'\n');
console.log(result.length+' reward cases; '+result.filter(x=>x.trials).length+' affordably tested.');
