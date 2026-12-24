import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {makeEncounter} from '../../js/encounter.js';
import {goldForEnemy} from '../../js/loot.js';
import {habitatPrice} from '../../js/guild-habitat.js';
import {rngFor} from '../../../sim/balance.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const baseline = new Map(readFileSync(new URL('price-audit.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1).map(line=>{const [id,rank,old,income,price]=line.split(',');return [id,{rank:Number(rank),old:Number(old),income:Number(income),price:Number(price)}]}));
const d=await loadLiveData();const nodes=d.worldRoutes.nodes.filter(n=>!n.pending);const records=[];
for(const [i,n] of nodes.entries()){
 const route=d.dungeonFloors.filter(r=>r.dungeonId===n.id);let sum=0;
 for(let s=0;s<32;s++){
  const r=rngFor(100000*i+s+1234);
  for(const row of route)for(let b=0;b<row.battles;b++){
   const es=makeEncounter(d,n.id,row.floor,r,{boss:row.lastBattleIsBoss&&b===row.battles-1,season:'spring',rowOverride:row});
   sum+=es.reduce((a,e)=>a+goldForEnemy(d,n.id,e,r,route),0);
  }
 }
 const income=sum/32,old=baseline.get(n.id).old;
 const step=income<10000?100:income<50000?500:1000;
 const price=Math.min(old,Math.max(300,Math.round(income*.2/step)*step));
 records.push({id:n.id,rank:n.rank,old,income,price});
}
assert.equal(records.length,123);
for(const record of records){
 const row=baseline.get(record.id);
 assert.deepEqual({rank:record.rank,old:record.old,income:record.income,price:record.price},row,record.id);
 assert.equal(habitatPrice(d,record.id),record.price,record.id);
}
console.log('旧価格',records.reduce((n,r)=>n+r.old,0),'新価格',records.reduce((n,r)=>n+r.price,0));
