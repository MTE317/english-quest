// Layer candidate knobs and observations on STEP8's native paid campaign, in
// verification-only temporary runner files. Do not change published inputs.
import assert from 'node:assert/strict';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {variants} from './stone-model.mjs';
const [variant,profile='standard',start='1',count='1',cap='300',rate='80']=process.argv.slice(2);
assert(Object.hasOwn(variants,variant));
const dir=new URL('./',import.meta.url), id=randomUUID();
const step8=new URL('../difficulty-step8/run.mjs',dir);
const step7=new URL('../difficulty-step7/campaign-run.mjs',dir);
const local8=new URL('.step12-'+id+'.mjs',step8),local7=new URL('.step12-'+id+'.mjs',step7);
function replace(text,before,after){
  assert.equal(text.split(before).length,2,'review campaign seam: '+before);
  return text.replace(before,after);
}
const hooks=[
 ["const qa7=step7Policy(baseData,null,", "const qa7=step7Policy(withStones(baseData,process.env.EQ12_ARM),null,"],
 ["data=qa7.data;", "data=qa7.data; const stone12=enhancementAudit(data,process.env.EQ12_ARM,opts.profile,seed);"],
 ["track('sellGear',()=>sellGear(data,g,item.uid))", "track('sellGear',()=>stone12.dispose('sellGear',g,item,()=>sellGear(data,g,item.uid)))"],
 ["track('dismantle',()=>dismantle(data,g,item))", "track('dismantle',()=>stone12.dispose('dismantle',g,item,()=>dismantle(data,g,item)))"],
 ["const q=enhanceQuote(enhanceData,g,item);", "const q=enhanceQuote(data,g,item); stone12.quote(q,item,g,q?.stone?availableStones(g,q.stone):0,budget8.floor,budget8.workshop&&item.enh<(target>=2?5:3)&&wanted>=1);"],
 ["track('enhance',()=>enhance(enhanceData,g,item,workshopRng))", "track('enhance',()=>stone12.enhance(g,item,()=>enhance(data,g,item,workshopRng)))"],
 ["ledger.battle(context,b,res,before,s.game,bounty);", "ledger.battle(context,b,res,before,s.game,bounty); stone12.battle(star,res);"],
 ["nat6.entry(a,node,s.game,r,b);", "nat6.entry(a,node,s.game,r,b); stone12.entry(star,{battle:a.battles+1,trip:a.trips,site:node.id},s.game);"],
 ["ledger.settle(context,beforeBank,s.game,item?'feather':'return',bag.gear.length);","ledger.settle(context,beforeBank,s.game,item?'feather':'return',bag.gear.length); stone12.bank(bag.gear);"],
 ["a.step7=qa7.ledger;", "a.step12=stone12.finish(); a.step7=qa7.ledger;"],
];
let eight=replace(await readFile(step8,'utf8'),"'../difficulty-step7/campaign-run.mjs'",JSON.stringify('../difficulty-step7/'+local7.pathname.split('/').at(-1)));
let seven=await readFile(step7,'utf8');
// Run after the baseline hooks so each verification seam stays unique.
const injected=" ..."+JSON.stringify(hooks)+".map(([a,b])=>\"edit(\"+JSON.stringify(a)+\",\"+JSON.stringify(b)+\");\"),\n";
seven=replace(seven,' anchor\n].join',injected+' anchor\n].join');
seven=replace(seven,'import { createAcceptance }', 'import { withStones,enhancementAudit } from \'../difficulty-step12/stone-model.mjs\';\\nimport { createAcceptance }');
try {
  await writeFile(local8,eight,{flag:'wx'});
  await writeFile(local7,seven,{flag:'wx'});
  const child=spawn(process.execPath,[fileURLToPath(local8),profile,start,count,cap,rate],
    {stdio:'inherit',env:{...process.env,EQ12_ARM:variant}});
  const status=await new Promise((resolve,reject)=>{child.once('close',resolve);child.once('error',reject);});
  assert.equal(status,0,'STEP12 campaign failed');
} finally {for(const f of [local7,local8])await unlink(f).catch(e=>{if(e.code!=='ENOENT')throw e;});}
