import {fileURLToPath} from 'node:url';
import {readGearMaster} from '../game/verification/combat-stage7/gear-master.mjs';
const rows=readGearMaster(fileURLToPath(new URL('../',import.meta.url))).equipment.filter(r=>['cloak','accessory'].includes(r.slot));
if(rows.length!==140)throw Error('Cloak/accessory design has changed');
const items=rows.map(r=>[r.id,r.star,r.slot,r.name,r.weight,Object.fromEntries(Object.entries(r.base).map(([k,v])=>[k.toLowerCase(),v])),
  Object.fromEntries(r.fixedEffects.map(e=>[e.id,e.amount]))]);
console.log('{"version":1,"enabled":false,"items":[\n'+items.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n]}');
