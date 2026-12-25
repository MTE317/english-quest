import { alchemyCatalog } from '../js/alchemy-v2.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { itemShopWithWorkbench, workshopView } from '../js/ui/facility-view.js';
import { dataPath, realGameData, MemoryStorage } from './helpers.js';
import { loadGameData } from '../js/gamedata.js';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { makeGear } from '../js/character.js';
import { loadData } from '../../sim/balance.mjs';
import { enhance, enhanceQuote } from '../js/workshop.js';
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
    game.storage.gear = []; game.storage.materials = { essence_life_1: 1, enchant_powder: 40, enhancement_stone_1: 3 };
    const gear = makeGear(game, 'greatsword_t1', { rarity: 'epic', affixes: { STR: 5, MAG: 3 }, affixOrigins: { STR: 'common', MAG: 'common' } });
    game.storage.gear.push(gear);
    let generators = 0;
    const factory = () => { generators++; return seededRng({ rng: seed }); };
    const view = selection => workshopView(dataForView, game, f => f(game), factory, selection);
    const button = (root, text) => { const b = nodes(root).find(n => n.tag === 'button' && (typeof text === 'string' ? n.textContent === text : text.test(n.textContent))); assert.ok(b, String(text)); return b; };
    const shop = selection => itemShopWithWorkbench(dataForView, game, selection, f => f(game));
    fn({ game, gear, view, shop, button, calls: () => generators });
  } finally { Object.assign(globalThis, saved); }
}
function reload(game) {
  const storage = new MemoryStorage(), s = new GameSession({ storage }); s.startNew(game); s.save();
  return new GameSession({ storage }).game;
}
const finite = gear => assert.ok(Object.values(gear.affixes).every(Number.isFinite));

test('道具屋では一括ボタンで素材を変換し、端数と対象外の素材を残して保存できる', () => fixture(({game,shop,button}) => {
  game.storage.materials = { goblin_mat: 3, fort_bandit_mat: 7, slime_mat: 7,
    goblin_rare: 2, pollen_bug_rare: 3, goblin_boss_mat: 4, enchant_powder: 10, enhancement_stone_1: 2 };
  game.rank = 'E+';
  game.quests = [{type:'gather',rank:1,count:3,materialIds:['goblin_mat']}];
  const root=shop({mode:'essence'});
  assert.doesNotMatch(root.textContent, /変換可能|個使用可能/);
  assert.equal(nodes(root).filter(n => n.tag === 'button' && n.attrs.role !== 'tab' && !n.attrs['data-shop-option']).length, 1);
  button(root,'一括変換').click();
  assert.deepEqual(game.storage.materials,{essence_humanoid_demon_1:2, essence_life_1:1, slime_mat:2,
    goblin_rare:2, pollen_bug_rare:3, goblin_boss_mat:4, enchant_powder:10, enhancement_stone_1:2});
  assert.deepEqual(reload(game).storage.materials,game.storage.materials);
  const after=structuredClone(game);
  const converted = shop({mode:'essence'});
  assert.match(converted.textContent, /人魔のエッセンス ×2/);
  assert.match(converted.textContent, /生命のエッセンス ×1/);
  const disabled = button(converted,'一括変換');
  assert.ok('disabled' in disabled.attrs);
  disabled.click();
  assert.deepEqual(game,after);
}));

