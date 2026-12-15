// Battle-local snapshot preserves the countdowns and guard behavior of old saves.
export function playerSupportSnapshot(data, game) {
  const rule = data.basicJobRules?.player_support;
  return rule?.version === 1 && game.skillRefreshVersion >= rule.minimum_skill_refresh
    ? { playerSupportRules: structuredClone(rule) } : {};
}
export const playerSupport = b => b?.playerSupportRules?.version === 1 ? b.playerSupportRules : null;
export function guardForAnswer(b, correct, cm) {
  const rule = playerSupport(b)?.guard;
  return rule ? { through:b.round+1, cut:correct?rule.correct_cut:rule.incorrect_cut,
    statusCut:correct?rule.correct_status_cut:rule.incorrect_status_cut }
    : {through:b.round+1,cut:.4*cm};
}
export const activeCommandGuard = (b,i) => {
  const guard=b?.allies?.[i]?.redesignGuard;
  return guard && guard.through>=b.round ? guard : null;
};

// Only individually approved active/ultimate sources can opt in. The authored
// duration stays unchanged for the same skill in an in-progress legacy battle.
export function skillFullRounds(rule, id, channel, turns) {
  const kind=rule?.skills?.[id]?.[channel], bonus=rule?.full_round_bonus?.[kind];
  return Number.isInteger(bonus)&&Number.isFinite(turns)&&turns>=2
    ? Math.max(1,Math.floor(turns+bonus)) : null;
}
export function skillRoundThrough(b,id,channel,turns) {
  const full=skillFullRounds(playerSupport(b),id,channel,turns);
  return full===null?null:b.round+full;
}
// Explicit allowlist + effect shape: shields, recovery ticks, charges, stances,
// transformed forms and next-use effects must never be extended accidentally.
export function masterRoundThrough(b,key,effect) {
  const id=effect.skillId??key.split(':')[0];
  if (key.endsWith(':stolen') || effect.shield || effect.blessing || effect.regen ||
      effect.untilDirect || effect.consumeDirect || effect.expire ||
      effect.supportPrevention || effect.preventCharges || effect.statusResist?.uses ||
      effect.gardenMeal || effect.gardenHp || effect.sovereignWard || effect.sovereignImmortal ||
      Object.keys(effect).some(k=>k.startsWith('next')||k==='sovereignNextPen'||k==='sovereignNextWeapon')) return null;
  return skillRoundThrough(b,id,'buff',effect.remaining);
}
// In each round the current remainder is usable until the end. Store an
// absolute expiry and a compatibility count (current round included).
export function roundState(b,through,countKey='remaining') {
  return {roundThrough:through,[countKey]:through-b.round+1};
}
export function roundDurationLabel(through,round) {
  const future=Math.max(0,through-round);
  return future ? `残り${future}巡（今巡含まず）` : '今巡終了まで';
}
export function expireRoundEntries(b,collection,countKey='remaining',onExpire=()=>{}) {
  for(const [key,state] of Object.entries(collection??{})) {
    if(!Number.isInteger(state.roundThrough))continue;
    if(state.roundThrough<=b.round){delete collection[key];onExpire(state,key);}
    else state[countKey]=state.roundThrough-b.round;
  }
}
export function putMasterDebuff(b,enemy,skillId,key,stat,value,turns) {
  const states=enemy.masterDebuffs??={};
  const through=skillRoundThrough(b,skillId,'debuff',turns);
  const next={stat,value,turns,...(through===null?{}:roundState(b,through,'turns'))};
  const old=states[key];
  if(!old||value>old.value)states[key]=next;
  else if(value===old.value){
    old.turns=Math.max(old.turns,next.turns);
    if(through!==null)old.roundThrough=Math.max(old.roundThrough??-1,through);
  }
}
// Attribute erosion uses the same existing per-source / per-element slots.
export function putRoundArray(b,collection,key,value,turns,through=null) {
  const next=through===null?[value,turns]:[value,through-b.round+1,through];
  const old=collection[key];
  if(!old||value>old[0])collection[key]=next;
  else if(value===old[0]){
    old[1]=Math.max(old[1],next[1]);
    if(through!==null)old[2]=Math.max(old[2]??-1,through);
  }
}
export function expireRoundArrays(b,collection) {
  for(const [key,state] of Object.entries(collection??{})){
    if(!Number.isInteger(state[2]))continue;
    if(state[2]<=b.round)delete collection[key];
    else state[1]=state[2]-b.round;
  }
}
