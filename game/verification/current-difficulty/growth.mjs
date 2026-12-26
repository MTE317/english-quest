// Conditional all-win reward model; not a simulated natural campaign.
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {liveStats} from '../difficulty-step6/profiles.mjs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {battleRewards} from '../../js/battle.js';
import {gainXp,xpToNext} from '../../js/character.js';
import {makeEncounter} from '../../js/encounter.js';
import {recordExpeditionBossXpWins} from '../../js/expedition-experience.js';
import {rngFor} from '../../../sim/balance.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {currentEncounterRole} from '../../js/enemy-placement-role.js';
const data=liveStats(await loadLiveData());
const mode=process.argv[2]??'mixed';
const stars=Array.from({length:12},(_,i)=>i+1);
const cache=new Map();
for(const node of data.worldRoutes.nodes){
 const r=data.dungeonFloors.filter(x=>x.dungeonId===node.id);
 cache.set(node.id,Array.from({length:8},(_,i)=>r.flatMap(row=>Array.from({length:row.battles},(_,j)=>{
  const seed=seedFor('stage6xp',node.id,i,row.floor,j);const foes=makeEncounter(data,node.id,row.floor,rngFor(seed),{boss:Boolean(row.lastBattleIsBoss&&j===row.battles-1)});
  return foes;
 }))));
}
const d=data, name='published';
 for(let seed=0;seed<24;seed++){
  const game=createNewGame(d,defaultPartySpecs(d));game.party=[game.party[0]];
  const m=game.party[0];m.equip={};m.learned=[];m.loadout=null;m.lv=1;m.xp=0;
  const rnd=rngFor(seedFor('growth',seed));
  for(const star of stars){
   let pool=data.worldRoutes.nodes.filter(n=>n.rank===star);
   if(mode==='normal')pool=pool.filter(n=>cache.get(n.id).every(a=>a.every(foes=>foes.every(e=>currentEncounterRole(data,e)==='normal'))));
   if(!pool.length)pool=data.worldRoutes.nodes.filter(n=>n.rank===star);
   const target=star*10;let wins=0,route=0,ap=0,xp=0;const counts={};
   while(m.lv<target&&wins<1000){
    const node=pool[Math.floor(rnd()*pool.length)], variants=cache.get(node.id);
    const foesList=variants[Math.floor(rnd()*variants.length)];route++;
    for(const foes of foesList){
     const b={enemies:foes,allies:[{statuses:{},debuffs:{}}]};
     const order=['normal','strong','midboss','boss','bounty']; const role=order[Math.max(...foes.map(e=>order.indexOf(currentEncounterRole(d,e))))];counts[role]=(counts[role]??0)+1;
     const re=battleRewards(d,game,b,{dungeonId:node.id});
     recordExpeditionBossXpWins(d,game,node.id,foes);gainXp(d,m,re.xp[0]);ap+=re.ap[0];xp+=re.xp[0];wins++;
     if(m.lv>=target)break;
    }
   }
   console.log(JSON.stringify({mode,name,seed,star,wins,route,ap,xp,counts,level:m.lv}));
  }
 }
