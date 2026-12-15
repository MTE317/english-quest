// Reproducible inventory: current 50-job generation only, all equipment-effect
// IDs including legacy registry, and every published alchemy buff/debuff item.
import {writeFileSync} from 'node:fs';
import {loadLiveData} from '../game/verification/difficulty-design/live-data.mjs';
const d=await loadLiveData(), config=d.basicJobRules.player_support;
const skills=[...d.skills.values()].filter(s=>s.id.startsWith('V2-')).sort((a,b)=>a.id.localeCompare(b.id));
const rows=[['category','id','job_or_family','kind','decision','description_or_reason']];
const ids=new Set(skills.map(s=>s.id));
for(const key of Object.keys(config.skills))if(!ids.has(key))throw Error('Unknown skill '+key);
for(const s of skills){
 const row=config.skills[s.id],r=s.effect.rules??{};
 const reason=row?Object.entries(row).map(([channel,kind])=>channel+':'+kind).join('|')
   : s.kind==='passive'?'keep_passive'
   : r.garden?.meal?'keep_meal_extension'
   : r.regen||r.garden?.regen||r.support_refresh?.regen?'keep_recovery_count'
   : r.cover||r.counter||r.stance||r.duel||r.distance||r.status_resist?.uses?'keep_special_clock'
   : r.attack_after?.debuff?'review_needed'
   : 'keep_authored_effect';
 if(reason==='review_needed')throw Error('unclassified ordinary debuff '+s.id);
 rows.push(['skill',s.id,s.job,s.kind,reason,s.effect.description??'']);
}
const legacy=new Set([...d.affixes.map(r=>r.stat),...Object.values(d.legacyEquipmentAffixes.common).flatMap(Object.keys),
 ...Object.values(d.legacyEquipmentAffixes.unique).flatMap(Object.keys)]);
const effects=new Set([...d.affixV2.registry.keys(),...legacy]);
for(const id of [...effects].sort()){
 const current=d.affixV2.registry.get(id);
 rows.push(['equipment-effect',id,current?.family??'legacy',current?.unit??'legacy','keep_equipment',
  'Equipment applies via existing constant, condition, reaction, on-hit or special-duration rule; no new round-based grant.']);
}
const items=[...d.items.values()].filter(i=>i.alchemyV2&&['alchemy_buff','alchemy_debuff'].includes(i.effect));
for(const i of items.sort((a,b)=>a.id.localeCompare(b.id)))
 rows.push(['alchemy',i.id,i.alchemyV2.family,i.effect,'standard_rounds',i.description]);
const text=rows.map(r=>r.map(x=>String(x).replaceAll('\t',' ').replaceAll('\n',' ')).join('\t')).join('\n')+'\n';
if(process.argv.includes('--write'))writeFileSync(new URL('../docs/verification/player-support-audit-20261216.tsv',import.meta.url),text);
else process.stdout.write(text);
console.error(JSON.stringify({jobs:new Set(skills.map(s=>s.job)).size,skills:skills.length,roundSkills:Object.keys(config.skills).length,
 equipmentEffects:effects.size,registry:d.affixV2.registry.size,alchemyItems:items.length}));
