import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData,loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeSessionGame} from '../js/game-state.js';
import {GameSession} from '../js/save.js';
import {MemoryStorage} from './helpers.js';
import {startRun,startNextBattle,chooseWorldBounty,afterBattle,flushPendingLoot,returnToTown} from '../js/dungeon.js';
import {strongEnemyDesigns} from '../js/strong-enemy-expansion-data.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../js/magic-stone-unique-data.js';
import {rollMagicUniqueMaterials} from '../js/magic-stone-economy.js';
import {magicStoneCatalog} from '../js/magic-stone-catalog.js';
import {magicStoneRecipeUnlockStar} from '../js/magic-stone-unlocks.js';
import {magicStoneContext} from '../js/magic-stone-town.js';
import {quoteMagicStoneCraft,planMagicStoneCommand} from '../js/magic-stone-transactions.js';

const data=await loadPublicGameData();
const old=await loadLiveData({fixedEquipmentPublicRelease:true,legacyStrongEnemyFixtures:true});
function ready(d,site,storage,seed=711){
 const n=d.worldRoutes.nodes.find(n=>n.id===site),stone=d.worldRoutes.stones.find(s=>s.region===n.region);
 const g=createNewGame(d,defaultPartySpecs(d));g.worldJourney.stones=[...new Set([...g.worldJourney.stones,stone.id])];g.worldJourney.seen=[...new Set([...g.worldJourney.seen,n.key])];
 const s=new GameSession({storage});assert.ok(s.startNew(g));normalizeSessionGame(d,s);
 startRun(d,s,{worldStoneId:stone.id,dungeonId:site,seed,stoneId:'00'});return s;
}
function next(d,s){
 startNextBattle(d,s);
 if(s.run.state==='bounty_choice')chooseWorldBounty(d,s,'skip',s.run.bountyEncounter.instanceId);
 return s.run.battle;
}
// Deliberate conditional victory to test the actual settlement/reload path,
// not a balance measurement or a natural acquisition claim.
function clear(d,s){
 const b=s.run.battle;b.result='win';for(const e of b.enemies)e.hp=0;
 assert.ok(s.save());const result=afterBattle(d,s);flushPendingLoot(d,s);return result;
}
test('固定戦2地点の旧遠征は2戦のまま保存再開、新規遠征は3戦に変わる',()=>{
 for(const design of strongEnemyDesigns.filter(d=>d.extraFloor)){
  const store=new MemoryStorage(),s=ready(old,design.site,store);
  const first=next(old,s).enemies.map(e=>e.monsterId);
  const resumed=new GameSession({storage:store});normalizeSessionGame(data,resumed);
  assert.deepEqual(resumed.run.battle.enemies.map(e=>e.monsterId),first);
  assert.equal(resumed.run.route.length,2);
  clear(data,resumed);
  const last=next(data,resumed);
  assert.ok(last.enemies.some(e=>e.boss));
  clear(data,resumed);
  assert.equal(resumed.run.state,'cleared');returnToTown(data,resumed);
  const newStore=new MemoryStorage(),fresh=ready(data,design.site,newStore);
  assert.equal(fresh.run.route.length,3);
  assert.deepEqual(next(data,fresh).enemies.map(e=>e.monsterId),[design.id]);
 }
});

test('全355固有素材の配置から実ドロップ判定を照合し、失敗率・逃走・生存・戦利品探索も区別する',()=>{
 const seen=new Set();
 for(const row of MAGIC_STONE_UNIQUE_MATERIALS){
  assert.ok(!seen.has(row.enemyId));seen.add(row.enemyId);
  const monster=data.monsters.get(row.enemyId);
  assert.ok(monster&&data.materials.has(row.id));
  const sites=data.worldRoutes.nodes.filter(n=>n.habitat?.some(h=>h.id===row.enemyId));
  assert.deepEqual(sites.map(n=>n.id).sort(),[...row.sites].sort());
  const e={id:monster.id,hp:0};
  assert.deepEqual(rollMagicUniqueMaterials(row.minStar,[e],()=>0,{perEnemy:true}),{[row.id]:1});
  assert.deepEqual(rollMagicUniqueMaterials(row.minStar,[e],()=>row.chance,{perEnemy:true}),{});
  assert.deepEqual(rollMagicUniqueMaterials(row.minStar,[{...e,hp:1},{...e,fled:true}],()=>0,{perEnemy:true}),{});
  assert.deepEqual(rollMagicUniqueMaterials(row.minStar,[e,e],()=>0,{perEnemy:true}),{[row.id]:2});
  assert.deepEqual(rollMagicUniqueMaterials(row.minStar,[e],()=>0.89,{perEnemy:true,lootSearch:true}),{[row.id]:1});
 }
 assert.equal(seen.size,355);
});

test('追加強敵の実精算で得た固有素材を持ち帰り、再編レシピの制作・再読込・二重消費防止につなげる',()=>{
 const design=strongEnemyDesigns.find(d=>d.extraFloor);
 const source=MAGIC_STONE_UNIQUE_MATERIALS.find(row=>row.enemyId===design.id);
 let earned=null;
 for(let seed=711;seed<723&&!earned;seed++){
  const storage=new MemoryStorage();const s=ready(data,design.site,storage,seed);
  assert.deepEqual(next(data,s).enemies.map(e=>e.monsterId),[design.id]);
  const result=clear(data,s);
  if(!result.loot.materials.some(r=>r.id===source.id))continue;
  while(s.run.state!=='cleared'){next(data,s);clear(data,s);}
  returnToTown(data,s);
  const reloaded=new GameSession({storage});normalizeSessionGame(data,reloaded);
  assert.ok(reloaded.game.storage.materials[source.id]>0);
  assert.equal(reloaded.game.discoveredMaterials[source.id],true);
  earned=reloaded.game;
 }
 assert.ok(earned,'deterministic settlement seeds must yield the new source');
 const recipe=magicStoneCatalog.listItems().map(i=>data.magicStoneRecipesV1.get(i.itemId)).find(r=>r.options[0].some(m=>m.id===source.id&&m.qty===1));
 assert.ok(recipe);
 // Only other inputs are supplied by the boundary fixture. The new unique
 // source itself must have been genuinely returned from settlement.
 for(const m of recipe.options[0])if(m.id!==source.id)earned.storage.materials[m.id]=Math.max(earned.storage.materials[m.id]??0,m.qty);
 earned.magicStoneRecipeProgress={star:magicStoneRecipeUnlockStar(recipe),pendingFrom:null};
 earned.gold=Math.max(earned.gold,recipe.gold);
 const cmd={type:'craft',itemId:recipe.itemId,recipeIndex:0,qty:1,expectedRevision:0,requestId:'test:strong-source-recipe'};
 const context=magicStoneContext(data,earned),q=quoteMagicStoneCraft(earned,context,cmd);
 assert.ok(q.affordable);
 const transaction={...cmd,quoteToken:q.quoteToken};
 const plan=planMagicStoneCommand(earned,context,transaction);
 assert.equal((plan.nextGame.storage.materials[source.id]??0),(earned.storage.materials[source.id]??0)-1);
 assert.equal(plan.nextGame.discoveredMaterials[source.id],true);
 assert.ok(planMagicStoneCommand(plan.nextGame,magicStoneContext(data,plan.nextGame),transaction).replayed);
});
