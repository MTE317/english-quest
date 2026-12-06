import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const lines=['shieldPolicy,accuracy,reached,cleared,expeditionQuestions,netGold,shieldCrafts,shieldEquips'];
for(const policy of [0,1]){
 const d=JSON.parse(readFileSync(join(process.argv[2]??'/tmp','shield-legal-'+policy+'.json'),'utf8'));
 for(let i=0;i<d.legalTotals.length;i++){
  const t=d.legalTotals[i], r=d.legal[i];
  lines.push([policy,t.accuracy,t.reached,t.cleared,t.battle.questions,t.netGold,
   r.town.flatMap(x=>x.craft).filter(x=>x.id.includes('shield')).length,
   r.town.flatMap(x=>x.equipped).filter(x=>x.slot==='offhand').length].join(','));
 }
}
writeFileSync(new URL('legal-progression.csv',import.meta.url),lines.join('\n')+'\n');
console.log(lines.join('\n'));
