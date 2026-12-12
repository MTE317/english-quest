import {readFileSync} from 'node:fs';
import {parseCsv} from '../game/js/csv.js';
const source=readFileSync(new URL('../docs/design/equipment-redesign-20261212/star1-equipment.csv',import.meta.url),'utf8');
const rows=parseCsv(source).rows.map(row=>{
  const fixed=Object.fromEntries(row.fixed_effects.split(';').filter(Boolean).map(term=>{
    const [,key,value]=/^(.+?)([+-]\d+(?:\.\d+)?)$/.exec(term);
    return [key,+value];
  }));
  const weapon=row.slot==='weapon';
  const [def,res,hp,mp]=row.weapon_power_or_DEF_RES_HP_MP.split('/').map(Number);
  return [row.id,row.slot,row.category,+row.new_weight,weapon?+row.hands:null,
    weapon?{weapon:def,...(row.spell_support?(row.spell_support.startsWith('鎌術')?{scytheSpell:+row.spell_support.slice(2)}:{spell:+row.spell_support}):{})}:{def,res,hp,mp}, fixed,row.added_element||null];
});
if(rows.length!==88||new Set(rows.map(r=>r[0])).size!==88)throw Error('★1 catalog must contain 88 unique rows');
console.log('{"version":1,"enabled":false,"items":[\n'+rows.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n]}');
