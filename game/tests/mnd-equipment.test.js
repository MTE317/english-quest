import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { loadRaw,measureSupply } from '../verification/monster-materials-v2/supply.mjs';
import {v3AdventureRaw,  MemoryStorage,readJson,seededRng } from './helpers.js';
import { createNewGame,defaultPartySpecs,normalizeGame } from '../js/game-state.js';
import { craft,craftAccess,enhance,enchant,reroll } from '../verification/legacy-adventure-v3/workshop.js';
import { definitionForInstance } from '../js/individual-equipment.js';
import { baseStat,computeStats,equipmentAttackPreview,makeGear,maxHp } from '../js/character.js';
import { battleStats,createBattle,makeEnemy,resolvePending,setPending,skillMp } from '../js/battle.js';
import { equipmentEffectRows,equipmentProjection } from '../js/equipment-picker-model.js';
import { changeJob } from '../js/growth.js';
import { GameSession } from '../js/save.js';

const data=buildGameData({...v3AdventureRaw(loadRaw()),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')});
function gameWithRecipes(){
  const specs=defaultPartySpecs(data);specs[0].job='white_mage';
  const g=createNewGame(data,specs);
  g.rank='B';g.gold=100000;
  g.storage.materials=Object.fromEntries([...data.materials.keys(),...data.essenceDefs.keys()].map(id=>[id,100]));
  g.catalog.recipeProgress={star:7,victories:[...data.recipeUnlocks.sourceMonsters]};
  return g;
}

test('回復杖の固定性能は0枠でも付き、旧製作品の回復効果を維持し、再付与の枠を消費しない',()=>{
  const g=gameWithRecipes(), def=data.equipment.get('cr1_staff');
  const old={...makeGear(g,def.id,{affixes:{HEAL_POWER:7},affixGeneration:2,effectSchema:2}),crafted:true};
  assert.equal(definitionForInstance(data,old).intrinsicEffects.HEAL_POWER,undefined);
  assert.equal(definitionForInstance(data,old).intrinsicEffects.MND,1);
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
    assert.equal(gear.affixes.MND,undefined);
    enchant(data,g,gear,null,rng);
    assert.equal(Object.keys(gear.affixes).length,6);
    assert.equal(gear.affixes.HEAL_POWER,undefined);
    assert.throws(()=>reroll(data,g,gear,'HEAL_POWER',rng));
    assert.throws(()=>reroll(data,g,gear,'MND',rng));
    const rolled=Object.keys(gear.affixes).find(key=>!key.startsWith('ELEMENT:') && key!=='ENDURE');
    reroll(data,g,gear,rolled,rng);
    assert.equal(definitionForInstance(data,gear).intrinsicEffects.HEAL_POWER,8);
    assert.equal(definitionForInstance(data,gear).intrinsicEffects.MND,1);
  }
});

test('旧製作品の強化値を読み直し、強化と保存後に固定MNDを再計算する',()=>{
  const game=gameWithRecipes();
  const old={...makeGear(game,'cr1_staff',{enh:1,rarity:'unique'}),crafted:true};
  game.storage.gear.push(old);
  const storage=new MemoryStorage();
  new GameSession({storage}).startNew(game);
  const session=new GameSession({storage});
  normalizeGame(data,session.game);
  const loaded=session.game.storage.gear.find(gear=>gear.uid===old.uid);
  assert.equal(definitionForInstance(data,loaded).intrinsicEffects.MND,1);
  enhance(data,session.game,loaded,()=>0);
  assert.equal(loaded.enh,2);
  assert.equal(definitionForInstance(data,loaded).intrinsicEffects.MND,2);
  session.save();
  const reloaded=new GameSession({storage}).game.storage.gear.find(gear=>gear.uid===old.uid);
  assert.equal(definitionForInstance(data,reloaded).intrinsicEffects.MND,2);
  assert.equal(reloaded.craftFixedEffects?.MND,undefined);

  const drop=makeGear(game,'u_map3_neris_drop',{enh:5,effectSchema:2});
  assert.equal(definitionForInstance(data,drop).intrinsicEffects?.MND,undefined);
  const member=game.party[0];
  member.equip={offhand:loaded};
  assert.equal(computeStats(data,member).mnd,baseStat(data,member,'mnd'));
});

test('回復杖12本の＋0・＋5・＋10で装備比較と戦闘が一致し、白黒の回復差を維持する',()=>{
  const levels=[1,9,15,22,29,36,43];
  const mnd=[
    [1,3,4],[2,5,8],[3,7,12],[4,10,16],[5,13,21],[6,16,26],[8,20,32],
  ];
  const expectations=[
    ['cr1_staff',1,[[54,26],[61,30],[63,31]]],
    ['cr_rainstaff',1,[[53,24],[57,28],[58,29]]],
    ['cr2_staff',2,[[137,51],[154,56],[159,61]]],
    ['cr2_staff_summer',2,[[127,47],[143,52],[147,57]]],
    ['cr3_staff',3,[[208,69],[230,77],[239,86]]],
    ['w3_staff_heal',3,[[210,70],[232,77],[241,86]]],
    ['u_map3_neris_drop',4,[[288,94],[319,105],[330,116]]],
    ['craft_staff_s4',4,[[288,94],[319,105],[330,116]]],
    ['w5_staff_heal',5,[[376,119],[417,134],[432,149]]],
    ['u_map4_aster_drop',5,[[350,104],[363,117],[376,130]]],
    ['mnd_staff_s6',6,[[471,147],[524,166],[544,185]]],
    ['mnd_staff_s7',7,[[566,163],[588,185],[610,207]]],
  ];
  assert.deepEqual([...data.healingStaffMnd.keys()].sort(),expectations.map(([id])=>id).sort());
  // Preserve this historical low-Lv/high-star healing measurement, not a playable loadout.
  const measured={...data,balance:{...data.balance,equipment_level_requirements:false,battle_formulas:{...data.balance.battle_formulas,ally_rand:[1,1]}}};
  const skill=data.skills.get('white_mage_A01');
  for(const [id,star,stages] of expectations){
    for(const [index,enh] of [0,5,10].entries()){
      const bonus=mnd[star-1][index], [white,black]=stages[index];
      assert.ok(white>=black*2,id);
      for(const [job,expected] of [['white_mage',white],['black_mage',black]]){
        const game=gameWithRecipes(), [member,target]=game.party;
        member.learned=[skill.id];
        member.loadout={actions:[skill.id],passives:[],ultimate:null};
        if(job==='black_mage') changeJob(measured,game,0,job);
        assert.equal(member.job,job);
        member.lv=levels[star-1];
        member.equip={};
        craft(measured,game,data.equipment.get(id),()=>0);
        const gear=game.storage.gear.at(-1);
        gear.enh=enh;
        const label=`${id} +${enh} ${job}`;
        assert.deepEqual(gear.affixes,{},label);
        assert.equal(equipmentEffectRows(measured,member,gear).find(row=>row.key==='MND').amount,`+${bonus}`,label);
        const projected=equipmentProjection(measured,member,'weapon',gear);
        const preview=equipmentAttackPreview(measured,projected.afterMember).heal;
        assert.equal(projected.rows.find(row=>row.id==='mnd').to,baseStat(measured,member,'mnd')+bonus,label);
        assert.equal(projected.rows.find(row=>row.id==='heal').to,Math.round(preview*100)/100,label);
        member.equip.weapon=gear;
        member.hp=maxHp(measured,member);
        member.mp=999;
        target.lv=100;
        target.hp=1;
        const battle=createBattle(measured,game,{enemies:[makeEnemy(measured,'goblin')],seed:17});
        battle.round=2;
        battle.turn={side:'ally',i:0,bleedProcessed:true};
        assert.equal(battleStats(measured,game,battle,0).mnd,baseStat(measured,member,'mnd')+bonus,label);
        setPending(battle,{type:'skill',skillId:skill.id,target:1},{});
        assert.equal(resolvePending(measured,game,battle,true).blocked,undefined,label);
        assert.equal(target.hp-1,Math.round(preview*skill.effect.m),label);
        assert.equal(target.hp-1,expected,label);
      }
    }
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
