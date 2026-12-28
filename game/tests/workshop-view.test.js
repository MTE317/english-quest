import { alchemyCatalog } from '../js/alchemy-v2.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { itemShopWithWorkbench, workshopView } from '../verification/legacy-adventure-v3/facility-view.js';
import { itemShopWithWorkbench as currentShop, workshopView as currentWorkshop } from '../js/ui/facility-view.js';
import { realGameData, MemoryStorage } from './helpers.js';
// Independent public loader instance; the historical fixture loader caches V3.
import { loadGameData } from '../js/gamedata.js?profile=adventure-v4-workshop';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear } from '../js/character.js';
import { loadData } from '../../sim/balance.mjs';
import { brewMaterials, enhance, enhanceQuote } from '../verification/legacy-adventure-v3/workshop.js';
import { seededRng } from '../js/dungeon.js';
import { GameSession } from '../js/save.js';
import { rarityRange, enchantCost } from '../js/enchantment-roll.js';
import { dismantleFragment, stoneFragmentId, STONE_STAGES } from '../js/workshop-materials.js';

// 実際の工房ビューが登録するボタンイベントを、町と同じfactory契約で実行する。
class Element {
  constructor(tag, text = '') { this.tag = tag; this.text = text; this.attrs = {}; this.children = []; this.events = {}; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  set className(v) { this.attrs.class = v; }
  append(...nodes) { this.children.push(...nodes.map(n => n instanceof Element ? n : new Element('', String(n)))); }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  addEventListener(k, v) { this.events[k] = v; }
  get dataset() { return { item: this.attrs['data-item'] }; }
  set value(v) { this.attrs.value = String(v); }
  get value() { return this.attrs.value ?? this.children.find(n => n.tag === 'option')?.value ?? ''; }
  get textContent() { return this.text + this.children.map(n => n.textContent).join(''); }
  showModal() { this.open = true; }
  close() { this.open = false; }
  querySelector() { return null; }
  click() { if (!('disabled' in this.attrs)) this.events.click?.(); }
}
const nodes = n => [n, ...n.children.flatMap(nodes)];
const data = realGameData();
function fixture(fn, dataForView = data, seed = 167) {
  const saved = { document: globalThis.document, Node: globalThis.Node, confirm: globalThis.confirm };
  Object.assign(globalThis, { Node: Element, document: { createElement: t => new Element(t), createTextNode: s => new Element('', String(s)) }, confirm: () => true });
  try {
    const game = createNewGame(dataForView, defaultPartySpecs(dataForView));
    game.storage.gear = []; game.storage.materials = [1,2].includes(dataForView.materialCleanupVersion)?{}:{ essence_life_1: 1, enchant_powder: 40, enhancement_stone_1: 3 };
    const gear = makeGear(game, 'greatsword_t1', { rarity: 'epic', affixes: { STR: 5, MAG: 3 }, affixOrigins: { STR: 'common', MAG: 'common' } });
    game.storage.gear.push(gear);
    let generators = 0;
    const factory = () => { generators++; return seededRng({ rng: seed }); };
    const activeA = dataForView.materialCleanupVersion === 2;
    const view = selection => (activeA ? currentWorkshop : workshopView)(dataForView, game, f => f(game), factory, selection);
    const button = (root, text) => { const b = nodes(root).find(n => n.tag === 'button' && (typeof text === 'string' ? n.textContent === text : text.test(n.textContent))); assert.ok(b, String(text)); return b; };
    const shop = selection => (activeA ? currentShop : itemShopWithWorkbench)(dataForView, game, selection, f => f(game));
    fn({ game, gear, view, shop, button, calls: () => generators });
  } finally { Object.assign(globalThis, saved); }
}
function reload(game) {
  const storage = new MemoryStorage(), s = new GameSession({ storage }); s.startNew(game); s.save();
  return new GameSession({ storage }).game;
}
const finite = gear => assert.ok(Object.values(gear.affixes).every(Number.isFinite));

test('現行の道具屋と工房に旧制作・旧調合・通常素材変換の操作を出さない', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    try { return new Response(await readFile(new URL(url))); }
    catch (e) { if (e.code === 'ENOENT') return new Response(null,{status:404}); throw e; }
  });
  const current = await loadLiveData({adventureV4:false});
  fixture(({game,view,shop,button}) => {
    const before = structuredClone(game);
    // A stale selection is ignored, never opens the deleted crafting page.
    const root = view({tab:'craft',recipe:'greatsword_t1'});
    assert.deepEqual(nodes(root).filter(node => node.attrs['data-workshop-tab']).map(node => node.textContent),
      ['装備強化','エンチャント','分解']);
    assert.doesNotMatch(root.textContent,/制作する|必要素材|制作候補/);

    const state = {};
    const services = shop(state);
    const mainTabs = () => nodes(services).filter(n=>n.attrs.role==='tab').map(n=>n.textContent);
    const tradeTabs = () => nodes(services).filter(n=>n.tag==='button' && ['buy','sell'].includes(n.attrs['data-shop-option']));
    assert.deepEqual(mainTabs(), ['道具屋','調合台','エッセンス交換']);
    assert.deepEqual(tradeTabs().map(n=>n.textContent), ['買う','売る']);
    button(services,'売る').click();
    assert.equal(state.trade.mode,'sell');
    button(services,'調合台').click();
    assert.equal(tradeTabs().length,0);
    assert.match(services.textContent,/用途|等級/);
    assert.doesNotMatch(services.textContent,/調合の種類|探索香の★|攻撃薬/);
    button(services,'エッセンス交換').click();
    assert.match(services.textContent,/同等級の混合交換/);
    assert.doesNotMatch(services.textContent,/一括変換|通常素材をエッセンスに変換|魔素交換/);
    button(services,'道具屋').click();
    assert.equal(tradeTabs()[1].attrs['aria-pressed'],'true');
    assert.deepEqual(game,before);
  },current);
});

