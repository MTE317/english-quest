// Controlled branch of an actual earned synthetic-campaign save. Never touches user data.
// Run at the recorded gold main with a decompressed checkpoint path.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadPublicGameData} from '../../difficulty-design/live-data.mjs';
import {magicStoneCatalog} from '../../../js/magic-stone-catalog.js';
import {quoteTownMagicStoneCraft,executeTownMagicStoneCommand} from '../../../js/magic-stone-town.js';
import {readMagicStoneState} from '../../../js/magic-stone-state.js';
import {stackSellStock,sellStack} from '../../../js/shop-selling.js';
import {GameSession} from '../../../js/save.js';
import {MemoryStorage} from '../../../tests/helpers.js';
const d=await loadPublicGameData(),raw=JSON.parse(readFileSync(process.argv[2],'utf8'));
const storage=new MemoryStorage(),session=new GameSession({storage});
assert(session.startNew(structuredClone(raw.game)));
const start=structuredClone(session.game),g=session.game;
const qs=magicStoneCatalog.listItems().filter(x=>x.group==='all'&&x.cost===1).flatMap(item=>{
 const recipe=d.magicStoneRecipesV1.get(item.itemId);
 return recipe.options.map((_,recipeIndex)=>quoteTownMagicStoneCraft(session,d,{itemId:item.itemId,recipeIndex,qty:1}));
});
const ready=qs.filter(x=>x.materials.every(m=>m.missing===0)),q=ready[0];
const before={trip:raw.trip,gold:g.gold,materialsReady:ready.length,affordable:ready.filter(x=>x.affordable).length,stones:readMagicStoneState(g).instances.length};
assert(q,'no common low-grade recipe materials ready');
const preserve=new Set(q.payments.map(x=>x.id));
const candidates=stackSellStock(d,g).filter(x=>x.kind==='material'&&x.count>2&&!preserve.has(x.id)&&!/^ms_(unique|core)_/.test(x.id)).sort((a,b)=>b.price-a.price||a.id.localeCompare(b.id));
const sale=[];
for(const x of candidates){
 const needed=q.gold+2000-session.game.gold;if(needed<=0)break;
 const quantity=Math.min(x.count-2,Math.ceil(needed/x.price));if(quantity<1)continue;
 const old=session.game.gold;session.transactTown(draft=>sellStack(d,draft,'material',x.id,quantity));
 assert.equal(session.game.gold,old+quantity*x.price);sale.push({id:x.id,count:quantity,gold:quantity*x.price});
}
const afterSale=session.game.gold,quote=quoteTownMagicStoneCraft(session,d,{itemId:q.itemId,recipeIndex:q.recipeIndex,qty:1});assert(quote.affordable);
const rev=readMagicStoneState(session.game).revision;
executeTownMagicStoneCommand(session,d,{type:'craft',itemId:q.itemId,recipeIndex:q.recipeIndex,qty:1,quoteToken:quote.quoteToken,requestId:'gold-probe-craft-01',expectedRevision:rev});
assert.equal(session.game.gold,afterSale-quote.gold);
assert.equal(readMagicStoneState(session.game).instances.length,before.stones+1);
const crafted=readMagicStoneState(session.game).instances.at(-1),member=session.game.party.find(m=>!readMagicStoneState(session.game).instances.some(x=>x.ownerMemberId===m.id));
assert(member);
executeTownMagicStoneCommand(session,d,{type:'equip',uid:crafted.uid,memberId:member.id,slotIndex:0,requestId:'gold-probe-equip-01',expectedRevision:rev+1});
const reload=new GameSession({storage});assert.equal(reload.loadStatus,'ok');assert.deepEqual(reload.game.storage.materials,session.game.storage.materials);assert.equal(reload.game.gold,session.game.gold);assert.deepEqual(readMagicStoneState(reload.game),readMagicStoneState(session.game));
console.log(JSON.stringify({source:raw.baselineSHA,before,sale,afterSale,crafted:{id:q.itemId,gold:quote.gold,materials:quote.payments},afterCraft:session.game.gold,stones:readMagicStoneState(session.game).instances.length,ownedByParty:readMagicStoneState(session.game).instances.filter(x=>x.ownerMemberId!==null).length,reloadEqual:true,originalUnchanged:start.gold===raw.game.gold},null,2));
