import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { GameSession } from '../js/save.js';
import { dropRefreshPool, rollDropRefreshGearSet, rollExtraNamedGear } from '../js/drop-refresh.js';
import { enchantDefinition, reforgeQuote, reforge } from '../verification/legacy-adventure-v3/workshop.js';
import { MemoryStorage, seededRng } from './helpers.js';
import { withEnchantUI } from './enchant-view-helpers.js';

const data = await loadLiveData({adventureV4:false});
const epic = 'rarity_crystal_epic', origin = 'rarity_crystal_origin';
const tiers = [['epic',3,.81], ['legendary',4,.94], ['artifact',5,.99], ['origin',6,.999]];

function setup(roll = 0, star = 1) {
  const g = createNewGame(data,defaultPartySpecs(data));
  g.gold = 5000000;
  const leaf = dropRefreshPool(data,star).find(x => x.kind === 'sword');
  const draws = [0,0,0,roll];
  const [item] = rollDropRefreshGearSet(data,g,{monsterId:'slime'},star,()=>draws.shift() ?? .42,
    row=>Number(row===leaf),true);
  g.storage.gear.push(item);
  g.storage.materials.enchant_powder = 3;
  for (const [rarity] of tiers) g.storage.materials['rarity_crystal_' + rarity] = 3;
  return {g,item};
}

test('魔晶石3個で装備等級を指定。通常再鍛造で同じ等級を引いた場合と全効果・品質・費用が一致する', () => {
  for (const star of [1,7,12]) for (const [rarity,slots,roll] of tiers) {
    const {g,item} = setup(0,star);
    assert.equal(item.rarity,'common');
    item.enh = 5;
    const id = 'rarity_crystal_' + rarity;
    const quote = reforgeQuote(data,item,id);
    assert.deepEqual(quote.materials,{enchant_powder:3,[id]:3});
    assert.equal(quote.weights[slots],100);
    assert.equal(quote.up,100);
    if (star === 1) assert.equal(quote.gold,360);
    const control = structuredClone(g);
    const rng = seededRng(123);
    let first = true;
    reforge(data,control,control.storage.gear.find(x=>x.uid===item.uid),()=> {
      if (!first) return rng();
      first = false;
      return roll;
    });
    reforge(data,g,item,seededRng(123),id);
    assert.equal(item.rarity,rarity);
    assert.equal(Object.keys(item.affixes).length,slots);
    assert.equal(item.dropRarityFill,data.balance.loot_refresh.rarityFirst.gapFill[slots]);
    assert.equal(item.enh,5);
    assert.equal(g.gold,5000000-quote.gold);
    assert.equal(g.storage.materials[id],undefined);
    assert.equal(control.storage.materials[id],3);
    delete control.storage.materials[id];
    assert.deepEqual(g,control);
  }
});

test('異種混用・対象外・残高不足・不正な指定を拒否し、装備も資産も変えない', () => {
  const {g,item} = setup();
  const stock = g.storage.materials;
  function reject(id,pattern) {
    const before = structuredClone(g);
    assert.throws(()=>reforge(data,g,item,seededRng(3),id),pattern);
    assert.deepEqual(g,before);
  }
  for (const id of ['rarity_promotion_crystal','rarity_transfer_crystal','toString','enchant_powder',[origin]])
    reject(id,/魔晶石/);
  stock[origin] = 2;
  reject(origin,/素材/);
  stock[origin] = 3;
  stock.enchant_powder = 2;
  reject(origin,/素材/);
  stock.enchant_powder = 3;
  g.gold = 359;
  reject(origin,/お金/);
  g.gold = 360;
  item.starterIssued = true;
  reject(origin,/再鍛造/);
  delete item.starterIssued;
  item.dropRarityGeneration = 0;
  reject(origin,/再鍛造/);
});

test('敵固有装備を同等級で再鍛造。固定効果と個体を保持し、再読込後にも費用と結果を反映', () => {
  const {g} = setup();
  const gear = rollExtraNamedGear(data,g,{monsterId:'nut_squirrel'},1,()=>0,{namedGeneration:2});
  g.storage.gear.push(gear);
  g.storage.materials.enchant_powder = 6;
  reforge(data,g,gear,()=>.85);
  const before = enchantDefinition(data,gear);
  assert.equal(reforgeQuote(data,gear,epic).same,100);
  const storage = new MemoryStorage(), session = new GameSession({storage});
  session.startNew(g);
  const find = game => game.storage.gear.find(x=>x.uid===gear.uid);
  session.transactTown(game=>reforge(data,game,find(game),seededRng(34),epic));
  const restored = new GameSession({storage});
  restored.load(data);
  const result = find(restored.game);
  assert.equal(result.rarity,'epic');
  assert.equal(result.id,gear.id);
  assert.notDeepEqual(result.affixes,gear.affixes);
  assert.deepEqual(enchantDefinition(data,result).intrinsicEffects,before.intrinsicEffects);
  assert.equal(restored.game.storage.materials[epic],undefined);
  assert.equal(restored.game.storage.materials.enchant_powder,undefined);
});

test('再鍛造画面で不足分・降格・失う効果を確認。戻ると未消費、確定で旧セーブの制限と指定を解除', () => {
  const {g,item} = setup(.999);
  item.rerollAffixKey = Object.keys(item.affixes)[0];
  g.storage.materials[origin] = 2;
  const before = structuredClone(g);
  withEnchantUI(data,g,item,ui=>{
    ui.tool('reforge');
    assert.equal(ui.field('crystal').value,'');
    assert.match(ui.text,/等級ごとの確率/);
    ui.field('crystal').choose(origin);
    assert.match(ui.text,/虹彩の魔晶石 ×1が足りません/);
    assert.ok('disabled' in ui.button('再鍛造の確認').attrs);
    ui.field('crystal').choose(epic);
    assert.doesNotMatch(ui.text,/等級ごとの確率/);
    assert.match(ui.text,/降格が確定/);
    ui.button('再鍛造の確認').click();
    assert.match(ui.text,/オリジン・6枠 → エピック・3枠（確定）/);
    assert.match(ui.text,/降格が確定/);
    assert.match(ui.text,/失う効果/);
    assert.match(ui.text,/紫紺の魔晶石 ×3/);
    ui.button('戻る').click();
    assert.deepEqual(g,before);
    assert.equal(ui.field('crystal').value,epic);
    ui.button('再鍛造の確認').click();
    ui.button('再鍛造する').click();
    assert.match(ui.text,/直前の結果/);
    assert.equal(ui.field('crystal').value,'');
    assert.equal(item.rarity,'epic');
    assert.equal(item.rerollAffixKey,undefined);
    assert.equal(Object.keys(item.affixes).length,3);
    assert.equal(g.storage.materials[epic],undefined);
    assert.equal(g.storage.materials[origin],2);
  });
});