test('現行調合台でお香を1回作り、費用・素材・所持数を保存する', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    try { return new Response(await readFile(new URL(url))); }
    catch (e) { if (e.code === 'ENOENT') return new Response(null,{status:404}); throw e; }
  });
  const current = await loadLiveData({adventureV4:false});
  fixture(({game,shop,button}) => {
    // First select the actual current recipe, then grant only its exact quoted payment.
    const state={mode:'alchemy',alchemyCategory:'combat',alchemyStar:1};
    const initial=shop(state);
    const recipe=current.alchemyRecipes.find(r=>r.id===state.brew);
    assert.ok(recipe);
    assert.ok('disabled' in button(initial,'調合する').attrs);
    game.gold=100000;
    game.storage.materials=Object.fromEntries([...current.materials.keys()].map(id=>[id,10]));
    const quote=brewMaterials(current,game,recipe);
    assert.ok(!quote.missing);
    const saved=structuredClone(game);
    button(shop(state),'調合する').click();
    assert.equal(game.gold,saved.gold-Number(recipe.gold));
    assert.equal(game.items[recipe.result],(saved.items[recipe.result]??0)+Number(recipe.qty));
    for(const [id,count] of Object.entries(quote.payment)) assert.equal(game.storage.materials[id]??0,saved.storage.materials[id]-count);
    assert.deepEqual(reload(game).items,game.items);
  },current);
});

test('全再付与ボタンは一生成器でエピックの個数範囲を満たし一度だけ払う', () => fixture(({game,gear,view,button,calls}) => {
  const gold = game.gold;
  button(view({tab:'enchant',gear:gear.uid}), 'すべて再抽選する').click();
  assert.equal(calls(),1);const [min,max]=rarityRange(data,'epic'),count=Object.keys(gear.affixes).length;
  assert.ok(count>=min&&count<=max);finite(gear);assert.equal(gear.rarity,'epic');
  assert.equal(game.gold,gold-enchantCost(data,data.equipment.get(gear.id)));assert.equal(game.storage.materials.enchant_powder,36);
  assert.deepEqual(reload(game).storage.gear[0],gear);
}));

test('数値再抽選ボタンは選択した数値だけを再抽選し保存する（同値も許容）', () => fixture(({game,gear,view,button,calls}) => {
  const old=structuredClone(gear),gold=game.gold;
  button(view({tab:'enchant',gear:gear.uid}), /の数値を引き直す$/).click();
  assert.equal(calls(),1);finite(gear);assert.equal(gear.affixes.STR,5);
  assert.deepEqual(Object.keys(gear.affixes),Object.keys(old.affixes));assert.equal(gear.affixes.MAG,old.affixes.MAG);assert.deepEqual(gear.affixOrigins,old.affixOrigins);
  assert.equal(game.gold,gold-enchantCost(data,data.equipment.get(gear.id),'value'));assert.equal(game.storage.materials.enchant_powder,39);
  assert.deepEqual(reload(game).storage.gear[0],gear);
}));

