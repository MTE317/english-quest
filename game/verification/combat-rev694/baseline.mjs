// Match the browser's native public data, not an old testing fixture.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { availableJobs } from '../../js/growth.js';
import { createBattle, makeEnemy } from '../../js/battle.js';
import { guardForAnswer } from '../../js/player-support-rules.js';
import { JOB_ARENA_TIERS, arenaJobsActive } from '../../js/arena-jobs.js';
import { dropRefreshActive } from '../../js/drop-refresh.js';

export const versions=Object.freeze({
  pre:'d6cd19ff568b7fb7e9aece8e9c12a91415752ab8',
  concept:'58306440e4b590da00fbba8351681fb1b4f6a98a',
  reaction:'63d2dead7d8f3ef5998a0e58d81cff6d65549598',
  current:'335c096d2c8042a4ac9e0800690fe3409f5b3bae'
});
const root=new URL('../../../',import.meta.url);
for(const sha of Object.values(versions)){
  execFileSync('git',['merge-base','--is-ancestor',sha,'HEAD'],{cwd:root,stdio:'pipe'});
}
const data=await loadLiveData();
const roster=JSON.parse(readFileSync(new URL('../../../docs/design/enemy-action-counts-20261215/review.json',import.meta.url)));
const output=JSON.parse(execFileSync(process.execPath,['game/verification/enemy-action-count-audit.mjs'],{cwd:root,encoding:'utf8'}));
const open=data.worldRoutes.nodes.filter(n=>!n.pending&&data.dungeonFloors.some(f=>f.dungeonId===n.id));
const stars=[...new Set(open.map(x=>x.rank))].sort((a,b)=>a-b);
const counts=Object.fromEntries([1,2,3,4].map(n=>[n,0]));
assert.equal(roster.rows.length,output.total);
assert.equal(new Set(roster.rows.map(x=>x.id)).size,output.total);
for(const e of roster.rows){
  assert.ok(data.monsters.has(e.id),'published roster entry is missing');
  counts[data.balance.enemy_action_counts?.[e.id]??data.monsters.get(e.id).actionCount??1]++;
}
const game=createNewGame(data,defaultPartySpecs(data));
const fight=createBattle(data,game,{seed:69401,enemies:[makeEnemy(data,'goblin',{lv:1})]});
const correct=guardForAnswer(fight,true,1),wrong=guardForAnswer(fight,false,1);
assert.equal(data.balance.enemy_concept_revision,1);
assert.equal(fight.playerSupportRules?.version,1,'#694 must be enabled for newly created public battles');
assert.deepEqual([correct.cut,correct.statusCut,wrong.cut,wrong.statusCut],[.6,.5,.3,.25]);
assert.equal(correct.through,fight.round+1);
assert.ok(arenaJobsActive(data)&&dropRefreshActive(data));
assert.equal(game.party.length,6);
assert.equal(data.jobsById.size,50);
assert.deepEqual([open.length,output.total,JOB_ARENA_TIERS.length],[45,245,5]);
assert.deepEqual(stars,[1,2,3,4,5,6,7]);
const parts=Object.values(data.basicJobRules.player_support.skills);
assert.equal(parts.length,92);
console.log(JSON.stringify({versions,openSites:open.length,stars,enemyRoster:output.total,enemyActionCounts:counts,
  jobs:data.jobsById.size,startingJobs:availableJobs(data,game).length,arenaTiers:JOB_ARENA_TIERS.length,
  publicStatusRegistry:data.statusEffects.size,playerSupportSkillRules:parts.length,
  playerGuard:{correct:correct.cut,incorrect:wrong.cut,correctStatusCut:correct.statusCut,incorrectStatusCut:wrong.statusCut}},null,2));
