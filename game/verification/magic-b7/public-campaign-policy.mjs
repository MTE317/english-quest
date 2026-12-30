// Verification policy adapters only. All offers, prices, payment and exact
// focus eligibility come from the same public functions used by departure UI.
import {adventureContextV4,quoteAdventureEffectsV4,ADVENTURE_SLOTS_V4} from '../../js/adventure-effects-v4.js';
import {validateFocus} from '../../js/fixed-equipment-drops.js';
import {matchesDropFocus} from '../../js/fixed-equipment-focus.js';
import assert from 'node:assert/strict';
import {JOB_ARENA_TIERS,arenaGateStatus} from '../../js/arena-jobs.js';
import {CHAMPION_TIERS,championCanChallenge} from '../../js/arena-champions.js';

export function publicEquipmentFocus(data,node,{kind,weaponStar,quality,enabled=true}){
  if(!enabled)return null;
  const precise={category:'weapon',mode:'precise',subtype:kind};
  if(kind&&(weaponStar<node.rank||quality<2)&&data.fixedEquipmentCatalog.atStar(node.rank).some(row=>matchesDropFocus(row,precise)))
    return validateFocus(data.fixedEquipmentCatalog,node.rank,precise);
  return validateFocus(data.fixedEquipmentCatalog,node.rank,{category:'weapon',mode:'category'});
}

export function publicDepartureSelection(data,game,node,{mode,slots,budget,tough,progression}){
  assert(['standard','none'].includes(mode));
  assert(Number.isInteger(slots)&&slots>=0&&slots<=ADVENTURE_SLOTS_V4.length);
  const ctx=adventureContextV4(data,game,node.id),chosen=[];
  assert(ctx.fixedEquipment);
  let quote=quoteAdventureEffectsV4(game,ctx,chosen);
  const limit=Math.min(game.gold*budget,game.gold-data.worldRoutes.expeditionFee);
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
