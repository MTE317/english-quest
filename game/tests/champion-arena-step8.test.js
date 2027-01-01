import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ORIGINAL,PLANS,plannedStats,previewChampion} from '../verification/star13-readiness/step8-plans.mjs';
const master=JSON.parse(readFileSync(new URL('../../data/arena_champions_v2.json',import.meta.url))).bosses;
test('STEP8 historical candidate preview uses original absolute stats without treating the adopted AE row as its baseline',()=>{
 for(const [id,plans] of Object.entries(PLANS)){
  const rank=id.split('_').at(-1),m=master.find(x=>x.id==='champion_trial_v1_'+rank);
  const raw=plannedStats(id,'base');
  const live={hp:m.stats.hp,str:m.stats.str,mag:m.stats.mag,actions:m.actionCount};
  assert.deepEqual(live,plannedStats(id,rank==='3'?'AE':'base'));
  const historicalStats={...m.stats,hp:raw.hp,str:raw.str,mag:raw.mag};
  for(const [plan,[hp,atk]] of Object.entries(plans)){
   const e={monsterId:m.id,hp:raw.hp,maxHp:raw.hp,str:raw.str,mag:raw.mag,actionCount:raw.actions,baseStats:historicalStats,skillProfile:structuredClone(m.profile),weak:[...m.weak],def:m.stats.def,res:m.stats.res,spd:m.stats.spd};
   const old=structuredClone(e),r=previewChampion(e,id,plan);
   assert.deepEqual(r.before,raw);
   assert.deepEqual(r.after,{hp:Math.round(ORIGINAL[id].hp*hp),str:Math.round(ORIGINAL[id].str*atk),mag:Math.round(ORIGINAL[id].mag*atk),actions:raw.actions});
   assert.deepEqual(e,{...old,hp:r.after.hp,maxHp:r.after.hp,str:r.after.str,mag:r.after.mag,baseStats:{...old.baseStats,hp:r.after.hp,str:r.after.str,mag:r.after.mag}});
  }
 }
});
test('STEP8 prevents stacking a second candidate on already modified stats',()=>{
 const id='champion_arena_1',b=plannedStats(id,'base'),e={hp:b.hp,maxHp:b.hp,str:b.str,mag:b.mag,actionCount:b.actions};
 previewChampion(e,id,'C');
 assert.throws(()=>previewChampion(e,id,'MID'),/baseline mismatch/);
});

test('STEP8 adopted AE cannot be accidentally applied a second time',()=>{
 const id='champion_arena_3',m=master.find(x=>x.id==='champion_trial_v1_3');
 const e={monsterId:m.id,hp:m.stats.hp,maxHp:m.stats.hp,str:m.stats.str,mag:m.stats.mag,actionCount:m.actionCount};
 assert.deepEqual([e.hp,e.str,e.mag,e.actionCount],[27713,848,1147,2]);
 const before=structuredClone(e);
 assert.throws(()=>previewChampion(e,id,'AE'),/baseline mismatch/);
 assert.deepEqual(e,before);
});
