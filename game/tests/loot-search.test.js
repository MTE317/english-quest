import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPublicGameData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs, normalizeSessionGame } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { startRun, startNextBattle, chooseWorldBounty, afterBattle } from '../js/dungeon.js';
import { adventureContextV4, quoteAdventureEffectsV4, payAdventureEffectsV4, activeAdventureEffectsV4 } from '../js/adventure-effects-v4.js';
import { LOOT_SEARCH_KEY, LOOT_SEARCH_MATERIAL_IDS, lootSearchCost, lootSearchAvailable, planLootSearchPayment } from '../js/loot-search.js';
import { MAGIC_STONE_UNIQUE_MATERIALS } from '../js/magic-stone-unique-data.js';
import { rollMagicUniqueMaterials } from '../js/magic-stone-economy.js';
import { rollBattleLoot } from '../js/loot.js';
import { makeEnemy } from '../js/battle.js';
import { fixedVictoryEquipmentDescriptors } from '../js/fixed-equipment-acquisition.js';

const data=await loadPublicGameData(),site='map1_grassland',selection=[{key:LOOT_SEARCH_KEY}];
const [a,b,c]=LOOT_SEARCH_MATERIAL_IDS;
const preserved={ms_core_low:999,adventure_jewel_bounty:999,ms_imprint_retired_fixture:999,unknown:999};
const stock=()=>({[a]:18,[b]:13,[c]:5,ms_core_low:999,adventure_jewel_bounty:10});
function session(){
  const storage=new MemoryStorage(),s=new GameSession({storage});
  const g=createNewGame(data,defaultPartySpecs(data));g.storage.materials=stock();g.gold=100000;
  assert.ok(s.startNew(g));return {s,storage};
}
const context=s=>adventureContextV4(data,s.game,site);
const quote=s=>quoteAdventureEffectsV4(s.game,context(s),selection);
const depart=(s,q=quote(s))=>startRun(data,s,{dungeonId:site,seed:42,adventureSelection:selection,adventureQuote:q});

