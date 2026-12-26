import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { definitionForInstance } from '../js/individual-equipment.js';
import { dropRefreshNamed, dropRefreshPool, rollDropRefreshGear } from '../js/drop-refresh.js';
import { equipmentBaseMultiplier } from '../js/equipment-scaling.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import { readJson } from './helpers.js';

const raw = {...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),
  recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
raw.balance.loot_refresh.active = true;
const data = buildGameData(raw);

test('第2世代の★1の追加12品は全種別の目標下限を満たす。★0支給や固有品は含まない', () => {
  const pool = dropRefreshPool(data,1,2);
  const minimum = { weapon:3,armor:2,shield:2,cloak:3,accessory:4 };
  const types = { weapon:16,armor:9,shield:3,cloak:1,accessory:4 };
  for (const [category,count] of Object.entries(types)) {
    const rows = pool.filter(row=>row.category===category);
    assert.equal(rows.length,count);
    for (const row of rows) {
      assert.ok(row.defs.length>=minimum[category],row.kind);
      assert.ok(row.defs.every(def=>def.star===1&&!def.unique&&!def.starterIssued),row.kind);
    }
  }
  const additions = pool.flatMap(row=>row.defs).filter(def=>def.id.startsWith('dr1_'));
  assert.equal(additions.length,12);
  for (const def of additions) {
    assert.equal(def.dropBaseMultiplier,.89);
    assert.equal(definitionForInstance(data,{id:def.id,effectSchema:2,armorRulesGeneration:def.armorStatus?1:undefined}),def);
    for (const effect of Object.keys(def.intrinsicEffects)) assert.ok(def.excludedCommonIds.includes(effect));
  }
  assert.equal(data.equipment.get('dr1_water_tome').addedElement,'water');
  assert.equal(data.equipment.get('dr1_guard_sword').weaponBase,21);
});

test('★ずれ賞金首の4枠は固有の同★品を持つ。他地点向けの元の固有品は不変', () => {
  const rows = [
    ['map4_bounty_obsidurn',4,'u_bounty_obsidurn_new',5],
    ['map4_bounty_ashkarn',5,'u_bounty_ashkarn_new',4],
    ['map5_bounty_voldrant',5,'u_bounty_voldrant_new',6],
    ['map5_bounty_asmod',5,'u_bounty_asmod_new',6],
  ];
  assert.equal(data.dropRefreshNamedOverrides.size,rows.length);
  for (const [monsterId,star,original,oldStar] of rows) {
    const id=data.dropRefreshNamedOverrides.get(monsterId+':'+star);
    const def=data.equipment.get(id);
    assert.equal(def.star,star);
    assert.equal(def.source,monsterId);
    assert.equal(def.unique,true);
    assert.equal(def.kind,data.equipment.get(original).kind);
    assert.equal(data.equipment.get(original).star,oldStar);
    assert.equal(definitionForInstance(data,{id,effectSchema:2}),def);
    assert.ok(!dropRefreshPool(data,star).some(row=>row.defs.includes(def)));
    assert.deepEqual(dropRefreshNamed(data,monsterId,star).map(row=>row.def.id),[id]);
    const gear = rollDropRefreshGear(data,{}, {monsterId,bounty:true},star,()=>0,()=>1);
    assert.equal(gear.id,id);
    assert.equal(gear.enh,0);
    assert.equal(equipmentBaseMultiplier(data,def,gear),.95);
    assert.deepEqual(definitionForInstance(data,gear).intrinsicEffects,def.intrinsicEffects);
  }
});

test('★2の不足3種には、同★の通常候補と基礎性能を優先する選択肢が残る', () => {
  const rows=dropRefreshPool(data,2);
  const minimum={weapon:4,armor:2,shield:2,cloak:3,accessory:4};
  assert.ok(rows.every(row=>row.defs.length>=minimum[row.category]));
  for(const [id,base,key,value] of [
    ['dr2_quarry_axe','axe_t4','TYPE_BONUS:golem',12],
    ['dr2_earth_gauntlet','heavy_arm_t4','ELEM_RES:earth',12],
    ['dr2_wind_hood','light_head_t4','ELEM_RES:wind',12],
  ]){
    const row=rows.find(r=>r.defs.some(def=>def.id===id));
    const def=row.defs.find(def=>def.id===id);
    assert.ok(row.defs.some(def=>def.id===base));
    assert.equal(def.star,2);
    assert.equal(def.unique,false);
    assert.equal(def.intrinsicEffects[key],value);
    assert.equal(def.dropBaseMultiplier,.89);
    const draws=[0,0,(row.defs.indexOf(def)+.5)/row.defs.length,.999999];
    const gear=rollDropRefreshGear(data,{}, {monsterId:'slime'},2,()=>draws.shift()??.37,
      leaf=>leaf===row?1:0,true);
    assert.equal(gear.id,id);
    assert.equal(gear.rarity,'origin');
    assert.equal(Object.keys(gear.affixes).length,6);
    assert.ok(!Object.hasOwn(gear.affixes,key));
    assert.equal(definitionForInstance(data,gear).intrinsicEffects[key],value);
  }
});
