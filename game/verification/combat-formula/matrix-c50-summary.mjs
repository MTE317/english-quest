// Aggregate the raw --policy=active-fixed matrix CSV. Accept one file or parallel shards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../js/csv.js';

const paths=process.argv.slice(2);
assert(paths.length,'Usage: matrix-c50-summary.mjs matrix.csv [shard.csv ...]');
const modes=['legacy','A','B','C','C50'];
const rows=paths.flatMap(path=>parseCsv(readFileSync(path,'utf8')).rows);
const tests=new Map();
const dims={star:7,stage:3,enhancement:5,kind:2};
assert.equal(rows.length,Object.values(dims).reduce((n,m)=>n*m,modes.length),'Incomplete matrix');
for(const row of rows){
  assert.equal(row.policy,'active-fixed');
  assert(modes.includes(row.mode),`Unknown mode: ${row.mode}`);
  assert(['entry','middle','boss'].includes(row.stage));
  assert(['0','3','5','7','10'].includes(row.enhancement));
  assert(['normal','boss'].includes(row.kind));
  assert.match(row.star,/^[1-7]$/);
  assert.equal(row.inputKey,[row.star,row.stage,row.enhancement,row.kind].join('/'));
  assert.match(row.outcomes,/^[WLT]+$/);
  assert.equal(Number(row.n),row.outcomes.length);
  assert.equal(Number(row.wins),[...row.outcomes].filter(x=>x==='W').length);
  const key=row.inputKey+':'+row.mode;
  assert(!tests.has(key),'Repeated cell: '+key);
  tests.set(key,row);
}
const round=v=>Number(v.toFixed(3));
const sum=(group,key)=>group.reduce((tot,r)=>tot+Number(r[key]),0);
const columns=['star','kind','mode','trials','wins','pairs_up_vs_legacy','pairs_down_vs_legacy','rounds','questions',
  'mp_spent','remaining_mp','taken','cells_with_fixed','fixed_commands','fixed_positive_hits','fixed_damage_per_command'];
console.log(columns.join(','));
for(let star=1;star<=7;star++) for(const kind of ['normal','boss']) for(const mode of modes){
  const cells=rows.filter(r=>Number(r.star)===star&&r.kind===kind&&r.mode===mode);
  assert.equal(cells.length,15);
  const matches=cells.flatMap(r=>{
    const original=tests.get(r.inputKey+':legacy');
    assert.equal(r.n,original.n,'Unmatched mode counts');
    return [...r.outcomes].map((out,i)=>[out,original.outcomes[i]]);
  });
  const trials=sum(cells,'n');
  const avg=key=>round(cells.reduce((s,r)=>s+Number(r[key])*Number(r.n),0)/trials);
  const fixed=sum(cells,'fixedSkillCommands');
  console.log([star,kind,mode,trials,sum(cells,'wins'),matches.filter(([a,b])=>a==='W'&&b!=='W').length,
    matches.filter(([a,b])=>a!=='W'&&b==='W').length,avg('rounds'),avg('questions'),avg('mpSpent'),
    avg('remainingMp'),avg('taken'),cells.filter(r=>Number(r.fixedSkillCommands)>0).length,fixed,
    sum(cells,'fixedSkillHits'),fixed?round(sum(cells,'fixedSkillDamage')/fixed):''].join(','));
}
