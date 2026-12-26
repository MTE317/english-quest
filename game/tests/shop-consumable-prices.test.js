import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLiveData } from '../verification/difficulty-design/live-data.mjs';
import { createNewGame, defaultPartySpecs } from '../js/game-state.js';
import { itemShopStock, buyItem } from '../js/town.js';
import { stackSellPrice, sellStack } from '../js/shop-selling.js';

const prices = {
  potion:150, hi_potion:600, x_potion:1800, elixir:4500, grand_elixir:9000,
  healing_incense:2200, grand_incense:10000,
  vital_s:300, vital_m:1500, vital_l:5000, vital_all:3500,
  ether:600, hi_ether:1800, x_ether:4800, mana_s:400, mana_m:1800, mana_l:4500,
  revive_salts:300, hi_revive_salts:1000, life_drop:5000, antidote:100, blood_salve:150,
  numb_remedy:150, eye_drops:150, wake_herb:200, throat_drop:200, courage_nut:200,
  purify_draught:500, awaken_draught:500, clarity_draught:600, panacea:1500,
  smoke_ball:300, reveal_talisman:200, return_feather:5000,
};

test('公開道具屋の全34品の新価格・購入控除・売却単価が一致する', async () => {
  const data = await loadLiveData();
  const fresh = () => createNewGame(data, defaultPartySpecs(data));
  const stock = itemShopStock(data, fresh());
  assert.deepEqual(Object.fromEntries(stock.map(({item,price}) => [item.id,price])), prices);
  for (const [id, price] of Object.entries(prices)) {
    const g = fresh();
    g.gold = 100000;
    g.items[id] = 0;
    assert.equal(buyItem(data,g,id,2), 2, id);
    assert.equal(g.gold,100000-price*2,id);
    assert.equal(g.items[id],2,id);
    const sale = stackSellPrice(data,'item',id);
    assert.ok(sale > 0 && sale <= price/2,id);
    assert.equal(sellStack(data,g,'item',id,2),sale*2,id);
    assert.equal(g.gold,100000-price*2+sale*2,id);
  }
  const g = fresh();
  assert.equal(g.gold,10000);
  g.gold=599;
  g.items.ether=0;
  assert.throws(()=>buyItem(data,g,'ether',1),/お金/);
  assert.equal(g.gold,599);
  assert.equal(g.items.ether,0);
  assert.ok(stock.some(({item,price})=>item.id==='return_feather'&&price===5000));
  assert.equal(data.alchemyRecipes.some(r=>r.result==='return_feather'),false);
  g.gold=10000;g.items.return_feather=10;
  assert.equal(buyItem(data,g,'return_feather',2),2);
  assert.equal(g.items.return_feather,12);assert.equal(g.gold,0);
});
