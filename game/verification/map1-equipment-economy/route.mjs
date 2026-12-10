// Branch/return verification with real save/settlement functions and forced wins.
// Win probabilities are measured separately by battle.mjs.
import assert from 'node:assert/strict';
import {GAME_FILES, buildGameData} from '../../js/gamedata.js';
import {readJson,readCsv,MemoryStorage} from '../../tests/helpers.js';
import {GameSession} from '../../js/save.js';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {worldEntries} from '../../js/world-journey.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,chooseWorldExit,
  chooseWorldBounty,returnItems,returnToTown} from '../../js/dungeon.js';

const raw = Object.fromEntries(Object.entries(GAME_FILES).map(([k,path])=>
  [k,path.endsWith('.json') ? readJson(path) : readCsv(path).rows]));
for (const [k,path] of Object.entries({worldEnemyRedesign:'world_enemy_redesign.json',
  map1Crafting:'map1_crafting.json',monsterMaterialDrops:'monster_material_drops_v2.json',
  materialCraftRecipes:'material_craft_recipes_v2.json',recipeUnlocks:'recipe_unlocks.json'}))
  raw[k]=readJson(path);
const extra=readJson('extra_game_data.json');
for (const k of ['uniques','monsters','dungeons','dungeonFloors','dropTables','materials'])
  if (Array.isArray(extra[k])) raw[k]=[...(raw[k]??[]),...extra[k]];
const data=buildGameData(raw);
const initial=()=>createNewGame(data,defaultPartySpecs(data));
const ids=s=>worldEntries(data,s.game).map(n=>n.id);
function start(s,dungeonId) {startRun(data,s,{dungeonId,stoneId:'00',quizState:{asked:0},seed:48312});}
function firstGrassland() {
  const storage=new MemoryStorage();
  const s=new GameSession({storage});
  s.startNew(initial());
  assert.deepEqual(ids(s),['map1_grassland']);
  start(s,'map1_grassland');
  for (let i=0;i<3;i++) {
    startNextBattle(data,s);
    if(s.run.state==='bounty_choice') chooseWorldBounty(data,s,'skip',s.run.bountyEncounter.instanceId);
    s.run.battle.enemies.forEach(e=>{e.hp=0;});
    s.run.battle.result='win';
    afterBattle(data,s);
    flushPendingLoot(data,s);
  }
  assert.equal(s.run.state,'cleared');
  return {s,storage};
}
const direct=firstGrassland();
returnToTown(data,direct.s);
assert.deepEqual(ids(new GameSession({storage:direct.storage})),['map1_grassland']);
const cut=firstGrassland();
chooseWorldExit(data,cut.s,'left',cut.s.run.worldVisit,{commit:true});
assert.equal(cut.s.run.dungeonId,'map1_well');
assert.ok(returnItems(data,cut.s.game,cut.s.run).includes('return_feather'));
const returnedMaterials=Object.keys(cut.s.run.backpack.materials);
assert.ok(returnedMaterials.length);
returnToTown(data,cut.s,'return_feather');
const reload=new GameSession({storage:cut.storage});
assert.ok(!reload.game.items.return_feather);
assert.ok(returnedMaterials.every(id=>reload.game.storage.materials[id]>0));
assert.ok(ids(reload).includes('map1_well'));
start(reload,'map1_well');
assert.equal(reload.run.dungeonId,'map1_well');
console.log('現行の草原→通常帰還、草原→井戸到達→羽帰還・保存・井戸再出発を確認');

const defeat=firstGrassland();
chooseWorldExit(data,defeat.s,'left',defeat.s.run.worldVisit,{commit:true});
startNextBattle(data,defeat.s);
assert.equal(defeat.s.run.state,'ready');
const lossGoldAtDeparture=defeat.s.run.snapshot.gold;
defeat.s.game.party.forEach(m=>{m.hp=0;});
defeat.s.run.battle.result='lose';
assert.equal(afterBattle(data,defeat.s).wiped,true);
const wiped=new GameSession({storage:defeat.storage});
assert.ok(ids(wiped).includes('map1_well'));
assert.equal(wiped.game.gold,lossGoldAtDeparture);
assert.deepEqual(wiped.game.storage.materials,{});
assert.equal(wiped.game.items.return_feather,1);
assert.ok(wiped.game.cleared.map1_grassland);
console.log('現在の全滅：井戸の訪問と草原の踏破を保持し、素材と獲得Gを失うことを確認');
