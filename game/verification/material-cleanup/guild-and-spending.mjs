import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {habitatPrice,buyGuildHabitat} from '../../js/guild-habitat.js';
import {habitatRewardState,claimHabitatReward} from '../../js/guild-habitat-rewards.js';
import {quoteAdventureEffectsV4,adventureContextV4} from '../../js/adventure-effects-v4.js';
import {STONE_V3} from '../../js/adventure-stones-v3.js';
const d=await loadLiveData(),nodes=d.worldRoutes.nodes.filter(n=>!n.pending),g=createNewGame(d,defaultPartySpecs(d));g.gold=1e9;
g.catalog={monsters:Object.keys(STONE_V3.enemy),defeats:Object.fromEntries(Object.keys(STONE_V3.enemy).map(id=>[id,5]))};
g.worldJourney.stones=d.worldRoutes.stones.map(s=>s.id);g.worldJourney.seen=nodes.map(n=>n.key);
const stars=Array.from({length:12},(_,i)=>({star:i+1,sites:0,paid:0,refundAndCompletion:0,materials:0,oneSupportGold:null,tripleSupportGold:null,firstClearEquip:0,firstClearImprint:0}));
for(const n of nodes){const a=stars[n.rank-1];a.sites++;a.paid+=habitatPrice(d,n.id);buyGuildHabitat(d,g,n.id);g.cleared[n.id]=1;}
const state=habitatRewardState(d,g);const total={unlocked:0,claimed:0,gold:0,materials:{},regionWorldLuck:0};
for(const r of state.rows){if(!r.complete)continue;total.unlocked++;const [,site]=r.key.split(':');const n=nodes.find(x=>x.id===site);const a=n&&stars[n.rank-1];
 const reward=claimHabitatReward(d,g,r.key);total.claimed++;
 for(const x of reward){if(x.id==='gold'){total.gold+=x.count;if(a)a.refundAndCompletion+=x.count;}else {total.materials[x.id]=(total.materials[x.id]??0)+x.count;if(a)a.materials+=x.count;else if(x.id.startsWith('star_luck_'))total.regionWorldLuck+=x.count;}}
}
for(const a of stars){const n=nodes.find(n=>n.rank===a.star),f=createNewGame(d,defaultPartySpecs(d));f.gold=1e9;f.storage.materials={['mana_star_'+a.star]:9};const ctx=adventureContextV4(d,f,n.id);const sel=[{key:'offense',target:'physical'},{key:'element_guard',target:'fire'},{key:'status_guard',target:'dot'}];a.oneSupportGold=quoteAdventureEffectsV4(f,ctx,sel.slice(0,1)).gold;a.tripleSupportGold=quoteAdventureEffectsV4(f,ctx,sel).gold;}
console.log(JSON.stringify({stars,total},null,2));
