// Proposed table only. Real purchase and use on isolated diagnostic fixtures.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {maxHp} from '../../js/character.js';
import {buyItem,itemShopStock} from '../../js/town.js';
import {useItemOutsideBattle} from '../../js/dungeon.js';
import {createBattle,makeEnemy,nextTurn,setPending,resolvePending,targetKind} from '../../js/battle.js';
import {trioItems} from '../../js/trio-combat.js';
import {civicItems} from '../../js/civic-combat.js';
const data=await loadLiveData();
const prior=data.items.get('revive_salts');
data.items.set('hi_revive_salts',{...prior,id:'hi_revive_salts',name:'上気付け薬',description:'戦闘不能の味方をHP30%で起こす'});
data.items.set(prior.id,{...prior,price:300,value:10,description:'戦闘不能の味方をHP10%で起こす'});
const initial=createNewGame(data,defaultPartySpecs(data));
const cp=JSON.parse(gunzipSync(await readFile(new URL('../step8-natural/checkpoints/adaptive-1.json.gz',import.meta.url))));
const late=JSON.parse(Object.fromEntries(cp.gameStorage)['englishQuest.save.v5']).game;
const rows=[];
const ids=['revive_salts','hi_revive_salts','life_drop'];
for(const [stage,orig] of [['start',initial],['late',late]]){
 for(const id of ids){
  const g=structuredClone(orig),p=g.party[0],cap=maxHp(data,p),it=data.items.get(id),before=g.gold;
  const owned=g.items[id]??0;
  if(owned>=10)throw Error('fixture item inventory full');
  buyItem(data,g,id,1);p.hp=0;
  assert.equal(before-g.gold,it.price);
  useItemOutsideBattle(data,g,id,0);
  assert.equal(g.items[id]??0,owned);
  assert.equal(p.hp,Math.max(1,Math.round(cap*it.value/100)));
  const after=p.hp;
  // Lowest notional shop replacement cost to restore one target completely.
  // No group items, magic, carrying cap or turn risk; optimistic price floor.
  const healing=itemShopStock(data,g).filter(x=>['heal_hp','heal_hp_pct'].includes(x.item.effect));
  const dp=Array(cap+1).fill(Infinity),actions=Array(cap+1).fill(Infinity);
  dp[after]=it.price;actions[after]=1;
  for(let hp=after;hp<cap;hp++)if(Number.isFinite(dp[hp]))for(const {item,price} of healing){
    const to=Math.min(cap,Math.round(hp+(item.effect==='heal_hp_pct'?cap*item.value/100:item.value)));
    if(to<=hp)continue;
    if(dp[hp]+price<dp[to]||(dp[hp]+price===dp[to]&&actions[hp]+1<actions[to])){dp[to]=dp[hp]+price;actions[to]=actions[hp]+1;}
  }
  let battleHp=null;
  if(stage==='start'){
   const bgame=structuredClone(orig);bgame.items={[id]:1};bgame.party[0].hp=0;
   const enemy=makeEnemy(data,[...data.monsters.keys()].find(id=>!data.monsters.get(id).arenaOnly),{lv:1});
   enemy.spd=0;enemy.hp=enemy.maxHp=99999;
   const b=createBattle(data,bgame,{enemies:[enemy],seed:9});
   assert.equal(nextTurn(data,bgame,b).side,'ally');
   setPending(b,{type:'item',itemId:id,target:0},{});
   assert.equal(targetKind(data,{type:'item',itemId:id}),'ko_ally');
   const r=resolvePending(data,bgame,b,true);
   assert(!r.blocked);assert.equal(bgame.items[id]??0,0);assert(bgame.party[0].hp>0);
   battleHp=bgame.party[0].hp;
  }
  rows.push({stage,id,price:it.price,maxHp:cap,fieldHp:after,battleHp,minimumFullHpCost:dp[cap],minimumFullHpActions:actions[cap],trioRecognized:trioItems(data,{items:{[id]:1}},{effect:{rules:{trio_items:'revive'}}}).some(x=>x.id===id),civicRecognized:civicItems(data,{items:{[id]:1}},{effect:{rules:{civic_items:'revive'}}}).some(x=>x.id===id)});
 }
}
console.log(JSON.stringify(rows,null,2));
