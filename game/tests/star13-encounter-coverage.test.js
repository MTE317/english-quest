import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {coveredRoster} from '../verification/star13-readiness/encounter-coverage.mjs';
import {seedFor} from '../verification/step2-simulation/replay-combat.mjs';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {startRun} from '../js/dungeon.js';
import {worldDataForRun} from '../js/world-journey.js';
import {pinEnemyStatsForSite} from '../js/encounter-stat-preview.js';
import {rareHabitatId} from '../js/rare-species.js';

test('★1–3 authored positive-weight field/fixed/bounty and rare coverage',async()=>{
 const d=await loadPublicGameData(),session=new GameSession({storage:new MemoryStorage()});
 session.startNew(createNewGame(d,defaultPartySpecs(d)));startRun(d,session,{dungeonId:'map1_grassland',stoneId:'00',seed:117});
 const siteData=n=>{const run={...structuredClone(session.run),dungeonId:n.id};pinEnemyStatsForSite(d,run,n);return worldDataForRun(d,run);};
 for(const star of [1,2,3]){
  const options={siteData,caseSeed:seedFor,draws:1};
  const all=coveredRoster(d,star,{...options,scope:'all'}),screen=coveredRoster(d,star,{...options,scope:'screen'}),rare=coveredRoster(d,star,{...options,scope:'rare'});
  assert.equal(screen.summary.sites,[7,7,10][star-1]);assert.equal(screen.summary.eligible,all.cases.length);
  assert(screen.cases.length<all.cases.length);assert.equal(screen.summary.chosenEnemyIds,all.summary.enemyIds);assert.equal(screen.summary.chosenSiteEnemyPairs,all.summary.siteEnemyPairs);
  assert.deepEqual(new Set(screen.cases.flatMap(x=>x.tags)),new Set(all.cases.flatMap(x=>x.tags)));
  assert.equal(new Set(all.cases.map(x=>x.seed)).size,all.cases.length,'duplicate seeds');
  assert(all.cases.every(x=>x.probability>0&&x.probability<=1));
  const habitat=d.worldRoutes.nodes.filter(n=>n.rank===star&&rareHabitatId(d,n.id));
  assert.equal(rare.cases.length,habitat.length);assert(rare.cases.every(x=>x.enemies.filter(e=>e.rare).length===1));
 }
});
