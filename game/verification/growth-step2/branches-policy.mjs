// Verification only: use the public workshop and battle APIs, not granted stock.
import { enemyIntent } from '../../js/battle.js';
import { maxHp } from '../../js/character.js';
import { availableAlchemyRecipes, brew, canBrew } from '../legacy-adventure-v3/workshop.js';

const tally=(obj,key,n=1)=>{obj[key]=(obj[key]??0)+n;};
export const OPTIONAL_SITES=Object.freeze({
  2:'map2_old_catacombs',3:'map2_windward_trail',4:'map3_moontide_altar',
  5:'map4_starfall_spring',6:'map4_primeval_dragon_den',
});
export const OPTIONAL_ALTERNATES=Object.freeze({5:'map5_abandoned_foundry',6:'map5_central_elevator'});

export function canTargetGuard(data, game, battle, base) {
  const index=battle.turn.i;
  if (!(base.type==='attack'||base.type==='skill'&&
      ['attack','status','fixed_damage','delayed'].includes(data.skills.get(base.skillId)?.kind))) return false;
  const actor=game.party[index];
  if(actor.hp/maxHp(data,actor)>.65 || (battle.allies[index].redesignGuard?.through??0)>=battle.round)return false;
  return battle.enemies.some(e=>e.hp>0 && Boolean(enemyIntent(data,e,battle.round).warning) &&
    e.redesignCharge?.skill.showTarget&&e.redesignCharge.targets.includes(index));
}

export function prepareBranchAlchemy(data, game, destinationStar, ledger, track=(_,fn)=>fn()) {
  ledger.prepareCalls=(ledger.prepareCalls??0)+1;
  const recipe=availableAlchemyRecipes(data,game)
    .filter(r=>r.result.startsWith('debuff_mag_')||r.result.startsWith('buff_def_'))
    .filter(r=>data.items.get(r.result)?.alchemyV2?.star<=destinationStar)
    .sort((a,b)=>data.items.get(b.result).alchemyV2.star-data.items.get(a.result).alchemyV2.star ||
      Number(a.result.startsWith('buff_'))-Number(b.result.startsWith('buff_')));
  if(!recipe.length){ledger.noPublishedRecipe=(ledger.noPublishedRecipe??0)+1;return null;}
  for(const r of recipe)if(game.items[r.result])return r.result;
  for(const r of recipe){
    if(!canBrew(data,game,r))continue;
    const before={items:game.items[r.result]??0,gold:game.gold,materials:{...game.storage.materials}};
    track('branchBrew',()=>brew(data,game,r));
    const materials=Object.fromEntries(Object.entries(before.materials).map(([id,n])=>[id,n-(game.storage.materials[id]??0)]).filter(([,n])=>n>0));
    (ledger.brews??=[]).push({item:r.result,produced:(game.items[r.result]??0)-before.items,gold:before.gold-game.gold,materials});
    return r.result;
  }
  ledger.notAffordable=(ledger.notAffordable??0)+1;
  return null;
}

export function branchAction(data, game, battle, options, base, variant, tallyState) {
  const guard=canTargetGuard(data,game,battle,base);
  if(guard)tally(tallyState,'guardWindows');
  const selected=variant.guard&&guard?{type:'redesignGuard'}:base;
  const damaging=base.type==='attack'||base.type==='skill'&&['attack','fixed_damage'].includes(data.skills.get(base.skillId)?.kind);
  if(!variant.alchemy||selected!==base||!damaging)return selected;
  const boss=battle.enemies.findIndex(e=>e.hp>0&&e.boss&&!e.bounty);
  if(boss<0||battle.round>2||(tallyState.alchemyUsed??0)>0)return selected;
  const candidate=options.items.filter(row=>!row.reason&&row.item.alchemyV2&&
    (row.item.id.startsWith('debuff_mag_')||row.item.id.startsWith('buff_def_')))
    .sort((a,b)=>b.item.alchemyV2.star-a.item.alchemyV2.star||
      Number(a.item.effect==='alchemy_buff')-Number(b.item.effect==='alchemy_buff'))[0]?.item;
  if(!candidate){tally(tallyState,'noStockAttackWindows');return selected;}
  tally(tallyState,'alchemyAttempts');
  return {type:'item',itemId:candidate.id,
    ...(candidate.effect==='alchemy_debuff'&&{target:boss})};
}
