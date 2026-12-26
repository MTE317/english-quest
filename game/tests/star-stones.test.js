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
import { manaPlan } from '../js/mana.js';
import { saveSettings } from '../js/storage.js';
import { GameSession } from '../js/save.js';

const raw={...loadRaw(),materialCraftRecipes:readJson('material_craft_recipes_v2.json'),recipeUnlocks:readJson('legacy/recipe_unlocks.json')};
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

test('下級と同級の併用、下位石は実消費した★で還元。所持不足・支払変更は無変更',()=>{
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
  g.storage.materials.mana_star_1=4;
  const snapshot=structuredClone(g);
  assert.throws(()=>enhance(data,g,gear,()=>0),/魔素/);
  assert.deepEqual(g,snapshot);
  g.storage.materials.mana_star_2=1;
  enhance(data,g,gear,()=>0);
  assert.equal(g.storage.materials.mana_star_1,4);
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

test('魔素・強化石の優先順位は個別保存。合算・同級優先の不足補充・同級限定を両方に適用', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new MemoryStorage();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  t.after(() => original ? Object.defineProperty(globalThis,'localStorage',original) : delete globalThis.localStorage);
  const g=fresh(), stone={star:3,count:2,lowerRatio:3};
  const stock=g.storage.materials={mana_star_1:7,mana_star_2:9,mana_star_3:1,
    [starStoneId(1)]:5,[starStoneId(2)]:5,[starStoneId(3)]:1};
  const mana=()=>manaPlan(stock,3,2);
  const stones=()=>starStonePlan(g,stone);
  assert.equal(availableStones(g,stone),3);
  assert.equal(mana().available,3);
  assert.deepEqual(mana().payment,{mana_star_1:5,mana_star_2:9});
  assert.deepEqual(stonePayment(g,stone),{[starStoneId(1)]:3,[starStoneId(2)]:5});
  saveSettings({manaPriority:'same',stonePriority:'exact'},storage);
  assert.deepEqual(mana().payment,{mana_star_3:1,mana_star_2:5});
  assert.equal(availableStones(g,stone),1);
  assert.throws(()=>stonePayment(g,stone),/足りません/);
  saveSettings({manaPriority:'exact',stonePriority:'same'},storage);
  assert.equal(mana().missing,1);
  assert.deepEqual(mana().payment,{});
  assert.deepEqual(stones().payment,{[starStoneId(3)]:1,[starStoneId(2)]:3});
  saveSettings({manaPriority:'unknown'},storage);
  assert.equal(mana().priority,'lower');
});

test('魔素の内訳変更・保存失敗は未決済。再読込後も実際の★で分解還元する',()=>{
  const g=fresh(), gear=makeGear(g,'sword_t4',{rarity:'common'});
  g.storage.gear.push(gear);
  g.storage.materials={mana_star_1:6,mana_star_2:1,[starStoneId(1)]:7,[starStoneId(2)]:2};
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(g);
  const before=structuredClone(session.game);
  const pay=expectedManaPayment=>session.transactTown(game=>enhance(data,game,
    game.storage.gear.find(x=>x.uid===gear.uid),()=>0,{expectedManaPayment}));
  assert.throws(()=>pay({mana_star_2:1}),/消費内容/);
  assert.deepEqual(session.game,before);
  storage.setItem=()=>{throw Error('quota');};
  assert.throws(()=>pay({mana_star_1:5}),/保存/);
  assert.deepEqual(session.game,before);
  delete storage.setItem;
  pay({mana_star_1:5});
  const saved=new GameSession({storage}).game;
  assert.deepEqual(saved.storage.materials,{mana_star_1:1,mana_star_2:1,[starStoneId(1)]:1,[starStoneId(2)]:2});
  const item=saved.storage.gear.find(x=>x.uid===gear.uid);
  assert.deepEqual(item.enhancePaidStarStones,{[starStoneId(1)]:6});
  dismantle(data,saved,item);
  assert.equal(saved.storage.materials[starStoneId(1)],4);
  assert.equal(saved.storage.materials.mana_star_1,1);
});

test('★1〜12で端数を全等級合算し、ちょうど1個分に届く境界を判定する',()=>{
  for (const ratio of [3,5]) for (let star=1;star<=12;star++) {
    const id = ratio===3 ? starStoneId : s=>'mana_star_'+s;
    const stock = { [id(star+1)]:100 };
    const plan = () => ratio===3 ? starStonePlan({storage:{materials:stock}},{star,count:1,lowerRatio:ratio})
      : manaPlan(stock,star,1);
    for(let level=1;level<star;level++) stock[id(level)]=ratio-1;
    assert.equal(plan().missing,1);
    assert.deepEqual(plan().payment,{});
    stock[id(1)]=(stock[id(1)]??0)+1;
    const before=structuredClone(stock);
    const {payment,available}=plan();
    assert.equal(available,1);
    assert.deepEqual(stock,before);
    assert.equal(payment[id(star+1)],undefined);
    assert.equal(Object.values(payment).length,Math.max(1,star-1));
    assert.equal(Object.keys(payment)[0],id(1));
    assert.equal(Object.entries(payment).reduce((n,[key,k])=>n+k*ratio**(Number(key.split('_').at(-1))-1),0),ratio**(star-1));
  }
  for(const bad of [-1, 1.2, Infinity, '5', Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>manaPlan({mana_star_1:bad},2,1),/所持数/);
});
