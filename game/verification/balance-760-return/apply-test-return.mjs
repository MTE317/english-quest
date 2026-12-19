import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const [arm,expected]=process.argv.slice(2);
assert(['return-only','return-and-gate'].includes(arm));
assert.match(expected,/^[a-f0-9]{40}$/);
assert.equal(process.env.EQ_DISPOSABLE_RETURN_CHECKOUT,'1');
assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),expected);
assert.equal(execFileSync('git',['diff','--name-only'],{encoding:'utf8'}).trim(),'');
function replace(file,from,to){
  const text=readFileSync(file,'utf8');
  assert.equal(text.split(from).length,2,'unexpected seam in '+file);
  writeFileSync(file,text.replace(from,to));
}
replace('game/verification/growth-step2/gear-flow.mjs',
  '    const useful=run.backpack.gear.filter(target).find(item=>gearAssessment(data,game,item,{details:false}).some(x=>x.useful));',
  `    // Allow a tradeoff: bank compatible future upgrades once rather than automatically consume one on drop.
    if (when.floor < 4) return null;
    const planned={...data,balance:{...data.balance,equipment_level_requirements:false}};
    const useful=run.backpack.gear.filter(target).find(item=>gearAssessment(planned,game,item,{details:false}).some(x=>x.useful));`);
if(arm==='return-and-gate'){
  replace('game/js/character.js',
    '  return data?.balance?.equipment_level_requirements === false ? 1 : Math.max(1, (def.star - 1) * 10);',
    '  return data?.balance?.equipment_level_requirements === false ? 1 : ([1,8,12,18,25,35,45][def.star - 1] ?? Math.max(1, (def.star - 1) * 10));');
}
