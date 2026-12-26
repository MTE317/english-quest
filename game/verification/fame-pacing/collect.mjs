// Usage: node collect.mjs /path/to/output /tmp/...json ...
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadData } from '../../../sim/balance.mjs';
import { guildPointBase } from '../legacy-town/guild-points.js';

const data=loadData({worldLayout:'map5'});
const [output,...files]=process.argv.slice(2);
assert.ok(output&&files.length);
mkdirSync(output,{recursive:true});
const sum=vals=>vals.reduce((a,b)=>a+b,0);
const put=(name,header,records)=>writeFileSync(join(output,name+'.csv'),
 [header,...records].map(row=>row.map(s=>s==null?'':typeof s==='string'&&/[,\n"]/.test(s)?'"'+s.replaceAll('"','""')+'"':s).join(',')).join('\n')+'\n');
const labels=['first_clear','bestiary','first_boss','repeat_boss','bounty'];
const bucket=({label})=>{
 if(label.startsWith('賞金首 '))return 'bounty';
 if(label.startsWith('図鑑「'))return 'bestiary';
 if(label.startsWith('ボス '))return label.endsWith('を初めて討伐')?'first_boss':'repeat_boss';
 if(label.endsWith('を初めて踏破'))return 'first_clear';
 throw Error('Unexpected renown entry: '+label);
};
const byKind=lines=>Object.fromEntries(labels.map(k=>[k,sum(lines.filter(l=>bucket(l)===k).map(l=>l.points))]));
const bounds=data.balance.guild_points;
const optional=new Set(['15','18','27','36','45']);
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending);
const guaranteed=nodes.map(n=>{
 const b=guildPointBase(data,n.rank);
 return [n.region??1,n.key,n.name,n.rank,optional.has(n.key),b*bounds.first_clear_multiplier,
   n.bossId?b*bounds.boss_first_multiplier:0,n.bossId?b*bounds.boss_repeat_multiplier:0];
});
put('sources-by-node',['map','key','name','star','optional','firstClear','firstBoss','repeatBoss'],guaranteed);
const runRows=[],rankRows=[],farmRows=[],wipeRows=[];
for(const file of files){
 const raw=JSON.parse(readFileSync(file,'utf8'));
 for(const r of raw.legal){
  const tag=[r.season,r.accuracy,r.seed];
  if(!raw.fameFarmKeys.length){
   let all=[],spentQuestions=0,battles=0,prior=0;
   const first=new Map();
   for(const a of r.runs){
    if(!a.battles.length)continue;
    if(a.status==='defeated')wipeRows.push([...tag,a.target,a.before.fame,a.after.fame,
      sum(a.battles.flatMap(b=>b.fameLines).map(x=>x.points))]);
    for(const b of a.battles){
     all.push(...b.fameLines);
     spentQuestions+=b.questions;battles++;
     for(const level of data.ranks){
      if(level.pointsRequired===0||first.has(level.id)||b.fame<level.pointsRequired)continue;
      first.set(level.id,[b.key,b.fame,battles,spentQuestions]);
     }
    }
    prior=a.after.fame;
   }
   const chosen=byKind(all),gained=sum(Object.values(chosen));
   assert.equal(prior,r.final.fame);
   runRows.push([...tag,r.reached.length,r.clear.length,r.final.rank,r.final.fame,battles,spentQuestions,
     gained-r.final.fame,...labels.map(k=>chosen[k])]);
   for(const level of data.ranks)rankRows.push([...tag,level.id,level.pointsRequired,
     ...(level.pointsRequired===0?['start',0,0,0]:first.get(level.id)??[null,null,null,null])]);
  }
  const phase=raw.fameFarmUntilS?'to_s':'benchmark';
  for(const farm of r.fameFarms??[]){
   if(farm.reason)farmRows.push([phase,...tag,farm.key,0,farm.reason,0,0,0,0,0,0,0,0,0]);
   for(const [i,a] of farm.laps.entries()){
    const grouped=byKind(a.battles.flatMap(b=>b.fameLines)),q=sum(a.battles.map(b=>b.questions));
    farmRows.push([phase,...tag,farm.key,i+1,a.status,a.battles.length,q,a.seconds??0,
     (a.after?.fame??0)-(a.before?.fame??0),...labels.map(k=>grouped[k])]);
   }
  }
 }
}
put('progression',['season','accuracy','seed','reached','cleared','rank','fame','battles','questions','rolledBack',...labels],runRows);
put('rank-milestones',['season','accuracy','seed','rank','threshold','node','fameAtMilestone','battles','questions'],rankRows);
put('repeat-farms',['phase','season','accuracy','seed','target','lap','status','battles','questions','seconds','netFame',...labels],farmRows);
put('defeats',['season','accuracy','seed','target','fameBefore','fameAfter','fameEarnedInRun'],wipeRows);
