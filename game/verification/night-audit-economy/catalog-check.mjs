// Catalog-only audit against actual preview/equipment calculation. No gear
// minted into a player save and no claim about battle or natural progression.
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {dropRefreshPool,dropRefreshNamed,dropRefreshPreview} from '../../js/drop-refresh.js';
import {affixV4Candidates} from '../../js/affix-design-v4.js';
import {ADVENTURE_DESIGN_V4 as V} from '../../js/adventure-design-v4-data.js';
import {STONE_V3 as S} from '../../js/adventure-stones-v3.js';
import {materialASite} from '../../js/material-economy-a.js';
import {gearDef,equipmentPerformance} from '../../js/character.js';
import {currentMonsterRole} from '../../js/enemy-placement-role.js';
const d=await loadLiveData(),nodes=d.worldRoutes.nodes.filter(n=>!n.pending);
const emit=(kind,row)=>console.log(JSON.stringify({kind,...row}));
emit('meta',{repoSha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),baseSha:'e0b3ab77a3144aa5bc10478431086e456a0f8592',command:'node game/verification/night-audit-economy/catalog-check.mjs'});
const byStar=[],allCommon=new Set(),allLegal=new Set(),invalid=[];
const commonStatRows=new Map();
const med=arr=>{arr.sort((a,b)=>a-b);const i=(arr.length-1)/2;return (arr[Math.floor(i)]+arr[Math.ceil(i)])/2;};
function collect(list){
 const keys=[...new Set(list.flatMap(v=>Object.keys(v)))];
 return Object.fromEntries(keys.map(k=>[k,med(list.map(v=>v[k]??0))]));
}
for(let star=1;star<=12;star++){
 const pool=dropRefreshPool(d,star),starLegal=new Set(),defs=[];
 for(const row of pool)for(const def of row.defs){
  allCommon.add(def.id);defs.push(def.id);
  const legal=affixV4Candidates(def);legal.forEach(t=>{starLegal.add(t.id);allLegal.add(t.id);});
  if(!legal.length||legal.some(t=>!S.imprintNames[S.targetFamily[t.id]])||def.unique||def.star!==star)invalid.push(def.id);
 }
 byStar.push({star,common:defs.length,subtypes:pool.length,targets:starLegal.size});
 for(const row of pool){
  const cells=[];
  for(const def of row.defs){
   const g=dropRefreshPreview(d,def,{introEquipmentTrial:true,cloakAccessoryTrial:true,lineupGeneration:d.dropRefreshRoleIdentityVersion});
   const performance=enh=>{g.enh=enh;g.rarity='common';g.dropRarityFill=d.balance.loot_refresh.rarityFirst.gapFill[0];return equipmentPerformance(d,null,g,undefined,{includeAptitude:false}).base;};
   const vals=[0,3,5,7,10].map(performance);
   const rare=enh=>{g.enh=enh;g.rarity='rare';g.dropRarityFill=d.balance.loot_refresh.rarityFirst.gapFill[2];return equipmentPerformance(d,null,g,undefined,{includeAptitude:false}).base;};
   const high=enh=>{g.enh=enh;g.rarity='legendary';g.dropRarityFill=d.balance.loot_refresh.rarityFirst.gapFill[4];return equipmentPerformance(d,null,g,undefined,{includeAptitude:false}).base;};
   cells.push({id:def.id,slot:def.slot,kind:def.kind,star,common:vals,rare:[rare(0),rare(5)],legendary:[high(0),high(5)]});
  }
  const c={star,subtype:row.category+':'+row.kind,items:cells.length,medianBase:[0,1,2,3,4].map(i=>collect(cells.map(x=>x.common[i]))),medianRare:[0,1].map(i=>collect(cells.map(x=>x.rare[i]))),medianLegendary:[0,1].map(i=>collect(cells.map(x=>x.legendary[i])))};
  commonStatRows.set(star+'|'+c.subtype,c);
  emit('common-stats',c);
 }
}
emit('common-coverage',{byStar,distinct:allCommon.size,allLegal:allLegal.size,missingTargets:Object.keys(V.targets).filter(x=>!allLegal.has(x)),invalid});
const inversions=[];
for(const c of commonStatRows.values()){
 if(c.star===1)continue;
 const old=commonStatRows.get((c.star-1)+'|'+c.subtype);if(!old)continue;
 const keys=Object.keys(c.medianBase[0]).filter(k=>c.medianBase[0][k]>0&&(old.medianBase[0][k]??0)>0);
 for(const k of keys){
   const current=c.medianBase[0][k],previous=old.medianBase[2][k];
   inversions.push({star:c.star,subtype:c.subtype,stat:k,current,previous,previousUnenhanced:old.medianBase[0][k],difference:current-previous,inverted:current<previous,previousRare5:old.medianRare[1][k]??null});
 }
}
emit('adjacent-comparison',{counts:inversions.length,inverted:inversions.filter(x=>x.inverted).length,equal:inversions.filter(x=>x.difference===0).length,details:inversions});
const uniqueRefs=new Map(),missing=[];
for(const n of nodes){
 const ids=new Set((n.habitat??[]).map(x=>x.id));
 n.bounties.forEach(b=>ids.add(b.id));
 const rows=d.dungeonFloors.filter(r=>r.dungeonId===n.id);
 for(const r of rows){ for(const id of r.worldFixedEncounter?.enemies??[])ids.add(id); for(const p of r.worldEncounter?.formation?.patterns??[])for(const id of p.enemies)ids.add(id); }
 for(const id of ids){
  const role=n.bounties.some(b=>b.id===id)?'bounty':currentMonsterRole(d,id);
  const defs=['midboss','boss','bounty'].includes(role)?dropRefreshNamed(d,id,n.rank).map(x=>x.def):[d.extraNamedDrops?.get(id+':'+n.rank)?.def].filter(Boolean);
  for(const def of defs)if(def?.unique){const refs=uniqueRefs.get(def.id)??[];refs.push([n.id,id,role,n.rank]);uniqueRefs.set(def.id,refs);}
 }
}
emit('named-refs',{count:uniqueRefs.size,refs:Object.fromEntries(uniqueRefs)});