test('不足時はボタン無効・表示後の残高不足でも支払いや効果の変更なし', () => fixture(({game,gear,view,button,calls}) => {
  const stale=button(view({tab:'enchant',gear:gear.uid}),'すべて再抽選する');game.gold=0;const old=structuredClone(game);
  assert.throws(()=>stale.click(),/お金/);assert.deepEqual(game,old);
  const count=calls();button(view({tab:'enchant',gear:gear.uid}),'すべて再抽選する').click();assert.equal(calls(),count);assert.deepEqual(game,old);
  game.gold=10000;game.storage.materials.enchant_powder=0;const noPowder=structuredClone(game);
  button(view({tab:'enchant',gear:gear.uid}),/の数値を引き直す$/).click();assert.deepEqual(game,noPowder);
}));

test('強化は従来どおり一生成器、分解は確認後に一度だけ還元する', () => fixture(({game,gear,view,button,calls}) => {
  const gold=game.gold;button(view({tab:'gear',gear:gear.uid}),'強化する').click();assert.equal(calls(),1);assert.equal(gear.enh,1);assert.equal(game.gold,gold-150);assert.equal(game.storage.materials.enhancement_stone_1??0,2);
  const root = view({ tab: 'dismantle', gear: gear.uid });
  const before = structuredClone(game);
  const dismantleButton = button(root, '分解する');
  dismantleButton.click();
  assert.doesNotMatch(nodes(root).find(n => n.tag === 'dialog').textContent, /エンチャント粉/);
  button(root, 'キャンセル').click();
  assert.deepEqual(game, before);
  const fragment = stoneFragmentId(STONE_STAGES.indexOf(dismantleFragment(data, gear)) + 1);
  dismantleButton.click();
  button(root, '1個を分解する').click();
  assert.equal(game.storage.gear.length, 0);
  assert.equal(game.storage.materials.enchant_powder, 40);
  assert.equal(game.storage.materials[fragment], 1);
  assert.equal(game.storage.materials[stoneFragmentId(1)], 1);
  assert.equal(game.storage.materials.enhancement_stone_1, 2);
  assert.equal(calls(), 1);
}));

test('工房は耐性付き指輪の次段階を表示し、強化対象の能力がない装備は支払わずに止める', () => {
  const active = loadData({ worldLayout: 'map5' });
  fixture(({game,view,button,calls}) => {
    const ring = makeGear(game, 'craft_resist_elem_res_slash', { armorRulesGeneration: 1, effectSchema: 2, affixes: { STR: 2 } });
    game.storage.gear.push(ring);
    const root = view({tab:'gear',gear:ring.uid});
    assert.match(root.textContent, /次の強化\s+STR 3 → 4/);
    button(root,'強化する').click();
    assert.equal(ring.enh, 1);
    assert.equal(calls(), 1);
    assert.match(view({tab:'gear',gear:ring.uid}).textContent, /次の強化\s+STR 4 → 6/);

    const def = active.armorEquipment.definitions.get(ring.id);
    active.armorEquipment.definitions.set(ring.id, { ...def, armorBaseStatsV1: {} });
    const snapshot = structuredClone(game);
    const blocked = view({tab:'gear',gear:ring.uid});
    assert.match(blocked.textContent, /強化で上がる性能がありません/);
    assert.ok('disabled' in button(blocked,'強化する').attrs);
    assert.equal(enhanceQuote(active,game,ring).unlocked,false);
    assert.throws(() => enhance(active,game,ring,() => 0), /強化で上がる性能がありません/);
    assert.deepEqual(game, snapshot);
  }, active);
});

