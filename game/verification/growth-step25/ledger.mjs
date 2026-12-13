import assert from 'node:assert/strict';
import {xpToNext} from '../../js/character.js';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {xpVariantData} from '../growth-step2/xp-variants.mjs';
import {xpReference} from './reference.mjs';
const data=xpReference(await loadLiveData());
const arms=['A','C','P'], master=arms.map(a=>xpVariantData(data,a));
const cum=[0,0,0];
console.log('level,next_A,cumulative_A,next_C,cumulative_C,next_Cprime,cumulative_Cprime');
for(let lv=1;lv<=99;lv++){
 const costs=master.map(d=>xpToNext(d,lv));
 if(lv<10)assert.equal(costs[0],costs[2]);
 if(lv>=10)assert.ok(costs[2]>=xpToNext(master[2],lv-1));
 console.log([lv,...costs.flatMap((cost,k)=>[lv===99?'':cost,cum[k]])].join(','));
 if(lv<99)for(const [i,v] of costs.entries())cum[i]+=v;
}
