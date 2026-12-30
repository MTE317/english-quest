// Current-public verification-only adapters. Historical B-7 data remain
// tied to their recorded source checkout; paid effects NEVER masquerade as
// today's free equipment focus.
import assert from 'node:assert/strict';
import {adventureContextV4,quoteAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {validateFocus} from '../../js/fixed-equipment-drops.js';
import {MAGIC_CORE_IDS,planMagicCorePayment} from '../../js/magic-stone-core-payment.js';
import {MAGIC_STONE_RECIPES} from '../../js/magic-stone-recipe-data.js';
export function focusForWeapon(data,node,kind) {
  if(kind&&data.fixedEquipmentCatalog.atStar(node.rank).some(x=>x.category==='weapon'&&x.subtype===kind))
    return validateFocus(data.fixedEquipmentCatalog,node.rank,{mode:'precise',category:'weapon',subtype:kind});
  return validateFocus(data.fixedEquipmentCatalog,node.rank,{mode:'category',category:'weapon'});
}
export function quoteLegalPaidEffects(data,game,node,desired,{slots=3,budget=game.gold}={}){
  assert(Number.isInteger(slots)&&slots>=0&&slots<=3);
  const ctx=adventureContextV4(data,game,node.id),chosen=[];
  let quote=quoteAdventureEffectsV4(game,ctx,[]);
  const rejected=[];
  for(const entry of desired){
    if(chosen.length>=slots)break;
    try{
      const q=quoteAdventureEffectsV4(game,ctx,[...chosen,entry]);
      if(q.gold>budget||q.gold+data.worldRoutes.expeditionFee>game.gold){rejected.push({entry,reason:'budget'});continue;}
      chosen.push(entry);quote=q;
    }catch(e){
      // Expected failure is insufficient actually available resources or
      // a currently inapplicable optional effect. Unknown errors surface.
      if(!/不足|対象がいません|道がありません/.test(e.message))throw e;
      rejected.push({entry,reason:e.message});
    }
  }
  return {chosen,quote,rejected};
}
export function currentPaidCandidates(ctx,{combat=false,bounty=false,monster=false}={}){
  return [
    ...(ctx.hasDiscovery?[{key:'discovery'}]:[]),
    ...(combat?[{key:'offense',target:'physical'}]:[]),
    ...(bounty&&ctx.hasBounty?[{key:'bounty'}]:[]),
    ...(monster&&ctx.hasMonster?[{key:'monster'}]:[]),
  ];
}
export function settlementFixtureCandidates(ctx,profile,trial){
  // Strictly synthetic paid-effect settlement reference, NOT earned
  // availability or a natural campaign. All used slots are quoted by game.
  if(profile==='none')return [];
  if(profile==='public-3slot')return [{key:'offense',target:'physical'},{key:'element_guard',target:'fire'},{key:'status_guard',target:'dot'}];
  if(profile==='public-reference')return currentPaidCandidates(ctx,{combat:trial%3!==0,bounty:trial%2===0,monster:true});
  throw Error('Obsolete effect profile. Use none/public-reference/public-3slot.');
}
export function assertUnpaidSettlementRows(rows,{allowHistorical=false,expectedSHA=null}={}){
  assert(rows.length,'no settlement rows');
  const provenance=new Set(rows.map(r=>r.baselineSHA??'historical-unknown'));
  assert.equal(provenance.size,1,'mixed measurement commits');
  if(expectedSHA)assert.equal([...provenance][0],expectedSHA,'settlement SHA differs from current engine');
  if(!allowHistorical)assert.ok(!provenance.has('historical-unknown'),'historical rows require explicit mode and cannot establish current economics');
  const sources=new Set(rows.map(r=>JSON.stringify([r.focusProfile??'legacy',r.highest??'same'])));
  assert.equal(sources.size,1,'mixed focus or endgame assumptions');
  for(const r of rows){
    assert.equal(r.kind,'settlement');
    assert.equal(r.effectProfile??'none','none','paid fixture rows cannot finance themselves from zero inventory');
    assert.equal(r.effectGold??0,0);
    assert.ok(!Object.keys(r.effectMaterials??{}).length);
    assert(Object.values(r.materials??{}).every(n=>Number.isSafeInteger(n)&&n>=0),'net debit cannot be resampled from empty stock');
  }
  return [...provenance][0];
}
export function coreCostsFromRecipes(recipes=MAGIC_STONE_RECIPES){
  return MAGIC_CORE_IDS.map(id=>{
    const amounts=new Set(recipes.flatMap(r=>r.options.flatMap(x=>x.filter(m=>m.id===id).map(m=>m.qty))));
    assert.equal(amounts.size,1,'core-only estimate requires one cost per rank');
    return [...amounts][0];
  });
}
export const currentCoreEquivalent=(stock,tier)=>planMagicCorePayment(stock,MAGIC_CORE_IDS[tier],1).equivalentOwned;
export function stopReached(target,status){
  if(target==='map20-main')return status.endgameMainCleared;
  if(target==='first-regional-3')return status.finalBossStar>=3;
  if(target==='first-regional-12')return status.finalBossStar>=12;
  throw Error('Unknown stop target: '+target);
}
