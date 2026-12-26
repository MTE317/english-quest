import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {equipRecommended,computeStats,equipmentAttackPreview} from '../../js/character.js';
import {weaponStarFactor,armorStarFactor} from '../../js/early-encounter-balance.js';
import {assertExpeditionWeight} from '../../js/equipment-weight.js';
const data=await loadLiveData();
const out=[];
const files=['gear-counterfactual-source','recovery-variant-source','baseline-0.9-continuation-source','adaptive-1','adaptive-0.9','adaptive-0.8','adaptive-none'];
for(const file of files){
 const r=JSON.parse(gunzipSync(await readFile(new URL('../step8-natural/checkpoints/'+file+'.json.gz',import.meta.url))));
 const raw=JSON.parse(Object.fromEntries(r.gameStorage)['englishQuest.save.v5']).game;
 const lv=Math.min(...raw.party.map(m=>m.lv)),band=Math.ceil(lv/10);
 for(const target of [...new Set([Math.max(1,Math.min(12,r.star)),Math.min(12,band+1)])]){
  const variants=[];
  for(const mode of ['default','target']){
   const g=structuredClone(raw);
   for(const m of g.party)equipRecommended(data,g,m,mode==='target'?{targetStar:target}:{});
   assertExpeditionWeight(data,g);
   // Check UID conservation: no gear created or lost by recommendation.
   const ids=x=>[...x.storage.gear,...x.party.flatMap(m=>Object.values(m.equip).filter(Boolean))].map(a=>a.uid).sort();
   assert.deepEqual(ids(g),ids(raw));
   const members=g.party.map(m=>{
     const s=slot=>data.equipment.get(m.equip[slot]?.id)?.star??1;
     const preview=equipmentAttackPreview(data,m,computeStats(data,m)),coef=weaponStarFactor(target,s('weapon'));
     return {job:m.job,weapon:s('weapon'),body:s('body'),head:s('head'),arm:s('arm'),attackCoef:coef,armorCoef:armorStarFactor(target,s('body'),s('head'),s('arm')),attackPreview:preview.normal+preview.subNormal,healPreview:preview.heal,uids:Object.fromEntries(Object.entries(m.equip).map(([k,v])=>[k,v?.uid??null]))};
   });
   variants.push({mode,members});
  }
  out.push({file,lv,band,target,variants});
 }
}
console.log(JSON.stringify(out,null,2));
