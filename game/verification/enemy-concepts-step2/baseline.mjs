// Native preflight for the pinned post-#683 STEP2 baseline. Does not change any game files.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { arenaCanChallenge, arenaJobsActive, JOB_ARENA_TIERS } from '../../js/arena-jobs.js';
import { createNewGame, defaultPartySpecs } from '../../js/game-state.js';
import { availableJobs } from '../../js/growth.js';
import { dropRefreshActive } from '../../js/drop-refresh.js';
import { validateEnemyActionCounts } from '../../js/enemy-action-order.js';

const baseline='ce83623c714f50b9753e4612d52a9a26f5b64a04';
const redesign='58306440e4b590da00fbba8351681fb1b4f6a98a';
const repo=new URL('../../../',import.meta.url);
for(const rev of [baseline,redesign]){
  execFileSync('git',['merge-base','--is-ancestor',rev,'HEAD'],{cwd:repo,stdio:'pipe'});
}
const registry=JSON.parse(readFileSync(new URL('../../../docs/design/enemy-action-counts-20261215/review.json',import.meta.url)));
const data=validateEnemyActionCounts(await loadLiveData());
const nativeAudit=JSON.parse(execFileSync(process.execPath,['game/verification/enemy-action-count-audit.mjs'],{cwd:repo,encoding:'utf8'}));
const liveSites=data.worldRoutes.nodes.filter(n=>!n.pending&&data.dungeonFloors.some(f=>f.dungeonId===n.id));
const initial=createNewGame(data,defaultPartySpecs(data));
const unlocked=new Set(availableJobs(data,initial).map(x=>x.id));
assert.equal(nativeAudit.total,245);
assert.equal(registry.rows.length,245);
assert.equal(new Set(registry.rows.map(x=>x.id)).size,245);
assert.equal(liveSites.length,45);
assert.equal(initial.party.length,6);
assert.ok(arenaJobsActive(data)&&dropRefreshActive(data));
assert.equal(JOB_ARENA_TIERS.length,5);
assert.equal(arenaCanChallenge(initial,JOB_ARENA_TIERS[0].id),false);
for(const t of JOB_ARENA_TIERS.slice(1))assert.equal(arenaCanChallenge(initial,t.id),false);
assert.ok(JOB_ARENA_TIERS.every(t=>t.jobs.every(j=>!unlocked.has(j))), 'New saves must not start with arena reward jobs');
const counts=Object.fromEntries([1,2,3,4].map(n=>[n,0]));
for(const row of registry.rows){
  assert.ok(data.monsters.has(row.id));
  const m=data.monsters.get(row.id);
  counts[data.balance.enemy_action_counts?.[row.id]??m.actionCount??1]++;
}
assert.deepEqual(Object.values(counts),[195,47,3,0]);
console.log(JSON.stringify({baseline,redesign,sites:liveSites.length,targets:nativeAudit.total,counts,
  freshParty:initial.party.length,freshLegalJobCount:unlocked.size,
  jobGate:'arena only for gated jobs',arenaTiers:JOB_ARENA_TIERS.length,completedGearDrops:dropRefreshActive(data)},null,2));
