import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadGameData} from '../js/gamedata.js';
import {createNewGame,defaultPartySpecs,normalizeGame} from '../js/game-state.js';
import {adventureContextV4,adventureRequirementsV4,quoteAdventureEffectsV4} from '../js/adventure-effects-v4.js';
import {dropRefreshSiteInfo} from '../js/ui/drop-refresh-catalog.js';
import {lootCatalogThemeOptions} from '../js/ui/loot-catalog-view.js';
import {dungeonProfileV4,V4_THEME_NAMES} from '../js/affix-design-v4.js';
import {RETIRED_ADVENTURE_MATERIALS_V4,STAR_LUCK_MATERIALS} from '../js/adventure-rewards-v4.js';

// Exercise the real loader (not an already-loaded master modified after validation).
const previousFetch=globalThis.fetch;
globalThis.fetch=async url=>{
  assert.ok(!String(url).endsWith('/alchemy_recipes.csv'),'V4 must not fetch retired recipes');
  let text=await readFile(new URL(url),'utf8');
  if(String(url).endsWith('/balance.json')){
    const json=JSON.parse(text.replace(/^\uFEFF/,''));
    json.loot_refresh.adventureV4={enabled:true};
    json.loot_refresh.adventureStonesV3=false;
    text=JSON.stringify(json);
  }
  return new Response(text);
};
let data;
try{data=await loadGameData();}finally{globalThis.fetch=previousFetch;}
const fresh=()=>createNewGame(data,defaultPartySpecs(data));

test('active loader retires all seven materials, all old alchemy products and creates v4 save',()=>{
  for(const id of RETIRED_ADVENTURE_MATERIALS_V4)assert.equal(data.materials.has(id),false,id);
  for(const row of STAR_LUCK_MATERIALS)assert.equal(data.materials.get(row.id).name,row.name);
  assert.equal(data.alchemyRecipes.length,0);
  assert.equal(data.balance.alchemy_v2.enabled,false);
  assert.notEqual(data.alchemyConsolidated,true);
  assert.equal(data.items.get('return_feather').price,5000);
  assert.equal(fresh().items.return_feather,1);
  assert.ok([...data.items.values()].every(row=>!row.alchemyV2&&!row.dropIncense&&row.effect!=='bounty_lure'));
  const game=fresh();assert.equal(game.adventureDesignVersion,4);
  const old=structuredClone(game);delete old.adventureDesignVersion;
  assert.throws(()=>normalizeGame(data,old),/初期化/);
  game.storage.materials.enchant_powder=1;
  assert.throws(()=>normalizeGame(data,game),/初期化/);
});
test('all 123 published sites expose only the two V4 axes and the actual weighted split',()=>{
  const rows=data.worldRoutes.nodes.filter(n=>!n.pending).map(node=>({info:dropRefreshSiteInfo(data,node.id),id:node.id}));
  assert.equal(rows.length,123);
  for(const {info,id} of rows){
    const profile=dungeonProfileV4(id);
    assert.equal(info.tendency.categoryKey,profile.category,id);
    assert.equal(info.tendency.primary,V4_THEME_NAMES[profile.theme],id);
    assert.equal(info.tendency.chance,.4,id);
    assert.equal(info.tendency.secondaryKey,undefined,id);
    assert.ok(Math.abs(info.categories.reduce((sum,r)=>sum+r.rate,0)-1)<1e-12,id);
  }
  assert.equal(lootCatalogThemeOptions(rows).flatMap(g=>g.options).length,6);
});
test('picker can show legal requirements even when it cannot quote or charge the inventory',()=>{
  const game=fresh(),ctx=adventureContextV4(data,game,'map1_grassland');
  const sel=[{key:'search',target:{category:'weapon'}},{key:'enchant',target:'STR'}];
  const req=adventureRequirementsV4(ctx,sel);
  assert.equal(req[0].mana,1);
  assert.deepEqual(req[1].options,['beast_dragon','earth']);
  const before=structuredClone(game);
  assert.throws(()=>quoteAdventureEffectsV4(game,ctx,sel),/不足/);
  assert.deepEqual(game,before);
  assert.throws(()=>adventureRequirementsV4(ctx,[{key:'rarity'}]),/踏破済み/);
});

test('new star-luck crystal inventory description reports the actual star band and purpose',async()=>{
  const {storageEntries}=await import('../js/storage-list.js');
  const game=fresh();game.storage.materials.star_luck_crystal_3=2;
  const row=storageEntries(data,game,'materials').find(e=>e.id==='star_luck_crystal_3');
  assert.match(row.description,/★5〜8.*レアリティ上昇.*売却不可/);
  assert.doesNotMatch(row.description,/工房|共通/);
});