test('戦利品探索の★別費用と現行素材426種。最多を1個ずつ再評価・同数はID順・各4個保護',()=>{
  assert.equal(LOOT_SEARCH_MATERIAL_IDS.length,426);
  assert.equal(new Set(LOOT_SEARCH_MATERIAL_IDS).size,426);
  assert.ok(LOOT_SEARCH_MATERIAL_IDS.every(id=>data.materials.has(id)));
  assert.deepEqual(Array.from({length:12},(_,i)=>lootSearchCost(i+1)),[20,20,20,20,20,20,20,20,30,30,30,30]);
  assert.throws(()=>lootSearchCost(0));
  const inventory={[a]:18,[b]:13,[c]:5,...preserved},before=structuredClone(inventory);
  assert.equal(lootSearchAvailable(inventory),24);
  assert.deepEqual(planLootSearchPayment(inventory,1),{cost:20,available:24,materials:{[a]:13,[b]:7}});
  assert.deepEqual(planLootSearchPayment(inventory,9),{cost:30,available:24,materials:{}});
  assert.deepEqual(inventory,before);
  const spread=Object.fromEntries(LOOT_SEARCH_MATERIAL_IDS.slice(0,30).map(id=>[id,5]));
  const plan=planLootSearchPayment(spread,12);
  assert.equal(plan.available,30);
  assert.equal(Object.keys(plan.materials).length,30);
  assert.ok(Object.values(plan.materials).every(n=>n===1));
});
test('全123地点の見積、素材不足・重複・旧版拒否、宝珠を別枠として併用',()=>{
  const {s}=session(),g=s.game;
  g.storage.materials={[a]:40,[b]:40,adventure_jewel_bounty:10};
  for(const node of data.worldRoutes.nodes.filter(n=>!n.pending)){
    const ctx=adventureContextV4(data,g,node.id);
    const q=quoteAdventureEffectsV4(g,ctx,selection);
    assert.equal(q.gold,0);assert.deepEqual(q.slots,selection);
    assert.equal(Object.values(q.materials).reduce((sum,n)=>sum+n,0),lootSearchCost(node.rank));
  }
  const ctx=context(s);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[...selection,...selection]),/重複/);
  assert.throws(()=>quoteAdventureEffectsV4(g,{...ctx,fixedEquipment:false,pool:[{}]},selection),/使用できません/);
  assert.throws(()=>quoteAdventureEffectsV4(g,ctx,[{key:LOOT_SEARCH_KEY,target:'normal'}]),/指定/);
  const combined=quoteAdventureEffectsV4(g,ctx,[...selection,{key:'bounty'}]);
  assert.equal(combined.materials.adventure_jewel_bounty,3);
  g.storage.materials={[a]:13,...preserved};
  assert.throws(()=>quote(s),/必要 20個 ／ 使用可能 9個/);
});
test('実遠征で出発時にだけ消費・固定枠・再読込・敗北でも返金なし',()=>{
  const {s,storage}=session(),q=quote(s),before=structuredClone(s.game);
  // An old 10-unit quote must not authorize a new 20-unit departure.
  assert.throws(()=>payAdventureEffectsV4(s.game,context(s),selection,{...q,materials:{[a]:10}}),/変わりました/);
  assert.deepEqual(s.game,before);
  s.game.storage.materials[b]+=10;
  assert.throws(()=>payAdventureEffectsV4(s.game,context(s),selection,q),/変わりました/);
  s.game.storage.materials[b]-=10;
  const setItem=storage.setItem.bind(storage);
  storage.setItem=(k,v)=>{if(k==='englishQuest.save.v5')throw Error('fixture quota');setItem(k,v);};
  assert.throws(()=>depart(s,q),/保存/);
  assert.deepEqual(s.game,before);assert.equal(s.run,null);
  storage.setItem=setItem;
  depart(s,q);
  assert.deepEqual(s.run.adventureLockedSlotsV4,['combat']);
  assert.deepEqual(activeAdventureEffectsV4(s.run,site),selection);
  assert.deepEqual(activeAdventureEffectsV4(s.run,'map1_well'),[]);
  for(const [id,n] of Object.entries(q.materials))assert.equal(s.game.storage.materials[id],before.storage.materials[id]-n);
  assert.equal(s.game.storage.materials.ms_core_low,before.storage.materials.ms_core_low);
  const restored=new GameSession({storage});normalizeSessionGame(data,restored);
  assert.deepEqual(activeAdventureEffectsV4(restored.run,site),selection);
  assert.deepEqual(restored.run.adventurePaidV4.materials,q.materials);
  startNextBattle(data,restored);
  if(restored.run.state==='bounty_choice')chooseWorldBounty(data,restored,'skip',restored.run.bountyEncounter.instanceId);
  restored.run.battle.result='lose';afterBattle(data,restored);
  assert.equal(restored.run,null);
  for(const [id,n] of Object.entries(q.materials))assert.equal(restored.game.storage.materials[id],before.storage.materials[id]-n);
});
test('全5敵区分で装備の既存抽選回数そのまま90%・希少種特別報酬は変更なし',()=>{
  const {s}=session();depart(s);
  const counts={normal:1,strong:2,midboss:2,boss:3,bounty:4};
  for(const [role,count] of Object.entries(counts)){
    const roll=(p,lootSearch,rareEquipment=false)=>fixedVictoryEquipmentDescriptors(data.fixedEquipmentCatalog,s.run,site,1,[role],()=>p,{lootSearch,rareEquipment});
    assert.equal(roll(.899999,true).length,count,role);
    assert.equal(roll(.9,true).length,0,role);
    assert.equal(roll(.899999,false).length,0,role);
    assert.equal(roll(.9,true,true).length,3,role);
    assert.deepEqual(roll(0,true),roll(0,false),role);
  }
});
test('固有素材全355種は1体ごとに90%・逃走・生存は対象外',()=>{
  for(const row of MAGIC_STONE_UNIQUE_MATERIALS){
    const e={id:row.enemyId,hp:0},enemies=[e,{...e},{...e,fled:true},{...e,hp:1},{...e,hp:1,statuses:{petrify:1}}];
    assert.deepEqual(rollMagicUniqueMaterials(row.minStar,enemies,()=>.899999,{perEnemy:true,lootSearch:true}),{[row.id]:3});
    assert.deepEqual(rollMagicUniqueMaterials(row.minStar,enemies,()=>.9,{perEnemy:true,lootSearch:true}),{});
    assert.deepEqual(rollMagicUniqueMaterials(row.minStar,enemies,()=>.899999,{perEnemy:true}),{});
  }
});
test('実報酬で装備と固有素材だけ増加。他地点・無効時は通常抽選',()=>{
  const {s}=session();depart(s);
  const row=MAGIC_STONE_UNIQUE_MATERIALS.find(r=>r.sites.includes(site)&&r.role==='bounty');
  assert.ok(row);
  const e={...makeEnemy(data,row.enemyId,{lv:1}),hp:0,bounty:true};
  const draw=(mode,p=.85)=>{
    const run=structuredClone(s.run),g=structuredClone(s.game);
    if(mode==='off')run.adventureEffectsV4=[];
    if(mode==='other')run.adventureSiteV4='map1_well';
    return rollBattleLoot(data,g,site,1,[e],()=>.1,{ruleSnapshot:run,equipmentRng:()=>p,magicRng:()=>p});
  };
  const normal=draw('off'),boost=draw('on');
  assert.equal(normal.gear.length,0);assert.equal(boost.gear.length,4);
  assert.equal(normal.materials.some(m=>m.id===row.id),false);
  assert.equal(boost.materials.find(m=>m.id===row.id)?.count,1);
  assert.deepEqual(boost.materials.filter(m=>m.id!==row.id),normal.materials);
  assert.equal(boost.gold,normal.gold);
  assert.deepEqual(draw('other'),normal);
  assert.deepEqual(draw('on',.9),draw('off',.9));
});
