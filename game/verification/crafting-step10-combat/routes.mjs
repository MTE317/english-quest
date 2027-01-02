// Verification-only matched, legal six-character expedition fixtures. No balance edits.
// Actual encounter generation, battle resolver, carry, settlement and material rolls.
import assert from 'node:assert/strict';
import {appendFileSync,existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {loadLiveData,loadPublicGameData} from '../difficulty-design/live-data.mjs';
import {prepareFixture,expedition} from '../nightly-20261231/expeditions.mjs';
const flags={fixedEquipmentPublicRelease:true,craftingLootV1:true,bossCraftingV1:true,craftingNoQualityV1:true};
const pub=await loadPublicGameData(), craft=await loadLiveData(flags);
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const out=process.env.OUT;assert(out,'OUT required');
const conf={seed:+(process.env.SEED??20270102),trials:+(process.env.TRIALS??3),rates:(process.env.RATES??'0.8,0.95').split(',').map(Number),stars:(process.env.STARS??'1,2,3,4,5,6,7,8,9,10,11,12').split(',').map(Number),arms:(process.env.ARMS??'public,craft').split(','),shard:(process.env.SHARD??'0/1').split('/').map(Number)};
const runnerHash=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
const done=new Set();
for(const l of (existsSync(out)?readFileSync(out,'utf8'):'').split('\n').filter(Boolean)){
 const row=JSON.parse(l);assert.equal(row.sha,sha);assert.equal(row.runnerHash,runnerHash);assert.deepEqual(row.conf,conf);done.add([row.site,row.arm,row.accuracy,row.trial].join('/'));
}
const nodes=pub.worldRoutes.nodes.filter(n=>!n.pending&&conf.stars.includes(n.rank)).sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id));
const fixtures=new Map();
const savedKits=new Map(['early','late'].flatMap(label=>gunzipSync(readFileSync(new URL('../final-playtest-gate-20261231/battle/'+label+'-kits.jsonl.gz',import.meta.url))).toString().trim().split('\n').map(l=>{const r=JSON.parse(l);return [r.star,r.fixture]})));
const bp={quality:0,stones:'none',carryProfile:'standard',bounty:'skip',recovery:'native',profile:'standard',withdraw:false,memo:!!globalThis.__championObservationHook,maxQuestions:400,seed:conf.seed};
function base(star){
 const kit=structuredClone(savedKits.get(star));
 assert(kit?.length===6,'historical legal gear identities missing at ★'+star);
 // Historical recommendation evidence has a single ★1 instrument at each
 // of ★6 and ★11. Those are not valid same-star reference kits. Move only
 // the two mismatched archive entries to the corresponding current series.
 for(const m of kit)for(const [slot,gear] of Object.entries(m.gear)){
   const model=pub.fixedEquipmentCatalog.get(gear.id);assert(model);
   if(model.star===star)continue;
   assert.equal(model.id,'weapon_instrument_1h_s1');
   assert.equal(slot,'weapon');assert([6,11].includes(star));
   const matches=pub.fixedEquipmentCatalog.atStar(star).filter(r=>r.series===model.series&&r.fixed.weight===model.fixed.weight);
   assert.equal(matches.length,1);
   m.gear[slot]={...gear,id:matches[0].id,star};
 }
 return kit;
}
function routeLevel(n){
 const stats=pub.encounterStatPreview?.revisions.get(n.rank+':'+pub.encounterStatPreview.active[n.rank]), placed=id=>stats?.get(id)?.level??pub.monsters.get(id)?.fixedStats?.level??n.level;
 const ids=[...n.sections.flatMap(s=>s.pool),...Object.values(n.fixedBattles??{}).flatMap(r=>r.enemies??[])];
 const ordinary=Math.max(...ids.map(placed),n.level),gearGate=Math.max(...pub.fixedEquipmentCatalog.atStar(n.rank).map(m=>m.requiredLevel||1));
 return Math.min(120,Math.max(ordinary,gearGate));
}
function kit(n,arm,accuracy){
 const level=routeLevel(n), cfg={...bp,fixedGear:base(n.rank),levelOffset:level-n.rank*10,apBudget:25*level,accuracy};
 const key=[n.rank,level,arm].join('/');
 if(!fixtures.has(key)){
  const data=arm==='public'?pub:craft;
  const f=prepareFixture(data,n.rank,cfg);
  assert.equal(f.game.party.length,6);
  for(const m of f.game.party)for(const v of Object.values(m.equip))if(v)assert.equal(v.quality,0);
  fixtures.set(key,f);
 }
 return {cfg,fixture:fixtures.get(key),level};
}
if(process.env.CHECK_KITS_ONLY==='1'){
 for(const star of conf.stars){
  const n=nodes.find(r=>r.rank===star);assert(n);
  for(const arm of conf.arms)kit(n,arm,.8);
 }
 console.log('Legal same-star fixtures checked: '+conf.stars.length+' stars × '+conf.arms.length+' arms');
 process.exit(0);
}
for(let ni=0;ni<nodes.length;ni++){
 const n=nodes[ni];if(ni%conf.shard[1]!==conf.shard[0])continue;
 for(const accuracy of conf.rates)for(const arm of conf.arms)for(let trial=0;trial<conf.trials;trial++){
  const key=[n.id,arm,accuracy,trial].join('/');if(done.has(key))continue;
  const {cfg,fixture,level}=kit(n,arm,accuracy);
  const data=arm==='public'?pub:craft;
  const r=expedition(data,n,fixture,cfg,trial);
  if(arm==='craft')assert.equal(r.drawnGear,0,'old drop path leaked into creation profile');
  appendFileSync(out,JSON.stringify({sha,runnerHash,conf,site:n.id,star:n.rank,arm,accuracy,level,trial,kit:fixture.kit,...r})+'\n');
 }
 console.error('site',ni+1,'/',nodes.length,'star',n.rank);
}
