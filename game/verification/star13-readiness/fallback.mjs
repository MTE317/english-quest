import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const path='campaign-adaptive.mjs', arm=process.argv[2];
assert(['cheap','group65'].includes(arm));
let s=readFileSync(path,'utf8');
function r(from,to){assert.equal(s.split(from).length,2,'missing experiment seam');s=s.replace(from,to);}
r('out.route=route;',`out.route=route;out.followupPolicy='${arm}';out.fallbackBuys=[];`);
if(arm==='cheap'){
  r(' const recipe=availableAlchemyRecipes(d,g).find',` if(star>=2&&(g.items.hi_potion??0)+(g.items.potion??0)===0){
    const offer=itemShopStock(d,g).find(x=>x.item.id==='potion');
    if(offer&&Number.isFinite(offer.price)&&offer.price>0){
      const qty=Math.min(6,Math.floor(Math.max(0,g.gold-maxGoldReserve)/offer.price));
      if(qty){const before=g.gold;buyItem(d,g,'potion',qty);assert.equal(before-g.gold,offer.price*qty);out.fallbackBuys.push({trip,star,qty,cost:offer.price*qty});}
    }
  }
 const recipe=availableAlchemyRecipes(d,g).find`);
} else {
  r(' const b=s.run.battle;assert(b&&b.enemies.every(e=>e.pilotC8Adjusted));',` const b=s.run.battle;assert(b&&b.enemies.every(e=>e.pilotC8Adjusted));
  d.pilotRecovery.group=here.rank>=2?.65:.55;`);
  r(' recoverTownParty(d,g);const before=snap(g),entropy=seedFor',` d.pilotRecovery.group=.55;
 recoverTownParty(d,g);const before=snap(g),entropy=seedFor`);
}
writeFileSync(path,s);
