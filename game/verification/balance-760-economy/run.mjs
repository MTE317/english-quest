import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [arm='control', rate='80', seed='7701', count='2', cap='90'] = process.argv.slice(2);
assert(['control','diary','habitat','both'].includes(arm));
assert(['65','80','95'].includes(rate));
assert([seed,count,cap].every(x=>/^[1-9]\d*$/.test(x)));
const baseline='b99eade1c20dd2aff9f20362ba7b5ed94a986522';
assert.equal(process.env.EQ_ECON_760_PIN,baseline,'check out the pinned game tree');
const native=new URL('../growth-723/native-run.mjs',import.meta.url);
const file=new URL('.econ760-'+randomUUID()+'.mjs',native);
let src=await readFile(native,'utf8');
const inject=(a,b)=>{
  assert.equal(src.split(a).length,2,'unrecognized native harness seam: '+a.slice(0,90));
  src=src.replace(a,b);
};

const book=arm==='habitat'||arm==='both', diary=arm==='diary'||arm==='both';
const anchors={
  town:'  recoverTownParty(data,g,s.run);\n  // Compare gear with recommendation routine; no duplicate items across members.'
};
const suffix=[
  "src.base=\"import { habitatRewardState, claimHabitatReward } from '../../js/guild-habitat-rewards.js';\\nimport { captureTownChoices } from '../balance-760-economy/town-choices.mjs';\\n\"+src.base;",
  "once('base',' const kept=new Set(), known=new Set(), prestigious=new Map(), found=new Set();', ' a.economy760={arm:process.env.EQ_ECON_760_ARM,town:[],claims:[],journal:[]};\\n const kept=new Set(), known=new Set(), prestigious=new Map(), found=new Set();');",
  "const town760="+JSON.stringify(anchors.town)+";",
  "once('base',town760,town760+"+JSON.stringify(
    "\n   a.economy760.town.push(captureTownChoices(data,g,{battle:a.battles,trip:a.trips,star:ledger.star}));\n"
    +(book?"   for(const row of habitatRewardState(data,g).rows){\n     if(row.complete&&!row.claimed){\n       track('habitatReward',()=>claimHabitatReward(data,g,row.key));\n       a.economy760.claims.push({key:row.key,battle:a.battles,star:ledger.star});\n     }\n   }\n":""))+");",
];
if(diary)suffix.push(
  `once('base',"drawStudyReward(s.game,data,study,'stone',studyRng)", "{const {id,count,rank}=drawStudyReward(s.game,data,study,'stone',studyRng);a.economy760.journal.push({id,count,rank,battle:a.battles});}");`,
  "once('base','minutes:60*opts.hours},date);','minutes:60*opts.hours},date,data);');",
  "once('seven',\"diary==='1'?'diary':focusSite?'optional':'main'\",\"'diary'\");",
);
inject("once('base',' function town()",suffix.join('\n')+"\nonce('base',' function town()");
await writeFile(file,src,{flag:'wx'});
try{
  const child=spawn(process.execPath,[fileURLToPath(file),'current','standard',seed,count,cap,rate],{
    stdio:'inherit',env:{...process.env,EQ_GROWTH_BASELINE:'723',EQ_GROWTH_POLICY:'standard',
      EQ_GROWTH_XP_MODEL:'campaign-130',EQ_CAMPAIGN_COMMIT:baseline,EQ_ECON_760_ARM:arm}
  });
  const status=await new Promise((res,rej)=>{child.once('error',rej);child.once('close',res);});
  assert.equal(status,0,'post-#760 economy audit failed');
} finally {await unlink(file);}
