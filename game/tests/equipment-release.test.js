import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {startRun} from '../js/dungeon.js';
import {equipmentWeight} from '../js/equipment-weight.js';
import {gearDef} from '../js/character.js';
import {rollBattleLoot} from '../js/loot.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage,seededRng} from './helpers.js';

const data=await loadLiveData();
const oldData=await loadLiveData({publishEquipment:false});
const comparison=await loadLiveData({legacyBattleFixtures:true});
const config={dungeonId:'map1_grassland',stoneId:'00',worldStoneId:'map_stone_origin',seed:192};
const fresh=d=>createNewGame(d,defaultPartySpecs(d));
function sessionFor(game) {
  const storage=new MemoryStorage(),session=new GameSession({storage});
  assert.ok(session.startNew(game));
  return {session,storage};
}

test('公開設定で1349件の定義と重量が有効になり、新規6人の遠征に保存される',()=>{
  assert.equal(data.introEquipmentTrial.publicRelease,true);
  assert.equal(data.introEquipmentTrial.rows.size,1349);
  assert.equal(data.introEquipmentTrial.decor,true);
  assert.equal(data.introEquipmentTrial.maxStar,12);
  const {session,storage}=sessionFor(fresh(data));
  assert(session.game.party.every(m=>equipmentWeight(data,m)?.ok));
  startRun(data,session,config);
  const run=new GameSession({storage}).run;
  assert.equal(run.cloakAccessoryTrial,1);
  assert.equal(run.introEquipmentTrialMaxStar,12);
  assert.equal(run.equipmentWeightGeneration,1);
  const loot=rollBattleLoot(data,session.game,config.dungeonId,1,[{monsterId:'slime'}],seededRng(11),{ruleSnapshot:run});
  assert(loot.gear.some(g=>g.introEquipmentTrial===1));
});

test('v5以前の装備試遊は比較専用で、公開版では移行せず拒否する',()=>{
  const game=fresh(oldData), before=structuredClone(game.party[0].equip.weapon);
  const {session,storage}=sessionFor(game);
  startRun(oldData,session,config);
  const rejected=new GameSession({storage});
  assert.throws(()=>normalizeSessionGame(data,rejected),/現行v5/);
  const existingRun=new GameSession({storage});
  normalizeSessionGame(comparison,existingRun);
  assert.equal(existingRun.run.introEquipmentTrial,undefined);
  assert.equal(existingRun.run.snapshot.introEquipmentTrial,undefined);
  assert.equal(existingRun.game.introEquipmentTrial,undefined);
  assert.equal(equipmentWeight(data,existingRun.game.party[0]),null);
  existingRun.rollbackRun();
  normalizeSessionGame(comparison,existingRun);
  const town=new GameSession({storage});
  assert.equal(town.game.introEquipmentTrialMaxStar,12);
  assert.equal(town.game.cloakAccessoryTrial,1);
  assert.deepEqual(town.game.party[0].equip.weapon,before);
  assert.equal(gearDef(data,before).introEquipmentDefinition,undefined);
  startRun(comparison,town,config);
  assert.equal(town.run.introEquipmentTrialMaxStar,12);
});
