// Convert reviewed design data to small runtime-only tuples. Do not overwrite legacy masters.
import { readFileSync, writeFileSync } from 'node:fs';
const root=new URL('../',import.meta.url);
const read=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'));
const oldPath='docs/design/individual-equipment-20261206/results/';
const affixPath='docs/design/enchant-essence-20261206/';
const source=read(oldPath+'equipment.json');
const ids=new Set(source.map(x=>x.id));
const data={
  schema:1, source:'#289 weapons/shields, #288 other slots',
  columns:['id','name','slot','kind','star','hands','class','status','newDrop','recipeId','addedElement','fixedEffects','uniquePool','description','itemLevel','weaponBase'],
  equipment:source.map(r=>[r.id,r.name,r.slot,r.kind,r.star,r.hands,r.class,r.status,Boolean(r.newDrop),r.recipeId??null,r.addedElement??null,
    r.fixedEffects??{},r.uniquePool??{},r.description??'',r.itemLevel??r.star,
    ...(r.weaponBase != null ? [r.weaponBase] : [])]),
  recipes:read(oldPath+'recipes.json').map(r=>[r.id,r.equipmentId,r.workshopLevel,r.gold,r.status,r.materials.map(m=>[m.id,m.count])]),
  drops:read(oldPath+'unique-drops.json').map(r=>[r.monsterId,r.totalProbability,r.candidates.map(c=>[c.equipmentId,c.weight])]),
  tables:read(oldPath+'dungeon-tables.json').map(r=>[r.id,r.table]),
  // #289 keeps these non-weapon slots. Old broad ELEM_RES without a target never
  // had a runtime handler: mark these particular archived items unavailable for
  // V2 reforge until the reviewed candidate is migrated. Do not reinterpret old rolls.
  otherSlots:read(affixPath+'unique-pools.json').filter(r=>!ids.has(r.id)).map(r=>[
    r.id,r.fixed,Object.fromEntries(Object.entries(r.proposedUniquePool).map(([id,v])=>[id,[v.min,v.max]])),
  ]),
};
const lines=Object.entries(data).map(([key,value])=>Array.isArray(value)&&Array.isArray(value[0])
  ? '  '+JSON.stringify(key)+': [\n'+value.map(row=>'    '+JSON.stringify(row)).join(',\n')+'\n  ]'
  : '  '+JSON.stringify(key)+': '+JSON.stringify(value));
writeFileSync(new URL('data/individual_equipment_v2.json',root),'{\n'+lines.join(',\n')+'\n}\n');
