// Design-only verifier. Run with Node.js; no packages required.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const M=JSON.parse(fs.readFileSync(new URL('./boss-unique-design.json',import.meta.url),'utf8'));
const round=(x,n=1)=>Math.round(x*10**n)/10**n;
const close=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-6, msg+': '+a+' vs '+b);
assert.equal(M.groups.length,30);
assert.equal(M.reserve_groups.length,18);
assert.equal(M.equipment.length,42);
assert.equal(M.groups.filter(g=>g.legend).length,27);
assert.equal(M.equipment.filter(g=>g.recipe.legend).length,39);
assert.equal(new Set(M.groups.map(g=>g.code)).size,30);
assert.equal(new Set(M.equipment.map(g=>g.code)).size,42);
assert.equal(new Set(M.equipment.map(g=>g.provisional_item_id)).size,42);
assert.equal(M.equipment.filter(g=>g.category==='weapon').length,21);
assert.equal(M.equipment.filter(g=>g.category==='accessory').length,7);
assert.equal(M.equipment.filter(g=>!['weapon','accessory'].includes(g.category)).length,14);
const usage=new Map();
for(const r of M.equipment){
  const g=M.groups.find(g=>g.code===r.group);
  assert.ok(g&&r.effect&&r.recipe.main.enemy_id===g.main.enemy_id);
  assert.equal(r.source_star,g.source_star);
  assert.equal(r.gear_star,r.category==='accessory'?r.source_star:Math.min(12,r.source_star+1));
  for(const [k,v] of Object.entries(r.reference_base_after_quality_removal))assert.equal(r.base[k],Math.round(v*r.base_multiplier),r.code+': '+k);
  assert.equal(r.recipe.co_boss_materials.length,g.co_bosses.length);
  assert.equal(r.recipe.support_materials.length,r.source_star===2?1:2);
  const nodes=new Set([r.recipe.main.dungeon_id]);
  for(const s of r.recipe.support_materials){
    assert.ok(!nodes.has(s.dungeon_id));
    assert.ok(s.star<=r.source_star&&s.star>=Math.max(2,r.source_star-2));
    assert.equal(s.existing_rare_rate,.5);
    nodes.add(s.dungeon_id);
    usage.set(s.enemy_id,(usage.get(s.enemy_id)||0)+1);
  }
  assert.equal(r.recipe.main.existing_rare_rate,.5);
  assert.ok(r.recipe.co_boss_materials.every(s=>s.dungeon_id===r.recipe.main.dungeon_id&&s.quantity===1&&s.existing_rare_rate===.5));
  if(r.recipe.legend)assert.equal(r.recipe.legend.id,g.legend.id);
}
assert.equal(usage.size,55);
assert.equal(Math.max(...usage.values()),3);
const tier=rank=>rank<=3?0:rank<=6?1:rank<=9?2:3;
function requirements(r,variant,search=false){
  const t=tier(r.source_star), cf=M.recipe_variants[variant];
  const ordinary=(s,q)=>({id:s.existing_rare_material_id,node:s.dungeon_id,q,p:search?.9:s.existing_rare_rate,legend:false});
  const req=[ordinary(r.recipe.main,cf.main_quantities[t]),...r.recipe.co_boss_materials.map(s=>ordinary(s,1)),...r.recipe.support_materials.map(s=>ordinary(s,M.recipe_variants.support_quantities[t]))];
  const p=cf.legend_rates_by_tier[t];
  if(p)req.push({id:'legend_'+r.group,node:r.recipe.main.dungeon_id,q:1,p,legend:true});
  if(variant==='C'){
    assert.equal(r.recipe.main.quantity,cf.main_quantities[t]);
    assert.ok(r.recipe.support_materials.every(s=>s.quantity===M.recipe_variants.support_quantities[t]));
    assert.equal(r.recipe.legend?.rate??0,p);
  }
  return req;
}
function separate(req){
  const by=new Map();
  for(const x of req){
    const node=by.get(x.node)||new Map();
    if(node.has(x.id)){const a=node.get(x.id);assert.equal(a.p,x.p);a.q+=x.q;}
    else node.set(x.id,{...x});
    by.set(x.node,node);
  }
  return [...by.values()].map(x=>[...x.values()]);
}
function tail(n,q,p){
  if(q<=0)return 1;
  if(n<q)return 0;
  if(p===1)return 1;
  let prob=(1-p)**n,sum=prob;
  for(let j=1;j<q;j++){prob*=((n-j+1)/j)*p/(1-p);sum+=prob;}
  return Math.max(0,Math.min(1,1-sum));
}
function nodePMF(req,max=800){
  const p=[0];let last=0,mean=0;
  for(let n=1;n<=max;n++){
    const c=req.reduce((z,x)=>z*tail(n,x.q,x.p),1);
    p[n]=Math.max(0,c-last);mean+=n*p[n];last=c;
    if(1-c<1e-12)break;
  }
  assert.ok(1-last<1e-9,'truncated node distribution');
  return {p,mean};
}
function distribution(req){
  let p=[1],mean=0;
  for(const node of separate(req)){
    const b=nodePMF(node);mean+=b.mean;
    const q=Array(p.length+b.p.length-1).fill(0);
    for(let i=0;i<p.length;i++)if(p[i]>0)for(let j=0;j<b.p.length;j++)q[i+j]+=p[i]*b.p[j];
    p=q;
  }
  const quant=t=>{let s=0;for(let i=0;i<p.length;i++){s+=p[i];if(s>=t)return i;}throw Error('quantile truncation');};
  return {mean,p50:quant(.5),p90:quant(.9),p95:quant(.95),prob30:p.slice(0,31).reduce((s,x)=>s+x,0)};
}
for(const variant of ['A','B','C','C_search_upper_bound']){
  const search=variant==='C_search_upper_bound',v=search?'C':variant,key=search?'Csearch':variant;
  const values=M.equipment.map(r=>{
    const computed=distribution(requirements(r,v,search)),stored=r.simulated[variant];
    for(const k of ['mean','p50','p90','p95','prob30'])close(computed[k],stored[k],r.code+':'+variant+':'+k);
    return computed;
  });
  const req=M.equipment.flatMap(r=>requirements(r,v,search)),full=M.simulation.full_collection[key],groups=separate(req);
  assert.equal(groups.length,full.nNodes);
  assert.equal(req.filter(x=>!x.legend).reduce((s,x)=>s+x.q,0),full.ordinaryTotal);
  assert.equal(req.filter(x=>x.legend).reduce((s,x)=>s+x.q,0),full.legendTotal);
  const mean=groups.reduce((sum,node)=>sum+nodePMF(node).mean,0);
  close(mean,full.mean,'full collection '+variant);
  const single=values.reduce((sum,v)=>sum+v.mean,0)/values.length;
  close(single,M.simulation.summary[key].all.mean,'per-item mean '+variant);
  console.log(variant+': per item '+round(single)+' successful clears, full='+round(mean));
}
// Prior natural clears with independently retained ordinary drops, legend always retained.
function bin(n,p){const a=[(1-p)**n];for(let i=1;i<=n;i++)a.push(a[i-1]*(n-i+1)/i*p/(1-p));return a;}
const combined=separate(M.equipment.flatMap(r=>requirements(r,'C')));
for(const datum of M.simulation.natural_progression){
  let extra=0;
  for(const group of combined){
    const deps=group.map(x=>({...x,prev:bin(datum.prior,x.legend?x.p:x.p*datum.retained)}));
    for(let n=0;n<800;n++){
      const c=deps.reduce((a,x)=>a*x.prev.reduce((z,p,k)=>z+p*tail(n,x.q-k,x.p),0),1);
      extra+=1-c;
      if(1-c<1e-12)break;
    }
  }
  assert.equal(round(extra),datum.extra);
}
console.log('PASS: 30 groups, 42 items, 27 legend sources, 18 reserved groups; recipe probabilities and all reported full/natural means reproduced.');
