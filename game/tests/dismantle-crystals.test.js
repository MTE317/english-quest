import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear } from '../js/character.js';
import { rollExtraNamedGear } from '../js/drop-refresh.js';
import { GameSession } from '../js/save.js';
import { MemoryStorage } from './helpers.js';
import { bulkDismantleTargets, bulkDismantleYield, bulkDismantleText, dismantle, dismantleMany, reforge } from '../verification/legacy-adventure-v3/workshop.js';

const data = await loadLiveData({adventureV4:false});
const rates = [
  ['epic', 'rarity_crystal_epic', '紫紺の魔晶石', .15, 2],
  ['legendary', 'rarity_crystal_legendary', '黄金の魔晶石', .15, 3],
  ['artifact', 'rarity_crystal_artifact', '深紅の魔晶石', .10, 3],
  ['origin', 'rarity_crystal_origin', '虹彩の魔晶石', .10, 5],
];
const stone = 'enhancement_stone_star_1';
const fresh = () => ({ storage: { gear: [], materials: {} } });
function add(g, rarity) {
  const item = makeGear(g, 'sword_t2', { rarity });
  g.storage.gear.push(item);
  return item;
}
const noRoll = () => assert.fail('抽選対象外');

test('分解は装備等級ごとの境界未満で対応する魔晶石1個を追加し、確定分は変えない', () => {
  for (const [rarity, id, name, chance, stones] of rates) {
    for (const roll of [0, chance - Number.EPSILON, chance, .999]) {
      const g = fresh(), item = add(g, rarity);
      let draws = 0;
      const msg = dismantle(data, g, item, () => { draws++; return roll; });
      assert.equal(draws, 1);
      assert.deepEqual(g.storage.materials, { [stone]:stones, ...(roll < chance ? {[id]:1} : {}) });
      assert.equal(msg.includes(name), roll < chance);
      assert.doesNotMatch(msg, /%|抽選/);
      assert.throws(() => dismantle(data, g, item, noRoll), /所持品/);
    }
  }
  for (const rarity of ['common','uncommon','rare']) {
    const g = fresh(), item = add(g, rarity);
    item.affixPositions = { STR:.999 };
    dismantle(data, g, item, noRoll);
    assert.deepEqual(g.storage.materials, { [stone]:rarity === 'rare' ? 2 : 1 });
  }
});

test('見積は抽選条件のみ。混合一括は対象1点ごとに単品と同じ抽選で合算し、投入石も返す', () => {
  const g = fresh();
  const filter = { stars:[1], rarities:['epic','rare','origin','legendary'], includeEnhanced:true };
  const items = filter.rarities.concat('epic').map(rarity => add(g, rarity));
  items[0].enh = 3;
  items[0].enhancePaidStarStones = { [stone]:9 };
  g.storage.materials.rarity_crystal_epic = 5;
  const locked = add(g, 'origin');
  locked.locked = true;
  const targets = bulkDismantleTargets(data,g,filter);
  assert.deepEqual(targets, items);
  const quote = bulkDismantleYield(data,targets);
  assert.deepEqual(quote, bulkDismantleYield(data,targets));
  const preview = bulkDismantleText(quote,data);
  assert.match(preview, /紫紺の魔晶石 15%×2回/);
  assert.match(preview, /虹彩の魔晶石 10%/);
  assert.match(preview, /黄金の魔晶石 15%/);
  const copy = structuredClone(g);
  const values = [.14, .10, .12, .01];
  const seq = [...values];
  const result = dismantleMany(data,g,filter,{...quote,uids:targets.map(x=>x.uid)},()=>seq.shift());
  assert.equal(seq.length,0);
  assert.deepEqual(g.storage.gear,[locked]);
  assert.deepEqual(g.storage.materials,{[stone]:18,rarity_crystal_epic:7,rarity_crystal_legendary:1});
  assert.match(result,/紫紺の魔晶石を2個/);
  assert.doesNotMatch(result,/虹彩|%|抽選/);
  for (const gear of bulkDismantleTargets(data,copy,filter)) dismantle(data,copy,gear,()=>values.shift());
  assert.deepEqual(g,copy);
});

test('確定石数が同じでも抽選対象の変更を検出し、保護中・在庫上限でも一部だけ処分しない', () => {
  const g = fresh(), item = add(g,'legendary');
  const filter = { stars:[1], rarities:['legendary','artifact'] };
  const expected = { ...bulkDismantleYield(data,[item]), uids:[item.uid] };
  item.rarity = 'artifact';
  assert.throws(()=>dismantleMany(data,g,filter,expected,noRoll),/変わりました/);
  item.locked = true;
  assert.throws(()=>dismantle(data,g,item,noRoll),/分解できる装備/);
  item.locked = false;
  add(g,'legendary');
  g.storage.materials.rarity_crystal_legendary = Number.MAX_SAFE_INTEGER;
  const before = structuredClone(g);
  assert.throws(()=>dismantleMany(data,g,filter,null,()=>0),/所持数/);
  assert.deepEqual(g,before);
});

test('敵固有品は再鍛造後の等級で判定し、町の保存・再読込後も獲得は一度だけ', () => {
  const g = createNewGame(data,defaultPartySpecs(data));
  const gear = rollExtraNamedGear(data,g,{monsterId:'nut_squirrel'},1,()=>0,{namedGeneration:2});
  g.storage.gear.push(gear);
  g.storage.materials.enchant_powder = 3;
  g.gold = 10000;
  assert.equal(gear.rarity,'rare');
  reforge(data,g,gear,()=>.999);
  assert.equal(gear.rarity,'origin');
  const storage = new MemoryStorage(), session = new GameSession({storage});
  session.startNew(g);
  session.transactTown(game => dismantle(data,game,game.storage.gear.find(x=>x.uid===gear.uid),()=>.099));
  const restored = new GameSession({storage});
  restored.load(data);
  assert.ok(!restored.game.storage.gear.some(x=>x.uid===gear.uid));
  assert.equal(restored.game.storage.materials.rarity_crystal_origin,1);
});
