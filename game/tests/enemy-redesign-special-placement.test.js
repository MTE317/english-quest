import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {makeEnemy} from '../js/battle.js';
import {applyEnemyTacticsForRun} from '../js/enemy-tactics-rollout.js';
import {activeWorldEnemyCombatRules,applyScopedBossBasicAttacks} from '../js/dungeon.js';
import {applyBossRedesign} from '../js/enemy-redesign-bosses.js';
import {applySpecialPlacement} from '../js/enemy-redesign-special.js';
import {assignBossPassives} from '../js/enemy-redesign-passives.js';
import {bossPlacements} from '../js/enemy-redesign-boss-data.js';

test('33 authored special placements resolve runtime profiles after site-specific tactics; no silent missing technique',async()=>{
 const data=await loadPublicGameData();
 const rows=fs.readFileSync(new URL('../../docs/design/enemy-redesign-20261230/special.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
 assert.equal(rows.length,33);
 for(const row of rows){
   const id=row.split(',')[0],p=bossPlacements[id];
   const enemies=p.actors.map(monsterId=>({...makeEnemy(data,monsterId,{dungeonId:p.site,boss:!p.bounty,lv:30}),bounty:p.bounty}));
   const run={...activeWorldEnemyCombatRules(data),dungeonId:p.site,floor:p.floors?.[0]??p.floor??1,enemyProfileRevision:1};
   applyEnemyTacticsForRun(run,enemies);applyScopedBossBasicAttacks(run,enemies);
   assert.equal(applyBossRedesign(run,enemies),id);
   const enemy=enemies[0];assignBossPassives(enemy,id);
   assert.equal(applySpecialPlacement(enemy,id),true,id);
   assert.deepEqual(enemy.redesignSpecial.unresolvedProfile??[],[],id);
   assert.ok(enemy.skillProfile.skills.some(sk=>sk.basic),id);
   const phase=enemy.redesignSpecial.phase2Profile;
   if(['shared','gauge'].includes(enemy.redesignSpecial.kind))assert.ok(phase?.skills.some(sk=>sk.basic),id);
 }
});
