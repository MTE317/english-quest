import assert from 'node:assert/strict';
import {writeFileSync,readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {measureSupply} from '../monster-materials-v2/supply.mjs';
import {pinEnemyStatPreview,encounterStatsForRun,installEncounterStatPreview} from '../../js/encounter-stat-preview.js';
import {makeEnemy} from '../../js/battle.js';
import {dropRefreshRole} from '../../js/drop-refresh.js';
import {run} from './measure.mjs';

const [starText,mode='search',out='.',seedText='0',nText='12',routeText='0']=process.argv.slice(2);
const star=Number(starText), salt=Number(seedText), n=Number(nText),routes=Number(routeText);
assert(star>=1&&star<=7&&Number.isSafeInteger(star)&&Number.isSafeInteger(salt)&&n>0);
const emit=(file,obj)=>writeFileSync(out+'/'+file,JSON.stringify(obj,null,2)+'\n');
const live=await loadLiveData(), pin={};pinEnemyStatPreview(live,pin);
const d=encounterStatsForRun(live,pin);
const rows=d.encounterStatsByStar.get(star)??new Map();
const placements=measureSupply(live).filter(x=>x.star===star);
const roster=new Map();
for(const site of placements) for(const [id,w] of Object.entries({...site.foes,...site.bountyFoes})){
  const r=roster.get(id)??{sites:{},id};
  r.sites[site.id]=(r.sites[site.id]??0)+w;
  if(!r.role){
    const enemy=makeEnemy(d,id,{dungeonId:site.id});enemy.bounty=Boolean(live.worldRoutes.nodes.some(x=>x.rank===star&&x.bounties?.some(b=>b.id===id)));
    r.role=dropRefreshRole(d,enemy);r.before=enemy.baseStats;
  }
  roster.set(id,r);
}
const roles=['normal','strong','midboss','boss','bounty'];
const grids=[[1,1],[.85,.65],[.95,.8],[1,.9],[1,1.13],[1,1.3],[1.04,1.55],[1.08,1.9],[1.1,2.25],[1.13,2.7],[1.14,3.2]];
const config=JSON.parse(readFileSync(new URL('../../../data/balance.json',import.meta.url),'utf8').replace(/^\uFEFF/,'')).encounter_stat_preview;
function candidate(choose){
  const changed={}, all=Object.fromEntries(rows);
  for(const {id,before,role,sites} of roster.values()){
    if(!before||!roles.includes(role))continue;
    const best=choose(role,sites);
    const hp=Math.max(1,Math.round(before.hp*best[0]));
    const str=Math.max(1,Math.round(before.str*best[1]));
    const mag=Math.max(1,Math.round(before.mag*best[1]));
    if(hp===before.hp&&str===before.str&&mag===before.mag) continue;
    const after={...before,hp,str,mag};
    try{installEncounterStatPreview({...live},[{star,revision:999,enabled:true,profiles:{[id]:after}}]);}
    catch {continue;}
    changed[id]={role,sites:Object.keys(sites),before,after};
    all[id]=after;
  }
  return {changed,profile:{star,revision:Math.max(0,...config.filter(x=>x.star===star).map(x=>x.revision))+1,enabled:true,profiles:all}};
}
const loss=(data,ref,h,a)=>data.reduce((z,x)=>{
  const old=ref.find(y=>y.stage===x.stage);
  const miss=Math.max(0,Math.abs(x.delta)-5);
  const drag=x.role==='normal'&&x.stage>=2?Math.max(0,x.questions-old.questions-1)*5:0;
  return z+miss+drag;
},0)+Math.abs(Math.log(h))*5+Math.abs(Math.log(a))*3;
const slim=r=>({summary:r.summary,sites:r.sites});
if(mode==='search'){
  const results=[];
  for(const [hp,atk] of grids){
    const c=candidate(()=>[hp,atk]);
    const w=await run({stars:[star],n,routes:0,salt,overrides:{[star]:c.profile.profiles}});
    results.push({hp,atk,...slim(w)});
    console.log(star,'search',hp,atk,w.summary.filter(r=>r.stage===0).map(r=>r.role+':'+r.wins+'/'+r.n).join(' '));
  }
  const compare=(r,site,role)=>(site?r.sites:r.summary).filter(x=>(!site||x.site===site)&&x.role===role&&x.n);
  function choose(role,site){
    const baseline=compare(results[0],site,role);
    if(!baseline.length)return null;
    const ranked=results.map(r=>({r,loss:loss(compare(r,site,role),baseline,r.hp,r.atk)})).sort((a,b)=>a.loss-b.loss);
    // Do not chase small differences in a small calibration sample.
    return ranked[0].loss+8<ranked.find(x=>x.r===results[0]).loss?[ranked[0].r.hp,ranked[0].r.atk]:[1,1];
  }
  const selection={};
  for(const node of d.worldRoutes.nodes.filter(x=>x.rank===star)) selection[node.id]=Object.fromEntries(roles.map(role=>[role,choose(role,node.id)??choose(role,null)??[1,1]]));
  const c=candidate((role,sites)=>{
    let hp=0,atk=0,w=0;
    for(const [site,weight] of Object.entries(sites)){
      const m=selection[site]?.[role]??[1,1];
      hp+=Math.log(m[0])*weight;atk+=Math.log(m[1])*weight;w+=weight;
    }
    return [Math.exp(hp/w),Math.exp(atk/w)];
  });
  emit('search.json',{star,salt,n,selection,results:results.map(x=>({hp:x.hp,atk:x.atk,summary:x.summary})),...c});
} else {
  assert.equal(mode,'verify');
  const c=JSON.parse(readFileSync(out+'/search.json','utf8'));
  const baseline=await run({stars:[star],n,routes,salt});
  emit('baseline-'+salt+'.json',slim(baseline));
  const after=await run({stars:[star],n,routes,salt,overrides:{[star]:c.profile.profiles}});
  emit('candidate-'+salt+'.json',slim(after));
  console.log(star,salt,n,routes,after.summary.filter(r=>r.stage===0).map(r=>r.role+':'+r.wins+'/'+r.n).join(' '));
}
