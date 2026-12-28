import assert from 'node:assert/strict';
import test from 'node:test';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { MemoryStorage, seededRng } from './helpers.js';
import { GameSession } from '../js/save.js';
import { dropRefreshPool, rollDropRefreshGearSet, rollExtraNamedGear } from '../js/drop-refresh.js';
import { effectFamily, focusCandidates, commonAffixV2Preview, ON_HIT_AFFIX_GENERATION } from '../js/affix-rulebook-v2.js';
import { RARITY_FIRST_IDS } from '../js/rarity-first.js';
import { enchantCost } from '../js/enchantment-roll.js';
import { enchant, enchantDefinition, reforgeQuote, reforge, reenchantSlot, singleSlotOptions,
  promoteGearRarity, reroll, transferAffix, affixTransferOptions } from '../verification/legacy-adventure-v3/workshop.js';

const data = await loadLiveData({adventureV4:false});
const beast = 'essence_v2_beast_dragon_1', dragon = 'TYPE_BONUS:dragon';
const draw = (...seq) => () => seq.shift() ?? .42;
function setup() {
  const g = createNewGame(data, defaultPartySpecs(data));
  g.gold = 5000000;
  Object.assign(g.storage.materials, {enchant_powder:1000, [beast]:20, rarity_transfer_crystal:3, rarity_promotion_crystal:1});
  return g;
}
function drop(g, roll = .85, star = 1, leaf = dropRefreshPool(data,star).find(x=>x.kind==='sword')) {
  const [gear] = rollDropRefreshGearSet(data,g,{monsterId:'slime'},star,draw(0,0,0,roll),
    row=>Number(row===leaf),true,false,{onHitGeneration:ON_HIT_AFFIX_GENERATION});
  g.storage.gear.push(gear);
  return gear;
}
function checkSlots(gear, n) {
  const keys = Object.keys(gear.affixes);
  assert.equal(keys.length, n);
  assert.equal(new Set(keys.map(effectFamily)).size, n);
  assert.deepEqual(Object.keys(gear.affixOrigins).sort(), [...keys].sort());
  for (const id of [...Object.keys(gear.affixPositions), ...Object.keys(gear.affixValueContext ?? {})])
    assert.ok(keys.includes(id));
}

test('再鍛造の境界・0枠からの昇格・降格・価格・補正・旧装備の保護', () => {
  const g = setup(), item = drop(g,0), def = enchantDefinition(data,item);
  assert.equal(item.rarity,'common');
  assert.throws(()=>enchant(data,g,item,null), /0枠/);
  assert.deepEqual(['reforge','full','single','value'].map(mode=>enchantCost(data,def,mode)),[360,360,540,135]);
  const {uid,id} = item;
  item.enh = 5;
  for (const [r,n] of [[0,1],[.53999,1],[.54,2],[.80,3],[.93,4],[.95,4],[.98,5],[.997,6],[.1,1]]) {
    const quote = reforgeQuote(data,item), gold=g.gold, powder=g.storage.materials.enchant_powder;
    assert.deepEqual(quote.weights,[0,54,26,13,5,1.7,.3]);
    assert.equal(quote.down + quote.same + quote.up,100);
    reforge(data,g,item,draw(r));
    assert.equal(item.rarity,RARITY_FIRST_IDS[n]);
    assert.equal(item.dropRarityFill,data.balance.loot_refresh.rarityFirst.gapFill[n]);
    assert.deepEqual([item.uid,item.id,item.enh],[uid,id,5]);
    assert.deepEqual([gold-g.gold,powder-g.storage.materials.enchant_powder],[360,3]);
    checkSlots(item,n);
  }
  assert.throws(()=>reenchantSlot(data,g,item,Object.keys(item.affixes)[0]),/全再付与/);
  for(const override of [{starterIssued:true},{dropRarityGeneration:0},{effectSchema:0},{dropRefresh:false}])
    assert.throws(()=>reforge(data,g,{...item,...override}),/再鍛造/);
});

