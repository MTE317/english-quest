// Exact public computeStats on frozen legal kits; isolate gear vs passives.
// The no-gear / no-passive hypothetical is calculation-only, not a battle kit.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {baseStat,computeStats} from '../../js/character.js';
const d=await loadLiveData({fixedEquipmentPublicRelease:true});
const statKeys=['hp','mp','str','dex','mag','mnd','def','res','spd','luk'];
for(const file of process.argv.slice(2)){
 for(const line of readFileSync(file,'utf8').trim().split('\n')){
  const {star,mode,game}=JSON.parse(line);if(mode!=='balanced')continue;
  for(const p of game.party){
   const base=Object.fromEntries(statKeys.map(k=>[k,baseStat(d,p,k)]));
   const noPassive=structuredClone(p);noPassive.loadout.passives=[];
   const naked=structuredClone(p);naked.equip=Object.fromEntries(Object.keys(p.equip).map(s=>[s,null]));
   const nakedNoPassive=structuredClone(naked);nakedNoPassive.loadout.passives=[];
   const full=computeStats(d,p),withoutPassives=computeStats(d,noPassive),withoutGear=computeStats(d,naked),withoutBoth=computeStats(d,nakedNoPassive);
   for(const k of statKeys)assert([full[k],withoutPassives[k],withoutGear[k],withoutBoth[k],base[k]].every(Number.isFinite));
   console.log(JSON.stringify({star,job:p.job,lv:p.lv,base,full,withoutPassives,withoutGear,withoutBoth}));
  }
 }
}
