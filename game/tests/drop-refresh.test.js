import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGameData } from '../js/gamedata.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import { readJson } from './helpers.js';
import { dropRefreshNamed, dropRefreshPool, dropRefreshRole, rollDropRefreshGear, selectDropRefreshCommon, validateDropRefresh } from '../js/drop-refresh.js';
import { definitionForInstance } from '../js/individual-equipment.js';
import { equipmentBaseMultiplier, gearRarity } from '../js/equipment-scaling.js';
import { AFFIX_V2 } from '../js/affix-rulebook-v2.js';

const raw={...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
const data=buildGameData(raw);

test('刷新の装備は敵分類ごとに1回判定し、通常15%・強敵30%・中ボス60%・ボス賞金首は確定',()=>{
  const enemies=[
    [{monsterId:'slime'},'normal',.15],
    [{monsterId:'slime',eliteId:'elite'},'strong',.30],
    [{monsterId:'map1_well_keeper',boss:true},'midboss',.60],
    [{monsterId:'map1_castle_lord',boss:true},'boss',1],
    [{monsterId:'map1_bounty_almiraj',bounty:true},'bounty',1],
  ];
  for(const [enemy,role,rate] of enemies) {
    assert.equal(dropRefreshRole(data,enemy),role);
    const game={};
    assert.equal(rollDropRefreshGear(data,game,enemy,1,()=>rate),null);
    assert.equal(game.nextUid,undefined);
    const item=rollDropRefreshGear(data,game,enemy,1,()=>rate-.0001);
    assert.equal(item.uid,1);
    assert.equal(game.nextUid,2);
    assert.equal(item.enh,0);
    assert.equal(definitionForInstance(data,item).star,1);
  }
});

test('★1～7に全部位、★1の武器16種は登録数によらず各2.5%。固有と初期装備は出ない',()=>{
  validateDropRefresh(data);
  for(let star=1;star<=7;star++) {
    const pool=dropRefreshPool(data,star);
    const totals={};
    for(const leaf of pool) {
      totals[leaf.category]=(totals[leaf.category]??0)+leaf.weight;
      for(const def of leaf.defs) { assert.equal(def.star,star); assert.equal(def.unique,false); }
    }
    assert.deepEqual({...Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,Math.round(v)]))},data.balance.loot_refresh.categoryWeights);
  }
  const leaves=dropRefreshPool(data,1).filter(leaf=>leaf.category==='weapon');
  assert.equal(leaves.length,16);
  assert.ok(leaves.every(x=>x.weight===2.5));
  assert.equal(selectDropRefreshCommon(data,1,()=>0).kind,'sword');
  assert.ok(!dropRefreshPool(data,1).flatMap(x=>x.defs).some(x=>x.id==='starter_sword'));
});

test('固有も通常と同じ枠配分、固定効果は枠外。未対応の固有は同★の共通枠で確定',()=>{
  const e={monsterId:'map1_well_keeper',boss:true};
  assert.equal(dropRefreshNamed(data,e.monsterId,1)[0].def.id,'u_well_maul');
  const seq=(a,b)=>{let i=0; return ()=>[a,b][i++]??.25;};
  // 名前抽選の1回の後に枠数を決める。初期は0枠でも固有効果あり。
  let i=0;
  const zero=rollDropRefreshGear(data,{},e,1,()=>[0,0,.01][i++]??.25);
  assert.equal(zero.id,'u_well_maul');
  assert.equal(gearRarity(zero),'common');
  assert.deepEqual(zero.affixes,{});
  assert.equal(definitionForInstance(data,zero).intrinsicEffects['TYPE_BONUS:amorphous'],12);
  const six=rollDropRefreshGear(data,{},e,1,seq(0,.25));
  assert.equal(six.effectSchema,AFFIX_V2);
  assert.equal(equipmentBaseMultiplier(data,definitionForInstance(data,six),{...six,rarity:'origin'}),1);
  const fallback=rollDropRefreshGear(data,{}, {monsterId:'nonexistent',boss:true},4,()=>.4);
  assert.equal(definitionForInstance(data,fallback).star,4);
  assert.equal(definitionForInstance(data,fallback).unique,false);
});

test('未修正の鉄の剣に戻らず、ドロップ個体の基礎威力21を保存する',()=>{
  const item=rollDropRefreshGear(data,{}, {monsterId:'slime'},1,()=>0);
  assert.equal(item.id,'sword_t2');
  assert.equal(definitionForInstance(data,item).weaponBase,21);
});
