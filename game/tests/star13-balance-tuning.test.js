import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {tuningFixture,tuneEnemy,previewRoute} from '../verification/star13-readiness/step5-tuning.mjs';
import {carrySummary} from '../js/item-carry.js';
import {makeEnemy} from '../js/battle.js';
import {JOB_ARENA_TIERS} from '../js/arena-jobs.js';
import {CHAMPION_TIERS} from '../js/arena-champions.js';
const gear=JSON.parse(readFileSync(new URL('../verification/star13-readiness/step3-gear.json',import.meta.url)));
test('fresh preview scales only the selected instance; no master mutation',async()=>{
 const d=await loadPublicGameData(),tier=CHAMPION_TIERS[0];
 const original=makeEnemy(d,tier.enemyId,{lv:tier.recommendedLevel,boss:true});
 const e=makeEnemy(d,tier.enemyId,{lv:tier.recommendedLevel,boss:true});
 const r=tuneEnemy(e,[.8,.7,1]);
 assert.equal(e.maxHp,Math.round(original.maxHp*.8));assert.equal(e.str,Math.round(original.str*.7));assert.equal(e.actionCount,1);
 assert.equal(e.hp,e.baseStats.hp);assert.equal(r.before.hp,original.maxHp);
 assert.deepEqual(makeEnemy(d,tier.enemyId,{lv:tier.recommendedLevel,boss:true}),original);
 const solo={round:0,enemies:[{monsterId:'map9_strong_062',hp:100,maxHp:100,str:10,mag:10,actionCount:2}]};
 assert.deepEqual(previewRoute('A',solo,{id:'map9_drift_beach'}),[]);
 const other=structuredClone(solo.enemies[0]);other.monsterId='not-target';solo.enemies.push(other);
 assert.equal(previewRoute('A',solo,{id:'map9_drift_beach'}).length,1);assert.deepEqual(solo.enemies[1],other);
});
test('four preparation stages preserve real carry restrictions, tier level and current-stage stones',{timeout:240000},async()=>{
 const d=await loadPublicGameData();
 for(const [node,opts] of [[d.worldRoutes.nodes.find(n=>n.id==='map1_old_road'),{}],[{id:JOB_ARENA_TIERS[1].id,rank:2},{arena:true,level:15,targetId:JOB_ARENA_TIERS[1].enemyId}]]){
  for(const stage of ['entry','standard','counter','rich']){
   const {fixture,changes,stones}=tuningFixture(d,node,stage,gear,opts);
   assert.equal(carrySummary(d,fixture.supplies.items,opts.arena?'arena':'dungeon').total,19);
   if(opts.arena)assert(!('return_feather' in fixture.supplies.items));
   assert(fixture.game.party.every(m=>m.lv===(opts.level??node.rank*10)));
   assert(stones.filter(s=>s.item).every(s=>s.unlock<=node.rank&&!s.circular));
   if(stage==='counter')assert(!changes.some(c=>c.reason==='upper'));
  }
 }
});
