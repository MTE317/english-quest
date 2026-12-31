import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPublicGameData} from '../verification/difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../js/game-state.js';
import {stackSellPrice,stackSellStock,sellStack} from '../js/shop-selling.js';
import {MAGIC_STONE_UNIQUE_MATERIALS} from '../js/magic-stone-unique-data.js';
import {MAGIC_STONE_IMPRINTS} from '../js/magic-stone-imprint-data.js';
import {adventureContextV4,quoteAdventureEffectsV4,payAdventureEffectsV4} from '../js/adventure-effects-v4.js';
import {jewelPayment} from '../js/material-economy-a.js';
import {studyGoldReward,recordStudy,drawStudyReward} from '../js/study-journal.js';
import {readJson} from './helpers.js';
const data=await loadPublicGameData();
const fresh=()=>createNewGame(data,defaultPartySpecs(data));
const base=[120,220,400,650,1000,1500,2200,3500,5000,7500,11000,16000];
const roles={normal:2,strong:2.5,midboss:3,boss:4,bounty:5};
const exploration=[6000,12000,22000,46000,70000,110000,165000,250000,380000,620000,700000,1380000];
const combat=[1000,2000,3500,7500,12000,18000,27500,41000,64000,104000,117000,230000];
const bounty=[3000,6000,11000,23000,35000,55000,82500,125000,190000,310000,350000,690000];
test('全327現行素材の売価・一覧・個別売却が一致し、素材の消費は確定時のみ',()=>{
 const g=fresh(), expected=new Map([
   ...MAGIC_STONE_UNIQUE_MATERIALS.map(r=>[r.id,Math.round(base[r.minStar-1]*roles[r.role]/5)*5]),
   ...MAGIC_STONE_IMPRINTS.map(r=>[r.id,[300,400,500,650,800][r.firstStar-1]]),
   ...['low','mid','high'].map((k,i)=>['ms_core_'+k,[500,2500,10000][i]]),
   ...[...data.materials.keys()].filter(id=>id.startsWith('ms_catalyst_')).map(id=>[id,300]),
   ...[...data.materials.keys()].filter(id=>id.startsWith('adventure_jewel_')).map(id=>[id,id==='adventure_jewel_bounty'?800:400]),
 ]);
 assert.equal(expected.size,327);assert.equal(data.materials.size,327);
 g.storage.materials=Object.fromEntries([...expected].map(([id])=>[id,2]));
 const before=structuredClone(g);
 const rows=stackSellStock(data,g).filter(row=>row.kind==='material');
 assert.equal(rows.length,327);
 for(const row of rows){assert.equal(row.price,expected.get(row.id));assert.equal(row.def.sellable,true);assert.equal(stackSellPrice(data,'material',row.id),row.price);}
 assert.deepEqual(g,before);
 for(const [id,price] of expected){
  const snapshot=structuredClone(g);
  assert.throws(()=>sellStack(data,g,'material',id,3));assert.deepEqual(g,snapshot);
  assert.equal(sellStack(data,g,'material',id,1),price);assert.equal(g.storage.materials[id],1);
 }
 assert.equal(g.gold,before.gold+[...expected.values()].reduce((a,b)=>a+b,0));
});
test('全★の公開探索見積と決済は新価格、宝珠の個数は従来通り',()=>{
 for(let star=1;star<=12;star++){
  const game=fresh();game.gold=1e9;
  const node=data.worldRoutes.nodes.find(n=>n.rank===star&&!n.pending);
  const context={...adventureContextV4(data,game,node.id),hasMonster:true,hasDiscovery:true,hasBounty:true};
  const j=jewelPayment(star,'offense','physical',{fixedEquipment:true});
  const b=jewelPayment(star,'bounty',undefined,{fixedEquipment:true});
  assert.equal(j.gold,combat[star-1]);assert.equal(b.gold,bounty[star-1]);
  assert.equal(j.count,Math.ceil(star/4)+1);assert.equal(b.count,3);
  game.storage.materials[j.id]=j.count;game.storage.materials[b.id]=b.count;
  for(const selected of [[{key:'monster'}],[{key:'discovery'}],[{key:'offense',target:'physical'}],[{key:'bounty'}]]){
   const cost={monster:exploration[star-1],discovery:exploration[star-1],offense:combat[star-1],bounty:bounty[star-1]}[selected[0].key];
   const quote=quoteAdventureEffectsV4(game,context,selected);assert.equal(quote.gold,cost);
   const paid=payAdventureEffectsV4(game,context,selected,quote);assert.equal(paid.game.gold,game.gold-cost);
   assert.throws(()=>quoteAdventureEffectsV4({...game,gold:cost-1},context,selected),/ゴールド/);
  }
 }
});
test('学習日誌の固定Gは12★の新価格で確定、報酬★と受取台帳は維持',()=>{
 const config=readJson('study_rewards.json');
 const expected=[500,1000,1800,3800,5800,9000,14000,20000,32000,52000,60000,115000];
 for(let star=1;star<=12;star++){
  const g=fresh(),rank='star'+star;
  const node=data.worldRoutes.nodes.find(n=>n.rank===star&&!n.pending);g.cleared[node.id]=1;
  recordStudy(g,config,{date:'2026-12-31',minutes:60,category:'英会話'},'2026-12-31',data);
  const gold=g.gold;assert.equal(studyGoldReward(rank,data),expected[star-1]);
  const result=drawStudyReward(g,data,config,'gold',()=>{throw Error('固定Gで乱数を使わない');});
  assert.equal(result.rank,rank);assert.equal(result.count,expected[star-1]);assert.equal(g.gold,gold+result.count);
  assert.throws(()=>drawStudyReward(g,data,config,'gold'));
 }
});
