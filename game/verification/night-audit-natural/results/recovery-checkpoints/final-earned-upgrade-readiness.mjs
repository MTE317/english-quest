/** Read-only current engine quotes for actual saved earned parties.
 * Run: node final-earned-upgrade-readiness.mjs REPO CHECKPOINT [...].
 * Individual affordable quotes are not simultaneous spends. The aggregate
 * next-step totals by star use actual current equipped gear and quoted prices.
 */
import {readFileSync} from 'node:fs';import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const repo=resolve(process.argv[2]);const module=(path)=>import(pathToFileURL(resolve(repo,path)).href);
const {loadLiveData}=await module('game/verification/difficulty-design/live-data.mjs');
const {enhanceQuote}=await module('game/js/workshop.js');
const {starStonePlan}=await module('game/js/workshop-materials.js');
const {gearDef}=await module('game/js/character.js');
const {worldEntries}=await module('game/js/world-journey.js');
const d=await loadLiveData();let reports=[];
for(const file of process.argv.slice(3)){
 const cp=JSON.parse(readFileSync(file,'utf8')),g=cp.game, gear=g.party.flatMap(m=>Object.values(m.equip).filter(Boolean));
 const node=d.worldRoutes.nodes.find(n=>n.id==='map20_void_core');
 const accessible=g.worldJourney.stones.flatMap(s=>worldEntries(d,g,s));
 const rows=readFileSync(file.replace('.checkpoint.json','.jsonl'),'utf8').split('\n').flatMap(line=>{try{let r=JSON.parse(line);return r.type==='trip'&&r.trip<=cp.trip?[r]:[];}catch{return []}});
 const q=gear.filter(x=>(x.enh??0)<10).map(x=>({g:x,quote:enhanceQuote(d,g,x)}));
 const counts=(items,key)=>Object.fromEntries([...new Set(items.map(key))].map(k=>[k,items.filter(x=>key(x)===k).length]));
 const starCosts=Object.fromEntries([...new Set(q.map(x=>x.quote.stone.star))].map(star=>{const z=q.filter(x=>x.quote.stone.star===star);return [star,{count:z.length,stones:z.reduce((n,x)=>n+x.quote.stone.count,0),gold:z.reduce((n,x)=>n+x.quote.price,0)}]}));
 reports.push({seed:cp.seedTag,trip:cp.trip,lv:g.party.map(m=>m.lv),gold:g.gold,discoveredSites:g.worldJourney.seen.length,discoveredRegions:g.worldJourney.stones.length,
 targetDiscovered:g.worldJourney.seen.includes(node.key),targetLegal:accessible.some(n=>n.id===node.id),targetAttempts:rows.filter(r=>r.site===node.id).map(r=>({trip:r.trip,outcome:r.outcome,questions:r.q})),
 gearCount:gear.length,gearStars:counts(gear,x=>gearDef(d,x).star),enhancements:counts(gear,x=>x.enh??0),
 stones:Object.fromEntries(Object.entries(g.storage.materials).filter(([k])=>k.startsWith('enhancement_stone_'))),quotes:q.length,individualAffordable:q.filter(x=>x.quote.unlocked&&x.quote.price<=g.gold&&!starStonePlan(g,x.quote.stone).missing).length,
 sumNextGold:q.reduce((n,x)=>n+x.quote.price,0),sumNextStonesByStar:starCosts});
}
console.log(JSON.stringify(reports,null,2));
