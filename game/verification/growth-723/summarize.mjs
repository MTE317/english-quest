import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const files=process.argv.slice(2);
assert(files.length, 'pass one or more output JSON files');
const fields=['case','accuracy','seed','star','entry_battle','entry_levels','boss_clear_battle','boss_clear_levels','total_battles','dungeon_questions','wins','wipes','arena_first_lv','arena_first_win_dungeon_battles'];
console.log(fields.join(','));
for(const path of files){
 const result=JSON.parse(readFileSync(path,'utf8'));
 for(const [profile,caseData] of Object.entries(result.results)){
  for(const run of caseData.runs){
   const arena=run.eq683.arena.filter(x=>x.tier===1);
   for(let star=1;star<=7;star++){
    const slot=run.economyStep4.checkpoints[star];
    const levels=row=>row?.levels?.join(';')??'';
    console.log([profile,caseData.rate,run.seedIndex,star,slot?.entry?.battle??'',levels(slot?.entry),
      slot?.clear?.battle??'',levels(slot?.clear),run.battles,run.asked,run.wins,run.wipes,arena[0]?.lv??'',
      arena.find(x=>x.outcome==='win')?.battle??''].join(','));
   }
  }
 }
}
