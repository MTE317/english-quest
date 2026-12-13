import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {measureSupply} from '../monster-materials-v2/supply.mjs';
import {pinEnemyStatPreview,encounterStatsForRun} from '../../js/encounter-stat-preview.js';
import {makeEnemy} from '../../js/battle.js';
import {dropRefreshRole} from '../../js/drop-refresh.js';
import {run} from './measure.mjs';
const [out,saltText='31729']=process.argv.slice(2);
const salt=Number(saltText), n=12, stages=[0,2], roles=['normal','midboss','boss'];
const live=await loadLiveData(),pin={};pinEnemyStatPreview(live,pin);const d=encounterStatsForRun(live,pin);
const ids={};
for(const site of measureSupply(live).filter(x=>x.star===1)){
  for(const id of Object.keys(site.foes)){
    const e=makeEnemy(d,id,{dungeonId:site.id});
    const role=dropRefreshRole(d,e);
    if(e.baseStats&&roles.includes(role)) ids[id]??={id,name:e.name,role,before:e.baseStats};
  }
}
const variants=[{id:'baseline',scale:1,bossHp:1},{id:'attack20',scale:1.2,bossHp:1},{id:'tempo',scale:1.2,bossHp:.85}];
for(const v of variants){
  const rows=v.id==='baseline'?null:Object.fromEntries(Object.values(ids).map(x=>{
    const b=x.before;
    const scale=x.role==='normal'?v.scale:1+(v.scale-1)*.75;
    return [x.id,{...b,str:Math.round(b.str*scale),mag:Math.round(b.mag*scale),hp:Math.round(b.hp*(x.role==='normal'?1:v.bossHp))}];
  }));
  const r=await run({stars:[1],stages,roles,n,routes:0,supplies:'starter-budget',salt,overrides:rows?{1:rows}:null});
  const summary=r.summary.filter(k=>k.n);
  writeFileSync(out+'/'+v.id+'-'+salt+'.json',JSON.stringify({star:1,n,stages,variant:v,salt,ids,rows,summary,sites:r.sites},null,2)+'\n');
  console.log(v.id,summary.map(x=>x.role+'/S'+x.stage+' '+x.wins+'/'+x.n+' ('+x.questions.toFixed(2)+'q)').join(', '));
}
