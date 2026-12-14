import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { alchemyCatalog } from '../../js/alchemy-v2.js';
import { loadLiveData } from '../difficulty-design/live-data.mjs';
import { itemShopStock } from '../../js/town.js';
import { createNewGame,defaultPartySpecs } from '../../js/game-state.js';
const data=await loadLiveData();
const game=createNewGame(data,defaultPartySpecs(data));
const {items,recipes}=alchemyCatalog(7);
const combat=[600,1200,2400,3600,6000,7500,10500];
const map=new Map(items.map(it=>[it.id,it]));
assert.equal(recipes.length,456);
for(const r of recipes){
 const it=map.get(r.result), fee=combat[it.alchemyV2.star-1];
 const expected=it.effect==='return_town'?10000:/^alchemy_(search|reward|encounter)$/.test(it.effect)?fee/2:fee;
 assert.equal(r.gold,expected,it.id);
}
const shop=new Map(itemShopStock(data,game).map(({item,price})=>[item.id,price]));
assert.equal(shop.get('ether'),600);
assert.equal(shop.get('reveal_talisman'),200);
const b=data.balance;
assert.deepEqual(b.equipment_economy.enhance.goldIncomeRatios,[.1,.14,.16,.22,.3,.34,.4,.5,.6,.72]);
assert.equal(b.equipment_economy.enchant.full.goldIncomeRatio,.45);
assert.equal(b.equipment_economy.enchant.value.goldIncomeRatio,.15);
const fees=b.guild_habitat.fees;
assert.equal(Object.keys(fees).length,45);
assert.equal(Object.values(fees).reduce((a,b)=>a+b,0),321600);
assert.equal(fees.map5_sector_zero,39000);
if(process.argv[2]){
 const attack=JSON.parse(readFileSync(process.argv[2],'utf8'));
 assert.equal(Object.keys(attack).length,168);
 for(const [id,value] of Object.entries(attack))assert.equal(map.get(id)?.value,value,id);
}
console.log('456 alchemy recipes, public shop, workshop and all 45 guild fees matched.');
