import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {loadLiveData} from '../equipment-affix-design/live-data.mjs';
import {affixV2CommonBasis, affixV2Material, affixV2Sample, affixWorkshopMultiplier,
  commonAffixV2Candidates, commonAffixV2Preview, derivedAffixV2Value, rollAffixV2} from '../../js/affix-rulebook-v2.js';
import {activeHandsGeneration, weaponHandsForGeneration} from '../../js/equipment-rulebook.js';
import {equipmentEffectValue} from '../../js/equipment-scaling.js';
import {equipmentPercentDisplay} from '../../js/equipment-effects.js';
import {essenceGradeId} from '../../js/essence-grades.js';
import {mechanics} from './mechanics.mjs';
import {rarityFirstTier} from '../../js/rarity-first.js';

const d=await loadLiveData();
const book=d.affixV2;
const stars=[1,2,3,4,5,6,7], workbook=affixWorkshopMultiplier(d,11);
assert(d.balance.loot_refresh.active && workbook>1);
const lanes={weapon:[...d.weaponTypes.keys()],shield:['shield'],head:['light','medium','heavy'],body:['light','medium','heavy'],
  arm:['light','medium','heavy'],cloak:['cloak'],accessory:['ring','bracelet','necklace','charm']};
const defs=Object.entries(lanes).flatMap(([slot,kinds])=>kinds.map(kind=>({slot,kind,
  ...(book.randomOnHit?.enabled?{onHitAffixGeneration:book.randomOnHit.generation}:{})})));
const raw=(def,row,p,mul=1)=>affixV2Sample(affixV2CommonBasis(d,def,row,'common'),()=>p,mul);
const hands=activeHandsGeneration(d);
const effective=(def,row,value)=>equipmentEffectValue(row.id,derivedAffixV2Value(d,def,{equipmentRulesGeneration:hands},row.id,value));
const pct=new Set(['percent','pp']);
const targeted={ELEM_DMG:.01,TYPE_BONUS:.01,ELEM_RES:.015,STATUS_RES:.015};
const scale=(star,row,mode)=>!row.starScale&&pct.has(row.unit)
  ? 1+(star-1)*(mode==='flat'?0:mode==='uniform'?.02:targeted[row.family]??0):1;
