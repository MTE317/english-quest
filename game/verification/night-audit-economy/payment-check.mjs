// Pure current quote+payment coverage with artificial stock only to exercise
// every legal target. The resulting game is discarded after each transaction.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {adventureContextV4,quoteAdventureEffectsV4,payAdventureEffectsV4} from '../../js/adventure-effects-v4.js';
import {ADVENTURE_DESIGN_V4 as V} from '../../js/adventure-design-v4-data.js';
import {STONE_V3 as S,equipStone,imprintStone,luckStone} from '../../js/adventure-stones-v3.js';
import {currentMaterialId} from '../../js/material-cleanup.js';
import {MATERIAL_A_JEWELS} from '../../js/material-economy-a-data.js';
import {jewelPayment} from '../../js/material-economy-a.js';
import {affixV4Candidates} from '../../js/affix-design-v4.js';
import {stackSellPrice} from '../../js/shop-selling.js';
import {stoneEquipmentKind} from '../../js/adventure-stones-v3.js';
const d=await loadLiveData(),nodes=d.worldRoutes.nodes.filter(n=>!n.pending);
const emit=(kind,row)=>console.log(JSON.stringify({kind,...row}));
emit('meta',{repoSha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),baseSha:'e0b3ab77a3144aa5bc10478431086e456a0f8592',command:'node game/verification/night-audit-economy/payment-check.mjs'});
const before=createNewGame(d,defaultPartySpecs(d));before.gold=1e8;before.storage.materials=Object.fromEntries([...d.materials.keys()].map(id=>[id,10]));
const results=[];
function paid(game,ctx,entry,id,count){
 const q=quoteAdventureEffectsV4(game,ctx,[entry]),before=structuredClone(game.storage.materials);
 assert.deepEqual(q.materials,{[id]:count});
 assert(currentMaterialId(id,2)&&d.materials.has(id));
 const next=payAdventureEffectsV4(game,ctx,[entry],q);
 assert.equal(next.game.gold,game.gold-q.gold);
 assert.deepEqual(game.storage.materials,before);
 assert.equal(next.game.storage.materials[id]??0,before[id]-count);
 const all=Object.keys(next.game.storage.materials);assert(all.every(id=>currentMaterialId(id,2)));
 return q.gold;
}
for(let star=1;star<=12;star++){
 const node=nodes.find(n=>n.rank===star);
 const game=structuredClone(before),ctx=adventureContextV4(d,game,node.id);
 const kinds=[...new Set(ctx.pool.map(row=>stoneEquipmentKind(row.def)))];
 const costs={equip:{},imprint:{},luck:{},jewel:{}};
 for(const kind of kinds){ const category=S.kindCategory[kind];costs.equip[kind]=paid(game,ctx,{key:'precise',target:{kind,category}},equipStone(kind),1); }
 const legal=new Set(ctx.pool.flatMap(row=>affixV4Candidates(row.def).map(t=>t.id)));
 assert.equal(legal.size,Object.keys(V.targets).length);
 for(const target of legal)for(let grade=0;grade<3;grade++){
  const stone=imprintStone(S.targetFamily[target],grade);
  costs.imprint[target+':'+grade]=paid(game,ctx,{key:'enchant',target,stone},stone,1);
 }
 for(let grade=0;grade<3;grade++){
   const stone=luckStone(grade);
   assert.throws(()=>quoteAdventureEffectsV4(game,ctx,[{key:'rarity',stone}]),/踏破/);
   costs.luck[grade]=paid(game,{...ctx,cleared:true},{key:'rarity',stone},stone,1);
 }
 for(const family of Object.keys(MATERIAL_A_JEWELS)){
  const [prefix,target]=family.split(':'),key={off:'offense',ward:'element_guard',status:'status_guard',bounty:'bounty'}[prefix];
  if(key==='bounty'&&!ctx.hasBounty)continue;
  const payment=jewelPayment(star,key,target),entry={key,...(target?{target}:{})};
  costs.jewel[family]=paid(game,ctx,entry,payment.id,payment.count);
 }
 emit('quotes',{star,source:node.id,kinds:kinds.length,legalAffixTargets:legal.size,transactions:Object.values(costs).reduce((s,o)=>s+Object.keys(o).length,0),costs});
}
for(const [id,mat] of d.materials){
 if(mat.stoneType)assert.throws(()=>stackSellPrice(d,'material',id),/売却/);
 else assert.equal(stackSellPrice(d,'material',id),3);
}
emit('sale-guard',{materials:d.materials.size,nontradeable:[...d.materials.values()].filter(m=>m.stoneType).length,stones:[...d.materials.values()].filter(m=>!m.stoneType).length});
