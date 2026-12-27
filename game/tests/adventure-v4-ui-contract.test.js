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
  let text=await readFile(new URL(url),'utf8');
  if(String(url).endsWith('/balance.json')){
    const json=JSON.parse(text.replace(/^\uFEFF/,''));
    json.loot_refresh.adventureV4={enabled:true};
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
