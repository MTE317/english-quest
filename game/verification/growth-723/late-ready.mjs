// Audit the saved corpus against the now-public equipment level thresholds.
// Older campaigns did not enforce those thresholds when acquiring equipment.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
const out=process.argv[2];assert(out);
const data=[],counts={},seen=new Set();
for await(const l of createInterface({input:process.stdin})){
 if(!l.trim())continue;
 const p=JSON.parse(l), cell=p.star+'/'+p.stage;
 assert.equal(p.source.campaignCommit,'5d9e6686e81e46422f1600e0311db9cc67b12f36');
 assert(!p.diary&&p.game.party.length===6&&p.members.length===6&&p.source.focus===p.star);
 assert(!seen.has(p.id));seen.add(p.id);
 counts[cell]??={observed:0,eligible:0,rejected:0};
 counts[cell].observed++;
 // Match #730: ★1=1, ★2=9, ★3=19, etc. Mark old states that
 // could not be constructed anew, even when old slots are grandfathered.
 const eligible=p.members.every((m,i)=>Object.entries(m.equip).every(([slot,e])=>{
  assert.equal(e.uid,p.game.party[i].equip[slot].uid,'packed equipment must match native save');
  assert(Number.isSafeInteger(e.star)&&e.star>=1);
  return m.lv>=Math.max(1,(e.star-1)*10-1);
 }));
 counts[cell][eligible?'eligible':'rejected']++;
 if(eligible)data.push(p);
}
assert(data.length&&data.some(p=>p.star===6)&&data.some(p=>p.star===7));
writeFileSync(out,data.map(p=>JSON.stringify(p)).join('\n')+'\n');
console.log(JSON.stringify({counts},null,2));
