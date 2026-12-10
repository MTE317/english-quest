import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {buildGameData} from '../../js/gamedata.js';
import {makeEnemy} from '../../js/battle.js';
import {makeEncounter} from '../../js/encounter.js';
import {dropRefreshRole,dropRefreshNamed} from '../../js/drop-refresh.js';
import {fixedBattleRewards} from '../../js/monster-rewards.js';
import {loadRaw,measureSupply} from '../monster-materials-v2/supply.mjs';
import {seededRng} from '../../tests/helpers.js';

const raw=loadRaw();raw.balance.loot_refresh.active=true;
const data=buildGameData(raw), nodes=data.worldRoutes.nodes.filter(n=>!n.pending), bySite=new Map(nodes.map(n=>[n.id,n]));
const seasonal=measureSupply(data).filter(r=>bySite.has(r.id));
const placements=new Map(), levelsByStar=new Map(), stages=new Map();
const add=(obj,k,x)=>obj[k]=(obj[k]??0)+x;
for(const q of seasonal)for(const [src,foes] of [['formation',q.foes],['bountyOrEscort',q.bountyFoes]])for(const [id,w] of Object.entries(foes)){
  if(w<=0)continue;
  const key=q.id+'|'+id;
  if(!placements.has(key))placements.set(key,{site:q.id,id,formation:new Set(),bountyOrEscort:new Set()});
  placements.get(key)[src].add(q.season);
}
assert.equal(nodes.length,45);
const stats=['hp','mp','str','mag','def','res','spd'];
const weakness=(set)=>Array.isArray(set)?set.join('|'):'';
const roles=(m,e)=>{
 const skills=e.skillProfile?.skills??[], kinds=skills.map(s=>s.kind);
 const r=[];
 if(kinds.includes('heal'))r.push('回復');
 if(skills.some(s=>s.status||s.ailments?.length||s.debuff||s.buffs?.some?.(x=>x.value<0)))r.push('妨害');
 if(kinds.some(x=>/support|buff|guard|barrier/.test(x)))r.push('支援');
 if(kinds.includes('cover'))r.push('護衛');
 const attacks=skills.filter(s=>s.kind==='attack');
 if(attacks.some(s=>s.targets>1||s.targets==='all'))r.push('範囲');
 r.push((attacks.length?attacks.filter(s=>s.magic).length/attacks.length:(m.magicRate??0))>=.5?'術火力':'物理火力');
 return [...new Set(r)].join('|');
};
const rows=[...placements.values()].map(p=>{
 const n=bySite.get(p.site),t=data.dungeons.get(p.site),m=data.monsters.get(p.id);
 const enemy=makeEnemy(data,p.id,{dungeonId:p.site,boss:m.isBoss});
 const role=dropRefreshRole(data,enemy);
 if(role==='bounty')enemy.bounty=true;
 const reward=fixedBattleRewards(data,[enemy],p.site)?.[0];
 assert.ok(m.fixedStats&&reward,p.site+':'+p.id);
 const star=t.rank;
 if(!levelsByStar.has(star))levelsByStar.set(star,[]);
 if(!stages.has(p.id))stages.set(p.id,new Set());
 stages.get(p.id).add(star);levelsByStar.get(star).push(enemy.lv);
 return {map:n.region??1,site:p.site,star,id:p.id,name:m.name,role,roleTags:roles(m,enemy),
  ...{lv:enemy.lv,...Object.fromEntries(stats.map(k=>[k,enemy[k]])),exp:reward.exp,ap:reward.ap},
  formationSeasons:[...p.formation].join('|'),bountyEscortedSeasons:[...p.bountyOrEscort].join('|'),
  weakness:weakness(enemy.weak),resistance:weakness(enemy.resist),skills:(enemy.skillProfile?.skills??[]).map(x=>x.kind).join('|'),
  named:['midboss','boss','bounty'].includes(role)?dropRefreshNamed(data,p.id,star).map(x=>x.def.id).join('|'):''
 };
});
const quantile=(values,at)=>[...values].sort((a,b)=>a-b)[Math.floor(at*(values.length-1))];
const uniqueCohorts=new Map();
for(const r of rows){
 if(!uniqueCohorts.has(r.star))uniqueCohorts.set(r.star,new Map());
 uniqueCohorts.get(r.star).set(r.id,r);
}
for(const r of rows){
 const cohort=[...uniqueCohorts.get(r.star).values()];
 if(r.hp>quantile(cohort.map(x=>x.hp),.75)||r.def+r.res>quantile(cohort.map(x=>x.def+x.res),.75))r.roleTags+='|耐久上位';
 if(r.spd>quantile(cohort.map(x=>x.spd),.75))r.roleTags+='|速度上位';
 const low=(r.star-1)*10+1, hi=r.star*10;
 const le=levelsByStar.get(r.star),min=Math.min(...le),max=Math.max(...le);
 // Initial Lv-only scenario: keep any wholly compliant tier, otherwise translate
 // the observed order into its band. It does not define HP or threat by itself.
 r.proposedLv=Math.min(...le)>=low&&Math.max(...le)<=hi?r.lv:low+Math.round((r.lv-min)*9/Math.max(1,max-min));
 r.levelRationale=r.proposedLv===r.lv?'帯内または同値を保持':'同★現行Lvの序列を保つ帯内対応案';
 r.crossStar=[...stages.get(r.id)].sort((a,b)=>a-b).join('|');
 for(const k of [...stats,'exp','ap'])r['pending_'+k]='未確定';
 r.numericRationale='Lvだけを試す対照は現行値据置; 本案の能力・報酬は基準ボス実測と編成巡数待ち';
}
const roster=new Map(rows.map(r=>[r.site+'|'+r.id,r]));
const siteSummary=nodes.map(n=>{
 const site=n.id, def=data.dungeons.get(site), route=data.dungeonFloors.filter(r=>r.dungeonId===site);
 const cases=seasonal.filter(x=>x.id===site); const battles=route.reduce((n,r)=>n+r.battles,0);
 const fixed=route.filter(x=>x.worldFixedEncounter).length;
 const base={map:n.region??1,site,star:def.rank,battles,fixedBattles:fixed,ordinaryBattles:battles-fixed,bountyChoices:(n.bounties??[]).length,season:n.season??'',
  persistentKey:n.key,boss:n.bossId??'',formationSet:rows.filter(r=>r.site===site).length};
 const means={};
 for(const q of cases)for(const [src,enemies] of [['main',q.foes],['bonus',q.bountyFoes]])for(const [id,w] of Object.entries(enemies)){
  if(w<=0)continue;
  const r=roster.get(site+'|'+id);
  for(const k of ['hp','mp','exp','ap'])add(means,src+'_'+k,w*r[k]/cases.length);
  add(means,src+'_foes',w/cases.length);
 }
 return {...base,...Object.fromEntries(['main','bonus'].flatMap(src=>['foes','hp','mp','exp','ap'].map(k=>[src+'_'+k,Number((means[src+'_'+k]??0).toFixed(2))])))};
});
// Ordinary, all-season reachable species at each ★ (excludes bosses, bounties,
// season-only slots). Rotate regular encounters equally across sites and seasons.
// Assumes every encounter won; not an actual progression or entry policy.
const book=[];
for(const star of [1,2,3,4,5,6,7]){
 const siteSet=siteSummary.filter(x=>x.star===star);
 const targets=[...new Set(rows.filter(r=>r.star===star&&['normal','strong'].includes(r.role)&&r.formationSeasons.split('|').length===4).map(r=>r.id))];
 const routes=siteSet.map(s=>data.dungeonFloors.filter(r=>r.dungeonId===s.site&&!r.worldFixedEncounter));
 const history=new Map([15,20,30,40,50].map(n=>[n,[]]));
 for(let sample=0;sample<64;sample++){
  const rng=seededRng((star*1000003+sample*9187)>>>0),counts={};
  for(let k=1;k<=50;k++){
   const route=routes[Math.floor(rng()*routes.length)];
   const encounter=route[Math.floor(rng()*route.length)];
   if(!encounter)throw Error('Empty ordinary route '+star);
   const season=data.seasons[(k+sample)%data.seasons.length].id;
   for(const e of makeEncounter(data,encounter.dungeonId,encounter.floor,rng,{season}))add(counts,e.monsterId,1);
   if(history.has(k))history.get(k).push([1,3,5,30].map(n=>targets.filter(id=>(counts[id]??0)>=n).length/targets.length));
  }
 }
 for(const [b,hs] of history)for(const [i,n] of [1,3,5,30].entries()){
  const xs=hs.map(q=>q[i]).sort((a,b)=>a-b);const pct=x=>Number((100*x).toFixed(1));
  book.push({star,battles:b,threshold:n,targets:targets.length,p10:pct(xs[6]),median:pct((xs[31]+xs[32])/2),p90:pct(xs[57])});
 }
}
const q=x=>'"'+String(x).replaceAll('"','""')+'"';
for(const [name,items] of [['placements',rows],['sites',siteSummary],['bestiary',book]]){
 const keys=Object.keys(items[0]); const csv=keys.join(',')+'\n'+items.map(row=>keys.map(k=>q(row[k])).join(',')).join('\n')+'\n';
 if(process.argv.includes('--write-roster'))writeFileSync(new URL('roster-'+name+'.csv',import.meta.url),csv);
}
console.log(JSON.stringify({sites:siteSummary.length,placements:rows.length,ids:stages.size,
  crossStar:[...stages.values()].filter(s=>s.size>1).length,battles:siteSummary.reduce((n,r)=>n+r.battles,0),bestiaryModels:book.length},null,2));
