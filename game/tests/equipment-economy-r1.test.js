import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage, realGameData } from './helpers.js';
import { createNewGame, defaultPartySpecs, normalizeGame } from '../js/game-state.js';
import { makeGear } from '../js/character.js';
import { GameSession } from '../js/save.js';
import { sellPrice, sellGear } from '../js/town.js';
import { bulkSellQuote, bulkSellTargets, sellGearMany } from '../js/bulk-gear-selling.js';
import { stackSellPrice, sellStack } from '../js/shop-selling.js';
import { dismantle, dismantleMany, bulkDismantleYield, enhance, enhanceQuote } from '../js/workshop.js';
import { enchantCost } from '../js/enchantment-roll.js';
import { enchantPowderCost, stoneFragmentId } from '../js/workshop-materials.js';

const data = realGameData({ world: 'map2' });
const uidSet = game => game.storage.gear.map(g => g.uid);
const gearDefId = (star, slot = 'weapon') =>
  [...data.equipment.values()].find(d => d.star === star && d.slot === slot && !d.unique && !d.recipeId).id;
const setup = () => {
  const g = createNewGame(data, defaultPartySpecs(data));
  g.gold = 1e6;
  g.facilities.workshop = 11;
  g.storage = { gear: [], materials: {} };
  return g;
};
const addGear = (g, star, rarity, enh = 0) => {
  const gear = makeGear(g, gearDefId(star), { rarity, enh });
  g.storage.gear.push(gear);
  return gear;
};
const round5 = n => Math.max(5, Math.round(n / 5) * 5);

test('全装備の★別基準額を20%増やし、等級倍率を掛けてから一度だけ5G単位に丸める', () => {
  const previous = [120, 240, 380, 550, 750, 1000, 1350, 1800, 2400, 3200, 4300, 5700];
  const rates = { common: 1, uncommon: 1.1, rare: 1.25, epic: 1.45, legendary: 1.7, artifact: 2, origin: 2.5 };
  const g = setup();
  for (const [index, base] of previous.entries()) {
    for (const slot of ['weapon', 'shield', 'head', 'body', 'arm', 'cloak', 'accessory']) {
      const gear = makeGear(g, gearDefId(index + 1, slot));
      for (const [rarity, rate] of Object.entries(rates)) {
        const drop = { ...gear, dropRefresh: true, rarity };
        assert.equal(sellPrice(data, drop), round5(base * 1.2 * rate), gear.id + ' ' + rarity);
      }
    }
  }
});

test('★5の全7等級のまとめ売りは旧見積もりを拒否し、新しい単価の合計だけを加算する', () => {
  const g = setup();
  const rarities = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'artifact', 'origin'];
  for (const rarity of rarities) addGear(g, 5, rarity).dropRefresh = true;
  const filter = { stars: [5], rarities };
  const targets = bulkSellTargets(data, g, filter);
  assert.deepEqual(targets.map(gear => sellPrice(data, gear)), [900, 990, 1125, 1305, 1530, 1800, 2250]);
  const quote = bulkSellQuote(data, targets);
  assert.equal(quote.total, 9900);
  const before = structuredClone(g);
  assert.throws(() => sellGearMany(data, g, filter, { ...quote, total: 8280 }), /変わりました/);
  assert.deepEqual(g, before);
  sellGearMany(data, g, filter, quote);
  assert.equal(g.gold, before.gold + 9900);
  assert.equal(g.storage.gear.length, 0);
});

test('旧セーブの単品とまとめ売りは個体・強化値を保った同じ5G単価。素材は1/1/3Gを超えない', () => {
  const g = setup();
  addGear(g, 1, 'common', 8);
  addGear(g, 3, 'rare');
  addGear(g, 5, 'artifact');
  addGear(g, 8, 'unique');
  const storage = new MemoryStorage();
  const session = new GameSession({ storage });
  session.startNew(g);
  const loaded = new GameSession({ storage }).game;
  assert.deepEqual(uidSet(loaded), uidSet(g));
  assert.deepEqual(loaded.storage.gear.map(gear => sellPrice(data, gear)), [145, 570, 1800, 3240]);
  const split = structuredClone(loaded);
  const filter = { stars: [1, 3, 5, 8], rarities: ['common','rare','artifact','unique'], includeEnhanced: true };
  const quote = bulkSellQuote(data, bulkSellTargets(data, loaded, filter));
  assert.equal(quote.total, 5755);
  sellGearMany(data, loaded, filter, quote);
  for (const uid of quote.uids) sellGear(data, split, uid);
  assert.deepEqual(loaded, split);
  const before = structuredClone(loaded);
  assert.throws(() => sellGearMany(data, loaded, filter, quote));
  assert.deepEqual(loaded, before);
  for (const [id, price] of [['enchant_powder',1],['enhancement_stone_fragment_5',1],['enhancement_stone_5',3]]) {
    assert.equal(stackSellPrice(data,'material',id),price);
    loaded.storage.materials[id]=2;
    assert.equal(sellStack(data,loaded,'material',id,2),price*2);
  }
});

test('通常・レア・季節限定レア素材は★別の新単価、ボス素材とエッセンスは従来単価で売れる', () => {
  const cases = [
    ['slime_mat', 30],
    ['skeleton_rare', 150],
    ['fire_lizard_rare', 150],
    ['essence_beast_dragon_1', 20],
  ];
  for (const [id, expected] of cases) assert.equal(stackSellPrice(data, 'material', id), expected, id);
  const boss = [...data.materials.values()].find(material => material.rank === 1 && material.kind === 'boss');
  assert.equal(stackSellPrice(data, 'material', boss.id), 150);
  const game = setup();
  game.storage.materials.slime_mat = 5;
  assert.equal(sellStack(data, game, 'material', 'slime_mat', 5), 150);
  assert.equal(game.gold, 1000150);
  assert.equal(game.storage.materials.slime_mat, undefined);
});

