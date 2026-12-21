import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGameData } from '../js/gamedata.js';
import { loadRaw } from '../verification/monster-materials-v2/supply.mjs';
import { readJson, MemoryStorage } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { makeGear } from '../js/character.js';
import { enhance, enhanceQuote, bulkDismantleYield, dismantle, dismantleMany } from '../js/workshop.js';
import { starStoneId, starStonePlan, stonePayment, availableStones } from '../js/workshop-materials.js';
import { recordStudy, drawStudyReward } from '../js/study-journal.js';
import { exchangeMana, manaExchangeStars } from '../js/mana.js';
import { GameSession } from '../js/save.js';

const raw={...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('recipe_unlocks.json')};
raw.balance.loot_refresh.active=true;
const data=buildGameData(raw);
const fresh=()=>{const g=createNewGame(data,defaultPartySpecs(data));g.rank='S';g.gold=100000;return g;};

test('全10段の必要数・100%成功・分解の実投入50%還元',()=>{
  const g=fresh(), gear=makeGear(g,'sword_t4',{rarity:'rare'});
  g.storage.gear.push(gear);
  g.storage.materials={[starStoneId(2)]:54,mana_star_2:15,enchant_powder:5};
  let remaining=15;
  for(const count of [2,3,4,4,5,5,6,7,8,10]){
    const q=enhanceQuote(data,g,gear);
    assert.equal(q.stone.count,count);
    assert.equal(q.odds,1);
    assert.equal(q.basicMaterials,null);
    const mana=[1,0,2,0,3,0,4,0,0,5][gear.enh];
    assert.equal(q.mana?.count??0,mana);
    remaining-=mana;
    enhance(data,g,gear,()=>{throw Error('確定強化で乱数を使わない');});
    assert.equal(g.storage.materials.mana_star_2??0,remaining);
  }
  assert.equal(gear.enh,10);
  assert.equal(g.storage.materials[starStoneId(2)],undefined);
  assert.equal(g.storage.materials.mana_star_2,undefined);
  assert.deepEqual(bulkDismantleYield(data,[gear]).stones,{[starStoneId(2)]:29});
  dismantle(data,g,gear);
  assert.equal(g.storage.materials[starStoneId(2)],29);
  assert.equal(g.storage.materials.enchant_powder,5);
  assert.equal(g.storage.materials.mana_star_2,undefined);
});

test('同★優先、下位石は実消費した★で還元。所持不足・支払変更は無変更',()=>{
  const g=fresh(), gear=makeGear(g,'sword_t4',{rarity:'rare'});
  g.storage.gear.push(gear);
  g.storage.materials={[starStoneId(2)]:1,[starStoneId(1)]:2,[starStoneId(3)]:99};
  const before=structuredClone(g);
  assert.throws(()=>enhance(data,g,gear,()=>0),/強化石/);
  assert.deepEqual(g,before);
  g.storage.materials[starStoneId(1)]=3;
  const q=enhanceQuote(data,g,gear);
  assert.deepEqual(starStonePlan(g,q.stone).payment,{[starStoneId(2)]:1,[starStoneId(1)]:3});
  assert.equal(availableStones(g,q.stone),2);
  assert.throws(()=>enhance(data,g,gear,()=>0,{expectedStonePayment:{[starStoneId(2)]:2}}),/消費内容/);
  g.storage.materials.mana_star_1=50;
  const snapshot=structuredClone(g);
  assert.throws(()=>enhance(data,g,gear,()=>0),/魔素/);
  assert.deepEqual(g,snapshot);
  g.storage.materials.mana_star_2=1;
  enhance(data,g,gear,()=>0);
  assert.equal(g.storage.materials.mana_star_1,50);
  assert.deepEqual(bulkDismantleYield(data,[gear]).stones,{[starStoneId(2)]:2,[starStoneId(1)]:1});
  assert.equal(g.storage.materials[starStoneId(3)],99);
});

test('全7等級の分解・一括精算・保護・旧在庫と支払履歴',()=>{
  const g=fresh();
  g.storage.materials={enhancement_stone_1:7,enhancement_stone_fragment_1:4};
  normalizeGame(data,g);
  for(const [rarity,count] of Object.entries({common:1,uncommon:1,rare:2,epic:2,legendary:3,artifact:3,origin:5})){
    const gear=makeGear(g,'sword_t4',{rarity});
    g.storage.gear.push(gear);
    assert.deepEqual(bulkDismantleYield(data,[gear]).stones,{[starStoneId(2)]:count});
  }
  const targets=g.storage.gear.filter(gear=>gear.id==='sword_t4');
  const filter={stars:[2],rarities:['common','uncommon','rare','epic','legendary','artifact','origin']};
  const expected={...bulkDismantleYield(data,targets),uids:targets.map(g=>g.uid)};
  targets[0].locked=true;
  assert.throws(()=>dismantleMany(data,g,filter,expected),/変わりました/);
  targets[0].locked=false;
  dismantleMany(data,g,filter,expected);
  assert.equal(g.storage.materials[starStoneId(2)],17);
  assert.equal(g.storage.materials.enhancement_stone_1,7);
  assert.equal(g.storage.materials.enhancement_stone_fragment_1,4);
});

test('学習報酬は新石に切替、保存後も支払履歴を維持する',()=>{
  const g=fresh();g.rank='E';
  const config=readJson('study_rewards.json');
  recordStudy(g,config,{date:'2026-12-06',minutes:60,category:'英会話'},'2026-12-06');
  assert.equal(drawStudyReward(g,data,config,'stone',()=>0).id,starStoneId(1));
  const gear=makeGear(g,'sword_t2',{rarity:'common'});
  g.storage.gear.push(gear);g.storage.materials[starStoneId(1)]=2;
  g.storage.materials.mana_star_1=1;
  enhance(data,g,gear,()=>0);
  const storage=new MemoryStorage(),s=new GameSession({storage});
  s.startNew(g);
  const restored=new GameSession({storage}).game;
  assert.deepEqual(restored.storage.gear.find(x=>x.uid===gear.uid).enhancePaidStarStones,{[starStoneId(1)]:2});
});

test('魔素は公開中の隣接★へ5対1のみ。端数保持・不足・不正入力・在庫変化・保存失敗',()=>{
  const stars=manaExchangeStars(data);
  assert.deepEqual(stars,[1,2,3,4,5,6]);
  const game=fresh(), storage=new MemoryStorage(), session=new GameSession({storage});
  game.storage.materials={mana_star_1:17,mana_star_2:3,mana_star_7:100};
  session.startNew(game);
  for(const [star,n] of [[0,1],[7,1],[1,0],[1,-1],[1,0.5],[1,'1'],[1,4],[1,NaN],[1,Number.MAX_SAFE_INTEGER]]) {
    const before=structuredClone(session.game);
    assert.throws(()=>exchangeMana(data,session.game,star,n));
    assert.deepEqual(session.game,before);
  }
  session.transactTown(g=>exchangeMana(data,g,1,2));
  assert.throws(()=>session.transactTown(g=>exchangeMana(data,g,1,2)),/足りません/);
  session.transactTown(g=>exchangeMana(data,g,2,1));
  const expected={mana_star_1:7,mana_star_3:1,mana_star_7:100};
  assert.deepEqual(session.game.storage.materials,expected);
  storage.setItem=()=>{ throw Error('容量不足'); };
  assert.throws(()=>session.transactTown(g=>exchangeMana(data,g,1,1)));
  assert.deepEqual(session.game.storage.materials,expected);
  assert.deepEqual(new GameSession({storage}).game.storage.materials,expected);
});
