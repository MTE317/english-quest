import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {readFileSync} from 'node:fs';
import {computeStats,maxHp,maxMp} from '../../js/character.js';
const data=await loadLiveData();
for(const path of process.argv.slice(2)){
 const cp=JSON.parse(readFileSync(path)),g=cp.game,agg={};
 for(const member of g.party){
   const s=computeStats(data,member);
   for(const [k,v] of Object.entries(s))if(typeof v==='number')agg[k]=(agg[k]??0)+v;
   agg.HP=(agg.HP??0)+maxHp(data,member);agg.MP=(agg.MP??0)+maxMp(data,member);
 }
 console.log(JSON.stringify({file:path,trip:cp.trip,lv:g.party.map(m=>m.lv),aggregate:agg,gold:g.gold,ap:g.party.reduce((s,m)=>s+m.ap,0),storageGear:g.storage.gear.length,scouts:cp.totals.scouts??0,featherSpend:cp.totals.featherSpend??0}));
}
