// Serializable state scoped to the fresh tactics catalog; no legacy rule reads it.
const harmful = enemy => Object.keys(enemy?.statuses ?? {}).some(key => key !== 'taunt');
const weakened = enemy => Object.values(enemy?.debuffs ?? {}).some(x=>x?.[0]>0)
  || Object.values(enemy?.masterDebuffs ?? {}).some(x=>x.value>0) || Boolean(enemy?.statuses?.statdown);
const gun = (skill, weapon) => weapon==='gun' && (!skill || skill.effect?.base==='weapon' && skill.effect?.tags?.includes('gunshot'));
// resolvePending clears the UI turn before resolving the paid native action.
const ownAction=(b,actor,skill)=>{
  const a=b.allies[actor], state=a?.advancedAction;
  return Boolean(state&&a.currentActionClock===b.actionClock
    && (skill ? state.skillId===skill.id : state.selectedNormal===true));
};
const direct=(b,actor,skill)=>ownAction(b,actor,skill)&&(!skill || skill.kind==='attack'
  && !skill.effect?.rules?.proxy_attack && !skill.effect?.tags?.some(tag=>['reaction','trap','followup'].includes(tag)));
const effects=(b,actor)=>Object.values(b.allies[actor]?.masterEffects??{});

export function tacticsCondition(b,actor,target,when) {
  switch (when) {
    case 'designated_target': return b.allies[actor]?.tacticsTarget?.target===target && b.enemies[target]?.hp>0;
    case 'target_status_or_down': return harmful(b.enemies[target])||weakened(b.enemies[target]);
    default: return undefined;
  }
}
export function tacticsOffense(b,actor,target,skill,weapon,rate,{reaction=false}={}) {
  const enemy=b.enemies[target], active=b.allies[actor]?.tacticsTarget;
  const chosen=tacticsCondition(b,actor,target,'designated_target');
  const aim=!reaction && direct(b,actor,skill);
  let damage=chosen?(active.damage??0)+rate('tactics_designated_damage'):0;
  let accuracy=chosen?active.edge??0:0,crit=0,penetration=0;
  if (enemy.lastOpportunityRound!==b.round) crit+=rate('tactics_unacted_crit');
  if (gun(skill,weapon)) {
    accuracy+=rate('tactics_gun_accuracy');
    penetration+=rate('tactics_gun_penetrate');
  }
  for (const e of effects(b,actor)) {
    if (aim && gun(skill,weapon)) {accuracy+=e.tacticsAim??0;crit+=e.tacticsAim??0;}
    if (aim && harmful(enemy) && e.tacticsStatusCrit) {crit+=e.tacticsStatusCrit;accuracy+=.08;}
    if (aim) damage+=e.tacticsDamage??0;
    if (aim && !skill?.isFinal) {
      damage+=e.tacticsDecisive??0;
      if (weakened(enemy)) damage+=e.tacticsExploit??0;
    }
    if (aim) damage+=e.tacticsUltimate??0;
  }
  return {damage,accuracy,crit,penetration};
}
export function tacticsCut(b,actor,source,rate) {
  const t=b.allies[actor]?.tacticsTarget;
  let cut=tacticsCondition(b,actor,source,'designated_target') ? (t.cut??0)+rate('tactics_designated_cut')
    : t && b.enemies[t.target]?.hp>0 ? rate('tactics_outside_cut') : 0;
  for (const e of effects(b,actor)) cut+=e.tacticsGuard??0;
  return cut;
}
export const tacticsEvasion=(b,actor,target)=>tacticsCondition(b,actor,target,'designated_target')?(b.allies[actor].tacticsTarget.edge??0):0;
export const tacticsEvadeCounter=(b,actor)=>Math.max(0,...effects(b,actor).map(e=>e.tacticsEvadeCounter??0));
export function consumeTacticsGuard(b,actor) {
  for (const [key,e] of Object.entries(b.allies[actor].masterEffects??{})) if (e.tacticsGuard) delete b.allies[actor].masterEffects[key];
}
export function tacticsAttackSpent(b,actor,skill,weapon,targetsBefore) {
  if (!direct(b,actor,skill)) return;
  for (const [key,e] of Object.entries(b.allies[actor].masterEffects??{}))
    if (e.tacticsDamage || e.tacticsAim && gun(skill,weapon) || e.tacticsStatusCrit && targetsBefore.some(harmful)
        || e.tacticsExploit && !skill?.isFinal && targetsBefore.some(weakened) || e.tacticsDecisive && !skill?.isFinal || e.tacticsUltimate)
      delete b.allies[actor].masterEffects[key];
}
export const tacticsHealBonus=(b,actor,skill)=>['heal','heal_all'].includes(skill?.kind)&&ownAction(b,actor,skill)
  ? effects(b,actor).reduce((sum,e)=>sum+(e.tacticsUltimate??0)+(skill.isFinal?0:e.tacticsDecisive??0),0):0;
export function consumeTacticsHeal(b,actor,skill) {
  if (tacticsHealBonus(b,actor,skill)>0) for (const [key,e] of Object.entries(b.allies[actor].masterEffects??{}))
    if (e.tacticsUltimate||e.tacticsDecisive&&!skill.isFinal) delete b.allies[actor].masterEffects[key];
}
export function finishTacticsOpportunity(b,actor) {
  const a=b.allies[actor], t=a.tacticsTarget;
  if (t && (!(b.enemies[t.target]?.hp>0)||!t.targetOpportunities&&t.clock!==b.actionClock&&--t.turns<=0)) delete a.tacticsTarget;
  else if (t?.edgeTurns && t.edgeClock!==b.actionClock && --t.edgeTurns<=0) delete t.edge;
}
export function finishTacticsEnemy(b,enemy) {
  for (const ally of b.allies) {
    const t=ally.tacticsTarget;
    if (t?.target===enemy && t.targetOpportunities && --t.turns<=0) delete ally.tacticsTarget;
  }
}
