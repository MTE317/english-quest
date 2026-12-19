import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const [candidate, expected] = process.argv.slice(2);
assert.match(expected,/^[a-f0-9]{40}$/);
const variants = {
  control:[1,10,20,30,40,50,60],
  'middle-only':[1,10,18,25,32,43,60],
  earned:[1,8,12,18,25,35,45]
};
assert(Object.hasOwn(variants,candidate));
assert.equal(process.env.EQ_DISPOSABLE_GATE_CHECKOUT,'1','use an isolated checkout');
assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),expected);
assert.equal(execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim(),'');
const file='game/js/character.js';
const original=readFileSync(file,'utf8');
const seam='  return data?.balance?.equipment_level_requirements === false ? 1 : Math.max(1, (def.star - 1) * 10);';
assert.equal(original.split(seam).length,2);
const changed=original.replace(seam,`  return data?.balance?.equipment_level_requirements === false ? 1 : (${JSON.stringify(variants[candidate])}[def.star - 1] ?? Math.max(1, (def.star - 1) * 10));`);
if(candidate==='control'){
  assert.equal(execFileSync('git',['diff','--name-only'],{encoding:'utf8'}).trim(),'');
  process.exit(0);
}
writeFileSync(file,changed);
assert.equal(execFileSync('git',['diff','--name-only'],{encoding:'utf8'}).trim(),file);
