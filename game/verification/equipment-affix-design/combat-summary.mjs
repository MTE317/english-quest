import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {parseCsv} from '../../js/csv.js';
const dir=new URL('./',import.meta.url);
const data=parseCsv(readFileSync(new URL('combat-matrix.csv',dir),'utf8')).rows;
assert.equal(new Set(data.map(r=>r.job)).size,50);
assert.equal(data.length,50*7*2*2);
const byId=new Map(data.map(r=>[[r.star,r.job,r.encounter,r.mode].join(':'),r]));
assert.equal(byId.size,data.length);
const pairs=data.filter(r=>r.mode==='control').map(r=>[r,byId.get([r.star,r.job,r.encounter,'candidate'].join(':'))]);
assert(pairs.every(([x,y])=>y&&x.weapon===y.weapon&&x.n===y.n&&(y.enemyCount===x.enemyCount)));
const groups=[
 ...['normal','boss'].map(kind=>[kind,null,null]),
 ...Array.from({length:7},(_,i)=>i+1).flatMap(star=>['normal','boss'].map(kind=>[kind,star,null])),
 ...['heal','tank','magic','status','crit'].flatMap(profile=>['normal','boss'].map(kind=>[kind,null,profile])),
];
const avg=(rows,k)=>rows.reduce((z,x)=>z+Number(x[k]),0)/rows.length;
const fields=['win','noResult','rounds','questions','out','incoming','heal','mp','focusOut','focusNormals','enemyTurns','enemyStops','ko','poison','stun'];
const agg=groups.map(([kind,star,profile])=>{
 const a=pairs.filter(([x])=>x.encounter===kind&&(!star||+x.star===star)&&(!profile||x.profile===profile));
 const line={encounter:kind,star:star??'all',profile:profile??'all',jobStarPairs:a.length,fightsPerArm:a.reduce((n,[x])=>n+Number(x.n),0)};
 for(const k of fields){
  const control=avg(a.map(([x])=>x),k),candidate=avg(a.map(([,x])=>x),k);
  for(const [name,value] of [['current',control],['candidate',candidate],['delta',candidate-control]])
   line[name+'_'+k]=Math.round(value*1000)/1000;
 }
 return line;
});
const header=Object.keys(agg[0]);writeFileSync(new URL('combat-summary.csv',dir),header.join(',')+'\n'+agg.map(r=>header.map(k=>r[k]).join(',')).join('\n')+'\n');
console.log(agg.slice(0,2));
