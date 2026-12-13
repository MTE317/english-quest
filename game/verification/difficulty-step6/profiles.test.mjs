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

test('release author preserves master structure and archived revisions outside the single star',async()=>{
 const {readFileSync}=await import('node:fs');
 const {renderRevision}=await import('./author-release.mjs');
 const path=new URL('../../../data/balance.json',import.meta.url);
 const source=readFileSync(path,'utf8'),old=JSON.parse(source.replace(/^\uFEFF/,''));
 const {configs,decisions}=applyCandidates(live,{1:{map1_bounty_almiraj:{str:60}}});
 const text=renderRevision(source,configs,decisions);
 const after=JSON.parse(text.replace(/^\uFEFF/,''));
 assert.equal(text.charAt(0),source.charAt(0));
 assert.deepEqual(after,{...old,encounter_stat_preview:configs});
 assert.deepEqual(after.encounter_stat_preview.find(x=>x.star===1&&x.revision===1).profiles,old.encounter_stat_preview.find(x=>x.star===1&&x.revision===1).profiles);
 assert.throws(()=>renderRevision(source,configs,[...decisions,{star:2}]),/one star/);
});
