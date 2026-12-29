import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {loadLiveData} from './difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {makeFixedEquipmentGear} from '../js/fixed-equipment.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {emptyMagicStoneState} from '../js/magic-stone-state.js';
import {pathToFileURL} from 'node:url';
if(!process.env.BEFORE_SOLVER)throw Error('BEFORE_SOLVER=absolute_pathを指定');
const {recommendAutoLoadout:before}=await import(pathToFileURL(process.env.BEFORE_SOLVER));
import {recommendAutoLoadout as after} from '../js/auto-loadout.js';
const data=await loadLiveData({includeFixedEquipmentCatalog:true});
const c=data.fixedEquipmentCatalog;
function fixture(job,star){
 const g=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});
 const m=g.party[0];m.lv=star*10-5;m.job=job;m.visitedJobs=[job];
 const all=[...data.skills.values()].filter(s=>s.job===job);
 m.loadout={actions:all.filter(s=>!s.isFinal&&s.kind!=='passive').slice(0,7).map(s=>s.id),passives:all.filter(s=>s.kind==='passive').slice(0,7).map(s=>s.id),ultimate:all.filter(s=>s.isFinal).map(s=>s.id)};
 m.learned=[...m.loadout.actions,...m.loadout.passives,...m.loadout.ultimate];m.mp=10;
 for(const r of c.atStar(star))for(const quality of [0,2])g.storage.gear.push(makeFixedEquipmentGear(c,g,r.id,quality));
 g.magicStoneV1={...emptyMagicStoneState(),instances:magicStoneCatalog.listItems().filter(s=>s.rank==='low'&&s.exclusive!=='race').map((s,i)=>({uid:'ms:'+(i+1),itemId:s.itemId,ownerMemberId:null,slotIndex:null}))};
 g.magicStoneV1.nextUid=g.magicStoneV1.instances.length+1;
 return {g,m};
}
const records=[];
for(const job of ['warrior','white_mage','archaeologist','sage']){
 const {g,m}=fixture(job,3);
 const options={targetStar:3,mode:'both'};
 let a,b;for(let k=0;k<3;k++){const order=k%2===0?[[before,'before'],[after,'after']]:[[after,'after'],[before,'before']];
   for(const [f,key] of order){const t=performance.now(),result=f(data,g,m,options),ms=performance.now()-t;
     if(key==='before')a=result;else b=result;
     records.push({job,key,ms:Math.round(ms),evaluations:result.evaluations});
   } assert.deepEqual(a,b,job);}
}
console.log(JSON.stringify(records));
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
for(const job of ['warrior','white_mage','archaeologist','sage']){
 const b=median(records.filter(r=>r.job===job&&r.key==='before').map(r=>r.ms)),a=median(records.filter(r=>r.job===job&&r.key==='after').map(r=>r.ms));console.log(job,b,a,(a/b).toFixed(2));}
