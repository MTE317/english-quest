import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { LINEUP_V2 } from '../../js/drop-lineup-v2-data.js';
import { dropRefreshBrandWeight, dropRefreshPool, rollDropRefreshGearSet } from '../../js/drop-refresh.js';
import { namedPlacements } from '../drop-refresh/lineup-audit.mjs';
import { equipmentPerformance, gearDef } from '../../js/character.js';
import { seededRng } from '../../tests/helpers.js';

const rates={common:0,rare:.7,origin:.999999};
export function mint(data,id,star,generation,rarity='common',named,seed=19) {
  let draws,weight,expected=named?'rare':rarity;
  if(named){
    const n=named.candidates.findIndex(x=>x.def.id===id);
    const total=named.candidates.reduce((sum,x)=>sum+x.weight,0);
    draws=[0,(named.candidates.slice(0,n).reduce((s,x)=>s+x.weight,0)+named.candidates[n].weight/2)/total,rates[rarity]];
    if(rarity==='origin')expected='origin';
  } else {
    const row=dropRefreshPool(data,star,generation).find(x=>x.defs.some(d=>d.id===id));
    assert.ok(row,id);
    const w=d=>dropRefreshBrandWeight(data,d,generation), at=row.defs.findIndex(d=>d.id===id);
    draws=[0,0,(row.defs.slice(0,at).reduce((s,d)=>s+w(d),0)+w(row.defs[at])/2)/row.defs.reduce((s,d)=>s+w(d),0),rates[rarity]];
    weight=x=>Number(x===row);
  }
  const enemy=named?{monsterId:named.id,boss:named.role==='boss',bounty:named.role==='bounty'}:{monsterId:'slime'};
  const rng=seededRng(seed);
  const item=rollDropRefreshGearSet(data,{},enemy,star,()=>draws.shift()??rng(),weight,true,false,{lineupGeneration:generation})[0];
  assert.equal(item?.id,id);
  assert.equal(item.rarity,expected);
  return item;
}
const kind=d=>d.armorWeight?d.armorWeight+':'+d.slot:d.kind??d.slot;
const group=(data,star,generation)=>dropRefreshPool(data,star,generation);
const share=(data,id,star,generation)=>{
  const rows=group(data,star,generation);
  const row=rows.find(x=>x.defs.some(d=>d.id===id));
  const w=d=>dropRefreshBrandWeight(data,d,generation);
  return row?row.weight/rows.reduce((n,x)=>n+x.weight,0)*w(row.defs.find(d=>d.id===id))/row.defs.reduce((s,d)=>s+w(d),0):0;
};
const six=p=>1-(.25*(1-p)**2+.50*(1-p)**3+.25*(1-p)**4)**6;
const perf=(data,item,enh=0)=>equipmentPerformance(data,{equipmentRulesGeneration:1},{...item,enh},undefined,{includeAptitude:false});
const safeIdSort=(a,b)=>a.localeCompare(b,'en');
const stable=v=>JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a],[b])=>safeIdSort(a,b))));
const clean=(row)=>row==null?'':String(row);
function csv(rows) {
  const keys=Object.keys(rows[0]);
  return '\uFEFF'+keys.join(',')+'\n'+rows.map(r=>keys.map(k=>'"'+clean(r[k]).replaceAll('"','""')+'"').join(',')).join('\n')+'\n';
}
export function evaluate(data) {
  const named=new Map(), baseline=new Map(), latest=new Map(), coverage=[], proposals=new Map(LINEUP_V2.map(r=>[r[0],r]));
  for(const source of namedPlacements(data))
    for(const c of source.candidates) named.set(c.def.id,source);
  for(let s=1;s<=7;s++){
    for(const row of group(data,s,1))for(const d of row.defs)baseline.set(d.id,d);
    for(const row of group(data,s,2))for(const d of row.defs)latest.set(d.id,d);
    for(const row of group(data,s,2)){
      const old=group(data,s,1).find(x=>x.category===row.category&&x.kind===row.kind);
      const themes=row.defs.filter(d=>{const item=mint(data,d.id,s,2);const resolved=gearDef(data,item);return resolved.addedElement||Object.keys(perf(data,item).fixed).length;});
      coverage.push({star:s,category:row.category,kind:row.kind,before:old?.defs.length??0,after:row.defs.length,themed:themes.length});
    }
  }
  const ids=[...new Set([...latest.keys(),...named.keys()])];
  const normalNames=new Set(), rows=[];
  for(const id of ids){
    const n=named.get(id);
    const d=latest.get(id)??n.candidates.find(x=>x.def.id===id).def;
    const old=baseline.has(id)||n?mint(data,id,d.star,1,'common',n):null;
    const now=mint(data,id,d.star,2,'common',n);
    const oldName=old?gearDef(data,old).name:null;
    const current=gearDef(data,now);
    assert(!normalNames.has(current.name),current.name+' duplicate displayed name for '+id);
    normalNames.add(current.name);
    assert.equal(d.star,current.star,id);
    const p0=perf(data,now), pold=old?perf(data,old):null;
    const p=share(data,id,d.star,1),q=share(data,id,d.star,2);
    const profile=(version)=>JSON.stringify(Object.fromEntries(['common','rare','origin'].flatMap(rarity=>{
      const item=mint(data,id,d.star,version,rarity,n);
      const enh={common:0,rare:3,origin:10}[rarity];
      return [[item.rarity+'+'+enh,perf(data,item,enh).base]];
    })));
    rows.push({id,star:d.star,kind:kind(d),pool:n?'named':'ordinary',before_name:oldName,after_name:current.name,
      before_fixed:pold&&stable(pold.fixed),after_fixed:stable(p0.fixed),
      before_element:old?gearDef(data,old).addedElement:null,after_element:current.addedElement,
      before_base:old?profile(1):null,after_base:profile(2),
      before_slot_pct:(100*p).toFixed(4),after_slot_pct:(100*q).toFixed(4),
      before_6wins_pct:(100*six(p)).toFixed(4),after_6wins_pct:(100*six(q)).toFixed(4),
      note:proposals.get(id)?.at(-1)??''});
  }
  return {rows,coverage};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const d=await loadLiveData(), {rows,coverage}=evaluate(d);
  console.log('ordinary',rows.filter(x=>x.pool==='ordinary').length,'named',rows.filter(x=>x.pool==='named').length,
    'fixed/base differences',rows.filter(x=>x.before_name&&(x.before_base!==x.after_base||x.before_fixed!==x.after_fixed||x.before_element!==x.after_element)).length);
  if(process.argv.includes('--write')) {
    for(const [name,value] of [['equipment-before-after.csv',rows],['category-coverage.csv',coverage]])
      writeFileSync(new URL(name,import.meta.url),csv(value));
  }
}
