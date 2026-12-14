// Alter only an evaluator's automatic post-wipe detour. Never invoked by game.
import assert from 'node:assert/strict';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const [variant,profile,start,count='1',cap='300']=process.argv.slice(2);
assert(['control','ready-direct'].includes(variant)&&['beginner','standard','expert'].includes(profile));
assert([start,count,cap].every(v=>/^[1-9]\d*$/.test(v)));
const dir=new URL('./',import.meta.url), id=randomUUID();
const step8=new URL('../difficulty-step8/run.mjs',dir), step7=new URL('../difficulty-step7/campaign-run.mjs',dir);
const local8=new URL('.step15-'+id+'.mjs',step8), local7=new URL('.step15-'+id+'.mjs',step7);
const replace=(text,before,after)=>{
 assert.equal(text.split(before).length,2,'campaign seam changed: '+before);
 return text.replace(before,after);
};
const hooks=[
 ['data=qa7.data;','data=qa7.data; const step15Decisions=[];'],
 ['  if(restocks>0){currentGoal=restockSite(g,lastFail);restocks--;}',
 `  if(restocks>0){
    const ready=currentGoal==='map5_sector_zero'&&lastFail==='map5_sector_zero'
      &&g.gold>=data.worldRoutes.expeditionFee&&(g.items.potion??0)>0&&(g.items.ether??0)>0;
    const direct=process.env.EQ15_RETRY_VARIANT==='ready-direct'&&ready;
    if(currentGoal==='map5_sector_zero')step15Decisions.push({battle:a.battles,trip:a.trips,skipped:direct,
        ready,planned:restocks,site:lastFail,banked:g.gold,potion:g.items.potion??0,ether:g.items.ether??0});
    if(direct)restocks=0;else{currentGoal=restockSite(g,lastFail);restocks--;}
  }`],
 ['a.step7=qa7.ledger;', 'a.step15={variant:process.env.EQ15_RETRY_VARIANT,decisions:step15Decisions}; a.step7=qa7.ledger;'],
];
const eight=replace(await readFile(step8,'utf8'),"'../difficulty-step7/campaign-run.mjs'",JSON.stringify('../difficulty-step7/'+local7.pathname.split('/').at(-1)));
const insert=" ..."+JSON.stringify(hooks)+".map(([a,b])=>\"edit(\"+JSON.stringify(a)+\",\"+JSON.stringify(b)+\");\"),\n";
const seven=replace(await readFile(step7,'utf8'),' anchor\n].join',insert+' anchor\n].join');
try{
 await writeFile(local8,eight,{flag:'wx'}); await writeFile(local7,seven,{flag:'wx'});
 const child=spawn(process.execPath,[fileURLToPath(local8),profile,start,count,cap,'80'],
  {env:{...process.env,EQ15_RETRY_VARIANT:variant},stdio:'inherit'});
 const code=await new Promise((resolve,reject)=>{child.once('close',resolve);child.once('error',reject);});
 assert.equal(code,0,'STEP15 natural campaign failed');
}finally{for(const f of [local7,local8])await unlink(f).catch(e=>{if(e.code!=='ENOENT')throw e;});}