const proposed=(def,row,p,mul,mode)=> {
  const basis=affixV2CommonBasis(d,def,row,'common');
  basis.scale*=scale(def.star,row,mode);
  return affixV2Sample(basis,()=>p,mul);
};
const csv=(file,rows)=>{
  assert(rows.length);
  const cols=Object.keys(rows[0]);
  const escape=v=>'"'+String(typeof v==='number'?Math.round(v*1e6)/1e6:v??'').replaceAll('"','""')+'"';
  return writeFile(new URL(file,import.meta.url),cols.join(',')+'\n'+rows.map(r=>cols.map(k=>escape(r[k])).join(',')).join('\n')+'\n');
};
const mapPool=def=>{const map=new Map();for(const x of commonAffixV2Preview(d,def)) map.set(x.family,[...(map.get(x.family)??[]),x]);return map;};
const pools=defs.map(x=>mapPool({...x,star:4}));
const families=[], weights=[], ranges=[];
for(const f of book.families){
  const entries=[...book.registry.values()].filter(x=>x.family===f.id);
  const variants=entries.map(x=>x.id);
  const available=defs.flatMap((def,i)=>pools[i].has(f.id)?[def.slot]:[]);
  const authorOnly=variants.filter(id=>!pools.some(pool=>pool.get(f.id)?.some(x=>x.id===id)));
  assert(Object.hasOwn(mechanics,f.id),f.id);
  families.push({id:f.id,name:f.name,description:mechanics[f.id],unit:f.unit,ordinary_slots:[...new Set(available)].join('|'),
    variants:variants.join('|'),not_in_random_pool:authorOnly.join('|'),reference_min:f.min,reference_max:f.max,registry_cap:f.cap,
    cap_scope:f.scope,existing_star_scaling:f.starScale,existing_two_hand:f.twoHandScale,existing_workshop:f.workshopScale,
    existing_legacy_rarity_multiplier:f.rarityScale,proposal_step_pct:100*(targeted[f.id]??0)});
  for(const [i,def] of defs.entries()){
    const rows=pools[i].get(f.id)??[];
    if(rows.length)weights.push({family:f.id,slot:def.slot,kind:def.kind,variants:rows.length,weight:rows.reduce((s,x)=>s+x.weight,0),
      first_slot_fraction:rows.reduce((s,x)=>s+x.probability,0),leaf_weights:rows.map(x=>x.id+'='+x.weight.toFixed(5)).join('|')});
  }
  for(const [lane,predicate] of Object.entries({ordinary:x=>x.slot!=='accessory'||f.id!=='STATUS_ON_HIT',accessory:x=>x.slot==='accessory'&&f.id==='STATUS_ON_HIT'})){
    const choices=defs.flatMap((def,i)=>predicate(def)?(pools[i].get(f.id)??[]).slice(0,1).map(row=>({def,row})):[]);
    if(!choices.length)continue;
    // Prefer a genuine two-handed example where applicable: raw scale is the same across legal normal slots, except separate status lanes.
    const {def:sampleDef,row}=choices.find(({def})=>def.slot==='weapon'&&weaponHandsForGeneration(d,def,hands)===2)??choices[0];
    for(const star of stars){
      const def={...sampleDef,star};
      const txt=xs=>xs.join('–');
      ranges.push({id:f.id,lane:f.id==='STATUS_ON_HIT'?(lane==='accessory'?'accessory':'weapon'):'all_eligible',star,
        current_drop_raw:txt([0,1].map(p=>raw(def,row,p))),current_lv11_raw:txt([0,1].map(p=>raw(def,row,p,workbook))),
        current_lv11_example_display:txt([0,1].map(p=>equipmentPercentDisplay(effective(def,row,raw(def,row,p,workbook))))),
        display_example:def.slot+':'+def.kind,current_two_hand:row.twoHandScale&&def.slot==='weapon'&&weaponHandsForGeneration(d,def,hands)===2,
        uniform_drop_raw:txt([0,1].map(p=>proposed(def,row,p,1,'uniform'))),
        targeted_drop_raw:txt([0,1].map(p=>proposed(def,row,p,1,'targeted')))});
    }
  }
}
const essence=[];
for(const {id:family,name} of d.essences.families)for(let grade=1;grade<=5;grade++)for(const def of defs){
  const material=d.materials.get(essenceGradeId(family,grade));
  assert(material);
  const sample=affixV2Material(d,{...def,star:1},material);
  if(!sample.preferred.length)continue;
  assert(stars.every(star=>affixV2Material(d,{...def,star},material).preferred.join('|')===sample.preferred.join('|')));
  essence.push({family,name,grade,slot:def.slot,kind:def.kind,preferred:sample.preferred.join('|'),
    weight_by_star:stars.map(star=>affixV2Material(d,{...def,star},material).weight).join('|')});
}

