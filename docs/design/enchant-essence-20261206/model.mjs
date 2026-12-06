import {readFileSync} from 'node:fs';
import {data,family} from './common.mjs';
export const P=JSON.parse(readFileSync(new URL('./proposal.json',import.meta.url)));
export const prefers=(id,list)=>list.includes(id)||list.includes(family(id));
export function pool(slot,weapon='sword',preferred=[],boost=1,exclude=[]){return P.families.filter(f=>f.common&&P.slotWeights[f.id][slot]>0).map(f=>{
 const w=f.weight*P.slotWeights[f.id][slot]*(slot==='weapon'?(P.weaponWeights[weapon]?.[f.id]??1):1);
 // Divide by ORIGINAL target count so excluded IDs do not inflate remaining IDs.
 const ids=f.targets.map(t=>f.id+(t?':'+t:''));
 const options=ids.filter(id=>!exclude.includes(id)).map(id=>({id,weight:w/ids.length*(prefers(id,preferred)?boost:1)}));
 return {f,options,weight:options.reduce((s,x)=>s+x.weight,0)};
}).filter(g=>g.options.length);}
function pick(list,total,rng){let x=rng()*total;for(const g of list)if((x-=g.weight)<0)return g;return list.at(-1);}
export function draw(groups,n,rng,{rareMaterial=false,preferred=[],rareBudget=1}={}){
 const available=groups.slice(),out=[];
 for(let i=0;i<n;i++){
  if(!available.length)throw Error('candidate exhaustion');
  let p=available;
  if(rareMaterial&&i<rareBudget&&rng()<.65){const restricted=available.map(g=>({...g,options:g.options.filter(o=>prefers(o.id,preferred))})).map(g=>({...g,weight:g.options.reduce((s,o)=>s+o.weight,0)})).filter(g=>g.weight);if(restricted.length)p=restricted;}
  const group=pick(p,p.reduce((s,g)=>s+g.weight,0),rng),option=pick(group.options,group.weight,rng);
  out.push({id:option.id,f:group.f,q:rng()});available.splice(available.findIndex(g=>g.f.id===group.f.id),1);
 }
 return out;
}
export function value(f,q,{star=1,rarity='common',workshop=1,enh=0,hands=1,twoHand=P.twoHand,version='proposed'}={}){
 let v=f.min+(f.max-f.min)*q;
 if(f.starScale)v*=data.equipmentTiers.get(star).affixScale;
 if(f.rarityScale)v*=data.rarityTable.find(r=>r.id===rarity)?.effectMul??1;
 if(f.workshopScale)v*=version==='current'?Number(data.enchantGrades[workshop-1].value_mul):P.workshop[workshop-1];
 if(f.enhanceScale)v*=enh>=10?1.1:enh>=5?1.05:1;
 if(f.twoHandScale&&hands===2)v*=twoHand;
 return Math.round(v*10)/10;
}
export const count=(ri,rng)=>P.commonCounts[ri][0]+Math.floor(rng()*3);

export function drawUnique(def,rng,{preferred=[],boost=1,rareMaterial=false}={}){
 const available=Object.entries(def.proposedUniquePool).map(([id,range])=>({id,range,weight:rareMaterial?1:prefers(id,preferred)?boost:1}));
 const selected=[];let spentPriority=false;
 for(let n=2+Math.floor(rng()*3);n>0;n--){let p=available;const matching=p.filter(x=>prefers(x.id,preferred));
  if(rareMaterial&&!spentPriority&&matching.length){spentPriority=true;if(rng()<.65)p=matching;}
  const item=pick(p,p.reduce((s,x)=>s+x.weight,0),rng);selected.push({id:item.id,origin:'unique',q:rng(),range:item.range});available.splice(available.findIndex(x=>x.id===item.id),1);
 }
 const slot=['head','body','arm'].includes(def.slot)?'armor':def.slot;
 const extras=draw(pool(slot,'sword',preferred,rareMaterial?1:boost,[...Object.keys(def.fixed),...selected.map(x=>x.id)]),Math.floor(rng()*3),rng,{rareMaterial:rareMaterial&&!spentPriority,preferred,rareBudget:1});
 return [...selected,...extras.map(x=>({...x,origin:'common'}))];
}
