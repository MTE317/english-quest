// Instrument the checked-in STEP4 native campaign without editing game logic.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const [profile='standard',start='1',count='1',limit='300',composition='balanced',policy='main',site] = process.argv.slice(2);
assert(['standard','expert','beginner'].includes(profile));
assert([start,count,limit].every(n=>/^[1-9]\d*$/.test(n)));
assert(['balanced','physical','magic','defense','control'].includes(composition));
assert(['main','diary','multi','optional'].includes(policy));
assert.equal(Boolean(site),policy==='optional');
const source=new URL('../economy-step4/run.mjs',import.meta.url);
const temp=new URL('.step5-snapshot-'+randomUUID()+'.mjs',source);
let body=await readFile(source,'utf8');
const anchor='try {\n  await writeFile(battleTemporary,battleBody';
assert.equal(body.split(anchor).length,2,'STEP4 campaign-compilation seam changed; review before replay');
const hooks=[
 [" s.startNew(createNewGame(data,defaultPartySpecs(data)));", 
  " s.startNew(createNewGame(data,compositionSpecs(data,process.env.EQ5_COMPOSITION)));"],
 [" const ledger=createEconomy(data,s.game,econArm);", 
  " const ledger=createEconomy(data,s.game,econArm); const snap5=createSnapshotCollector(data,s.game,opts.profile,seed,process.env);"],
 ["  ledger.transaction(at(),kind,observation,s.game);",
  "  ledger.transaction(at(),kind,observation,s.game); snap5.transaction(kind,observation,s.game);"],
 ["  gearFlow?.equipped(s.game,{battle:a.battles,trip:a.trips,at:'town'});\n  return true;",
  "  gearFlow?.equipped(s.game,{battle:a.battles,trip:a.trips,at:'town'});\n  snap5.prepare(s.game,track,workshopRng); snap5.town(s.game,a,ledger.site); return true;"],
 ["   ledger.arrive({battle:a.battles+1,trip:a.trips,site:node.id,star},s.game,r);", 
  "   ledger.arrive({battle:a.battles+1,trip:a.trips,site:node.id,star},s.game,r); snap5.arrive(star,node.id,s.game,r,a);"],
 ["   ledger.battle(context,b,res,before,s.game,bounty);",
  "   ledger.battle(context,b,res,before,s.game,bounty); snap5.battle(star,before,s.game,b.result);"],
 ["  if(restocks>0){currentGoal=restockSite(g,lastFail);restocks--;}",
  "  if(restocks>0){currentGoal=restockSite(g,lastFail);restocks--;} currentGoal=snap5.trainingSite(g,currentGoal,plan,firstSuccessfulGrass);"],
 [" a.economyStep4=ledger.finish(at(),s.game,s.run);",
  " a.economyStep4=ledger.finish(at(),s.game,s.run); a.step5Snapshots=snap5.finish(); a.step5Coverage=snap5.coverage();"],
];
body=body.replace(anchor,[
 "body=\"import { createSnapshotCollector, compositionSpecs } from '../difficulty-step5/snapshot-catalog.mjs';\\n\"+body;",
 ...hooks.map(([a,b])=>"edit("+JSON.stringify(a)+","+JSON.stringify(b)+");"),
 anchor
].join('\n'));
try {
 await writeFile(temp,body,{flag:'wx'});
 const args=[fileURLToPath(temp),'A',profile,start,count,limit,policy,...site?[site]:[]];
 const child=spawn(process.execPath,args,{stdio:'inherit',env:{...process.env,EQ5_COMPOSITION:composition,EQ5_POLICY:policy,EQ5_SEED_START:start}});
 const code=await new Promise((r,j)=>{child.once('error',j);child.once('close',r)});
 assert.equal(code,0,'native STEP5 campaign failed');
} finally { await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;}); }
