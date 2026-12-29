// Developer aggregate from a retained actual simulation checkpoint, not user save.
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {worldEntries} from '../../js/world-journey.js';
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
console.log(JSON.stringify({trip:c.trip,lvs:g.party.map(m=>m.lv),counts,entryCounts,gear,stockN:g.storage.gear.length,stockLocked,money:g.gold,magic:g.magicStoneV1.instances.length,totals:c.totals}));
