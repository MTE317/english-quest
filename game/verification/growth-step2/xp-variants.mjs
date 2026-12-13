// For review simulations only; the browser never imports this module.
import {dropRefreshRole} from '../../js/drop-refresh.js';
import {SMOOTH_XP_EXPR} from '../growth-step25/reference.mjs';
import {fixedBattleRewards} from '../../js/monster-rewards.js';

export const XP_VARIANTS=['A','B','C','D','E','P'];
const assertVariant=variant=>{
  if(!XP_VARIANTS.includes(variant)) throw new RangeError('Unknown XP variant: '+variant);
};
export function xpVariantData(data,variant='A'){
  assertVariant(variant);
  if(variant==='A'||variant==='D')return data;
  const player=data.balance.player, current=String(player.xp_to_next);
  let xp_to_next;
  if(variant==='P')xp_to_next=SMOOTH_XP_EXPR;
  else if(variant==='E'){
    // Match the live curve through Lv10, then add 150 EXP for each extra level.
    xp_to_next='('+current.replace(/\bLv\b/g,'min(Lv, 10)')+') + 150 * max(0, Lv - 10)';
  }else{
    // The integer level threshold changes marginal EXP, not cumulative EXP.
    // Round the current live amount first, then apply the requested percentage.
    const reduction=variant==='B'?.25:.5;
    xp_to_next='round('+current+') * (1 - '+reduction+' * min(1, max(0, Lv - 9)))';
  }
  return {...data,balance:{...data.balance,player:{...player,xp_to_next}}};
}

/**
 * Scoped to one actual battle. The ordinary and elite combat group is eligible;
 * seasonal substitutes count as ordinary. No fixed boss/bounty battle (including
 * escorts) is boosted, even if an enemy ID also occurs in a random formation.
 * Pass this data to the native reward calculator / victory settlement once.
 */
export function xpVariantRewardData(data,{variant='A',dungeonId,star,enemies,encounterKind,practice=false}={}){
  assertVariant(variant);
  if(variant!=='D'||practice||!enemies?.length||encounterKind==='bounty')return data;
  const routes=data.worldRoutes;
  if(routes?.version!==2||routes.layout!=='map1'||routes.legacyMap1Encounter)return data;
  const node=routes.nodes.find(n=>n.id===dungeonId&&!n.pending);
  if(!node||node.rank<2||node.rank>7||(star!=null&&star!==node.rank))return data;
  if(!enemies.every(enemy=>!enemy.boss&&!enemy.bounty&&['normal','strong'].includes(dropRefreshRole(data,enemy))))return data;
  const fixed=fixedBattleRewards(data,enemies,dungeonId);
  if(!fixed?.some(Boolean))return data;
  const publicMonsterFixedRewards={...data.publicMonsterFixedRewards};
  const seen=new Set();
  for(const [i,enemy] of enemies.entries()){
    if(!fixed[i]||seen.has(enemy.monsterId))continue;
    seen.add(enemy.monsterId);
    const source=data.publicMonsterFixedRewards?.[enemy.monsterId]??data.monsters.get(enemy.monsterId);
    const ap=source.ap??source.baseAp;
    publicMonsterFixedRewards[enemy.monsterId]={exp:Math.round(fixed[i].exp*1.25),ap};
  }
  return {...data,publicMonsterFixedRewards};
}
