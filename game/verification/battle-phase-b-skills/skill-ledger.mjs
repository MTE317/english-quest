// Union by exact skill ID and rank; never infer effect from a parsed definition.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import path from 'node:path';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {skillMaxLevel} from '../../js/growth.js';
const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const records=new Map();
for(const f of process.argv.slice(2)){
  let buf=readFileSync(f);if(f.endsWith('.gz'))buf=gunzipSync(buf);
  for(const [i,line] of buf.toString().trim().split('\n').filter(Boolean).entries()){
    const row=JSON.parse(line), levels=row.levels??[{level:row.level,result:'effect-observed',triggerAction:row.proof}];
    for(const l of levels){
      const key=row.id+':'+l.level, old=records.get(key)??[];
      old.push({source:path.basename(f),row:i+1,result:l.result,reason:l.reason??'',trigger:l.triggerAction??''});
      records.set(key,old);
    }
  }
}
const csv=s=>'"'+String(s??'').replaceAll('"','""')+'"';
console.log('skill,job,type,level,status,observed_source,trigger,attempts,unobserved_reasons');
const counts={};const ids=new Set(), observed=new Set(), full=new Set();
for(const s of data.skills.values()){
  let complete=true;
  for(let i=1;i<=skillMaxLevel(s);i++){
    const rows=records.get(s.id+':'+i)??[],found=rows.find(x=>x.result==='effect-observed');
    const status=found?'effect-observed':rows.length?'not-observed':'not-tested';
    if(rows.length)ids.add(s.id);if(found)observed.add(s.id);else complete=false;
    counts[status]=(counts[status]??0)+1;
    console.log([s.id,s.job,s.isFinal?'ultimate':s.kind==='passive'?'passive':'active',i,status,found?found.source+':'+found.row:'',found?.trigger??'',rows.length,[...new Set(rows.filter(x=>x.result!=='effect-observed').map(x=>x.reason))].join('|')].map(csv).join(','));
  }
  if(complete)full.add(s.id);
}
console.error(JSON.stringify({jobs:data.jobs.length,skills:data.skills.size,attemptedIds:ids.size,observedIds:observed.size,allLevelsObservedIds:full.size,levels:counts}));