function mockDom(t) {
  class NodeFixture{
    constructor(tag,text=''){this.tag=tag;this.textContent=text;this.attrs={};this.children=[];this.events={};}
    append(...nodes){this.children.push(...nodes);}
    setAttribute(k,v){this.attrs[k]=v;}
    addEventListener(k,v){this.events[k]=v;}
    replaceChildren(...nodes){this.children=nodes;}
    showModal(){}
    close(){this.events.close?.();}
    remove(){}
    get text(){return this.textContent+this.children.map(n=>n.text).join('');}
    all(){return [this,...this.children.flatMap(n=>n.all())];}
  }
  const doc=globalThis.document,Node=globalThis.Node,body=new NodeFixture('body');
  globalThis.Node=NodeFixture;globalThis.document={body,createElement:tag=>new NodeFixture(tag),createTextNode:text=>new NodeFixture('',String(text))};
  t.after(()=>{globalThis.document=doc;globalThis.Node=Node;});
  return body;
}

test('departure UI draft selection does not spend inventory, blocks an unaffordable or uncleared effect',async t=>{
  const {departureAdventureV4}=await import('../verification/legacy-adventure-v3/adventure-effects-view-v4.js');
  const body = mockDom(t);
  const game=fresh(),node=data.worldRoutes.nodes.find(n=>n.id==='map1_grassland'),session={game,readOnly:false},state={};
  game.gold=10000;game.storage.materials.mana_star_1=10;game.storage.materials.essence_v2_earth_1=1;
  const old=structuredClone(game);
  let ui=departureAdventureV4(data,session,node,state,()=>{ui=departureAdventureV4(data,session,node,state,()=>{});});
  assert.equal(ui.quote.gold,0);
  assert.match(ui.panel.text,/出発時の合計/);
  ui.panel.all().find(n=>n.attrs['aria-label']==='追加効果 枠1 空き枠に追加').events.click();
  const dialog=body.all().find(n=>n.tag==='dialog');
  const choose=key=>dialog.all().find(n=>n.attrs['aria-label']==='追加効果の種類').events.change({target:{value:key}});
  choose('rarity');
  assert.equal(dialog.all().find(n=>n.tag==='button'&&n.text==='設定する').attrs.disabled,'');
  choose('enchant');
  assert.ok(dialog.all().some(n=>n.tag==='optgroup'));
  const target=dialog.all().find(n=>n.tag==='option'&&n.text==='STR');
  dialog.all().find(n=>n.attrs['aria-label']==='対象').events.change({target:{value:target.attrs.value}});
  dialog.all().find(n=>n.tag==='button'&&n.text==='設定する').events.click();
  assert.deepEqual(state.adventureSelection,[{key:'enchant',target:'STR'}]);
  assert.equal(ui.quote.materials.essence_v2_earth_1,1);
  assert.match(ui.panel.text,/エンチャント指定 ／ STR/);
  assert.match(ui.panel.text,new RegExp((data.worldRoutes.expeditionFee+ui.quote.gold).toLocaleString()+' G'));
  assert.equal(ui.panel.all().filter(n=>n.tag==='strong'&&n.text==='必要 1 ／ 所持 1').length,1);
  assert.deepEqual(game,old);
  game.storage.materials.essence_v2_earth_1=0;
  ui=departureAdventureV4(data,session,node,state,()=>{});
  assert.equal(ui.quote,null);
  assert.match(ui.panel.text,/不足/);
});

test('field UI shows duration, distinguishes fixed slots and leaves expired slots available', async t => {
  const {fieldAdventureV4} = await import('../verification/legacy-adventure-v3/adventure-effects-view-v4.js');
  const body = mockDom(t);
  const game = fresh();
  const run = {
    state: 'ready', dungeonId: 'map1_grassland', adventureSiteV4: 'map1_grassland',
    adventureLockedSlotsV4: ['combat2'], adventureEffectsV4: [{key:'bounty'}],
    incense: {combat:{key:'odmg:physical',target:'physical',battles:2},combat3:{key:'odmg:magic',target:'magic',battles:0}},
  };
  const session = {game,run,readOnly:false};
  const ui = fieldAdventureV4(data,session,()=>{});
  assert.match(ui.panel.text,/攻勢 ／ 物理.*残り 2 戦/);
  assert.match(ui.panel.text,/賞金首探索.*出発時固定/);
  assert.doesNotMatch(ui.panel.text,/魔法|残り 0 戦/);
  ui.open();
  const dialog = body.all().find(n=>n.tag==='dialog');
  assert.ok(dialog.all().some(n=>n.tag==='button'&&n.attrs['aria-label']==='追加効果 枠3 空き枠に追加'));
  assert.ok(!dialog.all().some(n=>n.tag==='button'&&n.text.includes('賞金首探索')));
  run.adventureSiteV4 = 'another-site';
  assert.match(fieldAdventureV4(data,session,()=>{}).panel.text,/賞金首探索.*対象外/);
});
