// New battles opt into this snapshot. Missing snapshot means the historical
// per-round rules (including already saved battles) remain in effect.
export const PLAYER_REACTION_VERSION = 1;
export function playerReactionSnapshot(data, game) {
  const rule = data.basicJobRules?.player_reactions;
  if (rule?.version !== PLAYER_REACTION_VERSION || !(game.skillRefreshVersion >= rule.minimum_skill_refresh)) return {};
  return { playerReactionRules: structuredClone(rule) };
}
export const playerReactions = b => b.playerReactionRules?.version === PLAYER_REACTION_VERSION ? b.playerReactionRules : null;
const actionClock = b => b.enemyActionClock ?? 0;
const blocked = ['petrify','sleep','freeze','stun','paralysis','confusion','charm'];
export const reactionActorAvailable = (game,b,i) => Boolean(game.party[i]?.hp > 0 &&
  !blocked.some(id => b.allies[i]?.statuses?.[id]));
export function canPlayerCover(b, actor, automatic) {
  const rules = playerReactions(b), a = b.allies[actor];
  return Boolean(rules && b.playerCoverActionClock !== actionClock(b) &&
    (!automatic || a.playerCoverRound !== b.round || (a.playerPassiveCoverCount ?? 0) < rules.passive_cover_per_round));
}
export function recordPlayerCover(b, actor, automatic) {
  const a = b.allies[actor];
  if (a.playerCoverRound !== b.round) { a.playerCoverRound = b.round; a.playerPassiveCoverCount = 0; }
  if (automatic) a.playerPassiveCoverCount++;
  b.playerCoverActionClock = actionClock(b);
}
export function prepareReactionRound(b,a) {
  if(a.counterRound!==b.round) {
    a.counterRound=b.round; a.counterCount=0; a.playerPassiveCounterCount=0;
  }
}
export function canPlayerCounter(b, actor, automatic) {
  const rules = playerReactions(b), a=b.allies[actor];
  return Boolean(rules && a.counteredEnemyClock!==actionClock(b) &&
    (!automatic || a.counterRound!==b.round || (a.playerPassiveCounterCount??0)<rules.passive_counter_per_round));
}
export function recordPlayerCounter(b,actor,automatic) {
  const a=b.allies[actor];
  prepareReactionRound(b,a);
  if(automatic) a.playerPassiveCounterCount=(a.playerPassiveCounterCount??0)+1;
  a.counterCount=(a.counterCount??0)+1;
  a.counteredEnemyClock=actionClock(b);
}
// Guard durations use protected ally opportunities, not enemy actions. Device
// lifetime is independent and can still end the guard sooner.
export function finishDeviceGuardOpportunity(b,actor,voluntary) {
  if(!playerReactions(b))return;
  for(const owner of b.allies) for(const [device,key] of [
    [owner.companion?.horizon?owner.companion:null,'guard'],
    [owner.machine?.industry?owner.machine:null,'guard'],
    [owner.puppet?.stagecraft?owner.puppet:null,'stagecraftGuard'],
  ]) {
    const guard=device?.[key];
    if(guard?.target!==actor)continue;
    if((guard.grantedClock??guard.placedClock)===b.actionClock&&voluntary)continue;
    if(--guard.remaining<=0)delete device[key];
    else if(guard.turns!=null)guard.turns=guard.remaining;
  }
}
