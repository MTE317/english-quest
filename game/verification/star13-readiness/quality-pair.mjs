// Synthetic paired equipment fixture only; not a save migration or upgrade.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateEquipmentQuality,isFixedEquipmentGear} from '../../js/fixed-equipment.js';
const [quality,...paths]=process.argv.slice(2);const q=validateEquipmentQuality(Number(quality));
assert(paths.length);
for(const path of paths)for(const line of readFileSync(path,'utf8').trim().split('\n').filter(Boolean)){
 const r=JSON.parse(line);for(const member of r.game.party)for(const gear of Object.values(member.equip))if(gear){assert(isFixedEquipmentGear(gear));gear.quality=q;}
 console.log(JSON.stringify(r));
}
