// Economy-only replay of real measured town material balances; no claims of
// battle wins, future acquisition or item use. Repeat actual brew transactions.
import {readFile} from 'node:fs/promises';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {ALCHEMY_TIERS} from '../../js/alchemy-v2.js';
import {canBrew,brew,brewMaterials} from '../legacy-adventure-v3/workshop.js';
import {manaPlan} from '../../js/mana.js';
const source=JSON.parse(await readFile(new URL('../step8-natural/results/phase-boundaries.json',import.meta.url)));
const data=await loadLiveData();
const out=[];
const reserve=12; // 6 weapon +1/+3 milestones, 1+1 each
for(const [c,stages] of Object.entries(source)){
 for(const [starS,x] of Object.entries(stages)){
  const star=Number(starS),tier=ALCHEMY_TIERS.find(t=>t.minStar<=star&&t.maxStar>=star);if(!tier)continue;
  const raw={gold:x.gold,storage:{materials:structuredClone(x.materials)},items:structuredClone(x.items)};
  const current=manaPlan(raw.storage.materials,star,reserve).available;
  for(const mode of ['current','essence-1','essence-1-reserve']){
   const d={...data,alchemyRecipes:data.alchemyRecipes.map(r=>mode!=='current'&&r.result.startsWith('reward_essence_')?{...r,materials:r.materials.replace(/(mana_band_\d+_\d+):2/,'$1:1')}:r)};
   const g=structuredClone(raw);
   const request=['offense','status_guard',...Array.from({length:3},()=>['reward_gold','reward_essence']).flat()];
   const brewed={},skipped={missing:0,reserve:0,stock:0};
   for(const family of request){
    const id=family+'_g'+tier.grade,r=d.alchemyRecipes.find(x=>x.result===id);
    if(g.items[id]>0){g.items[id]--;skipped.stock++;continue;} // use existing stock in hypothetical request
    if(!canBrew(d,g,r)){skipped.missing++;continue;}
    if(mode==='essence-1-reserve'&&family.startsWith('reward_')){
      const quote=brewMaterials(d,g,r),next={...g.storage.materials};
      for(const [id,n] of Object.entries(quote.payment))next[id]-=n;
      const now=manaPlan(g.storage.materials,star,reserve).available,after=manaPlan(next,star,reserve).available;
      if(after<Math.min(now,reserve)){skipped.reserve++;continue;}
    }
    brew(d,g,r);g.items[id]--;brewed[family]=(brewed[family]??0)+1;
   }
   out.push({case:c,star,mode,availableBefore:current,availableAfter:manaPlan(g.storage.materials,star,reserve).available,rawManaBefore:Object.entries(raw.storage.materials).filter(([k])=>k.startsWith('mana_star_')).reduce((a,[,n])=>a+n,0),rawManaAfter:Object.entries(g.storage.materials).filter(([k])=>k.startsWith('mana_star_')).reduce((a,[,n])=>a+n,0),goldSpent:raw.gold-g.gold,brewed,skipped});
  }
 }
}
console.log(JSON.stringify(out,null,2));
