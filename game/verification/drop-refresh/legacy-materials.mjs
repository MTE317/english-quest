// マスターのみの読み取り専用棚卸し。セーブファイルを読まない。
import { buildGameData } from '../../js/gamedata.js';
import { dropRefreshPool, dropRefreshNamed } from '../../js/drop-refresh.js';
import { stackSellPrice } from '../../js/shop-selling.js';
import { enchantFamilies } from '../legacy-adventure-v3/workshop.js';
import { readJson } from '../../tests/helpers.js';
import { loadRaw } from '../monster-materials-v2/supply.mjs';

const raw = { ...loadRaw(), materialCraftRecipes: readJson('material_craft_recipes_v2.json'),
  recipeUnlocks: readJson('legacy/recipe_unlocks.json') };
raw.balance.loot_refresh.active = true;
const data = buildGameData(raw);
const legacy = [...data.materials.values()].filter(m => m.sourceMonster || m.kind === 'gathering');
const sites = data.worldRoutes.nodes.filter(n => !n.pending);
const publishedStars = [...new Set(sites.map(n => n.rank))].sort((a,b) => a-b);
const gearDefs = [...new Map([
  ...publishedStars.flatMap(star => dropRefreshPool(data, star).flatMap(l => l.defs)),
  ...sites.flatMap(site => site.habitat.flatMap(({id}) => dropRefreshNamed(data,id,site.rank).map(n=>n.def))),
].map(d => [d.id, d])).values()];
const canGuide = new Set(legacy.filter(m => Object.hasOwn(data.affixV2.materialTable.materials, m.id)
  && gearDefs.some(def => enchantFamilies(data, def, m).length)).map(m=>m.id));
const byStar = Object.fromEntries(Array.from({ length:12 }, (_,i) => [i+1,{v2:0,other:0,gathering:0,canGuide:0,prices:{}}]));
for (const m of legacy) {
  const row = byStar[m.rank];
  row[m.kind === 'gathering' ? 'gathering' : m.monsterMaterialV2 ? 'v2' : 'other']++;
  if (canGuide.has(m.id)) row.canGuide++;
  const price = stackSellPrice(data, 'material', m.id);
  (row.prices[m.kind] ??= new Set()).add(price);
}
for (const row of Object.values(byStar)) for (const [kind,amounts] of Object.entries(row.prices)) row.prices[kind] = [...amounts];
const table = {
  legacyCount: legacy.length,
  legacyEligibleStarCount: legacy.filter(m=>publishedStars.includes(m.rank)).length,
  legacyCanGuide: canGuide.size,
  gearDefinitionsChecked: gearDefs.length,
  byStar,
  manaSellPrices: Object.fromEntries([...data.materials.values()].filter(m=>m.kind==='mana')
    .map(m=>[m.rank,stackSellPrice(data,'material',m.id)])),
  publishedStars,
  remains: Object.fromEntries(['mana','essence','workshop'].map(kind=>[kind,[...data.materials.values()].filter(m=>m.kind===kind).length])),
  currentCosts: {
    manaForWeaponEnhance: data.balance.equipment_economy.enhance.weaponBasicMaterialsByTarget,
    goldUnlock: data.balance.job_change.gold_unlock,
    sampleAlchemy: data.alchemyRecipes.filter(r => ['rc_drop_incense_weapon_1','rc_drop_incense_sword_1'].includes(r.id)),
    legacyAlchemyRewritten: Object.values(data.materialAlchemyRecipes).filter(m=>m.includes('mana_star_')).length,
  },
};
console.log(JSON.stringify(table,null,2));
