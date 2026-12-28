// Current named/common acquisition and matched raw-stat comparison.
// Synthetic rarity-conditioned gear, no personal saves, no win-rate claims.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {dropRefreshPool,dropRefreshRole,dropRefreshNamed,dropRefreshPreview,rollDropRefreshGearSet,rollExtraNamedGear} from '../../js/drop-refresh.js';
import {gearDef,equipmentPerformance,canEquip,equipmentRequiredLevel,makeGear} from '../../js/character.js';
import {definitionWeight} from '../../js/equipment-weight.js';
import {weaponHands} from '../../js/dual-wield.js';
import {namedDropRate,NAMED_DROP_GENERATION} from '../../js/drop-refresh-named.js';
import {NAMED_BALANCE,BOUNTY_NAMED_RARITY_WEIGHTS} from '../../js/named-drop-balance.js';
const d=await loadLiveData(),g=createNewGame(d,defaultPartySpecs(d)),prototype=g.party[0];
const reference=readFileSync(new URL('../night-audit-economy/results/catalog.jsonl',import.meta.url),'utf8').trim().split('\n').map(JSON.parse).find(x=>x.kind==='named-refs');
const rarities=['rare','epic'],strength=[0,5,10],cfg=d.balance.loot_refresh.rarityFirst;
const gen={introEquipmentTrial:true,cloakAccessoryTrial:true,affixDesignVersion:4,namedGeneration:NAMED_DROP_GENERATION,lineupGeneration:d.dropRefreshRoleIdentityVersion};
const slotFor=def=>({shield:'offhand',accessory:'accessory1'}[def.slot]??def.slot);
const kindFor=def=>def.slot==='weapon'||def.slot==='shield'||def.slot==='accessory'?def.kind: ['head','body','arm'].includes(def.slot)?def.armorWeight+':'+def.slot:def.slot;
const allPools=Array.from({length:12},(_,i)=>dropRefreshPool(d,i+1).flatMap(r=>r.defs.map(def=>({def,gear:dropRefreshPreview(d,def,gen)}))));
const commonOneHand=allPools[0].map(x=>x.gear).filter(gear=>gearDef(d,gear).slot==='weapon'&&weaponHands(d,gearDef(d,gear),prototype.equipmentRulesGeneration)===1).sort((a,b)=>definitionWeight(d,gearDef(d,a))-definitionWeight(d,gearDef(d,b)))[0];
function stats(gear,rarity,enh){
 const item={...gear,rarity,enh,affixes:{},affixOrigins:{},dropRarityFill:cfg.gapFill[rarity==='rare'?2:3]};
 const def=gearDef(d,item), perf=equipmentPerformance(d,prototype,item,undefined,{includeAptitude:false});
 return {base:perf.base,fixed:perf.fixed,weight:definitionWeight(d,def),hands:weaponHands(d,def,prototype.equipmentRulesGeneration)??null,element:def.addedElement??null};
}
function vector(s){
 const raw={...s.base,weight:-s.weight};
 for(const [k,v] of Object.entries(s.fixed)){if(!Number.isFinite(v))continue;
 const key=['HP','MP','STR','DEX','MAG','MND','DEF','RES','SPD','LUK'].includes(k)?k.toLowerCase():k;
 raw[key]=(raw[key]??0)+v;
 }
 return raw;
}
function dominates(a,b){
 // Different added attributes or hand count are distinct tactical options;
 // never infer dominance from a raw projection across those differences.
 if(a.element!==b.element||a.hands!==b.hands)return false;
 const x=vector(a),y=vector(b),keys=new Set([...Object.keys(x),...Object.keys(y)]);
 return [...keys].every(k=>(x[k]??0)>=(y[k]??0))&&[...keys].some(k=>(x[k]??0)>(y[k]??0));
}
function usableJobs(item){
 const def=gearDef(d,item),slot=slotFor(def),lv=equipmentRequiredLevel(def,d);
 return d.jobs.map(j=>j.id).filter(job=>{
  const member={...prototype,job,lv,equip:{},loadout:{actions:[],passives:[],ultimate:[]},learned:[]};
  if(def.slot==='shield')member.equip.weapon=commonOneHand;
  return canEquip(d,member,slot,item).ok;
 });
}
function mintNamed(id,refs){
 for(const [site,monsterId,role,star] of refs){
  const e={monsterId,boss:role==='boss'||role==='midboss',bounty:role==='bounty'};
  const actualRole=dropRefreshRole(d,e);
  if(['normal','strong'].includes(role)){
   const target=d.extraNamedDrops?.get(monsterId+':'+star);
   if(target?.def.id!==id)continue;
   const draw=[0,0];
   const gear=rollExtraNamedGear(d,g,e,star,()=>draw.shift()??.41,gen);
   if(gear?.id===id)return {gear,source:{site,monsterId,role,star,actualRole,rate:namedDropRate(target.role,monsterId)}};
  }else{
   const candidates=dropRefreshNamed(d,monsterId,star,gen.namedGeneration);
   const choice=candidates.findIndex(c=>c.def.id===id);
   if(choice<0)continue;
   const total=candidates.reduce((n,c)=>n+c.weight,0);
   const pick=(candidates.slice(0,choice).reduce((n,c)=>n+c.weight,0)+candidates[choice].weight/2)/total;
   const draw=[0,0,pick,0];
   const result=rollDropRefreshGearSet(d,g,e,star,()=>draw.shift()??.41,undefined,true,true,gen);
   if(result[0]?.id===id)return {gear:result[0],source:{site,monsterId,role,star,actualRole,rate:cfg.equipmentChance[actualRole]*namedDropRate(actualRole,monsterId)*candidates[choice].weight/total}};
  }
 }
 return null;
}
const allIds=new Set(allPools.flat().map(x=>x.def.id));const namedRefs=new Map(Object.entries(reference.refs));
assert.equal(namedRefs.size,238);
for(let star=1;star<=12;star++){
 const rows=allPools[star-1],namedIds=[...namedRefs].filter(([,refs])=>refs.some(r=>r[3]===star)).map(([id])=>id);
 const subtypes=new Map();
 for(const {gear,def} of rows){const subtype=def.slot+':'+kindFor(def);if(!subtypes.has(subtype))subtypes.set(subtype,[]);const actual=gearDef(d,gear);subtypes.get(subtype).push({id:def.id,weight:definitionWeight(d,actual),hands:weaponHands(d,actual,prototype.equipmentRulesGeneration)??null,usableJobs:usableJobs(gear).length});}
 console.log(JSON.stringify({kind:'categories',star,commonCount:rows.length,namedCount:namedIds.length,subtypes:Object.fromEntries(subtypes)}));
}
for(const [id,refs] of namedRefs){
 assert.ok(!allIds.has(id));
 const authored=NAMED_BALANCE.get(id),mint=mintNamed(id,refs);if(!mint){
  console.log(JSON.stringify({kind:'named_error',id,refs,reason:'current mint could not obtain expected id'}));continue;
 }
 const {gear,source}=mint,def=gearDef(d,gear);
 assert.equal(gear.rarity,'rare');assert.equal(gear.affixContext.designVersion,4);assert.equal(gear.namedBalanceGeneration,1);
 assert.equal(authored.star,def.star);assert.ok(Object.values(def.intrinsicEffects).some(v=>v>0));
 assert.ok(refs.every(r=>r[3]===def.star));
 const same=allPools[def.star-1].filter(({def:cd})=>cd.slot===def.slot&&kindFor(cd)===kindFor(def));
 const common=same.length?same:allPools[def.star-1].filter(({def:cd})=>cd.slot===def.slot);
 const comparison=[];
 for(const rarity of rarities)for(const enh of strength){
  const namedStats=stats(gear,rarity,enh);
  const ordinary=common.map(({gear})=>({id:gear.id,...stats(gear,rarity,enh)}));
  const dominatesNamed=ordinary.filter(s=>dominates(s,namedStats)).map(s=>s.id);
  const dominatedByNamed=ordinary.filter(s=>dominates(namedStats,s)).map(s=>s.id);
  comparison.push({rarity,enh,named:namedStats,ordinary,dominatesNamed,dominatedByNamed});
 }
 console.log(JSON.stringify({kind:'named',id,role:source.role,star:def.star,slot:def.slot,subtype:kindFor(def),
  concept:authored.concept,source,refs,rareGuarantee:cfg.namedMinimum,namedRarityWeights:source.role==='bounty'?BOUNTY_NAMED_RARITY_WEIGHTS:cfg.weights,
  usableJobs:usableJobs(gear),sameSubtype:same.length,ordinaryCount:common.length,comparison}));
}