test('旧素材設定の道具屋の主タブは3つ、買う・売るは道具屋内だけで、サービス往復でも売るを保持', () => fixture(({game,shop,button}) => {
  const state = {};
  const before = structuredClone(game);
  const root = shop(state);
  const mainTabs = () => nodes(root).filter(n=>n.attrs.role==='tab').map(n=>n.textContent);
  const tradeTabs = () => nodes(root).filter(n=>n.tag==='button' && ['buy','sell'].includes(n.attrs['data-shop-option']));
  assert.deepEqual(mainTabs(), ['道具屋','調合台','エッセンス交換']);
  assert.deepEqual(tradeTabs().map(n=>n.textContent), ['買う','売る']);
  button(root,'売る').click();
  assert.equal(state.trade.mode,'sell');
  assert.equal(tradeTabs()[1].attrs['aria-pressed'],'true');
  button(root,'調合台').click();
  assert.equal(tradeTabs().length,0);
  button(root,'道具屋').click();
  assert.equal(tradeTabs()[1].attrs['aria-pressed'],'true');
  assert.deepEqual(game,before);
  const redrawn = shop(state);
  assert.ok(nodes(redrawn).some(n=>n.attrs['data-shop-option']==='sell' && n.attrs['aria-pressed']==='true'));
  const direct = shop({mode:'sell'});
  assert.ok(nodes(direct).some(n=>n.attrs['data-shop-option']==='sell' && n.attrs['aria-pressed']==='true'));
}));

test('道具屋の調合台で調合でき、工房には両機能のタブが出ない', () => fixture(({game,view,shop,button}) => {
  game.storage.materials.essence_beast_dragon_1 = 1;
  const gold = game.gold;
  const state = { mode: 'essence' };
  const root = shop(state);
  button(root, '調合台').click();
  assert.equal(state.mode, 'alchemy');
  button(root, '調合する').click();
  const recipe = data.alchemyRecipes.find(row => row.id === 'rc_buff_str_1');
  assert.equal(game.gold, gold - Number(recipe.gold));
  assert.equal(reload(game).items.buff_str_1, 2);
  assert.equal(game.storage.materials.essence_beast_dragon_1 ?? 0, 0);
  const workshop = view({});
  assert.deepEqual(nodes(workshop).filter(node => node.attrs['data-workshop-tab']).map(node => node.textContent),
    ['制作', '装備強化', 'エンチャント', '分解']);
}));

test('制作ボタンは一生成器で固有2〜4個を抽選し、一度だけ支払い保存する', () => fixture(({game,view,button,calls}) => {
  const gold = game.gold;
  button(view({ tab: 'craft', craftMode: 'standard', craftCategory: 'weapon', recipe: 'greatsword_t1' }), '制作する').click();
  assert.equal(calls(), 1);
  const made = game.storage.gear.at(-1), unique = Object.values(made.affixOrigins).filter(x => x === 'unique').length;
  assert.ok(unique >= 2 && unique <= 4); finite(made);
  assert.equal(game.gold, gold - data.economy.get(1).craft_gold);
  assert.equal(game.storage.materials.essence_life_1 ?? 0, 0);
  assert.deepEqual(reload(game).storage.gear.at(-1), made);
}));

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
  game.storage.materials.essence_life_1=0;const noMaterial=structuredClone(game);
  button(view({tab:'craft',craftMode:'standard',recipe:'greatsword_t1'}),'制作する').click();assert.deepEqual(game,noMaterial);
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

test('工房では武器16種と防具9種を★・製作可否と組み合わせて絞り込める', () => fixture(({ game, view }) => {
  const root = view({ craftMode: 'standard' });
  const options = label => nodes(root).find(n => n.tag === 'label' && n.children[0]?.text === label)
    ?.children.find(n => n.tag === 'select');
  const change = (label, value) => options(label).events.change({ target: { value } });
  const definitions = () => nodes(root).filter(n => n.attrs['data-workshop-item'])
    .map(n => data.equipment.get(n.attrs['data-workshop-item']));

  assert.equal(options('武器カテゴリ').children.length, 17);
  change('武器カテゴリ', 'sword');
  change('★', '2');
  assert.ok(definitions().length > 0);
  assert.ok(definitions().every(def => def.kind === 'sword' && def.star === 2));

  change('装備種別', 'armor');
  assert.equal(options('防具カテゴリ').children.length, 10);
  assert.equal(options('武器カテゴリ'), undefined);
  change('防具カテゴリ', 'body:light');
  assert.ok(definitions().length > 0);
  assert.ok(definitions().every(def => def.slot === 'body' && def.armorWeight === 'light' && def.star === 2));
  change('防具カテゴリ', 'all');
  assert.ok(definitions().some(def => def.slot === 'head'));
  change('防具カテゴリ', 'body:light');
  const gold = game.gold;
  game.gold = 0;
  nodes(root).find(n => n.tag === 'input' && n.value === 'craftable').events.change();
  assert.equal(definitions().length, 0);
  assert.match(root.textContent, /この条件で作れる装備はありません/);
  game.gold = gold;
  nodes(root).find(n => n.tag === 'input' && n.value === 'craftable').events.change();
  assert.ok(definitions().length > 0);

  change('装備種別', 'shield');
  assert.equal(options('防具カテゴリ'), undefined);
  change('装備種別', 'weapon');
  nodes(root).find(n => n.tag === 'input' && n.value === 'all').events.change();
  assert.ok(definitions().length > 0);
  assert.ok(definitions().every(def => def.kind === 'sword' && def.star === 2));
}));

