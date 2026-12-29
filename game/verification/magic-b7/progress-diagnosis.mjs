// Developer aggregate from a retained actual simulation checkpoint, not user save.
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {worldEntries} from '../../js/world-journey.js';
import {magicStoneCatalog as cat} from '../../js/magic-stone-catalog.js';
import {magicStoneContext} from '../../js/magic-stone-town.js';
import {quoteMagicStoneCraft} from '../../js/magic-stone-transactions.js';
import {gearDef,equipmentRequiredLevel} from '../../js/character.js';
const d=await loadLiveData({fixedEquipmentPublicRelease:true}),c=JSON.parse(readFileSync(process.argv[2],'utf8')),g=c.game;
const seen=new Set(g.worldJourney.seen),counts={},entryCounts={};
for(const n of d.worldRoutes.nodes.filter(n=>!n.pending)){
 const q=counts[n.rank]??={seen:0,clear:0,mainSeen:0,mainClear:0};
 if(seen.has(n.key)){q.seen++;if(d.worldDiscovery.kindByKey[n.key]==='main')q.mainSeen++;}
 if(g.cleared[n.id]>0){q.clear++;if(d.worldDiscovery.kindByKey[n.key]==='main')q.mainClear++;}
}
for(const id of g.worldJourney.stones)for(const n of worldEntries(d,g,id))entryCounts[n.rank]=(entryCounts[n.rank]??0)+1;
const gear=g.party.map(m=>({lv:m.lv,job:m.job,eq:Object.fromEntries(Object.entries(m.equip).filter(([,x])=>x).map(([slot,x])=>[slot,gearDef(d,x).star]))}));
const stockLocked=g.storage.gear.filter(x=>equipmentRequiredLevel(gearDef(d,x),d)>Math.max(...g.party.map(m=>m.lv))).length;
const ctx=magicStoneContext(d,g),affordability=Object.fromEntries(['low','mid','high'].map(k=>[k,{n:0,affordable:0,uniqueGap:0,coreGap:0,imprintGap:0,catalystGap:0,goldGap:0}]));
for(const item of cat.listItems()){
 const v=affordability[item.rank];v.n++;
 const p=ctx.recipes.get(item.itemId),qs=p.options.map((_,i)=>quoteMagicStoneCraft(g,ctx,{itemId:item.itemId,recipeIndex:i,qty:1}));
 if(qs.some(q=>q.affordable))v.affordable++;
 for(const k of ['unique','core','imprint','catalyst'])if(qs.every(q=>q.materials.some(m=>m.id.startsWith('ms_'+k+'_')&&m.missing>0)))v[k+'Gap']++;
 if(qs.every(q=>g.gold<q.gold))v.goldGap++;
}
console.log(JSON.stringify({affordability,core:Object.fromEntries(Object.entries(g.storage.materials).filter(([k])=>k.startsWith('ms_core_'))),trip:c.trip,lvs:g.party.map(m=>m.lv),counts,entryCounts,gear,stockN:g.storage.gear.length,stockLocked,money:g.gold,magic:g.magicStoneV1.instances.length,totals:c.totals}));