test('敵固有品の下限はレア。★1〜12の各部位で6枠を作っても固定効果と取得世代を維持', () => {
  const g=setup();
  const named=rollExtraNamedGear(data,g,{monsterId:'nut_squirrel'},1,()=>0,{namedGeneration:2});
  assert.deepEqual(reforgeQuote(data,named).weights,[0,0,80,13,5,1.7,.3]);
  reforge(data,g,named,draw(0));
  assert.equal(named.rarity,'rare');
  for(let star=1;star<=12;star++) for(const category of ['weapon','armor','shield','cloak','accessory']) {
    const leaf=dropRefreshPool(data,star).find(x=>x.category===category);
    assert.ok(leaf,category+star);
    const gear=drop(g,0,star,leaf), before=enchantDefinition(data,gear);
    reforge(data,g,gear,draw(.9999));
    checkSlots(gear,6);
    const after=enchantDefinition(data,gear);
    assert.deepEqual(after.intrinsicEffects,before.intrinsicEffects);
    assert.equal(after.onHitAffixGeneration,before.onHitAffixGeneration);
    for(const key of Object.keys(before.intrinsicEffects??{})) assert.ok(!Object.hasOwn(gear.affixes,key));
  }
});

test('対象指定は同等級以上の対応効果だけ。先行10%と外れ時の全枠通常抽選、霊魂、プレビュー', () => {
  const g=setup(), item=drop(g), def=enchantDefinition(data,item), m=data.materials.get(beast);
  const targets=focusCandidates(data,def,m);
  assert.ok(targets.includes(dragon));
  assert.ok(targets.every(id=>id.includes(':')));
  assert.ok(!focusCandidates(data,{...def,intrinsicEffects:{[dragon]:5}},m).includes(dragon));
  assert.deepEqual(focusCandidates(data,{...def,star:3},m),[]);
  assert.ok(focusCandidates(data,{...def,star:3},data.materials.get('essence_v2_beast_dragon_3')).includes(dragon));
  const normal=commonAffixV2Preview(data,def,m), preview=commonAffixV2Preview(data,def,m,{focusId:dragon});
  const probability=rows=>rows.find(row=>row.id===dragon).probability;
  assert.equal(probability(preview),.10+.90*probability(normal));
  assert.ok(Math.abs(preview.reduce((n,x)=>n+x.probability,0)-1)<1e-10);
  enchant(data,g,item,beast,draw(.0999),dragon);
  assert.equal(Object.keys(item.affixes)[0],dragon);
  assert.equal(g.storage.materials[beast],18);
  assert.equal(item.rarity,'epic');
  checkSlots(item,3);
  const copy=structuredClone(item);
  enchant(data,g,item,beast,draw(.1,.3),dragon);
  enchant(data,g,copy,beast,draw(.3));
  assert.deepEqual(item,copy);
  const soul='essence_v2_soul_1';
  const status=focusCandidates(data,def,data.materials.get(soul)).find(key=>key.startsWith('STATUS_RES:'));
  assert.ok(status);
  g.storage.materials[soul]=2;
  enchant(data,g,item,soul,draw(0),status);
  assert.equal(Object.keys(item.affixes)[0],status);
  assert.equal(g.storage.materials[soul],undefined);
});

test('廃止した枠制限は再読込で変換せず、残存値があっても枠を変えて毎回同額', () => {
  const g=setup(), item=drop(g), worn=g.party[0].equip.weapon;
  const [first,second]=Object.keys(item.affixes);
  const original=structuredClone(item);
  item.rerollAffixKey=first;
  worn.rerollAffixKey='old';
  const storage=new MemoryStorage();
  new GameSession({storage}).startNew(g);
  const game=new GameSession({storage}).game;
  const gear=game.storage.gear.find(x=>x.uid===item.uid);
  assert.deepEqual(gear,{...original,rerollAffixKey:first});
  assert.equal(game.party[0].equip.weapon.rerollAffixKey,'old');
  reenchantSlot(data,game,gear,second,null,draw(.1));
  assert.equal(gear.affixes[first],original.affixes[first]);
  const next=Object.keys(gear.affixes)[1], value=gear.affixes[next];
  reenchantSlot(data,game,gear,first,null,draw(.3));
  assert.equal(gear.affixes[next],value);
  assert.equal(game.gold,5000000-2*540);
  assert.equal(game.storage.materials.enchant_powder,992);
  assert.equal(gear.rerollAffixKey,undefined);
  checkSlots(gear,3);
});

