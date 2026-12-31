// Verification policy adapters only. Offers, prices and payment come from
// the public departure functions. Focus calculation is retained only for
// historical fixtures; current public expeditions have no focus selection.
import {adventureContextV4,quoteAdventureEffectsV4,ADVENTURE_SLOTS_V4} from '../../js/adventure-effects-v4.js';
import {validateFocus} from '../../js/fixed-equipment-drops.js';
import {matchesDropFocus} from '../../js/fixed-equipment-focus.js';
import assert from 'node:assert/strict';
import {magicStoneRecipeUnlocked} from '../../js/magic-stone-unlocks.js';
import {JOB_ARENA_TIERS,arenaGateStatus} from '../../js/arena-jobs.js';
import {CHAMPION_TIERS,championCanChallenge} from '../../js/arena-champions.js';

export function campaignFocusMode({publicCampaign,fixedRelease,requested}){
  const mode=requested??(publicCampaign?'none':fixedRelease?'auto':'none');
  assert(['auto','none'].includes(mode)&&(!fixedRelease?mode==='none':true),'invalid equipment focus mode');
  assert(!publicCampaign||mode==='none','公開版では装備絞り込みは廃止済みです。FOCUS=none を指定してください。');
  return mode;
}

export function publicEquipmentFocus(data,node,{kind,weaponStar,quality,enabled=true}){
  if(!enabled)return null;
  const precise={category:'weapon',mode:'precise',subtype:kind};
  if(kind&&(weaponStar<node.rank||quality<2)&&data.fixedEquipmentCatalog.atStar(node.rank).some(row=>matchesDropFocus(row,precise)))
    return validateFocus(data.fixedEquipmentCatalog,node.rank,precise);
  return validateFocus(data.fixedEquipmentCatalog,node.rank,{category:'weapon',mode:'category'});
}

export function publicDepartureSelection(data,game,node,{mode,slots,budget,tough,progression}){
  assert(['standard','none','loot-search'].includes(mode));
  assert(Number.isInteger(slots)&&slots>=0&&slots<=ADVENTURE_SLOTS_V4.length);
  const ctx=adventureContextV4(data,game,node.id),chosen=[];
  assert(ctx.fixedEquipment);
  let quote=quoteAdventureEffectsV4(game,ctx,chosen);
  const limit=Math.min(game.gold*budget,game.gold-data.worldRoutes.expeditionFee);
  if(mode==='loot-search'){
    try {return {chosen:[{key:'loot_search'}],quote:quoteAdventureEffectsV4(game,ctx,[{key:'loot_search'}])};}
    catch(e){if(!/不足/.test(e.message))throw e;return {chosen,quote};}
  }
  if(mode==='none'||progression&&ctx.cleared&&game.gold<Math.max(12000,node.rank*2800))return {chosen,quote};
  const desired=[
    ...(ctx.hasDiscovery?[{key:'discovery'}]:[]),
    ...(tough?[{key:'offense',target:'physical'}]:[]),
    ...(ctx.hasMonster?[{key:'monster'}]:[]),
    ...(ctx.hasBounty?[{key:'bounty'}]:[]),
  ];
  for(const entry of desired){
    if(chosen.length>=slots)break;
    // A quote already checks owned materials. An unaffordable effect isn't
    // injected or replaced with a free version.
    let next;
    try{next=quoteAdventureEffectsV4(game,ctx,[...chosen,entry]);}
    catch(e){if(/不足/.test(e.message))continue;throw e;}
    if(next.gold>limit)continue;
    chosen.push(entry);quote=next;
  }
  return {chosen,quote};
}

export function campaignStopSatisfied(status,stopTarget){
  assert(['map20-main','first-regional-3','first-regional-12'].includes(stopTarget),stopTarget);
  return stopTarget==='map20-main'?status.endgameMainCleared:
    status.finalBossStar>=(stopTarget==='first-regional-3'?3:12);
}

// Accept a real earned town snapshot only. Later job gates may be observed
// before prerequisites are satisfied; keep the admission status, not an unlock.
export function observedArenaGates(data,game){
  return [...JOB_ARENA_TIERS,...CHAMPION_TIERS].flatMap(tier=>{
    const gate=JOB_ARENA_TIERS.includes(tier)?arenaGateStatus(game,tier.id):{available:championCanChallenge(data,game,tier.id)};
    return (gate.bossDefeated??gate.available)?[{id:tier.id,gate}]:[];
  });
}

// Explicit optional-fight policy. Only inspect party state visible to the
// player and the destination ★; no enemy identity, stats or roll lookahead.
export function bountyDecision(mode,{star,party}){
  assert(['all','skip','safe'].includes(mode));
  assert(party.length===6);
  if(mode==='all')return {choice:'challenge',reason:'all'};
  if(mode==='skip')return {choice:'skip',reason:'always_skip'};
  const checks=[
    [party.some(m=>m.hpRatio<=0||m.disabled),'not_all_acting'],
    [party.some(m=>m.hpRatio<.65),'member_hp'],
    [party.reduce((n,m)=>n+m.hpRatio,0)/party.length<.85,'party_hp'],
    [party.reduce((n,m)=>n+m.mpRatio,0)/party.length<.60,'party_mp'],
    [party.filter(m=>m.weaponStar>=star).length<4,'weapon_star'],
    [party.filter(m=>m.bodyStar>=Math.max(1,star-1)).length<4,'body_star'],
  ];
  const reason=checks.find(([bad])=>bad)?.[1];
  return reason?{choice:'skip',reason}:{choice:'challenge',reason:'prepared'};
}

// The live recipe predicate is authoritative after #1062. Keep the historical
// unlockStar filter only for legacy comparison contexts.
export function campaignCommonStoneRecipes(catalog,context,{newMagic=false}={}){
  return catalog.listItems().filter(item=>item.group==='all'&&item.cost===1
    &&(newMagic||item.unlockStar<=context.star)
    &&magicStoneRecipeUnlocked(context,context.recipes?.get(item.itemId)));
}
