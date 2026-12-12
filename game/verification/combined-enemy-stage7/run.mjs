import {run} from './engine-replay.mjs';
import {overlay,modes} from './overlay.mjs';
import {makePairedAdapter} from '../new-combat-builds/partial-pair-adapter.mjs';
const args=Object.fromEntries(process.argv.slice(2).map(s=>s.slice(2).split('=')));
const stars=(args.stars??'1,2,3,4,5,6,7').split(',').map(Number);
const accuracy=(args.accuracy??'.65,.8,.95').split(',').map(Number);
const scopes=(args.scopes??'normal,midboss,boss,bounty,expedition').split(',');
const samples=Number(args.samples??4);
const arms=[['live','live'],['partial','live'],['partial','affinity'],['partial','actions'],['partial','formation'],['partial','combined']];
const results=[];
for(const [player,enemy] of arms){
  if(args.arm && args.arm!==player+':'+enemy)continue;
  const result=await run({stars,accuracy,scopes,samples,quality:args.quality??'rare',enhancement:Number(args.enhancement??0),adapter:makePairedAdapter(player==='live'?'control':'partial'),dataTransform:d=>overlay(d,enemy),mpDetail:true});
  results.push({player,enemy,result});
}
console.log(JSON.stringify({stars,accuracy,scopes,samples,results}));
