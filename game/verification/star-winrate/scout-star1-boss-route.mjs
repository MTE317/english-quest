import {readFileSync,writeFileSync} from 'node:fs';
import {run} from './measure.mjs';
const [directory,saltText='0']=process.argv.slice(2),salt=Number(saltText);
const v=JSON.parse(readFileSync(directory+'/tempo-0.json','utf8'));
const rows=Object.fromEntries(Object.entries(v.rows).filter(([id])=>['midboss','boss'].includes(v.ids[id].role)));
const report=await run({stars:[1],stages:[0,2],roles:[],n:1,routes:12,salt,sites:['map1_well','map1_old_road'],supplies:'starter-budget',overrides:{1:rows}});
writeFileSync(directory+'/boss-tempo-route-'+salt+'.json',JSON.stringify({salt,rows,sites:report.sites},null,2)+'\n');
for(const x of report.sites){console.log(x.site,x.stage,x.wins,x.n,x.questions,x.ko,x.medicine,x.bossReached,x.midbossReached,x.bossEntryHp,x.midbossEntryHp);}
