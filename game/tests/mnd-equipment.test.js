import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { loadRaw,measureSupply } from '../verification/monster-materials-v2/supply.mjs';
import { readJson,seededRng } from './helpers.js';
import { createNewGame,defaultPartySpecs } from '../js/game-state.js';
import { craft,craftAccess,enchant,reroll } from '../js/workshop.js';
import { definitionForInstance } from '../js/individual-equipment.js';
import { makeGear } from '../js/character.js';
import { skillMp } from '../js/battle.js';

const data=buildGameData({...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('recipe_unlocks.json')});
function gameWithRecipes(){
  const specs=defaultPartySpecs(data);specs[0].job='white_mage';
  const g=createNewGame(data,specs);
  g.rank='B';g.gold=100000;
  g.storage.materials=Object.fromEntries([...data.materials.keys(),...data.essenceDefs.keys()].map(id=>[id,100]));
  g.catalog.recipeProgress={star:7,victories:[...data.recipeUnlocks.sourceMonsters]};
  return g;
}

test('回復杖の固定性能は0枠でも付き、旧製作品には足さず、再付与の枠を消費しない',()=>{
  const g=gameWithRecipes(), def=data.equipment.get('cr1_staff');
  const old=makeGear(g,def.id,{crafted:true,affixes:{HEAL_POWER:7},affixGeneration:2,effectSchema:2});
  assert.equal(definitionForInstance(data,old).intrinsicEffects.HEAL_POWER,undefined);
  assert.equal(old.affixes.HEAL_POWER,7);
  craft(data,g,def,()=>0);
  const zero=g.storage.gear.at(-1);
  assert.equal(definitionForInstance(data,zero).intrinsicEffects.HEAL_POWER,8);
  assert.deepEqual(zero.affixes,{});
  for(let n=11;n<=15;n++){
    let first=true;
    const rng=seededRng(n);
    craft(data,g,def,()=>{if(first){first=false;return .999;}return rng();});
    const gear=g.storage.gear.at(-1);
    assert.equal(Object.keys(gear.affixes).length,6);
    assert.equal(gear.affixes.HEAL_POWER,undefined);
    enchant(data,g,gear,null,rng);
    assert.equal(Object.keys(gear.affixes).length,6);
    assert.equal(gear.affixes.HEAL_POWER,undefined);
    assert.throws(()=>reroll(data,g,gear,'HEAL_POWER',rng));
    const rolled=Object.keys(gear.affixes).find(key=>!key.startsWith('ELEMENT:') && key!=='ENDURE');
    reroll(data,g,gear,rolled,rng);
    assert.equal(definitionForInstance(data,gear).intrinsicEffects.HEAL_POWER,8);
  }
});

test('新しい★6〜7杖は各地点の通常敵で解放し、四季とも同じ地点で素材を集められる',()=>{
  const rows=measureSupply(data);
  for(const [id,source,dungeon] of [
    ['mnd_staff_s6','eq3_lab_vine','map5_corrosion_lab'],
    ['mnd_staff_s7','eq3_sealed_tree','map5_sector_zero'],
  ]){
    const def=data.equipment.get(id),recipe=craftAccess(data,def).recipe;
    assert.deepEqual(data.recipeUnlocks.requirements.get(id),{monster:source});
    const samples=rows.filter(row=>row.id===dungeon);
    assert.equal(samples.length,4);
    for(const {supply} of samples) for(const line of recipe.materials.split('|')){
      const [material]=line.split(':');assert.ok(supply[material]>0,`${dungeon} ${material}`);
    }
  }
});
test('封樹の祈り杖は無付与品でも実際に回復技能のMPを節約する',()=>{
  const g=gameWithRecipes(),member=g.party[0];member.lv=43;
  const skill=data.skills.get('white_mage_A01');
  member.equip.weapon=makeGear(g,'staff_2h_s7');
  const before=skillMp(data,member,skill);
  craft(data,g,data.equipment.get('mnd_staff_s7'),()=>0);
  member.equip.weapon=g.storage.gear.at(-1);
  assert.ok(skillMp(data,member,skill)<before);
});