test('装備強化・分解では制作評価を使い、旧装備は未評価として個別に絞れる', () => fixture(({ game, view }) => {
  const legacy = makeGear(game, 'greatsword_t1', { rarity: 'unique' });
  const rated = makeGear(game, 'greatsword_t1', { rarity: 'unique', affixes: { STR: 1 } });
  rated.craftRating = { rarity: 'rare', score: 1 };
  game.storage.gear = [legacy, rated];
  const before = structuredClone(game);
  const root = view({ tab:'dismantle', gear: legacy.uid, bulkStars: [1], bulkRarities: ['unique'] });
  const card = item => nodes(root).find(node => node.attrs['data-workshop-item'] === String(item.uid));
  assert.equal(card(legacy).attrs.title, '未評価');
  assert.equal(card(rated).attrs.title, 'レア');
  assert.match(root.textContent, /対象 1個/);
  assert.doesNotMatch(root.textContent, /ユニーク/);
  assert.deepEqual(game, before);
}));

test('過去に保存されたnullや空の抽選結果・残高を自動復旧しない', () => fixture(({game,gear}) => {
  gear.affixes.STR=null;const broken=makeGear(game,'greatsword_t1',{rarity:'unique',affixes:{},affixOrigins:{}});broken.crafted=true;game.storage.gear.push(broken);
  const loaded=reload(game);assert.deepEqual(loaded.storage.gear,game.storage.gear);assert.equal(loaded.gold,game.gold);assert.deepEqual(loaded.storage.materials,game.storage.materials);
}));

test('工房の強化・エンチャント・分解タブは操作を分離し、選択装備を保持する', () => fixture(({game,gear,view,button}) => {
  const selection = {tab:'gear',gear:gear.uid};
  const before = structuredClone(game);
  const root = view(selection);
  const labels = () => nodes(root).filter(n => n.tag === 'button' && !n.attrs['data-workshop-tab']).map(n => n.textContent);
  assert.ok(labels().includes('強化する'));
  assert.ok(!labels().some(s => /分解|再抽選|引き直す/.test(s)));
  button(root,'エンチャント').click();
  assert.equal(selection.gear,gear.uid);
  assert.ok(labels().includes('すべて再抽選する'));
  assert.ok(!labels().some(s => /分解|強化する/.test(s)));
  button(root,'分解').click();
  assert.equal(selection.gear,gear.uid);
  assert.ok(labels().some(s => /^分解する/.test(s)));
  assert.match(root.textContent,/まとめて分解/);
  assert.ok(!labels().some(s => /強化する|再抽選|引き直す/.test(s)));
  button(root,'装備強化').click();
  assert.equal(selection.gear,gear.uid);
  assert.deepEqual(game,before);
}));

test('新調合：用途と等級の選択欄を再生成せず、アイテム選択時は一覧とスクロール位置を保持する', () => {
  const {items,recipes}=alchemyCatalog(3);
  const materials=new Map(data.materials);
  for(const r of recipes)for(const part of r.materials.split('|')){
    const id=part.split(':')[0];
    if(!materials.has(id))materials.set(id,{id,name:id});
  }
  const modern={...data,items:new Map([...data.items,...items.map(i=>[i.id,i])]),
    alchemyRecipes:recipes,materials,balance:{...data.balance,alchemy_v2:{enabled:true}}};
  fixture(({shop})=>{
    const state={mode:'alchemy'};
    const root=shop(state);
    const getSelect=kind=>nodes(root).find(n=>n.tag==='label'&&n.attrs.class==='small '+kind).children.find(n=>n.tag==='select');
    const getGrid=()=>nodes(root).find(n=>n.attrs.class==='shop-grid workshop-grid');
    const getDetail=()=>nodes(root).find(n=>n.attrs.class==='shop-detail workshop-detail');
    const category=getSelect('brew-kind'),star=getSelect('brew-star'),grid=getGrid(),detail=getDetail();
    assert.equal(grid.children.length,3);
    category.events.change({target:{value:"reward"}});
    star.events.change({target:{value:'2'}});
    assert.equal(state.alchemyStar,2);
    assert.equal(getSelect('brew-star'),star);
    assert.equal(getSelect('brew-kind'),category);
    assert.equal(getGrid(),grid);
    assert.ok(grid.children.every(n=>n.attrs['data-workshop-item'].endsWith('_g2')));
    category.events.change({target:{value:'reward'}});
    assert.equal(state.alchemyCategory,'reward');
    assert.equal(getSelect('brew-kind'),category);
    assert.equal(getSelect('brew-star'),star);
    assert.equal(getGrid(),grid);
    assert.equal(grid.children.length,5);
    const buttons=[...grid.children],last=buttons.at(-1);
    grid.scrollTop=117;
    last.click();
    assert.equal(getGrid(),grid);
    assert.equal(getDetail(),detail);
    assert.equal(grid.scrollTop,117);
    assert.deepEqual(grid.children,buttons);
    assert.equal(state.brew,last.attrs['data-workshop-item']);
    assert.equal(last.attrs['aria-pressed'],'true');
    assert.equal(buttons[0].attrs['aria-pressed'],'false');
    assert.match(detail.textContent,/付与師の香・中級/);
    buttons[0].click();
    assert.equal(grid.scrollTop,117);
    assert.equal(buttons[0].attrs['aria-pressed'],'true');
    assert.equal(last.attrs['aria-pressed'],'false');
    assert.match(detail.textContent,/探索香・中級/);
    assert.match(detail.textContent,/★3〜3/);
    assert.doesNotMatch(detail.textContent,/暫定/);
  },modern);
});

