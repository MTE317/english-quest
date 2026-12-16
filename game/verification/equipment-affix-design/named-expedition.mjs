import { writeFileSync } from 'node:fs';
import { loadLiveData } from './live-data.mjs';
import { makeEnemy } from '../../js/battle.js';
import { bountyProbability } from '../../js/encounter.js';
import { dropRefreshNamed, dropRefreshRole } from '../../js/drop-refresh.js';
import { NAMED_DROP_RATES, namedDropRate } from '../../js/drop-refresh-named.js';

const data=await loadLiveData();
const provisional={normal:.04,strong:.075,seasonal:.15,midboss:.30,boss:.50,bounty:.70};
const baseline={normal:0,strong:0,seasonal:0,midboss:1,boss:1,bounty:1};
const cases={baseline,provisional,candidate:NAMED_DROP_RATES};
const rows=[];
const sum = values => values.reduce((a,b)=>a+b,0);
const fmt = n => Number(n.toFixed(5));
const quantile = (p,x) => p===0 ? '' : p===1 ? 1 : Math.ceil(Math.log1p(-x)/Math.log1p(-p));
const chanceOfHit = (weights, loot) => loot===0 ? 0 : sum([...weights].map(([n,w])=>w*(1-(1-loot)**n)));
function spawnDistribution(row,id,season,bounty) {
  if (row.worldFixedEncounter) return new Map([[row.worldFixedEncounter.enemies.filter(x=>x===id).length,1]]);
  const f=row.worldEncounter.formation, counts=new Map();
  const add=(n,w)=>counts.set(n,(counts.get(n)??0)+w);
  if (bounty?.floor===row.floor) {
    if (bounty.role==='bounty' && bounty.id===id) return new Map([[1,1]]);
    for (const [size,w] of Object.entries(bounty.escortCounts)) {
      if (!w) continue;
      const opts=data.worldEnemyRedesign.bountyEscorts[[bounty.nodeKey,bounty.id,row.floor,data.seasonCalendarRetired?"all":season,size].join('|')];
      for (const [ids,v] of opts) if (v>0)
        add(ids.filter(x=>x===id).length,w/sum(Object.values(bounty.escortCounts))*v/sum(opts.map(x=>x[1])));
    }
    if (counts.size) return counts;
    throw new Error('Missing bounty escort distribution');
  }
  const total = sum(Object.values(f.counts));
  for(const [n,w] of Object.entries(f.counts)) {
    if(!w)continue;
    const opts=f.patterns.filter(x=>x.count===Number(n)&&x.weight>0);
    const denom=sum(opts.map(x=>x.weight));
    for(const {enemies,weight,seasonal_variants} of opts) {
      const v=seasonal_variants[season], k=enemies.filter(x=>x===id).length, p=w/total*weight/denom;
      add(k,p*(1-(v?.chance??0)));
      if(v?.chance) add(k-Number(enemies[v.slot]===id)+Number(v.to===id),p*v.chance);
    }
  }
  return counts;
}

