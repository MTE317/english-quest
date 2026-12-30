// Invoke with repo root (pinned harness commit), decompressed fixture JSONL,
// and output path. Synthetic legal candidates only, no player saves.
import fs from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [root,input,output]=process.argv.slice(2);
const load=p=>import(pathToFileURL(resolve(root,p)).href);
const {loadPublicGameData}=await load('game/verification/difficulty-design/live-data.mjs');
const {mintFixedEquipmentBatch}=await load('game/js/fixed-equipment.js');
const {equipRecommended,maxHp,maxMp}=await load('game/js/character.js');
const d=await loadPublicGameData();
const rows=fs.readFileSync(input,'utf8').trim().split('\n').map(JSON.parse);
const g=structuredClone(rows.find(x=>x.mode==='standard').game);
for(const m of g.party){
 const old=structuredClone(m.equip);
 g.storage.gear=mintFixedEquipmentBatch(d.fixedEquipmentCatalog,g,d.fixedEquipmentCatalog.atStar(3).flatMap(x=>Array.from({length:x.category==='accessory'?2:1},()=>({id:x.id,quality:3}))));
 equipRecommended(d,g,m,{targetStar:3});
 console.log(m.job,Object.entries(m.equip).filter(([k,v])=>v).map(([k,v])=>[k,v.id,v.quality,old[k]?.id]));
 m.hp=maxHp(d,m);m.mp=maxMp(d,m);
}
g.storage.gear=[];
fs.writeFileSync(output,JSON.stringify({star:3,mode:'balanced',game:g})+'\n');