const catalogOnly=process.argv.includes('--catalog-only');
await Promise.all([csv('families.csv',families),csv('weights.csv',weights),csv('ranges.csv',ranges),csv('essences.csv',essence)]);
console.log({families:families.length,variants:book.registry.size,ranges:ranges.length,weights:weights.length,essences:essence.length});
if(catalogOnly)process.exit(0);
const rngFor=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
const modes=['flat','uniform','targeted'];
const metrics=[];
const probeKeys=['STR','HP','CRT','MAGIC_DMG','ELEM_DMG','TYPE_BONUS','ELEM_RES','STATUS_RES','MP_SAVE','STATUS_ON_HIT'];
for(const star of stars)for(const quality of ['natural','origin']){
 const rng=rngFor(0xe225af0+star*313), n=1000;
 const squadGear=[['weapon','greatsword'],['head','heavy'],['body','heavy'],['arm','heavy'],['cloak','cloak'],['accessory','ring'],['accessory','ring']];
 const views=squadGear.map(([slot,kind])=>{
   const def=defs.find(x=>x.slot===slot&&x.kind===kind);
   const at={...def,star};
   return {def:at,rows:new Map(commonAffixV2Candidates(d,at).map(x=>[x.id,x]))};
 });
 const samples=new Map(probeKeys.map(key=>[key,modes.map(()=>[])]));
 for(let i=0;i<n;i++){
  const sums=new Map(probeKeys.map(key=>[key,modes.map(()=>new Map())]));
  for(const {def,rows} of views){
   const {slots}=rarityFirstTier({...d.balance.loot_refresh.rarityFirst,weights:d.balance.loot_refresh.rarityFirst.ordinaryWeights},rng);
   const result=rollAffixV2(d,def,'common',rng,{craftSlots:quality==='origin'?6:slots,captureQuality:true});
   for(const [id,position] of Object.entries(result.positions)){
    const row=rows.get(id), perMode=sums.get(row.family);
    if(!perMode)continue;
    modes.forEach((mode,j)=>{
      const value=effective(def,row,proposed(def,row,position,1,mode)), bucket=perMode[j];
      assert(mode!=='flat'||value===effective(def,row,result.affixes[id]));
      bucket.set(id,row.family==='STATUS_ON_HIT'?Math.max(bucket.get(id)??0,value):(bucket.get(id)??0)+value);
    });
   }
  }
  for(const [key,perMode] of sums) perMode.forEach((s,j)=>samples.get(key)[j].push(Math.max(0,...s.values())));
 }
 for(const [key,perMode] of samples){
  const cap=key==='STATUS_ON_HIT'?d.affixV2.combatLimits.onHitStatusPct:book.families.find(x=>x.id===key).cap;
  modes.forEach((mode,j)=>{
   const v=perMode[j].sort((a,b)=>a-b), mean=fn=>v.reduce((s,x)=>s+fn(x),0)/n;
   metrics.push({star,quality,key,mode,trials:n,coverage:mean(x=>Number(x>0)),mean_before_cap:mean(x=>x),p90_before_cap:v[Math.ceil(n*.9)-1],
    reference_cap:cap,share_at_or_above_cap:cap==null?null:mean(x=>Number(x>=cap)),mean_after_reference_cap:mean(x=>cap==null?x:Math.min(x,cap))});
  });
 }
}
const ceiling=[];
for(const [loadout,slots] of Object.entries({
 twoHand:[['weapon','greatsword']],
 dual:[['weapon','dagger'],['weapon','dagger']],
 shield:[['weapon','sword'],['shield','shield']],
})){
 for(const star of [1,7])for(const key of ['ELEM_DMG','TYPE_BONUS','ELEM_RES','STATUS_RES','STATUS_ON_HIT','CRT','MP_SAVE','FIRST_SPD']){
  for(const mode of modes){
   const build=[...slots,['head','heavy'],['body','heavy'],['arm','heavy'],['cloak','cloak'],['accessory','ring'],['accessory','ring']];
   const choices=build.map(([slot,kind])=>{
     const def={...defs.find(x=>x.slot===slot&&x.kind===kind),star};
     const chosen=commonAffixV2Candidates(d,def).find(x=>x.family===key);
     return chosen?effective(def,chosen,proposed(def,chosen,1,workbook,mode)):0;
   });
   const cap=key==='STATUS_ON_HIT'?book.combatLimits.onHitStatusPct:book.families.find(x=>x.id===key).cap;
   const sum=key==='STATUS_ON_HIT'?Math.max(...choices):choices.reduce((a,b)=>a+b,0);
   ceiling.push({loadout,star,key,mode,positive_slots:choices.filter(x=>x>0).length,total_raw_effective:sum,
    reference_cap:cap,headroom_to_cap:cap==null?null:cap-sum});
  }
 }
}
await Promise.all([csv('stack-ceiling.csv',ceiling),csv('sensitivity.csv',metrics)]);
console.log({cells:metrics.length,ceilings:ceiling.length});
