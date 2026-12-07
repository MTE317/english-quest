import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_FILES,buildGameData } from '../js/gamedata.js';
import { readCsv,readJson,seededRng,MemoryStorage } from './helpers.js';
import { makeEncounter,makeWorldBountyOffer } from '../js/encounter.js';
import { makeEnemy,createBattle,nextTurn,setPending,resolvePending,enemyIntent } from '../js/battle.js';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { worldDataForRun } from '../js/world-journey.js';
import { GameSession } from '../js/save.js';
import { startRun,startNextBattle } from '../js/dungeon.js';
const config=readJson('world_enemy_redesign.json');
const raw=Object.fromEntries(Object.entries(GAME_FILES).map(([key,path])=>[key,path.endsWith('.json')?readJson(path):readCsv(path).rows]));
const data=buildGameData({...raw,worldEnemyRedesign:config});
test('STEP6: 公開45地点と236個体・新規34素材・固定能力・旧遠征を接続',()=>{
  assert.equal(data.worldRoutes.encounterRevision,'world-enemy-v2');assert.equal(data.worldRoutes.nodes.length,45);
  assert.equal(Object.keys(config.enemies).length,236);
  let added=0;
  for(const [id,m] of Object.entries(config.enemies)){
    const actual=data.monsters.get(id);assert.equal(actual.skillProfile.version,2);
    assert.deepEqual(actual.fixedStats,{level:m.level,...m.stats});assert.equal(actual.skillProfile.skills.length,m.actions.length);
    assert.ok(data.materials.has(actual.materialCommon)||!actual.materialCommon);
    if(m.newRewards){added++;assert.equal(actual.baseExp,m.newRewards.exp);assert.ok(data.essences.conversions[m.material.id]);}
  }
  assert.equal(added,34);
  const old=worldDataForRun(data,{worldLayout:'map1',worldVersion:2,worldEncounterRevision:'map1-v2'});
  assert.equal(old.worldRoutes.encounterRevision,'map1-v2');assert.equal(old.monsters.has('eq3_mantis'),false);
});
test('STEP6: 全518編成・四季・8体まで生成、固定能力を二重補正しない',()=>{
  const seen=new Set();
  for(const node of data.worldRoutes.nodes){
    for(const section of node.sections)for(const pattern of section.formation.patterns){
      // 対象の編成だけを指定して、抽選処理と実敵生成を通す。
      for(const season of ['spring','summer','autumn','winter']){
        const row=data.dungeonFloors.find(r=>r.dungeonId===node.id&&r.floor===section.floorNumbers[0]);
        const formation={...section.formation,counts:{[pattern.count]:100},patterns:[pattern]};
        const units=makeEncounter(data,node.id,row.floor,()=>0,{season,rowOverride:{...row,worldEncounter:{...row.worldEncounter,formation}}});
        assert.equal(units.length,pattern.count);assert.ok(units.length<=8);
        for(const unit of units){const m=config.enemies[unit.monsterId];assert.equal(unit.maxHp,m.stats.hp);assert.equal(unit.str,m.stats.str);assert.ok(['all',season].includes(m.season));}
      }
      seen.add(pattern.id);
    }
    for(const [floor,fixed] of Object.entries(node.fixedBattles)){const units=makeEncounter(data,node.id,Number(floor),seededRng(7),{boss:true,season:'spring'});assert.deepEqual(units.map(e=>e.monsterId),fixed.enemies);}
  }
  assert.equal(seen.size,518);
});
test('STEP6: 賞金首31配置の全季節・御供数の定義が実行可能',()=>{
  for(const node of data.worldRoutes.nodes)for(const option of node.bounties)for(const floor of option.floors)for(const season of ['spring','summer','autumn','winter'])for(const size of Object.keys(option.escortCounts)){
    const row=data.dungeonFloors.find(r=>r.dungeonId===node.id&&r.floor===floor);
    const offer=makeWorldBountyOffer(data,node.id,row,{...option,escortCounts:{[size]:100}},season,seededRng(4));
    assert.equal(offer.escortCount,Number(size));assert.equal(offer.enemies[0].monsterId,option.id);
    assert.ok(offer.enemies.every(e=>e.skillProfile.version===2));
  }
});
test('STEP6: 新規遠征開始と戦闘開始で新しい編成を使用',()=>{
  const session=new GameSession({storage:new MemoryStorage()});session.startNew(createNewGame(data,defaultPartySpecs(data)));
  const node=data.worldRoutes.nodes.find(n=>n.key==='01');
  startRun(data,session,{dungeonId:node.id,stoneId:'00',seed:48312,quizState:{asked:0}});
  assert.equal(session.run.worldEncounterRevision,'world-enemy-v2');startNextBattle(data,session);
  assert.ok(session.run.battle?.enemies.every(e=>e.skillProfile.version===2));
  const b=session.run.battle;const turn=nextTurn(data,session.game,b);if(turn){setPending(b,{type:'attack',target:0},{});resolvePending(data,session.game,b,true);}
});
