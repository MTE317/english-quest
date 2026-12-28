import assert from 'node:assert/strict';
import {data,csv,put,rngFor,stats,family} from './common.mjs';
import {P,pool,draw,count,value,prefers} from './model.mjs';
import {candidates,rollSet} from '../../../game/js/enchantment-roll.js';
import {enchantFamilies} from '../../../game/verification/legacy-adventure-v3/workshop.js';
const rows=[],distribution=[],first=[],weaponRows=[],scaleRows=[],counts=[];
const full=Number(process.env.EQ_ROLL_N??100000), broad=Math.min(full,10000);let seed=20261206;
// Every slot, essence and tier gap; rare equipment. Selected weapon comparisons use >=100k.
for(const slot of ['weapon','shield','armor','cloak','accessory'])for(const essence of [{id:'none',preferred:[]},...P.essences])for(const boost of essence.id==='none'?[1]:[1.5,2,3,4]){
 const preferred=essence.preferred,groups=pool(slot,'sword',preferred,boost),total=groups.reduce((s,g)=>s+g.weight,0);
 first.push({slot,essence:essence.id,boost,preferredCount:groups.flatMap(g=>g.options).filter(x=>prefers(x.id,preferred)).length,firstSlotP:groups.flatMap(g=>g.options).filter(x=>prefers(x.id,preferred)).reduce((s,x)=>s+x.weight,0)/total});
 const N=slot==='weapon'&&['none','fire','wing_bug','spirit'].includes(essence.id)&&[1,4].includes(boost)?full:broad;
 const rng=rngFor(seed++);let hit=0,two=0,high=0,exact=0;const target=essence.element?'ELEM_DMG:'+essence.element:preferred.find(k=>!k.includes(':'))??'STR';
 for(let i=0;i<N;i++){const a=draw(groups,count(2,rng),rng),matches=a.filter(x=>prefers(x.id,preferred.length?preferred:['STR']));hit+=matches.length>0;two+=matches.length>=2;high+=matches.some(x=>x.q>=.8);exact+=a.some(x=>x.id===target);}
 rows.push({measurement:'all_slots_essences',highTarget:'any_preferred',slot,essence:essence.id,boost,rarity:'rare',N,target,pAny:hit/N,pTwo:two/N,pHigh:high/N,pExact:exact/N,expectedRerolls:exact?N/exact:null,seExact:Math.sqrt(exact/N*(1-exact/N)/N)});
}
for(const [ri,rarity]of data.rarityTable.entries())for(const mode of ['none','fire','spirit','lower3','season_rare','boss']){
 const essence=P.essences.find(e=>e.id===(mode==='spirit'?'spirit':'fire')),preferred=mode==='none'?[]:essence.preferred,boost=mode==='none'?1:mode==='lower3'?1.5:4,rareMaterial=['season_rare','boss'].includes(mode);
 const N=full,rng=rngFor(seed++),groups=pool('weapon','sword',preferred,rareMaterial?1:boost);let any=0,two=0,exact=0,high=0;const sizes=[],dist={};
 for(let i=0;i<N;i++){const a=draw(groups,count(ri,rng),rng,{rareMaterial,preferred}),matches=a.filter(x=>prefers(x.id,preferred.length?preferred:['ELEM_DMG:fire']));sizes.push(a.length);any+=matches.length>0;two+=matches.length>=2;exact+=a.some(x=>x.id==='ELEM_DMG:fire');high+=a.some(x=>x.id==='ELEM_DMG:fire'&&x.q>=.8);for(const x of a)dist[x.id]=(dist[x.id]??0)+1;assert(new Set(a.map(x=>family(x.id))).size===a.length);}
 rows.push({measurement:'all_rarities',highTarget:'exact_target',slot:'weapon',essence:mode,boost,rarity:rarity.id,N,target:'ELEM_DMG:fire',pAny:any/N,pTwo:two/N,pHigh:high/N,pExact:exact/N,expectedRerolls:exact?N/exact:null,seExact:Math.sqrt(exact/N*(1-exact/N)/N)});
 counts.push({rarity:rarity.id,mode,...stats(sizes)});for(const [id,n]of Object.entries(dist))distribution.push({version:'proposed',rarity:rarity.id,mode,id,family:family(id),inclusion:n/N});
 // Actual current roller with the same rarity and the actual material preference resolution.
 if(['none','fire'].includes(mode)){
  const def={slot:'weapon',star:4},mat=data.materials.get('essence_fire_2');const oldPref=mode==='none'?[]:enchantFamilies(data,def,mat),oldRng=rngFor(seed++),d={};
  for(let i=0;i<N;i++)for(const id of Object.keys(rollSet(data,def,rarity.id,oldRng,{preferred:oldPref,weightedOnly:true,preferenceWeight:4}).affixes))d[id]=(d[id]??0)+1;
  for(const [id,n]of Object.entries(d))distribution.push({version:'current',rarity:rarity.id,mode,id,family:family(id),inclusion:n/N});
 }
}
// First-slot exact probabilities demonstrate target-count invariance and category biases.
for(const slot of ['weapon','shield','armor','cloak','accessory']){
 const cur=candidates(data,slot==='armor'?'head':slot),total=cur.reduce((s,r)=>s+r.weight,0),g=pool(slot),den=g.reduce((s,r)=>s+r.weight,0);
 for(const f of new Set([...cur.map(r=>family(r.id)),...g.map(r=>r.f.id)]))first.push({slot,essence:'none',family:f,currentFirstSlotP:cur.filter(r=>family(r.id)===f).reduce((s,r)=>s+r.weight,0)/total,proposedFirstSlotP:(g.find(r=>r.f.id===f)?.weight??0)/den});
}
for(const weapon of Object.keys(P.weaponWeights)){const g=pool('weapon',weapon),den=g.reduce((s,x)=>s+x.weight,0);for(const id of ['STR','DEX','MAG'])weaponRows.push({weapon,id,weight:g.find(x=>x.f.id===id).weight,probability:g.find(x=>x.f.id===id).weight/den});}
for(const f of P.families)for(let star=1;star<=12;star++)for(const r of data.rarityTable)for(let workshop=1;workshop<=11;workshop++)for(let enh=0;enh<=10;enh++){
 // Endpoints and mean are exact for uniform numeric rolls (rounding error <= .05).
 scaleRows.push({family:f.id,star,rarity:r.id,workshop,enh,min:value(f,0,{star,rarity:r.id,workshop,enh}),mean:value(f,.5,{star,rarity:r.id,workshop,enh}),max:value(f,1,{star,rarity:r.id,workshop,enh})});
}
// Keep complete 559,020 sweep compact: aggregate by family/star/rarity and list all workshop/enh factors separately.
const grouped=new Map();for(const r of scaleRows){const key=[r.family,r.star,r.rarity].join(':');const g=grouped.get(key)??{family:r.family,star:r.star,rarity:r.rarity,minimum:r.min,maximum:r.max,mean:0,conditions:0};g.minimum=Math.min(g.minimum,r.min);g.maximum=Math.max(g.maximum,r.max);g.mean+=r.mean;g.conditions++;grouped.set(key,g);}for(const g of grouped.values())g.mean/=g.conditions;
for(const r of rows){const p=r.pExact;r.medianRerolls=p>0?Math.ceil(Math.log(.5)/Math.log1p(-p)):null;r.p95Rerolls=p>0?Math.ceil(Math.log(.05)/Math.log1p(-p)):null;}
csv('numeric-sweep.csv',[...grouped.values()]);csv('roll-probabilities.csv',rows);csv('effect-distribution.csv',distribution);csv('first-slot.csv',first);csv('weapon-probabilities.csv',weaponRows);csv('effect-counts.csv',counts);
const loadouts=[];for(const mult of P.twoHandSensitivity)for(const ri of [0,2,6])for(const f of P.families.filter(x=>['STR','CRT','MP_ON_HIT','TYPE_BONUS','BOUNTY_CHANCE','ENDURE'].includes(x.id))){const v=value(f,.5,{star:7,rarity:data.rarityTable[ri].id,workshop:11,enh:10});loadouts.push({family:f.id,rarity:data.rarityTable[ri].id,mult,one:v,dual:v*2,shield:v*2,twohand:value(f,.5,{star:7,rarity:data.rarityTable[ri].id,workshop:11,enh:10,hands:2,twoHand:mult}),scope:'same effect on hand items only; not expected random power'});}csv('hand-sensitivity.csv',loadouts);
csv('workshop-comparison.csv',P.workshop.map((v,i)=>({level:i+1,current:Number(data.enchantGrades[i].value_mul),proposed:v,drop:1,oldRelative:Number(data.enchantGrades[i].value_mul),newRelative:v})));
put('roll-counts.json',{seed:20261206,full,broad,conditions:rows.length,samples:rows.reduce((s,r)=>s+r.N,0),numericConditions:scaleRows.length,highDefinition:'raw quantile >= 0.8',rareMaterial:'65% on first slot only; same exact 3 fire preferences; see material-preferences.json for real inputs',confidence:'normal SE supplied; zero observed is not impossible; expected attempts undefined for zero hits'});console.log('rolls complete',rows.length);