test('道具屋から魔素交換を廃止し、工房で合算・不足・確認・キャンセル・実消費を確認', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    try { return new Response(await readFile(new URL(url))); }
    catch (e) { if (e.code === 'ENOENT') return new Response(null,{status:404}); throw e; }
  });
  const current = await loadGameData();
  fixture(({game,shop,button,view}) => {
    const item = makeGear(game, 'sword_t4');
    game.storage.gear = [item];
    game.storage.materials = {enhancement_stone_star_1:4, enhancement_stone_star_2:0};
    game.gold = 5000;
    const gearView = () => view({tab:'gear',gear:item.uid});
    const blocked = gearView();
    assert.match(blocked.textContent,/強化石.*あと/);
    assert.ok('disabled' in button(blocked,'強化する').attrs);
    const root = shop({mode:'mana'});
    assert.doesNotMatch(root.textContent,/魔素交換/);
    assert.doesNotMatch(root.textContent,/エッセンス交換/);
    game.storage.materials.enhancement_stone_star_1 = 7;
    game.storage.materials.enhancement_stone_star_2 = 2;
    const ready = gearView();
    assert.match(ready.textContent,/消費内訳　強化石 ★1 ×6/);
    globalThis.confirm = message => {
      assert.match(message,/強化石 ★1 ×6/);
      return false;
    };
    const before = structuredClone(game);
    button(ready,'強化する').click();
    assert.deepEqual(game,before);
    globalThis.confirm = () => true;
    button(ready,'強化する').click();
    assert.equal(item.enh,1);
    assert.deepEqual(reload(game).storage.materials,
      {enhancement_stone_star_1:1, enhancement_stone_star_2:2});
  },current);
});

test('強化は先頭の仲間から開き、装備中と所持品で選択した個体を分けて保持する', () => fixture(({game,view,button,calls}) => {
  const [a,b] = game.party;
  const stored = makeGear(game, a.equip.weapon.id);
  game.storage.gear = [stored];
  const before = structuredClone(game);
  const selection = {tab:'gear'};
  const root = view(selection);
  const visible = () => nodes(root).filter(n => n.attrs['data-workshop-item']).map(n => Number(n.attrs['data-workshop-item']));
  const worn = member => Object.values(member.equip).filter(Boolean).map(item => item.uid);
  assert.deepEqual(visible(), worn(a));
  button(root, b.name).click();
  assert.deepEqual(visible(), worn(b));
  nodes(root).find(n => n.attrs['data-workshop-item'] === String(b.equip.body.uid)).click();
  button(root, '所持品').click();
  assert.deepEqual(visible(), [stored.uid]);
  button(root, '装備中').click();
  assert.equal(selection.gear, b.equip.body.uid);
  button(root, a.name).click();
  assert.equal(selection.gear, a.equip.weapon.uid);
  assert.deepEqual(game, before);
  assert.equal(calls(), 0);
  button(root, '強化する').click();
  assert.equal(a.equip.weapon.enh, 1);
  assert.equal(stored.enh, 0);
  assert.equal(reload(game).party[0].equip.weapon.enh, 1);
}));

