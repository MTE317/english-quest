// Compile the reviewed design CSVs into the versioned runtime master.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseCsv } from '../game/js/csv.js';
const root = new URL('../', import.meta.url);
const load = file => parseCsv(readFileSync(new URL('docs/design/monster-drop-redesign-20261208/' + file + '.csv', root), 'utf8')).rows;
const slots = ['common','rare','essence','stone','powder'];
const grades = Object.fromEntries(load('drop-rules').map(row => [row.grade,
  Object.fromEntries(slots.map(slot => [slot, ['chance','min','max'].map(k => Number(row[slot + '_' + k]))]))]));
const monsters = load('monster-drops').map(row =>
  [row.monster_id,row.grade,Number(row.material_star),row.common_id,row.rare_id,row.essence_id]);
const materials = load('materials').map(row => [row.id,row.name,Number(row.rank),row.kind,row.source_monster]);
const stoneWeights = [[100,0,0,0,0],[30,70,0,0,0],[10,20,70,0,0],[5,10,15,70,0],[3,5,8,14,70]];
const stoneColumns = ['I','II','III','IV','V'];
for (const row of load('monster-drops')) {
  const actual = stoneWeights[Math.min(4,Math.floor((Number(row.material_star)-1)/2))];
  if (!stoneColumns.every((s,i) => Number(row['stone_' + s + '_pct']) === actual[i])) throw new Error(row.monster_id + ': stone weights mismatch');
}
const json = JSON.stringify({version:1,grades,stoneWeights,monsters,materials},null,2)
  .replace(/^( {4}\[)\n([\s\S]*?)\n {4}\](,?)$/gm, (_,start,body,comma) => start + body.trim().replace(/,\n\s+/g,',') + ']' + comma);
writeFileSync(new URL('data/monster_material_drops_v2.json', root), json + '\n');
