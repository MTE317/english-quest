// Counterfactual player strategies. Native quotes and payments stay unchanged.
import assert from 'node:assert/strict';
import { guildHabitatOffers, buyGuildHabitat } from '../../js/guild-habitat.js';
export const policies=Object.freeze({
 beginner:   {profile:'beginner',supply:.75,floor:500,workshop:1,roll:'standard',guild:5000,alchemy:'A'},
 standard:   {profile:'standard',supply:1,floor:500,workshop:1,roll:'standard',guild:5000,alchemy:'B'},
 expert:     {profile:'expert',supply:1,floor:500,workshop:1,roll:'standard',guild:5000,alchemy:'B'},
 enhancement:{profile:'standard',supply:.8,floor:1000,workshop:1,roll:'skip',guild:null,alchemy:'A'},
 enchantment:{profile:'standard',supply:.8,floor:1000,workshop:0,roll:'prioritize',guild:7500,alchemy:'A'},
 consumables:{profile:'standard',supply:1.25,floor:500,workshop:0,roll:'skip',guild:5000,alchemy:'B'},
 saving:     {profile:'standard',supply:.6,floor:10000,workshop:0,roll:'skip',guild:null,alchemy:'A'},
});
export function affordableQuantity(balance,unit,stock,target,cap,reserve) {
 assert([balance,unit,stock,target,cap,reserve].every(Number.isFinite)&&unit>0);
 return Math.max(0,Math.min(Math.floor(Math.max(0,balance-reserve)/unit),Math.min(cap,target)-stock));
}
export function stockDecision(policy,balance,unit,stock,target,cap,critical=false) {
 const wanted=Math.min(cap,Math.max(critical?1:0,Math.round(target*policy.supply)));
 const reserveLimited=affordableQuantity(balance,unit,stock,wanted,cap,policy.floor);
 const quantity=critical&&stock===0&&!reserveLimited?affordableQuantity(balance,unit,stock,1,cap,0):reserveLimited;
 return {quantity,wanted,unaffordable:critical&&stock===0&&balance<unit};
}
export function buyMapInfo(data,game,ids,policy,track) {
 if(policy.guild===null)return false;
 const offers=new Map(guildHabitatOffers(data,game).filter(x=>!x.purchased&&x.price>0).map(x=>[x.id,x]));
 const offer=ids.filter(Boolean).map(id=>offers.get(id))
   .find(x=>x&&!game.cleared?.[x.id]&&game.gold-x.price>=policy.guild);
 if(!offer)return false;
 track('guildInfo',()=>buyGuildHabitat(data,game,offer.id));
 return true;
}