test('強化は空の対象で別の装備を選ばず、所持品のページと選択を復元する', () => fixture(({game,view,button}) => {
  game.party[1].equip = {};
  game.storage.gear = Array.from({length:50}, () => makeGear(game,'greatsword_t1'));
  const selection = { tab:'gear', gear:game.storage.gear[49].uid };
  const root = view(selection);
  assert.equal(selection.gearPage,1);
  button(root, '装備中').click();
  button(root, game.party[1].name).click();
  assert.equal(selection.gear,undefined);
  assert.doesNotMatch(root.textContent,/強化する/);
  button(root, '所持品').click();
  assert.equal(selection.gearPage,1);
  assert.equal(selection.gear,game.storage.gear[49].uid);
  button(root, '前へ').click();
  assert.equal(selection.gear,game.storage.gear[0].uid);
  game.storage.gear = [];
  assert.doesNotMatch(view(selection).textContent,/強化する/);
}));

test('強化は装備画面と同じ8枠を固定し、空き枠は選択不可、等級は色と文字で表示', () => fixture(({game,view,button}) => {
  const m = game.party[0];
  m.equip.weapon.craftRating = { rarity:'epic' };
  m.equip.body.rarity = 'unique';
  const root = view({tab:'gear'});
  const slots = nodes(root).filter(n => n.attrs['data-slot']);
  assert.deepEqual(slots.map(n => n.attrs['data-slot']),
    ['weapon','offhand','head','body','arm','cloak','accessory1','accessory2']);
  assert.equal(slots[0].attrs['data-rarity'], 'epic');
  assert.match(slots[0].textContent, /★1.*エピック/);
  assert.match(slots[3].textContent, /未評価/);
  for (const slot of slots.filter(n => !m.equip[n.attrs['data-slot']])) {
    assert.ok('disabled' in slot.attrs);
    assert.match(slot.textContent, /未装備/);
    assert.equal(slot.attrs['data-rarity'], undefined);
  }
  button(root, '所持品').click();
  assert.equal(nodes(root).filter(n => n.attrs['data-slot']).length,0);
  assert.match(nodes(root).find(n => n.attrs['data-workshop-item']).textContent, /エピック/);
}));

test('両手武器はサブ枠から選んでも同じ個体だけを一度強化する', () => fixture(({game,view,button,calls}) => {
  const m = game.party[0];
  const weapon = makeGear(game,'greatsword_t1',{rarity:'rare'});
  m.equip.weapon = weapon;
  m.equip.offhand = null;
  const state = { tab:'gear', gear:m.equip.body.uid };
  const root = view(state);
  const sub = nodes(root).find(n => n.attrs['data-slot'] === 'offhand');
  assert.match(sub.textContent,/両手持ち.*レア/);
  assert.equal(sub.attrs['data-rarity'],'rare');
  const before = structuredClone(game);
  sub.click();
  assert.deepEqual(game,before);
  assert.equal(state.gear,weapon.uid);
  button(root,'強化する').click();
  assert.equal(calls(),1);
  assert.equal(m.equip.offhand,null);
  assert.equal(weapon.enh,1);
  assert.equal(m.equip.body.enh,0);
  assert.equal(game.storage.materials.enhancement_stone_1,2);
  const after = view(state);
  const hands = nodes(after).filter(n => ['weapon','offhand'].includes(n.attrs['data-slot']));
  assert.ok(hands.every(n => n.textContent.includes('+1')));
}));

