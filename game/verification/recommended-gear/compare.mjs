// Compare two directories of JSONL output from measure.mjs for the same salt.
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';

function load(dir) {
  const rows = new Map();
  for (const name of readdirSync(dir).filter(x=>x.endsWith('.jsonl')).sort()) {
    const lines = readFileSync(join(dir,name),'utf8').trim().split('\n');
    for (const line of lines) {
      const row = JSON.parse(line);
      const key = [row.star, ...row.ids, row.index].join('/');
      assert(!rows.has(key), 'duplicate setup '+key);
      rows.set(key,row);
    }
  }
  assert(rows.size);
  return rows;
}

const before = load(process.argv[2]), after = load(process.argv[3]);
assert.deepEqual(new Set(before.keys()),new Set(after.keys()));
const summary = {}, jobs = new Set();
let availableBefore=0, availableAfter=0, total=0;
for (const [key, a] of before) {
  const b = after.get(key);
  a.ids.forEach(id=>jobs.add(id));
  assert.equal(a.lv,b.lv);
  assert.equal(a.active,b.active);
  assert.equal(a.results.length,b.results.length);
  availableBefore+=a.enabled;
  availableAfter+=b.enabled;
  total+=a.active;
  for (const [i,row] of a.results.entries()) {
    const other=b.results[i];
    assert.deepEqual(row.slice(0,3),other.slice(0,3),key);
    const old=row[3], now=other[3];
    assert([0,1].includes(old) && [0,1].includes(now));
    for (const group of ['all','★'+a.star,row[0],...(process.argv.includes('--detail')?[key]:[])]) {
      const r=summary[group]??={battles:0,before:0,after:0,gained:0,lost:0};
      r.battles++;
      r.before+=old;
      r.after+=now;
      if(old<now) r.gained++;
      if(old>now) r.lost++;
    }
  }
}
console.log({jobs:jobs.size,setups:before.size,availableBefore,availableAfter,total});
console.table(summary);
