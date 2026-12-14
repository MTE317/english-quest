// Compare pinned baseline and checked-out published scope using the catalog generator.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {alchemyCatalog} from '../../js/alchemy-v2.js';
const [out,candidatePath,baseline='5a29b9e56aba2bdc7a7e71df07c697efa01f74f2']=process.argv.slice(2);
assert(out&&candidatePath&&/^[a-f0-9]{40}$/.test(baseline),'usage: catalog-diff.mjs OUT.csv CANDIDATE.json [BASE SHA]');
const payload=execFileSync('git',['show',baseline+':game/js/alchemy-v2.js']);
const {alchemyCatalog:previous}=await import('data:text/javascript;base64,'+payload.toString('base64'));
const candidates=JSON.parse(readFileSync(candidatePath,'utf8'));
assert.equal(Object.keys(candidates).length,168);
const changed=[];
const cells=(r)=>[r.id,r.name,r.alchemyV2.star,r.effect,r.target,r.alchemyV2.key,r.value,r.valueText,r.turns,r.battles,r.description,r.alchemyV2.slot];
const past=previous(7),future=alchemyCatalog(7);
assert.deepEqual(past.recipes,future.recipes,'recipe changes outside performance scope');
assert.deepEqual(past.items.map(it=>it.id),future.items.map(it=>it.id));
const extra=alchemyCatalog(10).items.filter(it=>it.alchemyV2.star>7), oldExtra=previous(10).items.filter(it=>it.alchemyV2.star>7);
for(let j=0;j<extra.length;j++){
 const {description,...a}=extra[j],{description:d,...b}=oldExtra[j];
 assert.deepEqual(a,b);
 if(a.effect!=='alchemy_attack')assert.equal(description,d);
}
assert.equal(past.items.length,456);
const headings=['itemId','itemName','star','effect','scope','key','valueBefore','valueTextBefore','turns','battles','descriptionBefore','slot',
'gold','materials','quantity','valueAfter','valueTextAfter','descriptionAfter','powerChanged'];
const esc=v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"';
const rows=past.items.map((old,i)=>{
 const it=future.items[i],r=future.recipes[i];
 assert.equal(r.result,it.id);
 if(old.effect==='alchemy_attack'){
  const {description,value,...meta}=it;
  const {description:d,value:v,...metaBefore}=old;
  assert.deepEqual(meta,metaBefore);
  assert.equal(it.value,candidates[it.id],it.id);
 }else assert.deepEqual(it,old,'non-attack effect changed '+it.id);
 if(it.value!==old.value)changed.push(it.id);
 return [...cells(old),r.gold,r.materials,r.qty,it.value,it.valueText,it.description,it.value!==old.value];
});
writeFileSync(out,[headings.join(','),...rows.map(row=>row.map(esc).join(','))].join('\n')+'\n');
console.log({rows:rows.length, changed:changed.length});