test('旧制作プロファイルでは解放した装備を工房Lv1で素材と費用を払って制作・評価・分解できる', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const file = new URL(url).pathname.split('/').at(-1);
    try {
      const content=await readFile(dataPath(file),'utf8');
      if(file==='balance.json') {
        const historical=JSON.parse(content.replace(/^\uFEFF/,''));
        historical.loot_refresh.publish=false;
        return new Response(JSON.stringify(historical));
      }
      return new Response(content);
    }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return new Response(null, { status: 404 });
    }
  });
  const modern = await loadGameData({publishEquipment:false}); // The historical crafting fixture has no modern drop equipment.
  assert.equal(modern.map1Crafting.recipes.size, 295);
  const unlockAll = game => { game.catalog.recipeProgress = { star: 7, victories: [...modern.recipeUnlocks.sourceMonsters] }; };
  fixture(({ game, view }) => {
    game.storage.materials.nut_squirrel_mat = 5;
    const root = view({ recipe: 'cr1_bow' });
    const mystery = nodes(root).filter(node => node.attrs['aria-label'] === '未解放のレシピ');
    assert.equal(mystery.length, 5);
    for (const tile of mystery) {
      assert.equal(tile.textContent, '？');
      assert.deepEqual(tile.attrs, { type: 'button', class: 'shop-slot', disabled: '', 'aria-label': '未解放のレシピ' });
    }
    assert.doesNotMatch(root.textContent, /森番の弓|どんぐり|スクル|獣群の谷/);
    const filtered = view({ craftCategory: 'weapon', craftStar: '1', recipe: 'cr1_bow' });
    assert.ok(nodes(filtered).every(node => node.attrs['data-workshop-item'] !== 'cr1_bow' && node.attrs['aria-label'] !== '未解放のレシピ'));
    const mysteryPage = view({ craftPage: 1 });
    assert.equal(nodes(mysteryPage).filter(node => node.attrs['aria-label'] === '未解放のレシピ').length, 48);
    assert.doesNotMatch(mysteryPage.textContent, /制作する|制作費/);
    game.catalog.recipeProgress.victories.push('nut_squirrel');
    const revealed = view({ craftCategory: 'weapon', craftStar: '1', recipe: 'cr1_bow' });
    assert.match(revealed.textContent, /森番の弓/);
    assert.match(revealed.textContent, /どんぐり ×1/);
    assert.doesNotMatch(revealed.textContent, /スクル|解放条件/);
  }, modern);
  fixture(({ game, view, button }) => {
    unlockAll(game);
    assert.equal(game.facilities.workshop, 1);
    const examples = {
      armor: 'affinity_u_map1_thorn_crown', shield: 'cr_shield_dragon',
      cloak: 'u_orthez_shroud', accessory: 'u_almiraj_pin',
    };
    for (const [craftCategory, recipe] of Object.entries(examples)) {
      const root = view({ craftCategory, recipe });
      const categoryIds = nodes(root).map(node => node.attrs['data-workshop-item']).filter(Boolean);
      assert.ok(categoryIds.includes(recipe), recipe);
      assert.doesNotMatch(root.textContent, /解禁|工房Lv/);
    }

    const selection = { craftCategory: 'accessory', recipe: 'u_almiraj_pin' };
    game.gold = 0;
    assert.ok('disabled' in button(view(selection), '制作する').attrs);
    game.storage.materials = { map1_bounty_almiraj_mat: 1, essence_ice_1: 1 };
    button(view(selection), '制作する').click();
    assert.equal(game.storage.gear.at(-1).id, 'u_almiraj_pin');
    assert.deepEqual(game.storage.materials, {});
  }, modern);
  fixture(({ game, view, button }) => {
    unlockAll(game);
    assert.equal(game.facilities.workshop, 1);
    game.gold = 650;
    const selection = { craftCategory: 'weapon', recipe: 'u_well_maul' };
    let root = view(selection);
    assert.match(root.textContent, /条件に合う制作候補：369件/);
    assert.ok(nodes(root).some(node => node.attrs['data-workshop-item'] === 'u_well_maul'));
    assert.doesNotMatch(root.textContent, /解禁：/);
    assert.ok('disabled' in button(root, '制作する').attrs);
    game.storage.materials = { slime_mat: 3, map1_well_keeper_mat: 1, gather_weapon_1: 2 };
    game.gold--;
    assert.ok('disabled' in button(view(selection), '制作する').attrs);
    game.gold++;
    root = view(selection);
    button(root, '制作する').click();
    assert.equal(game.storage.gear.at(-1).id, 'u_well_maul');
    assert.deepEqual(game.storage.materials, {});
    assert.equal(game.gold, 0);
  }, modern);
  fixture(({ game, view, button }) => {
    game.gold = 4500;
    game.worldJourney.visited = ['02'];
    game.catalog = { monsters: ['map1_well_keeper'] };
    unlockAll(game);
    for (const id of ['cr_granpierce', 'cr2_scythe_spring', 'sword_t4', 'w2_sword_drill']) {
      const card = nodes(view({ craftCategory: 'weapon', craftStar: '2', recipe: id }))
        .find(node => node.attrs['data-workshop-item'] === id);
      assert.ok(card, id);
      assert.equal(card.attrs['data-rarity'], undefined);
      assert.equal(card.attrs.title, undefined);
      assert.doesNotMatch(card.attrs['aria-label'], /ユニーク|コモン/);
    }
    const selection = { craftCategory: 'weapon', craftSubcategories: { weapon: 'sword' }, craftStar: '2', recipe: 'sword_t4' };
    let root = view(selection);
    assert.match(root.textContent, /人魔のエッセンス ×1（所持：0／不足：1）/);
    assert.match(root.textContent, /街道の井戸 ／ 井守のグラム/);
    assert.match(root.textContent, /スキルMP節約 \+12%/);
    const detail = nodes(root).find(node => node.attrs.class === 'shop-detail workshop-detail');
    assert.deepEqual(nodes(detail).filter(node => node.tag === 'h3').map(node => node.textContent),
      ['必要素材', '基本性能', '装備条件・性能比較']);
    const base = detail.children.find(child => child.children[0]?.textContent === '基本性能');
    assert.match(base.textContent, /武器威力 \d/);
    assert.ok(nodes(base).some(node => node.tag === 'strong' && /スキルMP節約 \+12%/.test(node.textContent)));
    assert.equal(nodes(detail).filter(node => node.tag === 'strong' && /スキルMP節約/.test(node.textContent)).length, 1);
    assert.doesNotMatch(root.textContent, /解禁：/);
    assert.doesNotMatch(root.textContent, /武器特性：|エンチャントは0〜6枠|性能比較は追加効果の抽選前/);
    assert.ok('disabled' in button(root, '制作する').attrs);
    game.storage.materials = { goblin_mat: 1, essence_humanoid_demon_1: 1 };
    root = view(selection);
    button(root, '制作する').click();
    assert.equal(game.gold, 2900);
    assert.equal(game.storage.materials.essence_humanoid_demon_1, undefined);
    const gear = game.storage.gear.at(-1);
    const gearTab = view({ tab: 'gear', gear: gear.uid });
    assert.equal(Object.keys(gear.affixes).length, 3);
    assert.doesNotMatch(gearTab.textContent, /引きの平均|固定効果：/);
    assert.ok(nodes(gearTab).some(node => node.tag === 'strong' && /スキルMP節約 \+12%/.test(node.textContent)));
    const effectRows = nodes(gearTab).filter(node => node.attrs.class === 'equipment-effect-line');
    assert.equal(effectRows.filter(node => node.tag === 'span').length, 3);
    assert.equal(effectRows.find(node => node.tag === 'strong').children[1].textContent, '+12%');
    assert.equal(effectRows.find(node => node.tag === 'strong').children[1].attrs['data-rarity'], undefined);
    assert.ok(effectRows.some(node => node.tag === 'span' && node.children[1]?.attrs['data-rarity']));
    assert.ok(effectRows.every(row => row.children[0].attrs.class === 'equipment-effect-label'));
    assert.match(gearTab.textContent, /エンチャント\s*3個/);
    assert.deepEqual(reload(game).storage.gear.at(-1).craftRating, gear.craftRating);
    const salvage = view({ tab: 'dismantle', gear: gear.uid });
    button(salvage, '分解する').click();
    button(salvage, '1個を分解する').click();
    assert.equal(game.storage.materials.essence_humanoid_demon_1, undefined);
    assert.equal(game.gold, 2900);
    assert.equal(reload(game).storage.materials.essence_humanoid_demon_1, undefined);
  }, modern);
  fixture(({ game, view, button }) => {
    game.catalog.recipeProgress.star = 3;
    game.gold = 1200;
    game.storage.materials = { essence_ice_1: 1, essence_life_2: 1, [ [...modern.monsterMaterialDrops.materials.values()].find(row=>row.kind==='common'&&row.rank===3).id ]: 2 };
    const root = view({ craftCategory: 'weapon', craftSubcategories: { weapon: 'staff' }, craftStar: '3', recipe: 'staff_t6' });
    assert.doesNotMatch(root.textContent, /解禁：/);
    assert.match(root.textContent, /第1段階のエッセンス（種類不問） ×1（所持：1）/);
    const details = nodes(root).find(node => node.attrs.class === 'shop-detail workshop-detail');
    const craftButton = button(root, '制作する');
    assert.equal(details.children[0].tag, 'header');
    assert.match(details.children[1].textContent, /^使うエッセンス/);
    assert.equal(details.children[2], craftButton);
    craftButton.click();
    const gear = game.storage.gear.at(-1);
    assert.equal(gear.id, 'staff_t6');
    assert.equal(gear.craftBaseMultiplier, 1.21);
    assert.deepEqual(game.storage.materials, { essence_life_2: 1 });
    assert.deepEqual(reload(game).storage.gear.at(-1), gear);
  }, modern);
  fixture(({ game, view, button }) => {
    game.catalog.recipeProgress.star = 5;
    const id = 'resist_s5_elem_res_dark';
    assert.equal(game.facilities.workshop, 1);
    const price = modern.armorEquipment.recipes.get(id).gold;
    game.gold = price - 1;
    Object.assign(game.storage.materials, { [ [...modern.monsterMaterialDrops.materials.values()].find(row=>row.kind==='common'&&row.rank===5).id ]: 1, essence_machine_2: 1 });
    const selection = { craftCategory: 'accessory', craftStar: '5', recipe: id };
    let root = view(selection);
    assert.doesNotMatch(root.textContent, /エンチャントは0〜6枠|性能比較は追加効果の抽選前|固有候補/);
    assert.ok('disabled' in button(root, '制作する').attrs);
    game.gold++;
    root = view(selection);
    button(root, '制作する').click();
    const gear = game.storage.gear.at(-1);
    assert.equal(gear.id, id);
    assert.equal(game.gold, 0);
    const gearTab = view({ tab: 'enchant', gear: gear.uid });
    assert.doesNotMatch(gearTab.textContent, /引きの平均|固定効果：/);
    assert.match(gearTab.textContent, /エンチャント\s*3個/);
    assert.match(gearTab.textContent, /現在の3枠の効果をすべて引き直し/);
    assert.match(gearTab.textContent, /エンチャント粉 40\/4個/);
    game.gold = 100_000;
    button(view({ tab:'enchant', gear: gear.uid }), 'すべて再抽選する').click();
    assert.equal(game.storage.materials.enchant_powder, 36);
    assert.equal(Object.keys(gear.affixes).length, 3);
    assert.deepEqual(reload(game).storage.gear.at(-1).craftRating, gear.craftRating);
  }, modern);
  fixture(({ game, view, button }) => {
    game.catalog.recipeProgress.victories.push('map1_bounty_almiraj');
    game.storage.materials = { map1_bounty_almiraj_mat: 1, essence_ice_1: 1, enchant_powder: 40 };
    button(view({ craftCategory: 'accessory', recipe: 'u_almiraj_pin' }), '制作する').click();
    const gear = game.storage.gear.at(-1);
    const gearTab = view({ tab: 'enchant', gear: gear.uid });
    assert.match(gearTab.textContent, /コモン/);
    assert.match(gearTab.textContent, /エンチャント\s*0個/);
    assert.match(gearTab.textContent, /0枠のため、全再付与できません/);
    assert.doesNotMatch(gearTab.textContent, /引きの平均|すべて再抽選する/);
    assert.deepEqual(reload(game).storage.gear.at(-1), gear);
  }, modern, 1972);
  fixture(({ game, view, button }) => {
    unlockAll(game);
    game.gold = 3800;
    game.storage.materials = { essence_ice_1: 1, essence_life_2: 1, [ [...modern.monsterMaterialDrops.materials.values()].find(row=>row.kind==='common'&&row.rank===5).id ]: 2 };
    const root = view({ craftCategory: 'weapon', craftStar: '5', recipe: 'sword_t10' });
    const cards = nodes(root).filter(node => node.attrs['data-workshop-item']);
    assert.match(root.textContent, /条件に合う制作候補：58件/);
    assert.ok(nodes(view({ craftCategory: 'weapon', craftStar: '5', recipe: 'u_oathblade' }))
      .some(card => card.attrs['data-workshop-item'] === 'u_oathblade'));
    assert.ok(!cards.some(card => card.attrs['data-workshop-item'] === 'w5_sword_ward_ice'));
    assert.doesNotMatch(root.textContent, /解禁：/);
    assert.match(root.textContent, /第2段階のエッセンス（種類不問） ×1（所持：1）/);
    button(root, '制作する').click();
    const gear = game.storage.gear.at(-1);
    assert.equal(gear.id, 'sword_t10');
    assert.equal(gear.craftBaseMultiplier, 1.21);
    assert.deepEqual(game.storage.materials, { essence_ice_1: 1 });
  }, modern);
});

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
    game.storage.materials = {mana_star_1:4, enhancement_stone_star_1:7, enhancement_stone_star_2:2};
    game.gold = 5000;
    const gearView = () => view({tab:'gear',gear:item.uid});
    const blocked = gearView();
    assert.match(blocked.textContent,/魔素 ★2 ×1.*あと1個分/);
    assert.ok('disabled' in button(blocked,'強化する').attrs);
    const root = shop({mode:'mana'});
    assert.doesNotMatch(root.textContent,/魔素交換/);
    button(root,'エッセンス交換');
    game.storage.materials.mana_star_1 = 12;
    const ready = gearView();
    assert.match(ready.textContent,/消費内訳　強化石 ★1 ×6、魔素 ★1 ×5/);
    globalThis.confirm = message => {
      assert.match(message,/強化石 ★1 ×6、魔素 ★1 ×5/);
      return false;
    };
    const before = structuredClone(game);
    button(ready,'強化する').click();
    assert.deepEqual(game,before);
    globalThis.confirm = () => true;
    button(ready,'強化する').click();
    assert.equal(item.enh,1);
    assert.deepEqual(reload(game).storage.materials,
      {mana_star_1:7, enhancement_stone_star_1:1, enhancement_stone_star_2:2});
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