for(const node of data.worldRoutes.nodes.filter(n=>!n.pending)) {
  const {id:site,key:nodeKey,rank:star}=node;
  const floors=data.dungeonFloors.filter(r=>r.dungeonId===site);
  const bountyPlans=(node.bounties??[]).flatMap(option=>option.floors.map(floor=>({...option,floor,nodeKey,role:'bounty',share:1/node.bounties.length/option.floors.length})));
  const bountyChance=bountyProbability(data,{party:[]},site,false,false,data.worldRoutes.bountyChance);
  const possibleFoes=new Set(floors.flatMap(r=>r.worldFixedEncounter?.enemies??r.worldEncounter.formation.patterns.flatMap(x=>[...x.enemies,...Object.values(x.seasonal_variants).map(v=>v.to)])));
  for(const b of bountyPlans)possibleFoes.add(b.id);
  for(const enemy of possibleFoes) {
    const bounty=bountyPlans.some(b=>b.id===enemy);
    const role=dropRefreshRole(data,makeEnemy(data,enemy,{dungeonId:site,boss:data.monsters.get(enemy).isBoss,bounty}));
    const extra=data.extraNamedDrops.get(enemy+':'+star);
    const options=extra ? [{def:extra.def,weight:1}] : dropRefreshNamed(data,enemy,star);
    if(!options.length || !extra&&!['midboss','boss','bounty'].includes(role))continue;
    for(const {id:season} of (data.seasonCalendarRetired?[{id:"all"}]:data.seasons)) {
      const odds=(rate,frequency)=>{
        const hit=plan=>1-floors.reduce((p,row)=>p*(1-chanceOfHit(spawnDistribution(row,enemy,season,plan),rate)),1);
        return (1-frequency)*hit(null)+frequency*sum(bountyPlans.map(plan=>plan.share*hit(plan)));
      };
      const baseFrequency=bountyPlans.length?bountyChance:0;
      if(odds(1,baseFrequency)<1e-8)continue;
      for(const {def,weight} of options) for(const [mode,rates] of Object.entries(cases)) {
        const rate=namedDropRate(extra?.role??role,enemy,rates)*weight/sum(options.map(x=>x.weight));
        for(const safeReturn of [1,.8,.6]) for(const lure of (bounty ? [false,true] : [false])) {
          const frequency=lure?bountyProbability(data,{party:[]},site,false,true,data.worldRoutes.bountyChance):baseFrequency;
          const ratePerReturn=Math.min(1,odds(rate,frequency))*safeReturn;
          rows.push({site,star,season,enemy,role:extra?.role??role,item:def.id,mode,safeReturn,lure,rate:fmt(rate),
            battlesPerAttempt:floors.length,p:fmt(ratePerReturn),medianRuns:quantile(ratePerReturn,.5),p90Runs:quantile(ratePerReturn,.9),
            medianBudgetBattles:ratePerReturn ? quantile(ratePerReturn,.5)*floors.length : '',
            p90BudgetBattles:ratePerReturn ? quantile(ratePerReturn,.9)*floors.length : '',
          });
        }
      }
    }
  }
}
function writeCsv(name, dataset) {
  const columns=Object.keys(dataset[0]);
  const esc=value=>/[",\n]/.test(String(value))?'"'+String(value).replaceAll('"','""')+'"':String(value);
  writeFileSync(new URL(name,import.meta.url),columns.join(',')+'\n'+dataset.map(row=>columns.map(key=>esc(row[key])).join(',')).join('\n')+'\n');
}
if(process.argv.includes('--write-all')) writeCsv('named-expedition-all.csv',rows);
if(process.argv.includes('--write-summary')) {
  const byItem=new Map();
  for(const row of rows.filter(x=>x.mode==='candidate'&&!x.lure&&x.safeReturn===.8)) {
    const key=row.enemy+':'+row.item;
    if(!byItem.has(key)||row.p90BudgetBattles<byItem.get(key).p90BudgetBattles)byItem.set(key,row);
  }
  const comparisons = row => rows.filter(x=>x.safeReturn===.8 && x.enemy===row.enemy && x.item===row.item && x.site===row.site && x.season===row.season);
  writeCsv('named-expedition.csv',[...byItem.values()].map(row=>{
    const pick=(mode,lure)=>comparisons(row).find(x=>x.mode===mode&&x.lure===lure);
    return {enemy:row.enemy,enemyName:data.monsters.get(row.enemy).name,item:row.item,itemName:data.equipment.get(row.item).name,
      star:row.star,role:row.role,site:row.site,season:row.season,battlesPerAttempt:row.battlesPerAttempt,candidateRatePerEnemy:row.rate,
      ratePerExpedition:row.p,medianRuns:row.medianRuns,p90Runs:row.p90Runs,p90BudgetBattles:row.p90BudgetBattles,
      baselineBudget:pick('baseline',false).p90BudgetBattles,provisionalBudget:pick('provisional',false).p90BudgetBattles,
      withLureBudget:pick('candidate',true)?.p90BudgetBattles??''};
  }));
}
for(const role of Object.keys(baseline))for(const mode of Object.keys(cases)) {
  const x=rows.filter(x=>x.safeReturn===.8&&!x.lure&&x.role===role&&x.mode===mode).map(x=>x.p90BudgetBattles).filter(Boolean);
  console.log(role,mode,x.length,'P90 budgeted battles min/max:',x.length?Math.min(...x):'none',x.length?Math.max(...x):'none');
}
