// Verification-only modification of the pinned #688 AI. No live game module is changed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import { fileURLToPath } from 'node:url';

const source=new URL('../enemy-concepts-step2/natural-run.mjs',import.meta.url);
const out=new URL('.rev694-guard-'+randomUUID()+'.mjs',source);
const old=fs.readFileSync(source,'utf8');
const marker="const craftStart=";
assert.equal(old.split(marker).length,2,'pinned #688 source seam changed');
const guardHook="  if(profile!=='beginner'&&final&&hp<.25&&battle.enemies.some(e=>e.hp>0&&enemyIntent(data,e,battle.round).warning&&";
const seenGuard=`  if(profile!=='beginner'&&final&&hp<.40&&!battle.allies[battle.turn.i].redesignGuard&&
    battle.enemies.some(e=>e.hp>0&&enemyIntent(data,e,battle.round).warning)){
    metrics.defends=(metrics.defends??0)+1;return {type:'redesignGuard'};
  }
`;
const body=old.replace(marker,"once('growth',"+JSON.stringify(guardHook)+","+JSON.stringify(seenGuard+guardHook)+");\n"+marker);
const [profile='standard',seed='1',count='3']=process.argv.slice(2);
assert(['standard','expert'].includes(profile)&&[seed,count].every(x=>/^[1-9]\d*$/.test(x)));
try{
 fs.writeFileSync(out,body,{flag:'wx'});
 const child=spawn(process.execPath,[fileURLToPath(out),'current',profile,seed,count,'300','80'],{stdio:'inherit'});
 const status=await new Promise((ok,reject)=>{child.once('close',ok);child.once('error',reject);});
 assert.equal(status,0,'alternate guard policy failed');
}finally{fs.rmSync(out,{force:true});}
