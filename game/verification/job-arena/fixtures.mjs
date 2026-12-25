// Comparative battle fixtures only: a synthetic party that has already unlocked
// an advanced job must also carry the new prerequisite clear. Never use for play.
import {arenaTier,grantArenaJobs} from '../../js/arena-jobs.js';
export function markFixtureArenaGate(game,id){
  const tier=arenaTier(id);
  if(!tier)throw Error('Unknown trial fixture');
  (game.cleared??={})[tier.gateSiteId]=Math.max(1,game.cleared?.[tier.gateSiteId]??0);
}
export function grantFixtureArenaJobs(data,game,id){
  markFixtureArenaGate(game,id);
  return grantArenaJobs(data,game,id);
}
