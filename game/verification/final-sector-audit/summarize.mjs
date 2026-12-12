import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const summarize=p=>{
 const x=read(p), r=x.results?.public80?.runs?.[0];
 assert.equal(x.perCase,1,p);
 assert.equal(x.limit,140,p);
 assert.ok(x.branchAudit&&x.publicAudit&&r,p);
 return {
  seedIndex:x.seedStart,played:r.battles,questions:r.asked,wipes:r.wipes,retreats:r.retreats,
  supplySpendG:-(r.economy.buyItems?.gold??0),
  wipeLocations:r.route.filter(t=>t.result==='wipe').map(({trip,failed})=>({trip,site:failed})),
  bossAttempts:r.publicAudit.bosses.filter(b=>['map5_sealed_corridor','map5_sector_zero'].includes(b.site)).map(({id,battle,floor,outcome,rounds,questions,party,counterTrace})=>({
   id,battle,floor,outcome,rounds,questions,hp:party.reduce((a,b)=>a+b.hp,0),mp:party.reduce((a,b)=>a+b.mp,0),...(counterTrace?{counterTrace}:{}),
  })),
 };
};
const args=process.argv.slice(2);
assert.equal(args.length,4,'arguments: prep seed1, prep seed2, counter seed1, counter seed2');
const baseline=read(new URL('../public-route-audit/results.json',import.meta.url)).filter(x=>x.scenario==='public80'&&x.route==='branches');
const relevant=b=>['map5_seal_gramus','map5_null_orthez','map5_null_azravel'].includes(b.id);
console.log(JSON.stringify({
 baseline:baseline.map(({seedIndex,played,questions,defeats,retreats,wipeLocations,bossAttempts})=>({
  seedIndex,played,questions,wipes:defeats,retreats,wipeLocations,bossAttempts:bossAttempts.filter(relevant),
 })),
 earnedSupply:args.slice(0,2).map(summarize),
 earnedSupplyAndCounters:args.slice(2).map(summarize),
},null,2));
