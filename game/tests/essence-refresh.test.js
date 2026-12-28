import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGameData} from '../js/gamedata.js';
import {loadRaw} from '../verification/monster-materials-v2/supply.mjs';
import {readJson} from './helpers.js';
import {essenceGradeId,refreshedEssenceWeight,studyEssenceWeights} from '../js/essence-grades.js';
import {rollDropRefreshMaterials,dropRefreshMaterialCandidates,refreshBattlePowder} from '../js/drop-refresh-materials.js';
import {exchangeEssences} from '../verification/legacy-town/essence-exchange.js';
import {effectiveAlchemyRecipe} from '../js/individual-equipment.js';
import {rollBattleLoot} from '../js/loot.js';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
const raw={...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
raw.balance.loot_refresh.active=true;
const data=buildGameData(raw);
const id=(grade,family='beast_dragon')=>essenceGradeId(family,grade);

test('15系統×5等級の登録、全★等級差と旧在庫の補正',()=>{
  assert.equal([...data.essenceDefs.values()].filter(m=>m.essenceGradeVersion===2).length,75);
  const matrix=[[4,5,6,7,8],[3,4,5,6,7],[2,3,4,5,6],[1.5,2,3,4,5],[1.2,1.5,2,3,4]];
  for(let star=1;star<=10;star++)for(let grade=1;grade<=5;grade++)
    assert.equal(refreshedEssenceWeight(data,{star},data.essenceDefs.get(id(grade))),matrix[Math.ceil(star/2)-1][grade-1]);
  assert.equal(refreshedEssenceWeight(data,{star:9},data.essenceDefs.get('essence_beast_dragon_4')),4);
});

test('敵ごとの系統・地点等級・役割別確率、補正後90%上限',()=>{
  for(const [role,chance,count] of [['normal',.3,1],['strong',.5,1],['midboss',.6,2],['boss',.7,3],['bounty',.7,3]]){
    const enemy={monsterId:'nut_squirrel'};
    const row=dropRefreshMaterialCandidates(data,enemy.monsterId,5,role)[1];
    assert.deepEqual(row,{id:id(3),chance,min:count,max:count});
    const essenceRoll = (mana, essence, bonus=0) => {
      const rolls=[mana,essence];
      return rollDropRefreshMaterials(data,enemy,5,role,()=>rolls.shift(),bonus)
        .filter(row=>row.id.startsWith('essence_'));
    };
    assert.deepEqual(essenceRoll(0,chance),[]);
    assert.deepEqual(essenceRoll(0,chance-.001),[{id:id(3),count}]);
    assert.deepEqual(essenceRoll(.999,chance-.001),[{id:id(3),count}]);
    assert.deepEqual(essenceRoll(.999,.9,100),[]);
  }
  assert.equal(refreshBattlePowder(data,['normal','normal','strong']),2);
  assert.equal(refreshBattlePowder(data,['boss','bounty','normal']),5);
  assert.equal(refreshBattlePowder(data,[]),0);
});

test('3対1の系統交換・等級昇格と下位交換の禁止',()=>{
  const game={storage:{materials:{[id(1)]:12}}};
  exchangeEssences(data,game,{sourceId:id(1),targetId:id(1,'fire'),count:1});
  exchangeEssences(data,game,{sourceId:id(1),targetId:id(2),count:3});
  assert.deepEqual(game.storage.materials,{[id(1,'fire')]:1,[id(2)]:3});
  assert.throws(()=>exchangeEssences(data,game,{sourceId:id(2),targetId:id(1),count:1}));
  assert.throws(()=>exchangeEssences(data,game,{sourceId:id(2),targetId:id(3,'fire'),count:1}));
  assert.deepEqual(game.storage.materials,{[id(1,'fire')]:1,[id(2)]:3});
});

test('公開調合にエッセンス要求なし・学習報酬の確率合計維持',()=>{
  for(const recipe of data.alchemyRecipes){
    const row=effectiveAlchemyRecipe(data,recipe);
    assert.ok(!row?.materials?.includes('essence_'),recipe.id);
  }
  for(const table of Object.values(readJson('study_rewards.json').ranks)){
    const weights=studyEssenceWeights(data,table);
    assert.equal(weights.length,5);
    assert.equal(weights.reduce((a,b)=>a+b,0),100);
  }
});