test('個別再付与後も保存・数値再抽選・昇格・移植で表示順を維持し、別の枠も選べる', () => {
  const g=setup(), item=drop(g);
  const [key,...kept]=Object.keys(item.affixes);
  const before=structuredClone(item);
  const storage=new MemoryStorage(), session=new GameSession({storage});
  session.startNew(g);
  session.transactTown(game=>reenchantSlot(data,game,game.storage.gear.find(x=>x.uid===item.uid),key,null,draw(0,.52)));
  const restored=new GameSession({storage});
  restored.load(data);
  const game=restored.game, gear=game.storage.gear.find(x=>x.uid===item.uid);
  assert.equal(game.gold,5000000-540);
  assert.equal(game.storage.materials.enchant_powder,996);
  const [first]=Object.keys(gear.affixes);
  assert.equal(gear.rerollAffixKey,undefined);
  assert.deepEqual(Object.keys(gear.affixes),[first,...kept]);
  for (const id of kept) for (const field of ['affixes','affixPositions','affixOrigins'])
    assert.equal(gear[field][id],before[field][id]);
  assert.ok(singleSlotOptions(data,gear,kept[0]).def);
  reroll(data,game,gear,first,draw(.88));
  promoteGearRarity(data,game,gear,seededRng(42));
  assert.equal(Object.keys(gear.affixes)[0],first);
  const source=drop(game);
  enchant(data,game,source,beast,draw(0),dragon);
  const options=affixTransferOptions(data,game,source,dragon,gear);
  assert.ok(options.some(row=>row.replaced===first));
  transferAffix(data,game,source.uid,dragon,gear.uid,first);
  assert.equal(gear.rerollAffixKey,undefined);
  assert.equal(Object.keys(gear.affixes)[0],dragon);
  const second=drop(game);
  transferAffix(data,game,second.uid,kept[0],gear.uid,kept[0]);
  assert.equal(gear.rerollAffixKey,undefined);
  assert.ok(singleSlotOptions(data,gear,dragon).accepts(data.materials.get(beast)));
  reenchantSlot(data,game,gear,dragon,beast,draw(.1));
  checkSlots(gear,4);
  enchant(data,game,gear,null,draw());
  assert.equal(gear.rerollAffixKey,undefined);
  reenchantSlot(data,game,gear,Object.keys(gear.affixes)[1],null,draw());
  reforge(data,game,gear,draw(.93));
  assert.equal(gear.rerollAffixKey,undefined);
  checkSlots(gear,4);
});

test('素材・G不足、不正な対象指定で装備と所持品を一切更新しない', () => {
  const g=setup(), gear=drop(g), key=Object.keys(gear.affixes)[0];
  g.storage.materials[beast]=1;
  const reject=fn=>{
    const before=structuredClone(g);
    assert.throws(fn);
    assert.deepEqual(g,before);
  };
  for(const id of [dragon,'STR','ELEMENT:fire']) reject(()=>enchant(data,g,gear,beast,draw(0),id));
  reject(()=>reenchantSlot(data,g,gear,key,'enchant_powder',draw()));
  g.storage.materials.enchant_powder=2;
  reject(()=>reforge(data,g,gear,draw()));
  reject(()=>reenchantSlot(data,g,gear,key,null,draw()));
  g.storage.materials.enchant_powder=50;
  g.gold=0;
  reject(()=>reforge(data,g,gear,draw()));
  reject(()=>reenchantSlot(data,g,gear,key,null,draw()));
});
