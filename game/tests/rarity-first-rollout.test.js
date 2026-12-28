import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGameData } from '../js/gamedata.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import {v3AdventureRaw,  readJson, MemoryStorage, seededRng } from './helpers.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { startRun } from '../js/dungeon.js';
import { GameSession } from '../js/save.js';
import { rarityFirstTier, ordinaryBattleGearCount, rarityFirstQuality, rarityFirstForRun, RARITY_FIRST_IDS, validateRarityFirst } from '../js/rarity-first.js';
import { dropRefreshNamed, dropRefreshPool, rollDropRefreshGearSet } from '../js/drop-refresh.js';
import { equipmentPerformance, gearDef, weaponPower } from '../js/character.js';
import { affixDisplayRating } from '../js/affix-display-rating.js';
import { rollBattleLoot } from '../js/loot.js';
import { bulkDismantleYield, craft, enchant, reroll } from '../verification/legacy-adventure-v3/workshop.js';
import { sellPrice } from '../js/town.js';
import { goldJobUnlockFee, unlockJob } from '../js/temple.js';

const raw={...v3AdventureRaw(loadRaw()),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
assert.equal(raw.balance.loot_refresh.rarityFirst.enabled,true);
raw.balance.loot_refresh.active=true;
const data=buildGameData(raw);
const rule=data.balance.loot_refresh.rarityFirst;
const starter=()=>createNewGame(data,defaultPartySpecs(data));
const enemy={monsterId:'slime'};
const boss={monsterId:'map1_well_keeper',boss:true};
const draw=(...seq)=>()=>seq.shift()??.42;
function pickGear(id,rank=.999,game={},star=1) {
  const leaf=dropRefreshPool(data,star).find(x=>x.defs.some(d=>d.id===id));
  assert.ok(leaf,id);
  const ix=leaf.defs.findIndex(d=>d.id===id);
  return rollDropRefreshGearSet(data,game,enemy,star,draw(0,0,(ix+.5)/leaf.defs.length,rank),row=>Number(row===leaf),true)[0];
}

test('装備7等級の境界と別軸の個別品質を検証する',()=>{
  const cuts=[0,.35,.63,.81,.92,.97,.995];
  for(const [i,p] of cuts.entries()){
    assert.equal(rarityFirstTier(rule,()=>p).rarity,RARITY_FIRST_IDS[i]);
    assert.equal(rarityFirstTier(rule,()=>p).slots,i);
    assert.equal(Object.keys(pickGear('sword_t2',p).affixes).length,i);
  }
  assert.throws(()=>validateRarityFirst({...rule,weights:[1]}),/不正/);
  assert.equal(rarityFirstTier(rule,()=>0,rule.namedMinimum).rarity,'rare');
  assert.equal(rarityFirstTier(rule,()=>.999,rule.namedMinimum).rarity,'origin');
  assert.equal(rarityFirstTier(rule,()=>0).rarity,'common');
  assert.throws(()=>validateRarityFirst({...rule,namedMinimum:'fake'}),/不正/);
  assert.equal(rarityFirstQuality(.994999),'artifact');
  assert.equal(rarityFirstQuality(.995),'origin');
  assert.equal(rarityFirstQuality(undefined),undefined);
});

test('戦利品を同★から選び、候補のないボスに通常確定を二重に出さない',()=>{
  const rank1=rollDropRefreshGearSet(data,{},enemy,1,()=>.49,undefined,true);
  const rank0=rollDropRefreshGearSet(data,{},enemy,1,()=>.5,undefined,true);
  assert.equal(rank1.length,1);
  assert.equal(rank0.length,0);
  const named=rollDropRefreshGearSet(data,{},boss,1,()=>.4,undefined,true);
  assert.equal(named.length,1); // 井守のグラムは中ボス
  assert.equal(named[0].rarity,'rare');
  assert.ok(dropRefreshNamed(data,boss.monsterId,1).some(({def})=>def.id===named[0].id));
  const node=data.worldRoutes.nodes.find(n=>n.habitat.some(({id})=>data.monsters.get(id)?.role==='bounty'));
  const bounty=node.habitat.map(row=>data.monsters.get(row.id)).find(m=>m?.role==='bounty');
  const items=rollDropRefreshGearSet(data,{}, {monsterId:bounty.id,bounty:true},node.rank,()=>.4,undefined,true);
  assert.equal(items.length,2);
  assert.deepEqual(items.map(item=>item.rarity),['rare','uncommon']);
  assert.deepEqual(items.map(item=>Object.keys(item.affixes).length),[2,1]);
  assert.equal(items[0].id,dropRefreshNamed(data,bounty.id,node.rank)[0].def.id);
  assert.equal(items.every(item=>gearDef(data,item).star===node.rank && item.enh===0),true);
  assert.equal(gearDef(data,items[1]).unique,false);
  assert.equal(new Set(items.map(it=>it.uid)).size,2);
  assert.equal(rollDropRefreshGearSet(data,{}, {monsterId:'slime',boss:true},1,()=>.4,undefined,true).length,1);
});

test('雑魚戦は敵1〜8体でも戦闘単位で2〜4点、平均3点になる',()=>{
  assert.deepEqual([0,.24999,.25,.74999,.75,.999].map(x=>ordinaryBattleGearCount(rule,()=>x)),[2,2,3,3,4,4]);
  assert.equal(rule.normalBattleWeights.reduce((sum,w,i)=>sum+w*(i+2),0)/100,3);
  for(const n of [1,2,5,8]){
    const party={party:[]};
    for(const [roll,count] of [[0,2],[.3,3],[.8,4]]){
      const result=rollBattleLoot(data,party,'map1_grassland',1,Array.from({length:n},()=>enemy),()=>roll);
      assert.equal(result.gear.length,count);
      assert.equal(result.materials.find(m=>m.id==='enchant_powder')?.count,1,'通常戦の粉は敵数によらず1個');
      assert.ok(result.gear.every(g=>gearDef(data,g).star===1&&!gearDef(data,g).unique));
      assert.equal(new Set(result.gear.map(g=>g.uid)).size,count);
    }
  }
  const empty=rollBattleLoot(data,{},'map1_grassland',1,[],()=>0);
  assert.equal(empty.gear.length,0);
});

test('基礎性能の世代差と強化が表示・戦闘で一致し、固定MNDは既存曲線',()=>{
  const common=pickGear('sword_t2',0), origin=pickGear('sword_t2');
  const compare=gear=>equipmentPerformance(data,null,gear,undefined,{includeAptitude:false}).base.weapon;
  assert.deepEqual([compare(common),compare({...origin,enh:10})],[35,82]);
  assert.equal(weaponPower(data,null,origin,undefined,{includeAptitude:false}),compare(origin));
  assert.equal(origin.craftBaseMultiplier,undefined);
  const roleItem=kind=>dropRefreshPool(data,1).find(r=>r.category===kind);
  for(const category of ['armor','shield','cloak','accessory']){
    const item=roleItem(category).defs[0];
    const a=equipmentPerformance(data,null,pickGear(item.id,0));
    const b=equipmentPerformance(data,null,{...pickGear(item.id),enh:10});
    assert.ok(Object.keys(a.base).some(key=>b.base[key]>a.base[key]),category+': '+item.id);
  }
  const staff=[...data.healingStaffMnd.keys()].find(id=>dropRefreshPool(data,1).some(r=>r.defs.some(d=>d.id===id)));
  assert.ok(staff);
  assert.equal(gearDef(data,pickGear(staff,0)).intrinsicEffects.MND,gearDef(data,pickGear(staff)).intrinsicEffects.MND);
  assert.equal(gearDef(data,{...pickGear(staff),enh:10}).intrinsicEffects.MND,data.healingStaffMnd.get(staff)[2]);
});

test('付与し直しても装備等級・枠数・売価・分解結果は変わらない',()=>{
  const game=starter(), gear=pickGear('sword_t2',.999,game), common=pickGear('sword_t2',0,game);
  game.storage.gear.push(gear,common);
  game.storage.materials.enchant_powder=20;
  const cash=game.gold;
  assert.throws(()=>craft(data,game,data.equipment.get('sword_t2')),/制作は廃止/);
  assert.throws(()=>enchant(data,game,common,null,()=>0),/0枠/);
  assert.equal(game.gold,cash);
  const price=sellPrice(data,gear), yield0=bulkDismantleYield(data,[gear]);
  enchant(data,game,gear,null,seededRng(19));
  assert.equal(gear.rarity,'origin');
  assert.equal(Object.keys(gear.affixes).length,6);
  const key=Object.keys(gear.affixPositions)[0],def=gearDef(data,gear);
  assert.ok(key);
  reroll(data,game,gear,key,()=>.994999);
  const same=gear.affixes[key];
  assert.equal(affixDisplayRating(data,def,gear,key),'artifact');
  reroll(data,game,gear,key,()=>.995);
  assert.equal(gear.affixes[key],same);
  assert.equal(affixDisplayRating(data,def,gear,key),'origin');
  assert.equal(sellPrice(data,gear),price);
  assert.deepEqual(bulkDismantleYield(data,[gear]),yield0);
});

test('新旧の遠征・個体は保存しても混ざらず、神殿のG解放を保持',()=>{
  const storage=new MemoryStorage(),s=new GameSession({storage});
  const game=starter();
  game.storage.gear.push(pickGear('sword_t2',.999,game));
  const ranked=game.storage.gear.at(-1);
  const legacy=rollBattleLoot(data,game,'map1_grassland',1,[enemy],()=>0,{ruleSnapshot:{worldVersion:2}}).gear[0];
  assert.ok(legacy.craftRating);
  game.storage.gear.push(legacy);
  s.startNew(game);
  s.update(g=>{
    assert.equal(goldJobUnlockFee(data,'gunner'),3000);
    unlockJob(data,g,'gunner');
    assert.equal(g.storage.materials.mana_star_1??0,0);
  });
  startRun(data,s,{dungeonId:'map1_grassland',stoneId:'00',seed:5});
  const again=new GameSession({storage});again.load(data);
  assert.equal(rarityFirstForRun(data,again.run),true);
  assert.equal(rarityFirstForRun(data,{worldVersion:2}),false);
  const restored=again.game.storage.gear.find(x=>x.uid===ranked.uid);
  assert.deepEqual(restored,ranked);
  assert.deepEqual(again.game.storage.gear.find(x=>x.uid===legacy.uid),legacy);
});
