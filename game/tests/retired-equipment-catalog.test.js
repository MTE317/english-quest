import {readFileSync} from 'node:fs';
import {installWorldDifficulty} from '../js/world-difficulty.js';
import {installWorldEconomy} from '../js/world-economy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadLiveData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {computeStats,makeGear} from '../js/character.js';
import {makeEncounter} from '../js/encounter.js';
import {rollBattleLoot} from '../js/loot.js';
import {craft,canCraft,enhanceQuote,enchant,bulkDismantleYield,dismantle} from '../verification/legacy-adventure-v3/workshop.js';
import {rollDropRefreshGearSet} from '../js/drop-refresh.js';
import {startRun,startNextBattle,afterBattle,flushPendingLoot,returnToTown,chooseWorldBounty} from '../js/dungeon.js';
import {GameSession} from '../js/save.js';
import {LEARNING_KEY} from '../js/storage.js';
import {MemoryStorage,seededRng} from './helpers.js';

// Compare retirement behavior under identical economy and difficulty rules.
const difficulty=JSON.parse(readFileSync(new URL('../../data/world_difficulty.json',import.meta.url),'utf8'));
const current=await loadLiveData({legacyStrongEnemyFixtures:true,adventureV4:false}),legacy=installWorldDifficulty(installWorldEconomy(await loadLiveData({adventureV4:false,legacyEquipmentFixtures:true})),difficulty);
const fresh=data=>createNewGame(data,defaultPartySpecs(data));
const oldFields=['runeEffects','runeRetirement','equipmentTransition','introRecipeGeneration','pendingRecipeUnlocks'];

function assertClean(game){
  for(const key of oldFields)assert.equal(Object.hasOwn(game,key),false,key);
  assert.equal(game.facilities.equipment_shop,undefined);
  assert.equal(game.catalog?.recipeProgress,undefined);
  for(const m of game.party)for(const key of ['runes','runeSlots','runeMods'])assert.equal(Object.hasOwn(m,key),false,key);
}
function staleFields(game){
  game.facilities.equipment_shop=4;
  game.runeEffects={old:'hp'};
  game.party[0].runeSlots=3;game.party[0].runes=['old'];game.party[0].runeMods={hp:.2};
  game.runeRetirement={version:1,gold:25,materials:{}};
  game.equipmentTransition={version:1,shopLevel:4,restoredGold:20000};
  game.introRecipeGeneration=1;game.pendingRecipeUnlocks=['sword_t2'];
  (game.catalog??={}).recipeProgress={star:7,victories:['slime']};
}

test('旧刻印・制作解放の表を分離し、現行装備・付与・調合の組立結果を維持する',()=>{
  assert.equal(current.currentEquipmentOnly,true);
  assert.equal(legacy.currentEquipmentOnly,undefined);
  assert.equal(current.kokuinSlots.length,0);
  assert.ok(legacy.kokuinSlots.length>0);
  assert.equal(current.recipeUnlocks,undefined);
  assert.ok(legacy.recipeUnlocks.requirements.size>0);
  for(const key of ['equipment','individualEquipment','armorEquipment','introEquipmentTrial','map1Crafting',
    'materialCraftRecipes','affixV2','legacyEquipmentAffixes','enchantSources','enchantOverrides','rarityTable',
    'startingEquipment','dropRefreshLineups','extraNamedDrops','alchemyRecipes','materials','items','worldRoutes','balance']){
    assert.deepEqual(current[key],legacy[key],key);
  }
  const a=fresh(current),b=fresh(legacy);
  assertClean(a);
  assert.deepEqual(a.party,b.party);
  assert.deepEqual(a.party.map(m=>computeStats(current,m)),b.party.map(m=>computeStats(legacy,m)));
  assert.equal(a.gold,b.gold);
  const before=structuredClone(a),def=current.equipment.get('sword_t2');
  assert.equal(canCraft(current,a,def),false);
  assert.throws(()=>craft(current,a,def),/装備制作は廃止/);
  assert.deepEqual(a,before);
});

test('全602階層・1204ケースで現行装備ドロップと戦利品・強化見積が一致する',()=>{
  const floors=current.dungeonFloors.filter(f=>current.worldRoutes.nodes.some(n=>n.id===f.dungeonId));
  assert.equal(floors.length,602);
  const games=[fresh(current),fresh(legacy)];
  let gears=0;
  for(const row of floors)for(const seed of [192,217]){
    const {dungeonId,floor,lastBattleIsBoss:boss}=row;
    const opts={boss,elites:true};
    const a=makeEncounter(current,dungeonId,floor,seededRng(seed),opts);
    const b=makeEncounter(legacy,dungeonId,floor,seededRng(seed),opts);
    const drops=rollBattleLoot(current,structuredClone(games[0]),dungeonId,floor,a,seededRng(seed));
    assert.deepEqual(drops,rollBattleLoot(legacy,structuredClone(games[1]),dungeonId,floor,b,seededRng(seed)),dungeonId+':'+floor);
    for(const gear of drops.gear){
      gears++;
      assert.deepEqual(enhanceQuote(current,games[0],gear),enhanceQuote(legacy,games[1],gear));
      assert.deepEqual(bulkDismantleYield(current,[gear]),bulkDismantleYield(legacy,[gear]));
    }
  }
  assert.ok(gears>0);
});

