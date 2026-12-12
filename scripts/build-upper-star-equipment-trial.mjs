import {fileURLToPath} from 'node:url';
import {readGearMaster} from '../game/verification/combat-stage7/gear-master.mjs';
const star=Number(process.argv[2]);
if(!Number.isInteger(star)||star<2||star>7)throw Error('Specify one ★2 through ★7 cohort');
const slots=new Set(['weapon','head','body','arm','shield']);
const rows=readGearMaster(fileURLToPath(new URL('../',import.meta.url))).equipment.filter(r=>r.star===star&&slots.has(r.slot));
if(rows.length!==[107,101,91,88,75,68][star-2])throw Error('Candidate cohort has changed: '+star);
const items=rows.map(r=>[r.id,r.slot,r.category,r.weight,r.hands,r.slot==='weapon'?{weapon:r.base.weaponPower,
  ...(r.spellSupport==null?{}:{spell:r.spellSupport}),...(r.scytheSupport==null?{}:{scytheSpell:r.scytheSupport})}
  :Object.fromEntries(Object.entries(r.base).map(([k,v])=>[k.toLowerCase(),v])),
  Object.fromEntries(r.fixedEffects.map(e=>[e.id,e.amount])),r.addedElement]);
console.log('{"version":1,"enabled":false,"star":'+star+',"items":[\n'+items.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n]}');
