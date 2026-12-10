// Small sensitivity runs. Preserve each matched seed and exact boundary.
import {readFileSync} from 'node:fs';
const rows=[];
for(const p of process.argv.slice(2)){
 const d=JSON.parse(readFileSync(p,'utf8'));
 for(const [name,c] of Object.entries(d.results)){
  for(const [i,r] of c.runs.entries())
   rows.push({name,horizon:d.limit,seed:Math.imul(i+1,0x9e3779b1)>>>0,hours:c.hours,rate:c.rate,
    battles:r.battles,questions:r.final.questions,level:r.final.level,gold:r.final.gold,enh:r.final.enhanced,
    wipes:r.wipes,retreats:r.retreats,star4Battles:r.starFights[4]??0,star5Battles:r.starFights[5]??0,
    clear1:r.milestones[1]?.battle,clear2:r.milestones[2]?.battle,clear3:r.milestones[3]?.battle,
    clear4:r.milestones[4]?.battle,clear5:r.milestones[5]?.battle,
    levelClear1:r.milestones[1]?.beforeTown.level,levelClear2:r.milestones[2]?.beforeTown.level,
    levelClear3:r.milestones[3]?.beforeTown.level,reviveGold:-(r.economy.revive?.gold??0),
    itemGold:-(r.economy.buyItems?.gold??0),studyStone:r.economy.study?.stone??0,censor:r.censor});
 }
}
if(!rows.length) throw new Error('Pass campaign JSON.');
console.log(Object.keys(rows[0]).join(','));
for(const row of rows)console.log(Object.values(row).join(','));
