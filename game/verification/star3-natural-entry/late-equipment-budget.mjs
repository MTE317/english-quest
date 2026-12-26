// Compare the same expendable stock in independent clones of synthetic snapshots.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { gearDef } from '../../js/character.js';
import { gearRarity } from '../../js/equipment-scaling.js';
import { availableStones } from '../../js/workshop-materials.js';
import { availableStoneStages } from '../legacy-learning/workshop-rewards.js';
import { dismantle, enhance, enhanceQuote } from '../../js/workshop.js';
import { sellGear } from '../../js/town.js';

const data=await loadLiveData();
function expendable(g){
 const standing=new Set();
 const sorted=[...g.storage.gear].sort((a,b)=>gearDef(data,b).star-gearDef(data,a).star||b.enh-a.enh||a.uid-b.uid);
 return sorted.filter(g=>{
  const def=gearDef(data,g), key=def.kind??def.slot;
  // Do not sell the highest-★ spare of each kind or any rare, locked or upgraded piece.
  if(!standing.has(key)){standing.add(key);return false;}
  return def.star>=5&&g.enh===0&&!g.locked&&['common','uncommon'].includes(gearRarity(g));
 });
}
function weaponQuote(g,m){
 const w=m.equip.weapon, q=w&&enhanceQuote(data,g,w);
 return {job:m.job,id:w?.id,enh:w?.enh,star:q?.def.star,required:q?.stone?.count,
  available:q?.stone?availableStones(g,q.stone):null,stoneId:q?.stone?.id,
  price:q?.price,unlocked:q?.unlocked??false};
}
function compare(source,disposal){
 const g=structuredClone(source);
 const pieces=disposal==='none'?[]:expendable(g), initialGold=g.gold;
 for(const gear of pieces)if(disposal==='sell')sellGear(data,g,gear.uid);else dismantle(data,g,gear);
 const goldAfterDisposal=g.gold;
 const quotes=g.party.map(m=>weaponQuote(g,m));
 const materialBlocked=quotes.filter(q=>q.unlocked&&q.available<q.required).length;
 const goldBlocked=quotes.filter(q=>q.unlocked&&g.gold<q.price).length;
 const stones=Object.fromEntries(Object.entries(g.storage.materials).filter(([id])=>id.startsWith('enhancement_stone_')));
 // Rotate by least-refined weapon so a single unit cannot spend all same-tier stones first.
 let upgraded=0,changed;
 do{
  changed=false;
  for(const m of [...g.party].sort((a,b)=>(a.equip.weapon?.enh??0)-(b.equip.weapon?.enh??0))){
   const w=m.equip.weapon, q=weaponQuote(g,m);
   if(!q.unlocked||q.enh>=5||q.available<q.required||q.price>g.gold)continue;
   const quote=enhanceQuote(data,g,w);
   if(!quote.stone?.star)continue; // This comparison is the deterministic published star-stone path.
   enhance(data,g,w,()=>0);
   upgraded++;changed=true;
  }
 } while(changed);
 return {disposal,pieces:pieces.length,raisedGold:goldAfterDisposal-initialGold,spentGold:goldAfterDisposal-g.gold,
  materialBlocked,goldBlocked,stones,quotes,upgraded,plusFive:g.party.filter(m=>m.equip.weapon?.enh>=5).length};
}
const rows=[];
for(const file of process.argv.slice(2)){
 const batch=JSON.parse(readFileSync(file,'utf8'));
 for(const {runs} of Object.values(batch.results))for(const [i,run] of runs.entries()){
  const st=run.bossStates?.find(x=>x.site==='map5_sector_zero'&&x.floor===5);
  if(!st)continue;
  rows.push({seed:batch.seedStart+i,battle:st.battleNumber,rank:st.game.rank,gold:st.game.gold,
   offeredCompositionStones:availableStoneStages(data,st.game).map(x=>x.id),
   conditions:['none','sell','salvage'].map(disposal=>compare(st.game,disposal))});
 }
}
assert(rows.length,'no Orthez snapshots');
console.log(JSON.stringify(rows,null,2));
