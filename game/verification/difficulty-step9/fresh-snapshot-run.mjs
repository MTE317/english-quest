import assert from 'node:assert/strict';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
// Capture ordinary STEP8 campaign saves without changing any actual decisions,
// costs, rules, RNG draws, items or rewards. All seams must match exactly.
const step8=new URL('../difficulty-step8/run.mjs',import.meta.url);
const temp=new URL('.step9-gear-'+randomUUID()+'.mjs',step8);
let src=await readFile(step8,'utf8');
const seam='try {\n await writeFile(temporary,text';
assert.equal(src.split(seam).length,2);
const hooks=[
 ['  ledger.transaction(at(),kind,observation,s.game);','  ledger.transaction(at(),kind,observation,s.game); gear9.transaction(kind,observation,s.game);'],
 ['   ledger.battle(context,b,res,before,s.game,bounty);','   ledger.battle(context,b,res,before,s.game,bounty); gear9.battle(star,before,s.game,b.result);'],
];
const subst=[
 ["import { createAcceptance } from '../difficulty-step6-acceptance/natural-observe.mjs';\\n",
  "import { createAcceptance } from '../difficulty-step6-acceptance/natural-observe.mjs';\\nimport { createSnapshotCollector } from '../difficulty-step5/snapshot-catalog.mjs';\\n"],
 ['const nat6=createAcceptance(data,s.game);','const nat6=createAcceptance(data,s.game); const gear9=createSnapshotCollector(data,s.game,opts.profile,seed,{EQ5_POLICY:\x27main\x27,EQ5_COMPOSITION:\x27balanced\x27,EQ_CAMPAIGN_COMMIT:process.env.EQ_CAMPAIGN_COMMIT});'],
 ['nat6.entry(a,node,s.game,r,b);','nat6.entry(a,node,s.game,r,b); gear9.arrive(star,node.id,s.game,r,a);'],
 ['wallet8[ledger.star]=s.game.gold; return true;','wallet8[ledger.star]=s.game.gold; gear9.town(s.game,a,ledger.site); return true;'],
 ['a.step7=qa7.ledger; a.step8=','a.step9Snapshots=gear9.finish(); a.step7=qa7.ledger; a.step8='],
];
src=src.replace(seam,[
 ...subst.map(([a,b])=>'single('+JSON.stringify(a)+','+JSON.stringify(b)+');'),
 'single("const hooks=[\\n","const hooks=[\\n"+'+JSON.stringify(hooks.map(x=>JSON.stringify(x)+',').join('\n'))+');',
 seam
].join('\n'));
try{
 await writeFile(temp,src,{flag:'wx'});
 const c=spawn(process.execPath,[fileURLToPath(temp),...process.argv.slice(2)],{stdio:'inherit'});
 const code=await new Promise((resolve,reject)=>{c.once('close',resolve);c.once('error',reject);});
 assert.equal(code,0,'native economy snapshot failed');
}finally{await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