test('すべて分解は条件とページをまたぎ、保存後の入手分だけを一度表示する', () => fixture(({game, gear, button}) => {
  const selection = { tab: 'dismantle', bulkStars: [1], bulkRarities: ['common'] };
  const locked = makeGear(game, gear.id, { rarity: 'epic' });
  locked.locked = true;
  game.storage.gear.push(locked);
  for (let i = 0; i < 50; i++) game.storage.gear.push(makeGear(game, gear.id, { rarity: 'common' }));
  gear.enh = 2;
  gear.craftPaidMaterials = { slime_mat: 6 };
  game.storage.materials.slime_mat = 7;
  const before = structuredClone(game);
  const draw = () => workshopView(data, game, (apply, afterSave) => {
    apply(game);
    assert.equal(selection.dismantled, undefined);
    afterSave();
  }, null, selection);
  const root = draw();
  const dialog = nodes(root).find(n => n.tag === 'dialog');
  const all = button(root, 'すべて分解（51個）');
  all.click();
  assert.ok(dialog.open);
  assert.match(dialog.textContent, /強化済み1個/);
  button(dialog, 'キャンセル').click();
  assert.deepEqual(game, before);
  all.click();
  const submit = button(dialog, '51個を分解する');
  submit.click();
  submit.click();
  assert.deepEqual(game.storage.gear, [locked]);
  assert.deepEqual(game.party, before.party);
  assert.equal(game.storage.materials.slime_mat, 10);
  const next = draw();
  const result = nodes(next).find(n => n.tag === 'dialog');
  assert.match(result.textContent, /装備51個を分解しました/);
  assert.equal(nodes(result).find(n => n.attrs['data-material'] === 'slime_mat').children.at(-1).textContent, '+3');
  assert.doesNotMatch(result.textContent, /追加抽選|%/);
  assert.ok('disabled' in button(next, 'すべて分解（0個）').attrs);
  assert.doesNotMatch(draw().textContent, /分解完了/);
  assert.deepEqual(reload(game).storage, game.storage);
}));

test('素材経済Aの公開画面に調合・再付与・交換・旧レシピを残さない', async t => {
  const requested=[];
  t.mock.method(globalThis, 'fetch', async url => {
    requested.push(new URL(url).pathname);
    try { return new Response(await readFile(new URL(url))); }
    catch (e) { if (e.code === 'ENOENT') return new Response(null,{status:404}); throw e; }
  });
  const {loadGameData: uncachedLoader}=await import('../js/gamedata.js?profile=material-public-cleanup');
  const current = await uncachedLoader();
  assert.equal(current.materialCleanupVersion,2);
  assert.equal(current.materials.size,164);
  assert.ok(!requested.some(path=>path.endsWith('/material_craft_recipes_v2.json')||path.endsWith('/alchemy_recipes.csv')));
  for(const key of ['materialCraftRecipes','introCrafting','legacyDropCraft'])
    assert.equal(current[key],undefined,key);
  assert.deepEqual(current.materialAlchemyRecipes,{});
  assert(requested.some(path=>path.endsWith('/balance.json')));
  fixture(({game,view,shop,button}) => {
    delete game.storage.materials.enchant_powder;
    const before=structuredClone(game);
    const state={tab:'enchant'};
    const root=view(state);
    assert.equal(state.tab,'gear');
    assert.deepEqual(nodes(root).filter(n=>n.attrs['data-workshop-tab']).map(n=>n.textContent),['装備強化','分解']);
    for(const mode of ['alchemy','essence','mana']){
      const selection={mode,trade:{mode}};
      const store=shop(selection);
      assert.equal(selection.trade.mode,'buy');
      assert.deepEqual(nodes(store).filter(n=>n.attrs.role==='tab').map(n=>n.textContent),[]);
      assert.doesNotMatch(store.textContent,/調合台|エッセンス交換|魔素交換/);
      button(store,'売る').click();
      assert.equal(selection.trade.mode,'sell');
    }
    assert.deepEqual(game,before);
  },current);
});

test('現行工房は古い強化確認ボタンから同一装備を二重に強化しない', async t => {
  // Historical fixture tests share the loader cache. Use an independent public instance.
  t.mock.method(globalThis,'fetch',async url=>{
    try { return new Response(await readFile(new URL(url))); }
    catch(e) { if(e.code==='ENOENT') return new Response(null,{status:404}); throw e; }
  });
  const {loadGameData: uncachedLoader}=await import('../js/gamedata.js?profile=material-public-stale-confirmation');
  const current=await uncachedLoader();
  assert.equal(current.materialCleanupVersion,2);
  fixture(({game,gear,view,button,calls})=>{
    game.gold=1e8;
    game.storage.materials.enhancement_stone_star_1=100;
    const root=view({tab:'gear',gear:gear.uid});
    const go=button(root,'強化する');
    assert.ok(!('disabled' in go.attrs));
    go.click();
    assert.equal(gear.enh,1);
    const saved=structuredClone(game),rng=calls();
    assert.throws(()=>go.click(),/装備が変わりました/);
    assert.deepEqual(game,saved);
    assert.equal(calls(),rng);
  },current);
});
