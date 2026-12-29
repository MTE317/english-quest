// B-7 conditional successful-clears economy. Resample actual native settlement rows.
// No fake materials or G, but clearing itself was forced; not a natural campaign.
// Greedy craft plan commits each item once through the real quote/transaction. Targeted
// route choice uses empirical material means and is an optimistic informed policy.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {magicStoneCatalog as catalog} from '../../js/magic-stone-catalog.js';
import {magicStoneContext} from '../../js/magic-stone-town.js';
import {quoteMagicStoneCraft,planMagicStoneCommand} from '../../js/magic-stone-transactions.js';
import {rngFor} from '../../../sim/balance.mjs';
import {seedFor} from '../step2-simulation/replay-combat.mjs';
const data=await loadLiveData({fixedEquipmentPublicRelease:true});
const file=process.argv[2];assert(file,'native settlement JSONL required');
const rows=readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
const studies=+(process.env.STUDIES??100),targets=+(process.env.TARGET_STUDIES??20),limit=+(process.env.TARGET_LIMIT??80);
const revised=process.env.NEW==='1';
const saleRates=(process.env.SALE_RATES??'.7,.3').split(',').map(Number);
const all=catalog.listItems();
const coreIds=['ms_core_low','ms_core_mid','ms_core_high'];
const tierNames=['low','mid','high'];
const tierFor=star=>star<=4?0:star<=8?1:2;
const coreCost=revised?[5,15,25]:[1,3,8];
const weights=revised?[1,3,15]:[1,1,1];
const bySite=new Map();
for(const r of rows){const x=bySite.get(r.site)??{star:r.star,first:[],repeat:[]};x[r.first?'first':'repeat'].push(r);bySite.set(r.site,x);}
for(const [site,x] of bySite)assert(x.first.length&&x.repeat.length,site);
const nodes=data.worldRoutes.nodes.filter(n=>!n.pending&&bySite.has(n.id));
const fresh=()=>{const g=createNewGame(data,defaultPartySpecs(data),{fixedEquipment:true});g.gold=0;g.storage.materials={};return g;};
const context=(g,star)=>({...magicStoneContext(data,g),star,knownRaces:new Set(catalog.listEffects().filter(x=>x.exclusive==='race').map(x=>x.target))});
const pick=(a,rng)=>a[Math.floor(rng()*a.length)];
function append(g,row,sale,ledger){
 const gold=row.earnedGold+row.saleScenarios[String(sale)].saleGold;
 g.gold+=gold;ledger.battleAndSettlementGold+=row.earnedGold;ledger.saleGold+=row.saleScenarios[String(sale)].saleGold;
 ledger.battles+=row.battles;ledger.trips++;ledger.bountyBattles+=row.bounties;
 for(const [k,v] of Object.entries(row.materials))g.storage.materials[k]=(g.storage.materials[k]??0)+v;
}
const emptyLedger=()=>({battleAndSettlementGold:0,saleGold:0,trips:0,battles:0,bountyBattles:0,craftGold:0});
function roll(site,seen,rng){
 const s=bySite.get(site),first=!seen.has(site);seen.add(site);return pick(s[first?'first':'repeat'],rng);
}
const coreEquivalent=(g,t)=>{const ms=g.storage.materials,l=ms[coreIds[0]]??0,m=ms[coreIds[1]]??0,h=ms[coreIds[2]]??0;return t===0?l:t===1?m+(revised?Math.floor(l/3):0):h+(revised?Math.floor((m+Math.floor(l/3))/5):0);};
function qFor(g,ctx,itemId,recipeIndex,qty=1){
 try{return quoteMagicStoneCraft(g,ctx,{itemId,recipeIndex,qty});}catch(e){if(!revised&&/解禁/.test(e.message))return null;throw e;}
}
function spend(g,ctx,quote,ledger){
 const rev=g.magicStoneV1?.revision??0;
 const p=planMagicStoneCommand(g,ctx,{type:'craft',itemId:quote.itemId,recipeIndex:quote.recipeIndex,qty:quote.qty,requestId:'econ-craft-'+rev,expectedRevision:rev});
 assert.equal(p.result.uids.length,quote.qty);ledger.craftGold+=quote.gold;
 return p.nextGame;
}
function greedy(g,star,tier,ledger){
 const stock=structuredClone(g.storage.materials),startGold=g.gold;
 const ctx=context(g,star),items=all.filter(x=>x.rank===tierNames[tier]&&(revised||x.unlockStar<=star));
 let minted=0,perGroup={},optionsTested=0;
 // Deterministic affordable recipe order rather than count each recipe's capacity separately.
 for(let k=0;k<100;k++){
  let found=null;
  for(const item of items){
   const recipe=ctx.recipes.get(item.itemId);if(!recipe)continue;
   for(let j=0;j<recipe.options.length;j++){
    const q=qFor(g,ctx,item.itemId,j);optionsTested++;
    if(q?.affordable){found=q;break;}
   }if(found)break;
  }
  if(!found)break;
  g=spend(g,ctx,found,ledger);minted++;const group=catalog.item(found.itemId).group;perGroup[group]=(perGroup[group]??0)+1;
 }
 return {g,minted,perGroup,optionsTested,startGold,stock,endingGold:g.gold,endingMaterials:g.storage.materials};
}
function uniform(star,sale,trial){
 const rng=rngFor(seedFor('economic-uniform',star,trial,sale)),sites=nodes.filter(n=>n.rank===star),g=fresh(),seen=new Set(),ledger=emptyLedger();
 for(let i=0;i<10;i++)append(g,roll(pick(sites,rng).id,seen,rng),sale,ledger);
 const t=tierFor(star),coreOnly=Math.floor(coreEquivalent(g,t)/coreCost[t]),plan=greedy(g,star,t,ledger);
 console.log(JSON.stringify({kind:'uniform',star,sale,trial,coreOnly,crafted:plan.minted,perGroup:plan.perGroup,startingGold:plan.startGold,endingGold:plan.endingGold,materials:plan.stock,endingMaterials:plan.endingMaterials,...ledger}));
}
if(process.env.ONLY_TARGET!=='1')for(const star of [...new Set(nodes.map(n=>n.rank))])for(const sale of saleRates)for(let i=0;i<studies;i++)uniform(star,sale,i);
// Conditional main route: independently sample initial clear at each main site in ascending ★.
// No failed discovery or fights here; the native natural progression run is the separate source.
if(process.env.ONLY_TARGET!=='1')for(const sale of saleRates)for(let trial=0;trial<studies;trial++){
 let g=fresh(),ledger=emptyLedger(),rng=rngFor(seedFor('economic-main',trial,sale)),seen=new Set();
 for(let star=1;star<=12;star++){
  const sites=nodes.filter(n=>n.rank===star&&data.worldDiscovery.kindByKey[n.key]==='main');
  for(const n of sites)append(g,roll(n.id,seen,rng),sale,ledger);
  const t=tierFor(star),coreOnly=Math.floor(coreEquivalent(g,t)/coreCost[t]),plan=greedy(g,star,t,ledger);g=plan.g;
  console.log(JSON.stringify({kind:'main-conditional',star,sale,trial,coreOnly,crafted:plan.minted,perGroup:plan.perGroup,startingGold:plan.startGold,endingGold:plan.endingGold,materials:plan.stock,endingMaterials:plan.endingMaterials,...ledger}));
 }
}
// Targeted informed route estimates. A recipe's actual source rank ceiling is
// enforced at the end of its own band; if a material cannot be found, record censoring.
const avgBySite=new Map();
for(const [site,group] of bySite){
 const sums={};for(const r of group.repeat)for(const [k,v] of Object.entries(r.materials))sums[k]=(sums[k]??0)+v/group.repeat.length;
 avgBySite.set(site,{materials:sums,gold:group.repeat.reduce((n,r)=>n+r.saleScenarios['0.7'].netGold/group.repeat.length,0)});
}
function estimateGain(site,reqId){const a=avgBySite.get(site).materials;
 const t=coreIds.indexOf(reqId);if(t<0)return a[reqId]??0;
 if(!revised)return a[reqId]??0;
 return coreIds.slice(0,t+1).reduce((n,k,j)=>n+(a[k]??0)*weights[j]/weights[t],0);
}
const selected=all.filter(x=>process.env.TARGET_ITEM?x.itemId===process.env.TARGET_ITEM:['elem_fire','support_heal'].includes(x.effectId)); // 15 dedicated + 3 common = 18 targets
for(const item of selected)for(const qty of [1,6,12])for(let trial=0;trial<targets;trial++){
 const tier=tierNames.indexOf(item.rank),star=(tier+1)*4,sites=nodes.filter(n=>n.rank<=star);
 if(!sites.length)continue;
 let g=fresh(),ledger=emptyLedger(),seen=new Set(),rng=rngFor(seedFor('economic-target',item.itemId,qty,trial)),ctx=context(g,star),firstEnough=null,lastQuote=null,shortages={};
 const recipe=ctx.recipes.get(item.itemId);
 for(let loop=0;loop<=limit;loop++){
  const quotes=recipe.options.map((_,j)=>qFor(g,ctx,item.itemId,j,qty)).filter(Boolean);
  const good=quotes.find(q=>q.affordable);
  if(good){firstEnough=loop;g=spend(g,ctx,good,ledger);lastQuote=good;break;}
  if(!quotes.length)break;
  const gapScore=q=>q.materials.reduce((n,m)=>n+Math.max(0,m.qty-m.owned)/Math.max(1,m.qty),0)+Math.max(0,q.gold-g.gold)/Math.max(1,q.gold);
  quotes.sort((a,b)=>gapScore(a)-gapScore(b)||a.recipeIndex-b.recipeIndex);lastQuote=quotes[0];
  shortages=Object.fromEntries(lastQuote.materials.filter(m=>m.qty>m.owned).map(m=>[m.id,m.qty-m.owned]));if(g.gold<lastQuote.gold)shortages.gold=lastQuote.gold-g.gold;
  if(loop===limit)break;
  const scored=sites.map(n=>{
   let score=0;
   for(const m of lastQuote.materials){const deficit=Math.max(0,m.qty-m.owned);if(deficit)score+=Math.min(deficit,estimateGain(n.id,m.id))/Math.max(1,m.qty);}
   if(g.gold<lastQuote.gold)score+=Math.min(lastQuote.gold-g.gold,avgBySite.get(n.id).gold)/lastQuote.gold;
   if(!seen.has(n.id)&&n.rank>=tier*4+1)score+=.005;
   return {id:n.id,score};
  }).sort((a,b)=>b.score-a.score);
  if(!scored.length)break;
  const top=scored.filter(s=>s.score>=scored[0].score-1e-9),site=pick(top,rng).id;
  append(g,roll(site,seen,rng),.7,ledger);
 }
 console.log(JSON.stringify({kind:'target',itemId:item.itemId,group:item.group,tier:item.rank,star,qty,trial,success:firstEnough!==null,firstEnough,shortages:firstEnough===null?shortages:{},endingGold:g.gold,...ledger}));
}