for (const [roll, expected] of [[0,1],[.999,0]]) {
test(`現行エンチャント全再付与と分解の費用・結果・UID・取得素材が一致する（魔晶石${expected}個）`,()=>{
  const games=[fresh(current),fresh(legacy)],worlds=[current,legacy],results=[];
  for(const [i,data] of worlds.entries()){
    const game=games[i];game.gold=1000000;game.storage.materials.enchant_powder=1000;
    const sequence=[0,0,0,.98],random=seededRng(77);
    const gear=rollDropRefreshGearSet(data,game,{monsterId:'slime'},1,()=>sequence.shift()??random(),()=>1,true)[0];
    assert.ok(Object.keys(gear.affixes).length>0);
    game.storage.gear.push(gear);
    const uid=gear.uid,rarity=gear.rarity;
    enchant(data,game,gear,null,seededRng(319));
    assert.equal(gear.uid,uid);assert.equal(gear.rarity,rarity);
    const paid=structuredClone(game.storage.materials),rolled=structuredClone(gear);
    const quote=bulkDismantleYield(data,[gear]);assert.equal(quote.powder,0);
    // 比較する両マスターで同じ抽選を使い、追加報酬の有無も照合する。
    const crystal = quote.crystalRolls[0].id;
    dismantle(data,game,gear,()=>roll);
    assert.equal((game.storage.materials[crystal]??0)-(paid[crystal]??0),expected);
    assert.equal(game.storage.gear.length,0);
    assert.equal(game.storage.materials.enchant_powder,paid.enchant_powder);
    results.push({rolled,quote,gold:game.gold,materials:game.storage.materials});
  }
  assert.deepEqual(results[0],results[1]);
});
}

test('v5の町・遠征中の旧記録だけを除去し、装備・戦闘・学習履歴を維持する',()=>{
  const storage=new MemoryStorage(),open=()=>new GameSession({storage,now:()=>1000});
  const learning=JSON.stringify({v:2,words:{x:[1,2,3,4,1,0,1,1,1]}});
  storage.setItem(LEARNING_KEY,learning);
  const s=open(),g=fresh(current);
  const gear=makeGear(g,'sword_t2',{rarity:'rare',enh:2,affixes:{STR:8}});
  gear.crafted=true;gear.craftPaidMaterials={mana_star_1:4};gear.enhancePaidStarStones={enhancement_stone_star_1:4};
  // 現行正規化は旧制作品にも書き換えや作り直しを行わない。
  g.storage.gear.push(gear);
  g.storage.materials.mana_star_1=3;
  staleFields(g);
  delete g.runeRetirement;delete g.equipmentTransition;
  const original=structuredClone(gear),gold=g.gold,materials=structuredClone(g.storage.materials);
  const worn=structuredClone(g.party.map(m=>m.equip));
  normalizeGame(current,g);
  assertClean(g);
  assert.equal(g.gold,gold);
  assert.deepEqual(g.storage.materials,materials);
  assert.deepEqual(g.storage.gear,[original]);
  assert.deepEqual(g.party.map(m=>m.equip),worn);
  s.startNew(g);
  startRun(current,s,{dungeonId:'map1_grassland',stoneId:'00',seed:192});
  startNextBattle(current,s);
  const battle=structuredClone(s.run.battle);
  staleFields(s.game);staleFields(s.run.snapshot);
  assert.ok(s.save());
  const resumed=open();normalizeGame(current,resumed.game,resumed.run);
  assertClean(resumed.game);assertClean(resumed.run.snapshot);
  assert.deepEqual(resumed.run.battle,battle);
  assert.deepEqual(resumed.game.storage.gear,[original]);
  assert.deepEqual(resumed.run.snapshot.storage.gear,[original]);
  while(resumed.run.state==='ready'||resumed.run.battle){
    if(!resumed.run.battle)startNextBattle(current,resumed);
    if(resumed.run.state==='bounty_choice')chooseWorldBounty(current,resumed,'skip',resumed.run.bountyEncounter.instanceId);
    resumed.run.battle.enemies.forEach(e=>{e.hp=0;});resumed.run.battle.result='win';
    afterBattle(current,resumed);flushPendingLoot(current,resumed);
  }
  returnToTown(current,resumed);
  const town=open();assertClean(town.game);
  assert.deepEqual(town.game.storage.gear.find(x=>x.uid===original.uid),original);
  assert.equal(storage.getItem(LEARNING_KEY),learning);
});

test('旧比較指定では装備店・刻印の精算が従来どおり一度だけ働く',()=>{
  const g=fresh(legacy),gold=g.gold;
  delete g.equipmentTransition;g.facilities.equipment_shop=2;g.party[0].runeSlots=2;
  normalizeGame(legacy,g);
  assert.equal(g.equipmentTransition.restoredGold,3000);
  assert.equal(g.runeRetirement.gold,10000);
  assert.equal(g.gold,gold+13000);
  normalizeGame(legacy,g);
  assert.equal(g.gold,gold+13000);
});
