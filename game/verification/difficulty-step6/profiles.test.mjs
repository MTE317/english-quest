import assert from 'node:assert/strict';
import test from 'node:test';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {encounterStatsForRun,pinEnemyStatPreview} from '../../js/encounter-stat-preview.js';
import {makeEnemy} from '../../js/battle.js';
import {applyCandidates,liveStats} from './profiles.mjs';
const live=await loadLiveData();
test('same enemy at two stars and an in-flight save retain independent profiles',()=>{
 const oldRun={};
 pinEnemyStatPreview(live,oldRun);
 const before=liveStats(live),row=before.encounterStatsByStar.get(1).get('goblin');
 const tuned=applyCandidates(live,{1:{goblin:{str:row.str+1}}});
 assert.equal(liveStats(tuned.data).encounterStatsByStar.get(1).get('goblin').str,row.str+1);
 assert.deepEqual(liveStats(tuned.data).encounterStatsByStar.get(2).get('goblin'),before.encounterStatsByStar.get(2).get('goblin'));
 const resumed=encounterStatsForRun(tuned.data,JSON.parse(JSON.stringify(oldRun)));
 assert.deepEqual(resumed.encounterStatsByStar.get(1).get('goblin'),row);
 assert.equal(liveStats(live).encounterStatsByStar.get(1).get('goblin').str,row.str);
});
test('adding a bounty revision changes only selected live combat stat',()=>{
 const id='map1_bounty_almiraj',b=liveStats(live);
 const a=makeEnemy(b,id,{dungeonId:'map1_grassland',lv:8});
 const tuned=liveStats(applyCandidates(live,{1:{[id]:{str:a.str+8}}}).data);
 const c=makeEnemy(tuned,id,{dungeonId:'map1_grassland',lv:8});
 assert.equal(c.str,a.str+8);
 for(const k of ['lv','hp','maxHp','mag','def','res','spd','mp','skillProfile','statusAffinity','attackElement','tactics','weak','resist','rewardProfile'])assert.deepEqual(c[k],a[k],k);
});
test('candidate cannot change level, moves or rewards, and cannot be a no-op',()=>{
 for(const patch of [{level:10},{hp:0},{reward:2},{skills:['sweep']},{str:49}])
   assert.throws(()=>applyCandidates(live,{1:{map1_bounty_almiraj:patch}}));
});
