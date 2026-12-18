// Current-world verification: append a fresh post-season profile, never
// revalidate historical seasonal roles against their retired classifications.
import assert from 'node:assert/strict';
import { installEncounterStatPreview } from '../../js/encounter-stat-preview.js';

export function withFirepower(input,patch) {
 const old=input.encounterStatPreview;
 assert(old?.revisions?.size&&old.active);
 const revisions=new Map(old.revisions), active={...old.active}, changes=[];
 for(const [starText,rows] of Object.entries(patch)){
  const star=Number(starText);
  const current=old.revisions.get(star+':'+old.active[star]);
  assert(current?.size);
  const profiles=Object.fromEntries(current);
  const revision=Math.max(...[...revisions.keys()].filter(key=>key.startsWith(star+':')).map(key=>Number(key.split(':')[1])))+1;
  for(const [id,fields] of Object.entries(rows)){
   const before=profiles[id];
   assert(before,id+' not present in live profiles');
   assert(Object.keys(fields).length&&Object.entries(fields).every(([key,value])=>['str','mag'].includes(key)&&Number.isSafeInteger(value)&&value>0));
   const after={...before,...fields};
   assert(Object.keys(fields).some(key=>before[key]!==after[key]),id+' no-op');
   profiles[id]=after;
   changes.push({star,id,revision,before,after});
  }
  assert(Object.keys(rows).length);
  const checked=installEncounterStatPreview({...input},[{star,revision,profiles,enabled:true}]).encounterStatPreview;
  revisions.set(star+':'+revision,checked.revisions.get(star+':'+revision));active[star]=revision;
 }
 return {data:{...input,encounterStatPreview:{revisions,active:Object.freeze(active)}},changes};
}
