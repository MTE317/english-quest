// Extend actual S3 town saves using only reached equipment and paid native operations.
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { describeSnapshot, readRows } from './ledger.mjs';
import { detectCandidate, packParty } from './snapshot-catalog.mjs';
import { canEquip, equipFromStorage, gearDef } from '../../js/character.js';
import { dismantle, enhance, enhanceQuote, reroll } from '../legacy-adventure-v3/workshop.js';
import { availableStones, ENCHANT_POWDER_ID, enchantPowderCost } from '../../js/workshop-materials.js';
import { rerollBlockReason } from '../../js/enchantment-roll.js';

const good = new Set(['legendary','artifact','origin']);
const slots = ['weapon','offhand','head','body','arm','arms','hands'];
const wallet = g => ({gold:g.gold, stock:{...g.storage.materials}});
const series = s => [s.star,s.partySeed,s.profile,s.composition,s.diary,s.source.route].join('/');
function rngFor(seed) {
  let state = seed >>> 0;
  return () => ((state = (Math.imul(state,1664525)+1013904223)>>>0)/2**32);
}
export function extendS4(data, arrival, s) {
  assert.equal(s.stage,'S3');
  assert.equal(series(arrival),series(s));
  assert.equal(s.source.pending?.gold,0);
  const g=structuredClone(s.game), log=[], q=s.source.qualifiers;
  const blocked=new Set(arrival.game.party.flatMap(m=>Object.values(m.equip).filter(Boolean).map(i=>i.uid)));
  const rng=rngFor(s.partySeed^Math.imul(s.star,0x9e3779b9));
  const def=i=>gearDef(data,i);
  const ofStar=i=>i&&def(i).star===s.star&&!blocked.has(i.uid);
  const core=()=>g.party.flatMap((m,member)=>slots.flatMap(slot=>{
    const i=m.equip[slot];
    return ofStar(i)?[{member,slot,uid:i.uid,rarity:i.rarity,enh:i.enh,id:i.id,instance:i}]:[];
  }));
  const high=()=>core().filter(r=>good.has(r.rarity));
  const record=(kind,i,run,extra={})=>{
    const before=wallet(g);run();const after=wallet(g);
    log.push({kind,id:i.id,uid:i.uid,gold:before.gold-after.gold,materials:Object.fromEntries(
      [...new Set([...Object.keys(before.stock),...Object.keys(after.stock)])].flatMap(k=>{
        const spent=(before.stock[k]??0)-(after.stock[k]??0);return spent?[[k,spent]]:[];
      })),...extra});
  };
  if(high().length<2)for(const i of g.storage.gear.slice().filter(i=>ofStar(i)&&good.has(i.rarity)).sort((a,b)=>b.enh-a.enh||a.uid-b.uid)){
    if(high().length>=2)break;
    const slot=def(i).slot==='shield'?'offhand':def(i).slot;
    if(!slots.includes(slot))continue;
    const m=g.party.find(m=>canEquip(data,m,slot,i).ok&&!good.has(m.equip[slot]?.rarity)
      &&(slot!=='weapon'||!good.has(m.equip.offhand?.rarity)));
    if(m)record('equip',i,()=>equipFromStorage(data,g,m,slot,i.uid),{character:m.id,slot});
  }
  if(high().length<2)return {reason:'fewer than two legal same-star high-quality core items'};
  const target=high().sort((a,b)=>Number(b.slot==='weapon')-Number(a.slot==='weapon')||b.enh-a.enh||a.uid-b.uid)
    .map(r=>r.instance).find(i=>i.enh>=5||enhanceQuote(data,g,i)?.unlocked);
  if(!target)return {reason:'no legal high-quality core enhancement'};
  const salvage=()=>g.storage.gear.filter(i=>!i.locked&&!i.enh&&!good.has(i.rarity)&&['common','uncommon','rare','epic'].includes(i.rarity)
    &&def(i).star===s.star).sort((a,b)=>a.uid-b.uid)[0];
  while(target.enh<5){
    const price=enhanceQuote(data,g,target);
    if(!price?.unlocked||price.price>g.gold-500)return {reason:'enhancement not affordable or legal'};
    if(availableStones(g,price.stone)<price.stone.count){
      const i=salvage();if(!i)return {reason:'not enough earned same-star fodder or stones'};
      record('dismantle',i,()=>dismantle(data,g,i));continue;
    }
    const from=target.enh;
    if(price.basicMaterials&&!price.basicMaterials.options.length)return {reason:'missing base materials'};
    record('enhance',target,()=>enhance(data,g,target,rng),{from,to:from+1});
    assert.equal(target.enh,from+1,'native ranked enhancement should not gamble');
  }
  const effect=Object.keys(target.affixes??{}).find(k=>!rerollBlockReason(data,def(target),target,k));
  if(!effect)return {reason:'no retained numeric enchantment on enhanced item'};
  for(let n=0;n<2;n++){
    while((g.storage.materials[ENCHANT_POWDER_ID]??0)<enchantPowderCost(data,'value')){
      const i=salvage();if(!i)return {reason:'not enough earned powder'};
      record('dismantle',i,()=>dismantle(data,g,i));
    }
    try { record('reroll',target,()=>reroll(data,g,target,effect,rng),{effect}); }
    catch(error){return {reason:'native reroll rejected: '+error.message};}
  }
  const qualifiers={...q,stage:'S4',core:core().map(({instance,...r})=>r),rerolls:q.rerolls+2};
  if(!detectCandidate(qualifiers))return {reason:'candidate did not meet the published S4 boundary'};
  const row={...s,stage:'S4',game:g,goldSpendable:g.gold,source:{...s.source,kind:'supplemental-town-paid-extension',
    parentStage:'S3',qualifiers,postS3Payments:log}};
  describeSnapshot(data,row);
  // Update the convenience projection too; native replay never trusts it.
  row.members=packParty(data,g);
  return {row};
}
async function main(){
  const [input,output,...targets]=process.argv.slice(2);
  assert.ok(input&&output&&targets.length,'usage: s4-paid-extension.mjs CORPUS.jsonl.gz OUT.jsonl.gz 1 6');
  const wanted=new Set(targets.map(Number));
  const loaded=await loadLiveData(),data=loaded.data??loaded;
  const arrivals=new Map(),s3=[],existing=new Set();
  for await(const s of readRows(input)){
    if(!wanted.has(s.star)||s.diary||!s.source.prep)continue;
    if(s.stage==='S0')arrivals.set(series(s),s);
    if(s.stage==='S3')s3.push(s);
    if(s.stage==='S4')existing.add(series(s));
  }
  const attempts=[], rows=[];
  for(const s of s3){
    const key=series(s);if(existing.has(key))continue;
    const {row,reason}=extendS4(data,arrivals.get(key),s);
    attempts.push({key,star:s.star,seed:s.source.seedIndex,battles:s.metrics.battles,reason,
      gold:row?s.game.gold-row.game.gold:null,payments:row?.source.postS3Payments});
    if(row)rows.push(row);
  }
  await pipeline([rows.map(r=>JSON.stringify(r)+'\n').join('')],createGzip(),createWriteStream(output));
  console.log(JSON.stringify({rows:rows.length,attempts},null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
