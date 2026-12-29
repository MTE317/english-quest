// From the same frozen checkout and after the campaign's atomic checkpoints.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const load=p=>import(pathToFileURL(resolve(p)));
const {loadLiveData}=await load('game/verification/difficulty-design/live-data.mjs');
const {magicStoneCatalog}=await load('game/js/magic-stone-catalog.js');
const {magicStoneContext}=await load('game/js/magic-stone-town.js');
const {quoteMagicStoneCraft}=await load('game/js/magic-stone-transactions.js');
const cp=JSON.parse(readFileSync(process.argv[2],'utf8'));
const game=cp.game,d=await loadLiveData({fixedEquipmentPublicRelease:true});
const context=magicStoneContext(d,game);
const items=magicStoneCatalog.listItems(),diagnostics={};
for(const [key,filter] of [
 ['lowCommon',x=>x.rank==='low'&&x.group==='all'],
 ['lowWeapon',x=>x.rank==='low'&&x.group!=='all'],
 ['mid',x=>x.rank==='mid'],['high',x=>x.rank==='high'],
]){
 const entries=items.filter(filter).map(item=>{
  const recipe=context.recipes.get(item.itemId);
  const options=recipe.options.map((_,recipeIndex)=>quoteMagicStoneCraft(game,context,{itemId:item.itemId,recipeIndex,qty:1}));
  const ready=options.some(q=>q.payments.every(p=>!p.missing));
  const affordable=options.some(q=>q.affordable);
  const policyAffordable=options.some(q=>q.affordable&&game.gold-q.gold>=Math.max(2000,game.gold*.5));
  return {itemId:item.itemId,ready,affordable,policyAffordable,minimumMissingOption:options.map(q=>q.materials.filter(p=>p.missing).map(p=>p.id)).sort((a,b)=>a.length-b.length)[0]};
 });
 const blockers={};
 for(const e of entries)if(!e.ready)for(const id of e.minimumMissingOption){const family=id.startsWith('ms_core_')?'core':id.startsWith('ms_imprint_')?'imprint':id.startsWith('ms_unique_')?'unique':id.startsWith('ms_catalyst_')?'catalyst':'other';blockers[family]=(blockers[family]??0)+1;}
 diagnostics[key]={items:entries.length,materialsReady:entries.filter(e=>e.ready).length,affordable:entries.filter(e=>e.affordable).length,policyAffordable:entries.filter(e=>e.policyAffordable).length,blockers,entries};
}
writeFileSync(process.argv[3],JSON.stringify({baselineSHA:cp.baselineSHA,trip:cp.trip,gold:game.gold,cores:Object.fromEntries(Object.entries(game.storage.materials).filter(([id])=>id.startsWith('ms_core_'))),stones:game.magicStoneV1.instances,diagnostics},null,2)+'\n');
