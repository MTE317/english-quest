import {readFileSync,writeFileSync} from 'node:fs';
const evidence=JSON.parse(readFileSync(process.argv[2],'utf8'));
const rows=[];
for(const [mode,{runs}] of Object.entries(evidence.results)){
 for(const [i,r] of runs.entries()){
  const mid=r.gateBattles.filter(b=>b.foes.includes('map2_gate_bulk'));
  rows.push({mode,seed_index:i+1,battles:r.battles,questions:r.final.questions,end_level:r.final.level,wipes:r.wipes,
   first_star2:r.firstStar2?.battles??'',
   gate_mid_attempts:mid.length,gate_mid_wins:mid.filter(b=>b.outcome==='win').length,
   first_gate_mid_party_lv:mid[0]?.partyLevels?.join('/')??'',gate_clear:Number(Boolean(r.milestones[3])),
   furthest_boss:Math.max(0,...Object.keys(r.milestones).map(Number)),end_gold:r.final.gold});
 }
}
const headers=Object.keys(rows[0]),q=x=>'"'+String(x).replaceAll('"','""')+'"';
const text=headers.join(',')+'\n'+rows.map(r=>headers.map(k=>q(r[k])).join(',')).join('\n')+'\n';
if(process.argv.includes('--write'))writeFileSync(new URL('campaign.csv',import.meta.url),text);
console.log(text);
