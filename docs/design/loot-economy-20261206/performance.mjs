import {performance} from 'node:perf_hooks';
import {data,nodes,rngFor,csv,stats} from './model.mjs';
import {rollGearDrop} from '../../../game/js/loot.js';
import {createNewGame,defaultPartySpecs} from '../../../game/js/game-state.js';
const rows=[];
for(const count of [100,1000,5000,10000]){
  const game=createNewGame(data,defaultPartySpecs(data)),rng=rngFor(20261206);
  game.storage.gear=Array.from({length:count},()=>rollGearDrop(data,game,nodes[0].id,1,rng));
  const snapshot=structuredClone(game),state={version:3,game,run:{snapshot,pack:{gear:[],materials:{}}}},serialize=[],clone=[];
  let json;
  for(let i=0;i<21;i++){let t=performance.now();json=JSON.stringify(state);if(i)serialize.push(performance.now()-t);t=performance.now();structuredClone(state);if(i)clone.push(performance.now()-t);}
  rows.push({count,utf8Bytes:Buffer.byteLength(json),utf16CodeUnits:json.length,utf16BytesEstimate:json.length*2,serializationMedianMs:stats(serialize).p50,serializationP95Ms:stats(serialize).p95,cloneMedianMs:stats(clone).p50,cloneP95Ms:stats(clone).p95,environment:'Node server, no DOM/localStorage; game plus departure snapshot'});
}
csv('performance.csv',rows);
