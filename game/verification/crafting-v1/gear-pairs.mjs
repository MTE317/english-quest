// Independent controlled equipment replacement verification.
// Artificial legal kit, not earned progression or target damage simulation.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {makeFixedEquipmentGear} from '../../js/fixed-equipment.js?v=fixed-equipment-v1';
import {canEquip,equipFromStorage,computeStats,equipmentAttackPreview,SLOTS} from '../../js/character.js?v=collection-xp-d-1';
const data=await loadLiveData({fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true,craftingNoQualityV1:true});
const catalog=data.fixedEquipmentCatalog,models=catalog.models.filter(m=>!m.bossUnique);
assert.equal(models.length,1457);
const template=createNewGame(data,defaultPartySpecs(data));
const lowerBySeries=new Map();
for(const model of models){
 const key=[model.series,model.slot,model.subtype].join(':');
 if(!lowerBySeries.has(key))lowerBySeries.set(key,[]);
 lowerBySeries.get(key).push(model);
}
const oneHand=models.filter(m=>m.category==='weapon'&&m.star===1&&m.fixed.hands===1).sort((a,b)=>a.fixed.weight-b.fixed.weight||a.id.localeCompare(b.id))[0];
assert.ok(oneHand);
const pairs=[];
for(const high of models){
 const same=lowerBySeries.get([high.series,high.slot,high.subtype].join(':'));
 const low=same.filter(m=>m.star<high.star).sort((a,b)=>b.star-a.star||a.id.localeCompare(b.id))[0];
 if(!low)continue;
 const slot=high.slot==='shield'?'offhand':high.slot==='accessory'?'accessory1':high.slot;
 assert.ok(SLOTS.includes(slot),high.slot);
 const order=template.party.map((m,i)=>({i,matched:data.jobsById.get(m.job)?.startWeapon===high.subtype})).sort((a,b)=>Number(b.matched)-Number(a.matched)||a.i-b.i);
 let result;
 for(const {i} of order){
   const g=structuredClone(template),m=g.party[i];
   m.lv=Math.max(1,Math.min(120,high.star*10),high.requiredLevel??1);
   m.equip=Object.fromEntries(SLOTS.map(s=>[s,null]));
   if(slot==='offhand'){
     const shieldMain=makeFixedEquipmentGear(catalog,g,oneHand.id);g.storage.gear.push(shieldMain);
     if(!canEquip(data,m,'weapon',shieldMain).ok)continue;
     equipFromStorage(data,g,m,'weapon',shieldMain.uid);
   }
   const old=makeFixedEquipmentGear(catalog,g,low.id),next=makeFixedEquipmentGear(catalog,g,high.id);
   g.storage.gear.push(old,next);
   if(!canEquip(data,m,slot,old).ok)continue;
   equipFromStorage(data,g,m,slot,old.uid);
   const a=computeStats(data,m),pa=equipmentAttackPreview(data,m,a);
   if(!canEquip(data,m,slot,next).ok)continue;
   equipFromStorage(data,g,m,slot,next.uid);
   const b=computeStats(data,m),pb=equipmentAttackPreview(data,m,b);
   const stats=Object.fromEntries(['hp','mp','str','dex','mag','mnd','def','res','spd','luk'].map(k=>[k,b[k]-a[k]]));
   assert.ok(Object.values(stats).every(Number.isFinite));
   result={low:low.id,high:high.id,category:high.category,star:high.star,gap:high.star-low.star,slot,job:m.job,lv:m.lv,weight:high.fixed.weight-low.fixed.weight,stats,normalBefore:pa.normal??null,normalAfter:pb.normal??null,normalPct:pa.normal>0?100*(pb.normal/pa.normal-1):null};
   break;
 }
 pairs.push(result??{low:low.id,high:high.id,category:high.category,star:high.star,gap:high.star-low.star,blocked:true});
}
const stats=a=>{const v=a.filter(Number.isFinite).sort((x,y)=>x-y),n=v.length;if(!n)return{n:0};return {n,mean:v.reduce((s,x)=>s+x,0)/n,median:(v[Math.floor((n-1)/2)]+v[Math.floor(n/2)])/2,p90:v[Math.ceil(n*.9)-1],min:v[0],max:v[n-1]};};
const valid=pairs.filter(r=>!r.blocked);
const adjacentWeapons=valid.filter(r=>r.category==='weapon'&&r.gap===1),adjacentArmor=valid.filter(r=>['armor','shield'].includes(r.category)&&r.gap===1);
const summary={models:models.length,pairs:pairs.length,legal:valid.length,blocked:pairs.length-valid.length,gaps:Object.fromEntries([1,2,3].map(n=>[n,pairs.filter(r=>r.gap===n).length])),weightUnchanged:valid.filter(r=>r.weight===0).length,adjacentWeaponNormalPreviewPct:stats(adjacentWeapons.map(r=>r.normalPct)),adjacentArmorDef:stats(adjacentArmor.map(r=>r.stats.def)),adjacentArmorRes:stats(adjacentArmor.map(r=>r.stats.res)),perStar:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{n:valid.filter(r=>r.star===i+1).length,normalPct:stats(valid.filter(r=>r.star===i+1&&r.category==='weapon').map(r=>r.normalPct)),def:stats(valid.filter(r=>r.star===i+1&&['armor','shield'].includes(r.category)).map(r=>r.stats.def)),res:stats(valid.filter(r=>r.star===i+1&&['armor','shield'].includes(r.category)).map(r=>r.stats.res))}]))};
const dest=process.argv[2]??'/tmp/crafting-gear-pairs';
fs.mkdirSync(dest,{recursive:true});
fs.writeFileSync(dest+'/rows.jsonl',pairs.map(r=>JSON.stringify(r)).join('\n')+'\n');
fs.writeFileSync(dest+'/summary.json',JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify(summary));
