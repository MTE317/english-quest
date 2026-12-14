// Conditional reward audit, NOT a natural campaign. No reward is banked.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {createNewGame,defaultPartySpecs} from '../../js/game-state.js';
import {GameSession} from '../../js/save.js';
import {startRun} from '../../js/dungeon.js';
import {gearDef} from '../../js/character.js';
import {rollBattleLoot} from '../../js/loot.js';
import {loadLiveData} from '../difficulty-design/live-data.mjs';
import {formations} from '../star-winrate/measure.mjs';
import {seedFor} from '../difficulty-step5/replay-combat.mjs';
import {rngFor} from '../../../sim/balance.mjs';

const [out,nValue='128',saltValue='1401']=process.argv.slice(2);
const n=Number(nValue), salt=Number(saltValue);
assert(out&&Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(salt));
const data=await loadLiveData(), storage=new Map();
const session=new GameSession({storage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
session.startNew(createNewGame(data,defaultPartySpecs(data)));
startRun(data,session,{dungeonId:'map1_grassland',stoneId:'all',quizState:null,seed:salt});
const run=session.run, game=session.game;
assert(run.dropRarityGeneration&&run.namedDropGeneration&&run.ordinaryRarityWeights);
const rarities=['common','uncommon','rare','epic','legendary','artifact','origin','unique'];
const add=(obj,k)=>obj[k]=(obj[k]??0)+1;
const results=[];
for(const node of data.worldRoutes.nodes.filter(x=>x.rank>=1&&x.rank<=7&&!x.pending)){
 const pools=formations(data,node,n,salt);
 for(const [role,rows] of Object.entries(pools)){
  if(!rows.length)continue;
  const r={star:node.rank,site:node.id,role,winsTested:rows.length,count:{},winsWith:{},namedIds:{},winsWithNamed:0,sourceEncounters:{}};
  for(const [i,f] of rows.entries()){
   // Exercise exactly the current reward engine and new-expedition generation.
   // A sample represents a win on this formation, not an encounter probability.
   const batch=rollBattleLoot(data,game,node.id,f.floor,f.foes,rngFor(seedFor('eq14-loot',salt,node.id,role,i)),{ruleSnapshot:run}).gear;
   const hit=new Set(), named=new Set();
   for(const item of batch){
    const def=gearDef(data,item);
    assert.equal(def.star,node.rank,item.id);
    assert(rarities.includes(item.rarity),item.rarity);
    add(r.count,item.rarity);hit.add(item.rarity);
    if(def.unique){add(r.namedIds,def.id);named.add(def.id);}
   }
   for(const quality of hit)add(r.winsWith,quality);
   if(named.size)r.winsWithNamed++;
   for(const id of new Set(f.foes.map(e=>e.monsterId)))add(r.sourceEncounters,id);
  }
  results.push(r);
 }
}
writeFileSync(out,JSON.stringify({scope:'reward given win; each listed formation group sampled separately; no campaign items credited',n,salt,
 pinned:{rarity:run.dropRarityGeneration,named:run.namedDropGeneration,ordinaryWeights:run.ordinaryRarityWeights},results},null,2)+'\n');
console.log(results.length,'site/role combinations;',results.reduce((t,r)=>t+r.winsTested,0),'conditional reward draws');
