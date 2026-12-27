import {readFile} from 'node:fs/promises';
import {ADVENTURE_DESIGN_V4 as design} from '../../js/adventure-design-v4-data.js';
import {essenceGrade,essenceGradeId} from '../../js/essence-grades.js';
const read=async paths=>(await Promise.all(paths.map(async p=>(await readFile(p,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse)))).flat();
const [lootFiles,ledgerFile,combatFiles,routeFiles,extraFiles]=process.argv.slice(2);
const loot=await read(lootFiles.split(',')), ledger=await read([ledgerFile]), combat=await read(combatFiles.split(',')), route=await read(routeFiles.split(','));
const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
const stars=[];
for(let star=1;star<=12;star++){
 const modes={};
 for(const mode of ['old','free','focus','full','essence']){
  const rows=loot.filter(r=>r.star===star&&r.mode===mode),n=sum(rows,'samples');
  modes[mode]={sites:rows.length,samples:n,success:sum(rows,'success'),legend:sum(rows,'successLegend'),battles:sum(rows,'battles'),gold:sum(rows,'gold'),mana:sum(rows,'mana'),essence:sum(rows,'essence'),crystals:sum(rows,'crystals'),salvageCrystals:sum(rows,'salvageCrystals'),gear:sum(rows,'gear'),high:sum(rows,'high'),cost:rows[0]?.quote.gold,
   targetEssences:rows.reduce((n,r)=>n+r.targetEssences.reduce((m,id)=>m+(r.materials[id]??0),0),0)};
 }
 stars.push({star,modes});
}
const gradeSupply=[];
for(let grade=1;grade<=5;grade++){
 const rows=loot.filter(r=>r.mode==='free'&&essenceGrade(r.star)===grade);
 const rates=Object.entries(design.targets).map(([id,target])=>{
  const ids=target.essences.map(f=>essenceGradeId(f,grade));
  return {id,best:Math.max(...rows.map(r=>ids.reduce((n,x)=>n+(r.materials[x]??0),0)/r.samples))};
 });
 gradeSupply.push({grade,sites:rows.length,targets:rates.length,missing:rates.filter(r=>!r.best).length,belowHalf:rates.filter(r=>r.best<.5).length,minBest:Math.min(...rates.map(r=>r.best))});
}
const routeExtra=extraFiles?await read(extraFiles.split(",")):[];
console.log(JSON.stringify({stars,gradeSupply,ledger,combat,route:route.map(r=>({seedTag:"base",...r})),routeExtra}));