test('D2: ★1→II/★2→III/★3→IV/★4→Vが上限。旧+10に推定還元なし、旧追加効果の粉も0個', () => {
  for (let star=1;star<=4;star++) {
    const g=setup();
    const origin=addGear(g,star,'origin',10);
    origin.affixes={DEF:1,STR:1,SPD:1};
    origin.enchants=[{stat:'EVA',value:1}];
    const stage=star+1;
    assert.equal(origin.enhancePaidFragments,undefined);
    assert.equal(Object.values(bulkDismantleYield(data,[origin]).fragments)[0],3);
    dismantle(data,g,origin);
    assert.deepEqual(g.storage.materials,{[stoneFragmentId(stage)]:3});
    assert.throws(()=>dismantle(data,g,origin));
  }
});

test('成功・失敗の実支払を段階別に記録。ロード後の分解で半分を欠片にして一回だけ還元', () => {
  const g=setup();
  const gear=addGear(g,1,'common',9);
  g.storage.materials.enhancement_stone_5=8;
  assert.equal(enhanceQuote(data,g,gear).price,1080);
  assert.match(enhance(data,g,gear,()=>.9),/失敗/);
  assert.equal(gear.enh,9);
  assert.ok(Math.abs(enhanceQuote(data,g,gear).odds-.60)<1e-10);
  assert.deepEqual(gear.enhancePaidFragments,{5:24});
  const broke=structuredClone(g);
  assert.throws(()=>enhance(data,g,gear,()=>0));
  assert.deepEqual(g,broke);
  g.storage.materials[stoneFragmentId(5)]=24;
  assert.match(enhance(data,g,gear,()=>.58),/強化した/);
  assert.equal(gear.enh,10);
  assert.equal(g.storage.materials[stoneFragmentId(5)],undefined);
  const storage=new MemoryStorage(), session=new GameSession({storage});session.startNew(g);
  const restored = new GameSession({storage});
  const exact=restored.game.storage.gear[0];
  normalizeGame(data,restored.game); normalizeGame(data,restored.game);
  assert.deepEqual(exact.enhancePaidFragments,{5:48});
  assert.equal(exact.uid,gear.uid);
  restored.update(game=>dismantle(data,game,exact));
  const afterwards=new GameSession({storage}).game;
  assert.equal(afterwards.storage.materials[stoneFragmentId(1)],1);
  assert.equal(afterwards.storage.materials[stoneFragmentId(5)],24);
  assert.deepEqual(afterwards.storage.gear,[]);
});

test('分解のまとめ処理は重複UIDや在庫上限で全件を取り消す。成功時は単品の合計と同一',()=>{
  const g=setup(),a=addGear(g,1,'origin'),b=addGear(g,1,'artifact');
  const fork=structuredClone(g),f={stars:[1],rarities:['origin','artifact']};
  const before=structuredClone(g);
  b.uid=a.uid;
  const duplicated=structuredClone(g);
  assert.throws(()=>dismantleMany(data,g,f));
  assert.deepEqual(g,duplicated);
  b.uid=before.storage.gear[1].uid;
  g.storage.materials[stoneFragmentId(2)]=Number.MAX_SAFE_INTEGER;
  const tooMany=structuredClone(g);
  assert.throws(()=>dismantleMany(data,g,f));
  assert.deepEqual(g,tooMany);
  delete g.storage.materials[stoneFragmentId(2)];
  dismantleMany(data,g,f);
  for(const gear of [...fork.storage.gear])dismantle(data,fork,gear);
  assert.deepEqual(g,fork);
});

test('全12★の工房費用は旧10倍換算を重ねず、再鍛造・全再付与・個別・数値の費用と粉を確認',()=>{
  const g=setup();
  for (let star=1;star<=12;star++) {
    const weapon=makeGear(g,gearDefId(star),{enh:2});
    const armor=makeGear(g,gearDefId(star,'head'),{enh:2});
    const def=data.equipment.get(weapon.id), income=data.balance.equipment_economy.workshopIncomeByStar[star - 1];
    assert.equal(enhanceQuote(data,g,weapon).price,round5(income*.16));
    assert.equal(enhanceQuote(data,g,armor).price,round5(income*.16*.5));
    assert.equal(enchantCost(data,def,'reforge'),round5(income*.25));
    assert.equal(enchantCost(data,def),round5(income*.35));
    assert.equal(enchantCost(data,def,'single'),round5(income*.50));
    assert.equal(enchantCost(data,def,'value'),round5(income*.12));
    const steps = Array.from({length: 10}, (_, enh) => {
      const gear = {...weapon, enh};
      let pending = 1, expected = 0;
      for (let enhanceFailures = 0; pending > 0; enhanceFailures++) {
        const quote = enhanceQuote(data, g, {...gear, enhanceFailures});
        expected += pending * quote.price;
        pending *= 1 - quote.odds;
      }
      return expected;
    });
    assert.ok(Math.abs(steps.slice(0, 3).reduce((a,b) => a + b, 0) / income - 0.4) < 0.005);
    const total = steps.reduce((a,b) => a + b, 0);
    assert.ok(total >= 4 * income && total <= 6 * income);
  }
  assert.equal(enchantPowderCost(data,'reforge'),3);
  assert.equal(enchantPowderCost(data),4);
  assert.equal(enchantPowderCost(data,'single'),5);
  assert.equal(enchantPowderCost(data,'value'),1);
});
