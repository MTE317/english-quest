// Consume raw matched routes and earned campaign JSONL. No game edits.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const read=p=>(p.endsWith('.gz')?gunzipSync(readFileSync(p)):readFileSync(p)).toString().split('\n').filter(Boolean).map(JSON.parse);
const rows=process.argv.slice(2).flatMap(read),routes=rows.filter(r=>r.arm),natural=rows.filter(r=>r.trip);
function stats(xs){const a=xs.filter(Number.isFinite).sort((x,y)=>x-y),n=a.length;if(!n)return null;
const k=Math.floor(n/2);return {n,mean:a.reduce((x,y)=>x+y,0)/n,median:n%2?a[k]:(a[k-1]+a[k])/2,p90:a[Math.ceil(.9*n)-1],min:a[0],max:a[n-1]};}
const group=(rows,fn)=>{const m=new Map();for(const r of rows){const k=fn(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r);}return m;};
const outcomes=a=>Object.fromEntries([...group(a,r=>r.outcome)].map(([k,v])=>[k,v.length]));
const fields=['questions','rounds','boardKnockouts','hpSpent','mpSpent','routeBattles','won','awardedXp','awardedAp','goldDelta','drawnGear'];
const routeGroups={};
for(const [key,a] of group(routes,r=>[r.arm,r.accuracy,r.star].join('/'))){
 const sites=[...group(a,r=>r.site)].map(([site,rr])=>({site,n:rr.length,clearRate:rr.filter(r=>r.outcome==='clear').length/rr.length}));
 const battles=a.flatMap(r=>r.battles);
 const roles=Object.fromEntries([...group(battles,b=>b.role)].map(([role,bs])=>[role,{n:bs.length,winRate:bs.filter(b=>b.outcome==='win').length/bs.length,questions:stats(bs.map(b=>b.questions)),rounds:stats(bs.map(b=>b.rounds))}]));
 routeGroups[key]={n:a.length,sites:sites.length,outcomes:outcomes(a),clearRateEqualSite:stats(sites.map(s=>s.clearRate)),battleWins:battles.filter(b=>b.outcome==='win').length,battles:battles.length,roles,
 ...Object.fromEntries(fields.map(f=>[f,stats(a.map(r=>r[f]))])),supplies:stats(a.map(r=>Object.values(r.carry.used).reduce((s,n)=>s+n,0))),siteResults:sites};
}
const pairs=[];
for(const [key,a] of group(routes,r=>[r.sha,r.site,r.accuracy,r.conf.seed,r.trial].join('/'))){
 const pub=a.find(r=>r.arm==='public'),craft=a.find(r=>r.arm==='craft');
 if(!pub||!craft)continue;assert.equal(pub.level,craft.level);assert.equal(pub.seed,craft.seed);assert.deepEqual(pub.kit.map(m=>m.gear),craft.kit.map(m=>m.gear));
 pairs.push({site:pub.site,star:pub.star,accuracy:pub.accuracy,trial:pub.trial,public:pub.outcome,craft:craft.outcome,clearDelta:Number(craft.outcome==='clear')-Number(pub.outcome==='clear'),questionDelta:craft.questions-pub.questions,roundDelta:craft.rounds-pub.rounds,koDelta:craft.boardKnockouts-pub.boardKnockouts});
}
const matched=Object.fromEntries([...group(pairs,r=>r.accuracy+'/'+r.star)].map(([k,a])=>[k,{n:a.length,publicClear:a.filter(r=>r.public==='clear').length,craftClear:a.filter(r=>r.craft==='clear').length,questionDelta:stats(a.map(x=>x.questionDelta)),roundDelta:stats(a.map(x=>x.roundDelta)),koDelta:stats(a.map(x=>x.koDelta)),clearTransitions:Object.fromEntries([...group(a,r=>r.public+'→'+r.craft)].map(([k,v])=>[k,v.length]))}]));
const essential=['weapon','body','head','arm','cloak','accessory1','accessory2'];
const fill=(snap,star)=>snap.slotStars.reduce((sum,m)=>sum+essential.filter(slot=>m[slot]>=star).length,0)/42;
const naturalRuns=[];
for(const [key,a] of group(natural,r=>[r.sha,r.conf.seed,r.conf.accuracy,r.conf.profile,r.conf.craftPreference].join('/'))){
 a.sort((x,y)=>x.trip-y.trip);for(let i=0;i<a.length;i++)assert.equal(a[i].trip,i+1,'noncontiguous campaign');
 const last=a.at(-1),maxStar=Math.max(...a.map(r=>r.star));
 const byStar=Object.fromEntries([...group(a,r=>r.star)].map(([star,rs])=>[star,{trips:rs.length,outcomes:outcomes(rs),firstLv:rs[0].before.lv,afterLv:rs.at(-1).after.lv,questions:stats(rs.map(r=>r.questions)),coverage:stats(rs.map(r=>fill(r.after,r.star))),crafts:rs.reduce((s,r)=>s+r.upgrades.crafted.length,0)}]));
 const milestones=[1,3,5,10,20].flatMap(trip=>{const r=a.find(r=>r.trip===trip);return r?[{trip,star:r.star,lv:r.after.lv,ap:r.after.ap,gold:r.after.gold,coverage:fill(r.after,r.star),stoneEquipped:r.after.stoneEquipped,known:r.after.known,cleared:r.after.cleared}]:[];});
 const bySiteMilestones=a.filter(r=>[1,3,5,10,20].includes(r.visit)).map(r=>({site:r.site,star:r.star,visit:r.visit,trip:r.trip,lv:r.after.lv,coverage:fill(r.after,r.star),gold:r.after.gold,stoneEquipped:r.after.stoneEquipped}));
 naturalRuns.push({key,trips:a.length,maxStar,highestClear:last.after.highestClear,outcomes:outcomes(a),battles:a.reduce((s,r)=>s+r.battles,0),wins:a.reduce((s,r)=>s+r.wins,0),questions:a.reduce((s,r)=>s+r.questions,0),correct:a.reduce((s,r)=>s+r.correct,0),xp:a.reduce((s,r)=>s+r.xp,0),ap:a.reduce((s,r)=>s+r.ap,0),apSpent:a.reduce((s,r)=>s+r.apSpent,0),crafted:a.reduce((s,r)=>s+r.upgrades.crafted.length,0),craftGold:a.reduce((s,r)=>s+r.upgrades.gold,0),stoneCrafted:a.filter(r=>r.stone).length,stoneGold:a.reduce((s,r)=>s+(r.stone?.gold??0),0),goldSpentSupplies:a.reduce((s,r)=>s+r.shopCost,0),gearSales:a.reduce((s,r)=>s+r.saleGold,0),lootSearch:a.filter(r=>r.chosen.some(e=>e.key==='loot_search')).length,last:last.after,byStar,milestones,bySiteMilestones});
}
console.log(JSON.stringify({routes:routes.length,routeSiteCount:new Set(routes.map(r=>r.site)).size,matchedPairs:pairs.length,routeGroups,matched,naturalRuns},null,2));
