// Fresh preview state only. Native battle supplies real damage and resource ports.
export function soulCondition(b,actor,target,when) {
  const marked=b.allies[actor]?.soulMark?.target===target && b.enemies[target]?.hp>0;
  if(when==='bounty_mark') return marked;
  if(when==='bounty_mark_or_bind') return marked||Boolean(b.enemies[target]?.statuses?.bind);
  if(when==='preceded_self_heal') return b.allies[actor]?.advancedAction?.soulPrior==='heal';
}
const eligibleShot=skill=>Boolean(!skill?.isFinal&&skill?.effect?.tags?.includes('bounty_shot'));
export function soulSkillMultiplier(b,actor,skill) {
  const a=b.allies[actor], cost=skill?.effect?.rules?.soul_cost, spent=a.advancedAction?.soulPaid??0;
  const aim=eligibleShot(skill)?a.advancedAction?.soulAim??1:1;
  return (spent>0?(cost?.flat??(1+spent*(cost?.each??0))):1)*aim;
}
export function soulOutgoingBonus(b,actor,target,skill,elements,read) {
  const a=b.allies[actor], state=a.advancedAction;
  let bonus=0, accuracy=0;
  if(state?.soulPrior==='heal'&&skill?.effect?.tags?.includes('qigong')) bonus+=read('soul_cycle');
  if(state?.soulPaid>0&&skill?.effect?.rules?.soul_cost) bonus+=read('soul_paid_damage');
  if(elements.length===1&&elements[0]==='none') bonus+=read('soul_neutral_damage');
  if(soulCondition(b,actor,target,'bounty_mark')) accuracy+=read('soul_bounty_accuracy');
  for(const e of Object.values(a.masterEffects??{})) if(e.soulAccuracy?.target===target) accuracy+=e.soulAccuracy.rate;
  return {bonus,accuracy};
}
export function beginSoulAction(b,actor,skill) {
  const a=b.allies[actor], r=skill?.effect?.rules??{}, state=a.advancedAction;
  if(!state) return;
  state.soulOwnOpportunity=true;
  state.soulPrior=a.soulPrevious;
  if(a.soulAim) state.soulAim=eligibleShot(skill)?a.soulAim:1;
  delete a.soulAim;
  if(r.soul_cost) {
    state.soulPaid=Math.min(r.soul_cost.max,a.soul??0);
    if(state.soulPaid) a.soul-=state.soulPaid;
  }
}
export function finishSoulAction(b, actor, skill, performed, voluntary) {
  const a=b.allies[actor], state=a.advancedAction;
  if(!voluntary||!performed||!state?.executed) {
    delete a.soulPrevious;
    delete a.soulAim;
  } else {
    a.soulPrevious=state.soulHealing>0?'heal':skill?.effect?.tags?.includes('qigong')?'qigong':null;
  }
  if(a.soulGhost&&a.soulGhost.clock!==b.actionClock&&--a.soulGhost.turns<=0) delete a.soulGhost;
}
export function finishSoulEnemy(b,target) {
  for(const ally of b.allies) {
    const mark=ally.soulMark;
    if(mark?.target===target && --mark.turns<=0) delete ally.soulMark;
  }
}
export function grantSoul(b,actor) {
  const a=b.allies[actor], state=a.advancedAction;
  if(!state||state.soulEarned)return false;
  state.soulEarned=true;
  a.soul=Math.min(3,(a.soul??0)+1);
  return true;
}
export function canGhostStrike(b,actor,skill,hits) {
  const a=b.allies[actor], g=a.soulGhost;
  if(!g||g.clock===b.actionClock||skill?.isFinal||skill?.effect?.rules?.proxy_attack||!a.advancedAction?.soulOwnOpportunity)return;
  return hits.find(hit=>hit.damage>0&&b.enemies[hit.target]?.hp>0)?.target;
}
