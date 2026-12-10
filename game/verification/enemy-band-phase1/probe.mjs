import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { measureSupply } from '../monster-materials-v2/supply.mjs';
import { BATTLE_FORMULAS, makeEnemy } from '../../js/battle.js';
import { dropRefreshRole } from '../../js/drop-refresh.js';
import { fixedBattleRewards } from '../../js/monster-rewards.js';
import { evaluate } from '../../js/expr.js';

const d=await loadLiveData(), sites=d.worldRoutes.nodes.filter(n=>!n.pending), index=new Map(sites.map(n=>[n.id,n]));
const aff='hp mp str mag def res spd'.split(' ');
const rows=new Map(), siteCases=measureSupply(d), ids=new Map(), spans=new Map();
for(const c of siteCases)for(const [lane,targets] of [['regular',c.foes],['bounty',c.bountyFoes]])for(const [id,p] of Object.entries(targets)){
 if(!p)continue;
 const n=index.get(c.id), key=c.id+'|'+id;
 if(!rows.has(key)){
  const m=d.monsters.get(id), e=makeEnemy(d,id,{dungeonId:c.id,boss:m.isBoss});
  const role=dropRefreshRole(d,e); if(role==='bounty')e.bounty=true;
  const [{exp,ap}]=fixedBattleRewards(d,[e],c.id)??[];
  assert(Number.isFinite(exp)&&Number.isFinite(ap),key);
  const star=n.rank, starSet=ids.get(id)??new Set();
  starSet.add(star);ids.set(id,starSet);
  const span=spans.get(star)??[Infinity,-Infinity];span[0]=Math.min(span[0],e.lv);span[1]=Math.max(span[1],e.lv);spans.set(star,span);
  rows.set(key,{map:n.region??1,site:c.id,star,id,name:m.name,role,level:e.lv,
   ...Object.fromEntries(aff.map(k=>[k,e[k]])),exp,ap,regular_seasons:new Set(),bounty_seasons:new Set()});
 }
 rows.get(key)[lane+'_seasons'].add(c.season);
}
assert.equal([...rows.values()].filter(r=>r.id==='wind_spirit').length,5);
assert.equal(ids.get('wind_spirit').size,2);
const model=d.balance.battle_formulas?.overlevel ?? BATTLE_FORMULAS.overlevel;
const xp=(x,player,foe)=>x*evaluate(model,{Lv:player,enemyLv:foe});
for(const row of rows.values()) {
 const low=row.star*10-9, high=row.star*10, [min,max]=spans.get(row.star);
 row.clamped_level=Math.min(high,Math.max(low,row.level));
 row.spread_level=min>=low&&max<=high?row.level:low+Math.round((row.level-min)*9/Math.max(1,max-min));
 row.current_minmax=[min,max].join('/');
 row.stars=[...ids.get(row.id)].sort((a,b)=>a-b).join('/');
 row.regular_seasons=[...row.regular_seasons].join('|'); row.bounty_seasons=[...row.bounty_seasons].join('|');
 row.stats_after=aff.map(k=>row[k]).join('/');
 row.base_exp_after=row.exp;row.base_ap_after=row.ap;
}
const fields=['level','clamped_level','spread_level'];
const comparisons=[];
for(const n of sites)for(const delta of [0,4,9]){
 const player_lv=n.rank*10-9+delta;
 const per=siteCases.filter(c=>c.id===n.id);
 const values={};
 for(const [kind,read] of [['base',c=>c.foes],['bounty',c=>c.bountyFoes]])for(const field of fields){
  let total=0;
  for(const c of per) for(const [id,weight] of Object.entries(read(c))){
   const r=rows.get(n.id+'|'+id);
   if(weight>0) total+=weight*xp(r.exp,player_lv,r[field])/per.length;
  }
  values[kind+'_'+field]=Math.round(total*100)/100;
 }
 comparisons.push({site:n.id,star:n.rank,player_lv,...values});
}
const stars=Object.fromEntries([...spans].sort(([a],[b])=>a-b).map(([s,[min,max]])=>{
 const subset=[...rows.values()].filter(x=>x.star===s), mid=comparisons.filter(x=>x.star===s&&x.player_lv===s*10-5);
 const total=k=>Math.round(mid.reduce((n,r)=>n+r[k],0));
 return [s,{placement:subset.length,min,max,below:subset.filter(x=>x.level<s*10-9).length,
  above:subset.filter(x=>x.level>s*10).length,clampedUnique:new Set(subset.map(x=>x.clamped_level)).size,
  spreadUnique:new Set(subset.map(x=>x.spread_level)).size,midRangeAllSitesExp:fields.map(k=>total('base_'+k))}];
}));
assert.equal(sites.length,45);assert.equal(rows.size,319);
assert([...rows.values()].every(r=>fields.slice(1).every(k=>r[k]>=r.star*10-9&&r[k]<=r.star*10)));
console.log(JSON.stringify({sites:sites.length,placements:rows.size,unique:ids.size,crossStar:[...ids.values()].filter(s=>s.size>1).length,stars},null,2));
if(process.argv.includes('--write')){
 const csv=(file,data)=>{
  const keys=Object.keys(data[0]);const q=x=>'"'+String(x).replaceAll('"','""')+'"';
  writeFileSync(new URL(file,import.meta.url),keys.join(',')+'\n'+data.map(row=>keys.map(k=>q(row[k])).join(',')).join('\n')+'\n');
 };
 csv('placements.csv',[...rows.values()]);
 csv('exp-sensitivity.csv',comparisons);
}
